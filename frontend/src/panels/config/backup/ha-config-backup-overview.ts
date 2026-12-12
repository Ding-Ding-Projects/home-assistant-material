import {
  mdiCog,
  mdiDotsVertical,
  mdiPlus,
  mdiProgressClock,
  mdiTrayPlus,
  mdiUpload,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { fireEvent } from "../../../common/dom/fire_event";
import { debounce } from "../../../common/util/debounce";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-card";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-icon";
import "../../../components/ha-icon-next";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import "../../../components/ha-queued-actions";
import type { QueuedActionKind } from "../../../data/action_queue";
import { isActionQueueLoaded } from "../../../data/action_queue";
import {
  backupOfferTexts,
  backupQueueRequest,
  runOrQueue,
} from "../../../common/action-queue/queue-backup";
import type {
  BackupAgent,
  BackupConfig,
  BackupContent,
  BackupInfo,
  GenerateBackupParams,
} from "../../../data/backup";
import {
  computeBackupAgentName,
  generateBackup,
  generateBackupWithAutomaticSettings,
  localizeBackupAgentError,
  saveBackupConfig,
} from "../../../data/backup";
import type { ManagerStateEvent } from "../../../data/backup_manager";
import type { CloudStatus } from "../../../data/cloud";
import "../../../layouts/hass-subpage";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import { showAlertDialog } from "../../lovelace/custom-card-helpers";
import "./components/overview/ha-backup-overview-backups";
import "./components/ha-backup-self-check";
import "./components/overview/ha-backup-overview-latest";
import "./components/overview/ha-backup-overview-locations";
import "./components/overview/ha-backup-overview-app-update-backup";
import "./components/overview/ha-backup-overview-onboarding";
import "./components/overview/ha-backup-overview-progress";
import "./components/overview/ha-backup-overview-settings";
import "./components/overview/ha-backup-overview-summary";
import "./components/config/ha-backup-config-encryption-key";
import type { RunSnapshot } from "./helper/backup-progress";
import { progressText } from "./helper/backup-progress-text";
import { latestSelfChecked } from "./helper/backup-self-check";
import { showBackupOnboardingDialog } from "./dialogs/show-dialog-backup_onboarding";
import { showGenerateBackupDialog } from "./dialogs/show-dialog-generate-backup";
import { showNewBackupDialog } from "./dialogs/show-dialog-new-backup";
import { showUploadBackupDialog } from "./dialogs/show-dialog-upload-backup";
import {
  agentsBlockedWithoutKey,
  dropAgentsRequiringEncryption,
} from "./helper/backup-encryption";
import type { Localize } from "../../../common/language-mode/language-mode";
import { withLanguageMode } from "../../../common/language-mode/language-mode";

const BACKUP_QUEUE_KINDS: QueuedActionKind[] = [
  "backup_create",
  "backup_create_automatic",
  "backup_restore",
];

@customElement("ha-config-backup-overview")
class HaConfigBackupOverview extends LitElement {
  private get _modeLocalize(): Localize {
    return withLanguageMode(this.hass.localize);
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @property({ attribute: false }) public manager!: ManagerStateEvent;

  @property({ attribute: false }) public info?: BackupInfo;

  @property({ attribute: false }) public backups: BackupContent[] = [];

  @property({ attribute: false }) public fetching = false;

  @property({ attribute: false }) public config?: BackupConfig;

  @property({ attribute: false }) public agents: BackupAgent[] = [];

  @property({ attribute: false }) public uploadProgress: Record<
    string,
    { uploaded_bytes: number; total_bytes: number }
  > = {};

  @property({ attribute: false }) public run?: RunSnapshot;

  @state() private _config?: BackupConfig;

  /** A self-check of a new backup is running; its result is not in yet. */
  @state() private _selfChecking = false;

  private _unsubSelfCheck?: () => void;

  private async _followSelfCheck(): Promise<void> {
    if (this._unsubSelfCheck) {
      return;
    }
    try {
      const unsub = await this.hass.connection.subscribeEvents<{
        data: { backup_id?: string; state?: string };
      }>((event) => {
        if (event.data?.state === "started") {
          this._selfChecking = true;
        } else if (event.data?.state === "finished") {
          this._selfChecking = false;
          // The new result is stored by now: read the backups again.
          fireEvent(this, "ha-refresh-backup-info");
        }
      }, "backup_self_check");
      if (this.isConnected) {
        this._unsubSelfCheck = unsub;
      } else {
        unsub();
      }
    } catch (_err) {
      // Not an administrator: the result then refreshes with the page.
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsubSelfCheck?.();
    this._unsubSelfCheck = undefined;
    this._selfChecking = false;
  }

  protected willUpdate(changedProperties: PropertyValues<this>): void {
    super.willUpdate(changedProperties);
    if (changedProperties.has("config") && !this._config) {
      this._config = this.config;
    }
    if (changedProperties.has("info") && this.info) {
      const domains = new Set(
        Object.values(this.info.agent_error_translations).map(
          (translation) => translation.translation_domain
        )
      );
      if (domains.size) {
        this.hass.loadBackendTranslation("exceptions", [...domains]);
      }
    }
  }

  public connectedCallback(): void {
    super.connectedCallback();
    // Update config when the page is displayed (e.g. when coming back from a settings page)
    this._config = this.config;
    void this._followSelfCheck();
  }

  private _uploadBackup = async () => {
    await showUploadBackupDialog(this, {});
  };

  private _encryptionKeyChanged(ev) {
    if (!this._config) {
      return;
    }

    const password = ev.detail.value as string | null;
    this._config = {
      ...this._config,
      create_backup: {
        ...this._config.create_backup,
        password,
        agent_ids: dropAgentsRequiringEncryption(
          this._config.create_backup.agent_ids,
          !!password
        ),
      },
    };

    this._debounceSaveConfig();
  }

  private _debounceSaveConfig = debounce(() => this._saveConfig(), 500);

  private async _saveConfig() {
    if (!this._config) {
      return;
    }

    await saveBackupConfig(this.hass, this._config);

    fireEvent(this, "ha-refresh-backup-config");
  }

  private _handleOnboardingButtonClick(ev) {
    ev.stopPropagation();
    this._setupAutomaticBackup(true);
  }

  private async _setupAutomaticBackup(skipWelcome = false) {
    const success = await showBackupOnboardingDialog(this, {
      config: this.config!,
      agents: this.agents,
      cloudStatus: this.cloudStatus,
      skipWelcome,
    });
    if (!success) {
      return;
    }

    fireEvent(this, "ha-refresh-backup-config");
    try {
      await generateBackupWithAutomaticSettings(this.hass);
    } catch (err: any) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.backup.overview.create_backup_failed"
        ),
        text: err.message,
      });
      return;
    }
    fireEvent(this, "ha-refresh-backup-info");
  }

  private async _newBackup(): Promise<void> {
    if (this._needsOnboarding) {
      this._setupAutomaticBackup();
      return;
    }

    if (!this.config) {
      return;
    }

    const config = this.config;

    const type = await showNewBackupDialog(this, { config });

    if (!type) {
      return;
    }

    const busy = this._backupInProgress;
    try {
      let choice: GenerateBackupParams | "automatic" = "automatic";
      if (type === "manual") {
        const params = await showGenerateBackupDialog(this, {
          cloudStatus: this.cloudStatus,
        });

        if (!params) {
          return;
        }
        choice = params;
      } else if (type !== "automatic") {
        return;
      }
      // While a backup runs, this one is queued instead of refused.
      const result = await runOrQueue(this, this.hass, {
        busy,
        blocker: { kind: "backup", state: "create_backup" },
        run: () =>
          choice === "automatic"
            ? generateBackupWithAutomaticSettings(this.hass)
            : generateBackup(this.hass, choice),
        request: () => backupQueueRequest(this.hass, choice),
        ...backupOfferTexts(this.hass),
      });
      if (result !== "started") {
        return;
      }
    } catch (err: any) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.backup.overview.create_backup_failed"
        ),
        text: err.message,
      });
      return;
    }
    fireEvent(this, "ha-refresh-backup-info");
  }

  private get _backupInProgress(): boolean {
    return "state" in this.manager && this.manager.state === "in_progress";
  }

  private get _runningKind() {
    switch (this.manager.manager_state) {
      case "restore_backup":
        return "restore";
      case "receive_backup":
        return "receive";
      default:
        return "create";
    }
  }

  private get _latestSelfChecked() {
    return latestSelfChecked(this.backups);
  }

  private get _needsOnboarding() {
    return this.config && !this.config.automatic_backups_configured;
  }

  protected render(): TemplateResult {
    const backupInProgress = this._backupInProgress;
    const canQueue = isActionQueueLoaded(this.hass);

    return html`
      <hass-subpage
        back-path="/config/system"
        .hass=${this.hass}
        .narrow=${this.narrow}
        .header=${this._modeLocalize("ui.panel.config.backup.caption")}
      >
        <ha-dropdown
          slot="toolbar-icon"
          placement="bottom-end"
          @wa-select=${this._handleDropdownSelect}
        >
          <ha-icon-button
            slot="trigger"
            .label=${this._modeLocalize("ui.common.menu")}
            .path=${mdiDotsVertical}
          ></ha-icon-button>
          <ha-dropdown-item value="upload_backup">
            <ha-svg-icon slot="icon" .path=${mdiUpload}></ha-svg-icon>
            ${this._modeLocalize(
              "ui.panel.config.backup.overview.menu.upload_backup"
            )}
          </ha-dropdown-item>
        </ha-dropdown>
        <div class="page">
          ${
            this.info && Object.keys(this.info.agent_errors).length
              ? html`
                  ${Object.keys(this.info.agent_errors).map(
                    (agentId) => html`
                      <ha-alert
                        alert-type="error"
                        .title=${this._modeLocalize(
                          "ui.panel.config.backup.overview.agent_error",
                          {
                            name: computeBackupAgentName(
                              this.hass.localize,
                              agentId,
                              this.agents
                            ),
                          }
                        )}
                      >
                        ${localizeBackupAgentError(
                          this.hass.localize,
                          this.info!,
                          agentId
                        )}
                      </ha-alert>
                    `
                  )}
                `
              : nothing
          }
          <div class="top">
            ${
              backupInProgress || this.run
                ? html`
                    <ha-backup-overview-progress
                      .hass=${this.hass}
                      .manager=${this.manager}
                      .agents=${this.agents}
                      .uploadProgress=${this.uploadProgress}
                      .run=${this.run}
                      .backups=${this.backups}
                    >
                    </ha-backup-overview-progress>
                  `
                : this._needsOnboarding
                  ? html`
                      <ha-backup-overview-onboarding
                        .hass=${this.hass}
                        @button-click=${this._handleOnboardingButtonClick}
                      >
                      </ha-backup-overview-onboarding>
                    `
                  : this.config
                    ? html`
                        <ha-backup-overview-summary
                          .hass=${this.hass}
                          .backups=${this.backups}
                          .config=${this.config}
                          .fetching=${this.fetching}
                        >
                        </ha-backup-overview-summary>
                      `
                    : html`<div></div>`
            }
            <div class="actions">
              <ha-button
                size="l"
                .disabled=${backupInProgress && !canQueue}
                aria-describedby=${backupInProgress ? "no-cancel" : nothing}
                @click=${this._newBackup}
              >
                <ha-svg-icon
                  slot="start"
                  .path=${
                    backupInProgress
                      ? canQueue
                        ? mdiTrayPlus
                        : mdiProgressClock
                      : mdiPlus
                  }
                ></ha-svg-icon>
                ${
                  backupInProgress && canQueue
                    ? this._modeLocalize(
                        "ui.panel.config.action_queue.backup.queue_button" as never
                      )
                    : backupInProgress
                      ? progressText(
                          this.hass,
                          `button.running.${this._runningKind}`
                        )
                      : this._modeLocalize(
                          "ui.panel.config.backup.overview.new_backup"
                        )
                }
              </ha-button>
              ${
                backupInProgress
                  ? html`<span id="no-cancel" class="caption"
                      >${progressText(this.hass, "button.no_cancel")}</span
                    >`
                  : nothing
              }
              ${
                !this._needsOnboarding && this.config
                  ? html`<ha-button
                      size="l"
                      appearance="outlined"
                      href="/config/backup/settings"
                    >
                      <ha-svg-icon slot="start" .path=${mdiCog}></ha-svg-icon>
                      ${this._modeLocalize(
                        "ui.panel.config.backup.overview.settings_button"
                      )}
                    </ha-button>`
                  : nothing
              }
            </div>
            ${
              canQueue
                ? html`<ha-queued-actions
                    .hass=${this.hass}
                    .kinds=${BACKUP_QUEUE_KINDS}
                  ></ha-queued-actions>`
                : nothing
            }
          </div>

          ${
            this._latestSelfChecked || this._selfChecking
              ? html`<ha-backup-self-check
                  variant="overview"
                  .hass=${this.hass}
                  .checking=${this._selfChecking}
                  .backup=${this._latestSelfChecked?.backup}
                  @backup-self-check-new-backup=${this._newBackup}
                ></ha-backup-self-check>`
              : nothing
          }

          <ha-backup-overview-locations
            .hass=${this.hass}
            .backups=${this.backups}
            .agents=${this.agents}
            .config=${this.config}
          ></ha-backup-overview-locations>

          <ha-backup-overview-latest
            .hass=${this.hass}
            .backups=${this.backups}
            .agents=${this.agents}
          ></ha-backup-overview-latest>

          <div class="more">
            <ha-backup-overview-backups
              .hass=${this.hass}
              .backups=${this.backups}
            ></ha-backup-overview-backups>

            ${
              !this._needsOnboarding && this._config
                ? html`
                    <ha-card>
                      <div class="card-header">
                        ${this._modeLocalize(
                          "ui.panel.config.backup.settings.encryption_key.title"
                        )}
                      </div>
                      <div class="card-content">
                        <p>
                          ${this._modeLocalize(
                            "ui.panel.config.backup.settings.encryption_key.description"
                          )}
                        </p>
                        <ha-backup-config-encryption-key
                          .hass=${this.hass}
                          .value=${this._config.create_backup.password}
                          .cloudSelected=${
                            agentsBlockedWithoutKey(
                              this._config.create_backup.agent_ids,
                              false
                            ).length > 0
                          }
                          @value-changed=${this._encryptionKeyChanged}
                        ></ha-backup-config-encryption-key>
                      </div>
                    </ha-card>

                    <ha-backup-overview-settings
                      .hass=${this.hass}
                      .config=${this._config}
                      .agents=${this.agents}
                    ></ha-backup-overview-settings>

                    ${
                      this.hass.config.components.includes("hassio")
                        ? html`
                            <ha-backup-overview-app-update-backup
                              .hass=${this.hass}
                            ></ha-backup-overview-app-update-backup>
                          `
                        : nothing
                    }
                  `
                : nothing
            }
          </div>
        </div>
      </hass-subpage>
    `;
  }

  private _handleDropdownSelect(ev: HaDropdownSelectEvent) {
    const action = ev.detail?.item.value;

    if (action === "upload_backup") {
      this._uploadBackup();
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        p {
          color: var(--secondary-text-color);
        }

        .page {
          box-sizing: border-box;
          max-width: 1100px;
          margin: 0 auto;
          padding: var(--ha-space-4) var(--ha-space-8)
            calc(var(--safe-area-inset-bottom) + var(--ha-space-8));
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-4);
        }
        :host([narrow]) .page {
          padding: var(--ha-space-2) var(--ha-space-3)
            calc(var(--safe-area-inset-bottom) + var(--ha-space-6));
        }
        .top {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 240px;
          gap: var(--ha-space-4);
          align-items: stretch;
        }
        .actions {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: var(--ha-space-3);
        }
        .actions ha-button {
          width: 100%;
        }
        .caption {
          font-size: var(--ha-font-size-xs);
          color: var(--secondary-text-color);
        }
        .more {
          display: grid;
          grid-template-columns: repeat(
            auto-fit,
            minmax(min(300px, 100%), 1fr)
          );
          align-items: start;
          gap: var(--ha-space-4);
        }
        @media all and (max-width: 700px) {
          .top {
            grid-template-columns: minmax(0, 1fr);
          }
          .actions {
            flex-direction: row;
            flex-wrap: wrap;
          }
          .actions ha-button {
            flex: 1;
            min-width: 140px;
            width: auto;
          }
        }
        .card-actions {
          display: flex;
          justify-content: flex-end;
        }
        .loading {
          display: flex;
        }
        ha-spinner {
          --ha-spinner-indicator-color: var(--mdc-theme-on-secondary);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-backup-overview": HaConfigBackupOverview;
  }
}
