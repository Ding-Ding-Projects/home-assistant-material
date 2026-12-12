import type { ContextType } from "@lit/context";
import type { HassConfig, UnsubscribeFunc } from "home-assistant-js-websocket";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { consume } from "../../../common/decorators/consume";
import { BINARY_STATE_OFF } from "../../../common/const";
import {
  consumeEntityRegistryEntry,
  consumeLocalize,
} from "../../../common/decorators/consume-context-entry";
import { transform } from "../../../common/decorators/transform";
import { supportsFeature } from "../../../common/entity/supports-feature";
import type { LocalizeFunc } from "../../../common/translations/localize";
import { sanitizeHttpUrl } from "../../../common/url/sanitize-http-url";
import { offeredNotesUrl } from "../../../data/build-notes";
import { updateRole } from "../../../panels/config/core/updates/update-queue";
import { estimateDirection } from "../../../common/util/estimate-direction";
import { closestWithProperty } from "../../../common/dom/ancestors-with-property";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-markdown";
import "../../../components/ha-spinner";
import "../../../components/update-progress/ha-update-progress";
import type { UpdateTrackerDeps } from "../../../components/update-progress/update-install-tracker";
import { updateInstallTracker } from "../../../components/update-progress/update-install-tracker";
import type { ManagerState } from "../../../data/backup_manager";
import { subscribeBackupEvents } from "../../../data/backup_manager";
import {
  apiContext,
  configContext,
  connectionContext,
  devicesContext,
  internationalizationContext,
} from "../../../data/context";
import { UNAVAILABLE, UNKNOWN } from "../../../data/entity/entity";
import type { EntityRegistryDisplayEntry } from "../../../data/entity/entity_registry";
import type { UpdateEntity, UpdateReleaseNotes } from "../../../data/update";
import {
  latestVersionIsSkipped,
  updateButtonIsDisabled,
  UpdateEntityFeature,
  updateIsInstalling,
  updateReleaseNotes,
} from "../../../data/update";
import type {
  CurrentUser,
  HomeAssistantApi,
  HomeAssistantConfig,
} from "../../../types";
import { showAlertDialog } from "../../generic/show-dialog-box";
import type {
  WaitingEntry,
  WaitingListInfo,
} from "../../../data/update-waiting-list";
import {
  addToWaitingList,
  canWaitFor,
  removeFromWaitingList,
  subscribeWaitingList,
  waitingEntryOf,
  waitingLine,
} from "../../../data/update-waiting-list";
import { showToast } from "../../../util/toast";
import { showLogsDialog } from "../../../panels/config/logs/show-dialog-logs";
import "../components/update/ha-more-info-update-backup";
import type { HaMoreInfoUpdateBackup } from "../components/update/ha-more-info-update-backup";
import {
  withLanguageMode,
  type Localize,
} from "../../../common/language-mode/language-mode";

// Dialogs that reflect their open state to the `open` attribute.
const DIALOG_ELEMENTS = new Set(["ha-adaptive-dialog", "ha-dialog"]);

const NON_APP_HASSIO_DEVICES = new Set(["core", "supervisor", "OS", "host"]);

@customElement("more-info-update")
class MoreInfoUpdate extends LitElement {
  @property({ attribute: false }) public stateObj?: UpdateEntity;

  @state()
  @consumeLocalize()
  private _localize!: LocalizeFunc;

  private get _modeLocalize(): Localize {
    return withLanguageMode(this._localize);
  }

  @consume({ context: apiContext, subscribe: true })
  private _api!: HomeAssistantApi;

  @consume({ context: internationalizationContext, subscribe: true })
  private _i18n!: ContextType<typeof internationalizationContext>;

  @state()
  @consumeEntityRegistryEntry({ entityIdPath: ["stateObj", "entity_id"] })
  private _entityEntry?: EntityRegistryDisplayEntry;

  @consume({ context: devicesContext, subscribe: true })
  private _devices!: ContextType<typeof devicesContext>;

  @consume({ context: connectionContext, subscribe: true })
  private _connection!: ContextType<typeof connectionContext>;

  @consume({ context: configContext, subscribe: true })
  @transform<HomeAssistantConfig, HassConfig>({
    transformer: ({ config }) => config,
  })
  private _config!: HassConfig;

  @state()
  @consume({ context: configContext, subscribe: true })
  @transform<HomeAssistantConfig, CurrentUser | undefined>({
    transformer: ({ user }) => user,
  })
  private _user?: CurrentUser;

  @state() private _releaseNotes?: UpdateReleaseNotes;

  @state() private _error?: string;

  @state() private _installError?: string;

  @state() private _backupState: ManagerState = "idle";

  @state() private _markdownLoading = true;

  @query("ha-more-info-update-backup")
  private _backupElement?: HaMoreInfoUpdateBackup;

  private _backupEventsUnsub?: Promise<UnsubscribeFunc>;

  // Updates that wait for a backup or another update; kept by the server.
  @state() private _waiting?: WaitingListInfo;

  @state() private _waitError?: string;

  private _waitingUnsub?: Promise<UnsubscribeFunc>;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribeBackupEvents();
    this._subscribeWaiting();
  }

  private _subscribeWaiting(): void {
    if (
      this._waitingUnsub ||
      !this._config ||
      !isComponentLoaded(this._config, "auto_update")
    ) {
      return;
    }
    const unsub = subscribeWaitingList(this._connection.connection, (info) => {
      this._waiting = info;
    });
    unsub.catch(() => {
      // An older server, or not an administrator: the update can still be
      // installed directly.
      if (this._waitingUnsub === unsub) {
        this._waitingUnsub = undefined;
      }
    });
    this._waitingUnsub = unsub;
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._backupEventsUnsub?.then(
      (unsub) => unsub(),
      () => undefined
    );
    this._backupEventsUnsub = undefined;
    this._backupState = "idle";
    this._waitingUnsub?.then(
      (unsub) => unsub(),
      () => undefined
    );
    this._waitingUnsub = undefined;
    this._waiting = undefined;
  }

  private _subscribeBackupEvents(): void {
    if (
      this._backupEventsUnsub ||
      !isComponentLoaded(this._config, "backup") ||
      !isComponentLoaded(this._config, "hassio")
    ) {
      return;
    }

    const backupEventsUnsub = subscribeBackupEvents(
      this._connection,
      (event) => {
        this._backupState = event.manager_state;
      }
    );

    backupEventsUnsub.catch(() => {
      // The update can still be attempted; a failure is shown inline.
      if (this._backupEventsUnsub === backupEventsUnsub) {
        this._backupEventsUnsub = undefined;
      }
    });
    this._backupEventsUnsub = backupEventsUnsub;
  }

  private _backupInProgressMessage(): string | undefined {
    // The Supervisor only holds back the updates it manages.
    if (this._entityEntry?.platform !== "hassio") {
      return undefined;
    }

    switch (this._backupState) {
      case "create_backup":
      case "receive_backup":
      case "restore_backup":
        return this._localize(
          `ui.dialogs.more_info_control.update.backup_in_progress.${this._backupState}`,
          {
            backups_link: html`<a href="/config/backup"
              >${this._modeLocalize(
                "ui.dialogs.more_info_control.update.backup_in_progress.backups_link"
              )}</a
            >`,
          }
        );
      default:
        return undefined;
    }
  }

  protected render() {
    if (
      !this._localize ||
      !this.stateObj ||
      this.stateObj.state === UNAVAILABLE ||
      this.stateObj.state === UNKNOWN
    ) {
      return nothing;
    }

    // A system update opens the notes of the build on offer, not the installed one.
    const releaseUrl = sanitizeHttpUrl(
      offeredNotesUrl(
        updateRole(this.stateObj) !== "other",
        this.stateObj.attributes.latest_version,
        this.stateObj.attributes.release_url
      )
    );
    const backupInProgressMessage = this._backupInProgressMessage();
    const entityId = this.stateObj.entity_id;
    const waitEntry = waitingEntryOf(this._waiting, entityId);
    // Waiting is offered while something holds updates back, for an update
    // that could otherwise be installed now.
    const offerWait =
      supportsFeature(this.stateObj, UpdateEntityFeature.INSTALL) &&
      this.stateObj.state !== BINARY_STATE_OFF &&
      !updateIsInstalling(this.stateObj) &&
      canWaitFor(this._waiting, entityId);
    const waitLabel = this._localize(
      this._waiting?.blocker?.kind === "backup"
        ? "ui.update_waiting.button_backup"
        : "ui.update_waiting.button_update"
    );
    // The plain Update button is replaced only where it was held back.
    const waitReplacesUpdate = offerWait && !!backupInProgressMessage;

    return html`
      <div class="content">
        <ha-update-progress .stateObj=${this.stateObj}></ha-update-progress>
        <div class="summary">
          <div class="latest">
            ${
              this.stateObj.attributes.latest_version ??
              this._modeLocalize("state.default.unavailable")
            }
          </div>
          <div class="installed">
            ${this._modeLocalize(
              "ui.dialogs.more_info_control.update.installed",
              {
                version:
                  this.stateObj.attributes.installed_version ??
                  this._modeLocalize("state.default.unavailable"),
              }
            )}
          </div>
          ${
            this.stateObj.attributes.title
              ? html`<div class="title">${this.stateObj.attributes.title}</div>`
              : nothing
          }
          ${
            this._error
              ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
              : nothing
          }
        </div>
        ${this._renderNotes(releaseUrl)}
      </div>
      <div class="footer">
        <ha-more-info-update-backup
          .stateObj=${this.stateObj}
          .disabled=${!!backupInProgressMessage && !offerWait && !waitEntry}
        ></ha-more-info-update-backup>
        ${
          this._waitError
            ? html`<ha-alert alert-type="error">${this._waitError}</ha-alert>`
            : nothing
        }
        ${
          waitEntry
            ? this._renderWaitEntry(waitEntry)
            : offerWait
              ? html`<ha-alert alert-type="info">
                  ${this._canWaitText()}
                </ha-alert>`
              : backupInProgressMessage
                ? html`<ha-alert alert-type="info">
                    ${backupInProgressMessage}
                  </ha-alert>`
                : this._installError
                  ? html`<ha-alert alert-type="error">
                      ${this._modeLocalize(
                        "ui.dialogs.more_info_control.update.install_failed",
                        { error: this._installError }
                      )}
                      ${
                        this._canShowSupervisorLogs()
                          ? html`<ha-button
                              slot="action"
                              appearance="plain"
                              size="small"
                              @click=${this._handleShowSupervisorLogs}
                            >
                              ${this._modeLocalize(
                                "ui.dialogs.more_info_control.update.supervisor_logs"
                              )}
                            </ha-button>`
                          : nothing
                      }
                    </ha-alert>`
                  : nothing
        }
        <div class="actions">
          ${
            this.stateObj.state === BINARY_STATE_OFF &&
            this.stateObj.attributes.skipped_version
              ? html`
                  <ha-button
                    appearance="plain"
                    @click=${this._handleClearSkipped}
                  >
                    ${this._modeLocalize(
                      "ui.dialogs.more_info_control.update.clear_skipped"
                    )}
                  </ha-button>
                `
              : html`
                  <ha-button
                    appearance="plain"
                    variant="neutral"
                    @click=${this._handleSkip}
                    .disabled=${
                      latestVersionIsSkipped(this.stateObj) ||
                      this.stateObj.state === BINARY_STATE_OFF ||
                      updateIsInstalling(this.stateObj)
                    }
                  >
                    ${this._modeLocalize("ui.dialogs.more_info_control.update.skip")}
                  </ha-button>
                `
          }
          ${
            offerWait && !waitReplacesUpdate
              ? html`<ha-button appearance="plain" @click=${this._handleWait}
                  >${waitLabel}</ha-button
                >`
              : nothing
          }
          ${
            waitEntry && waitEntry.state !== "failed"
              ? html`<ha-button size="l" disabled>
                  ${this._localize("ui.update_waiting.queued")}
                </ha-button>`
              : waitReplacesUpdate
                ? html`<ha-button size="l" @click=${this._handleWait}>
                    ${waitLabel}
                  </ha-button>`
                : supportsFeature(this.stateObj, UpdateEntityFeature.INSTALL)
                  ? html`
                      <ha-button
                        size="l"
                        @click=${this._handleInstall}
                        .loading=${updateIsInstalling(this.stateObj)}
                        .disabled=${
                          updateButtonIsDisabled(this.stateObj) ||
                          !!backupInProgressMessage
                        }
                      >
                        ${this._modeLocalize(
                          "ui.dialogs.more_info_control.update.update"
                        )}
                      </ha-button>
                    `
                  : nothing
          }
        </div>
      </div>
    `;
  }

  private _canWaitText(): string {
    const blocker = this._waiting?.blocker;
    if (blocker?.kind === "update") {
      return this._localize("ui.update_waiting.can_wait.update", {
        name: blocker.name ?? "",
      });
    }
    const backupState = blocker?.state;
    return this._localize(
      backupState === "create_backup" ||
        backupState === "receive_backup" ||
        backupState === "restore_backup"
        ? `ui.update_waiting.can_wait.${backupState}`
        : "ui.update_waiting.can_wait.backup"
    );
  }

  private _renderWaitEntry(entry: WaitingEntry) {
    const info = this._waiting!;
    const position = info.entries.indexOf(entry) + 1;
    const line = waitingLine(entry, info, position);
    const blocker = info.blocker;
    const title =
      entry.state === "failed"
        ? this._localize("ui.update_waiting.queued_title_failed")
        : entry.state === "starting"
          ? this._localize("ui.update_waiting.queued_title_starting")
          : blocker?.kind === "backup"
            ? this._localize("ui.update_waiting.queued_title_backup")
            : blocker?.kind === "update"
              ? this._localize("ui.update_waiting.queued_title_update", {
                  name: blocker.name ?? "",
                })
              : this._localize("ui.update_waiting.queued_title_soon");
    return html`<ha-alert
      .alertType=${entry.state === "failed" ? "error" : "warning"}
      .title=${title}
    >
      ${this._localize(`ui.update_waiting.line.${line.key}` as any, line.values)}
      ${
        entry.state === "waiting"
          ? this._localize("ui.update_waiting.close_page")
          : nothing
      }
      ${
        entry.error
          ? html`<div class="wait-error">${entry.error}</div>`
          : nothing
      }
      ${
        entry.state === "starting"
          ? nothing
          : html`<ha-button
              slot="action"
              appearance="plain"
              size="small"
              @click=${this._handleDontWait}
            >
              ${this._localize("ui.update_waiting.dont_wait")}
            </ha-button>`
      }
    </ha-alert>`;
  }

  private async _handleWait(): Promise<void> {
    this._waitError = undefined;
    try {
      await addToWaitingList(
        this._connection.connection,
        this.stateObj!.entity_id,
        this._backupElement?.createBackup ?? false
      );
    } catch (err: any) {
      this._waitError = this._localize("ui.update_waiting.add_failed", {
        error: err?.message ?? String(err),
      });
    }
  }

  private async _handleDontWait(): Promise<void> {
    this._waitError = undefined;
    try {
      await removeFromWaitingList(
        this._connection.connection,
        this.stateObj!.entity_id
      );
    } catch (err: any) {
      this._waitError = err?.message ?? String(err);
    }
  }

  private _renderNotes(releaseUrl: string | undefined) {
    const stateObj = this.stateObj!;
    let notes: unknown = nothing;
    if (
      supportsFeature(stateObj, UpdateEntityFeature.RELEASE_NOTES) &&
      !this._error
    ) {
      if (this._releaseNotes === undefined) {
        notes = this._markdownLoading ? this._renderLoader() : nothing;
      } else {
        const { messages, release_notes: releaseNotes } = this._releaseNotes;
        if (messages.length || releaseNotes) {
          notes = html`
            ${messages.map(
              (message) => html`
                <ha-alert
                  class="release-notes-message"
                  alert-type=${message.severity}
                >
                  <ha-markdown
                    class=${classMap({
                      rtl: estimateDirection(message.message) === "rtl",
                    })}
                    .content=${message.message}
                  ></ha-markdown>
                </ha-alert>
              `
            )}
            ${releaseNotes ? this._renderNotesMarkdown(releaseNotes) : nothing}
          `;
        }
      }
    } else if (stateObj.attributes.release_summary) {
      notes = this._renderNotesMarkdown(stateObj.attributes.release_summary);
    }
    if (notes === nothing && !releaseUrl) {
      return nothing;
    }
    return html`
      <div class="notes-card">
        <div class="notes-title">
          ${this._modeLocalize("ui.dialogs.more_info_control.update.whats_new")}
        </div>
        ${notes}
        ${
          releaseUrl
            ? html`<a
                class="notes-link"
                href=${releaseUrl}
                target="_blank"
                rel="noreferrer"
              >
                ${this._modeLocalize(
                  "ui.dialogs.more_info_control.update.release_announcement"
                )}
              </a>`
            : nothing
        }
      </div>
    `;
  }

  private _renderNotesMarkdown(content: string) {
    return html`
      <ha-markdown
        @content-resize=${this._markdownLoaded}
        .content=${content}
        class=${this._markdownLoading ? "hidden" : ""}
      ></ha-markdown>
      ${this._markdownLoading ? this._renderLoader() : nothing}
    `;
  }

  private _renderLoader() {
    return html`
      <div class="flex center loader">
        <ha-spinner></ha-spinner>
      </div>
    `;
  }

  protected firstUpdated(): void {
    if (supportsFeature(this.stateObj!, UpdateEntityFeature.RELEASE_NOTES)) {
      this._fetchReleaseNotes();
    }
  }

  private async _markdownLoaded() {
    if (this._markdownLoading) {
      this._markdownLoading = false;
    }
  }

  private async _fetchReleaseNotes() {
    try {
      this._releaseNotes = await updateReleaseNotes(
        this._api,
        this.stateObj!.entity_id,
        this._i18n.language
      );
    } catch (err: any) {
      this._error = err.message;
    }
  }

  private _trackerDeps(): UpdateTrackerDeps {
    return {
      connection: this._connection.connection,
      localize: this._localize,
      callService: this._api.callService.bind(this._api),
      instanceVersion: this._config.version,
      backupAvailable:
        isComponentLoaded(this._config, "backup") &&
        isComponentLoaded(this._config, "hassio"),
    };
  }

  private async _handleInstall(): Promise<void> {
    const installData: Record<string, any> = {
      entity_id: this.stateObj!.entity_id,
    };

    if (this._backupElement?.createBackup ?? false) {
      installData.backup = true;
    }

    if (
      supportsFeature(this.stateObj!, UpdateEntityFeature.SPECIFIC_VERSION) &&
      this.stateObj!.attributes.latest_version
    ) {
      installData.version = this.stateObj!.attributes.latest_version;
    }

    this._installError = undefined;

    const entityId = this.stateObj!.entity_id;
    // The generation ties the answer below to this run, so a late answer
    // from an earlier install of the same update cannot change a newer one.
    const generation = updateInstallTracker.begin(
      this._trackerDeps(),
      this.stateObj!,
      installData
    );

    try {
      await this._api.callService(
        "update",
        "install",
        installData,
        undefined,
        false
      );
      updateInstallTracker.finishCall(
        entityId,
        undefined,
        undefined,
        generation
      );
    } catch (err: any) {
      const message = await this._localizeInstallError(err);
      updateInstallTracker.finishCall(entityId, err, message, generation);
      if (updateInstallTracker.isQueued(entityId)) {
        // The Supervisor was not ready: the install is queued and tried again
        // on its own, and the progress card shows when.
        return;
      }

      if (this._isShown()) {
        this._installError = message;

        return;
      }

      // The dialog was closed, or is closing, while the update was installing.
      const toastHost = document.querySelector("home-assistant");

      if (toastHost instanceof HTMLElement) {
        const filter = this._appSlug();

        showToast(toastHost, {
          message: this._modeLocalize(
            "ui.dialogs.more_info_control.update.install_failed",
            { error: message }
          ),
          duration: 10000,
          action: this._canShowSupervisorLogs()
            ? {
                text: this._modeLocalize(
                  "ui.dialogs.more_info_control.update.supervisor_logs"
                ),
                action: () => this._showSupervisorLogs(toastHost, filter),
              }
            : undefined,
        });
      }
    }
  }

  // Supervisor errors only say "Check Supervisor logs for details".
  private _canShowSupervisorLogs(): boolean {
    return (
      this._entityEntry?.platform === "hassio" && Boolean(this._user?.is_admin)
    );
  }

  // Supervisor names the app by its slug in log lines; other hassio devices aren't apps.
  private _appSlug(): string | undefined {
    const deviceId = this._entityEntry?.device_id;

    if (!deviceId) {
      return undefined;
    }

    const id = this._devices[deviceId]?.identifiers.find(
      ([domain]) => domain === "hassio"
    )?.[1];

    if (!id || NON_APP_HASSIO_DEVICES.has(id) || id.startsWith("mount_")) {
      return undefined;
    }

    return id;
  }

  private _handleShowSupervisorLogs(): void {
    this._showSupervisorLogs(this, this._appSlug());
  }

  // The toast outlives this element, so it opens the dialog from its own host.
  private _showSupervisorLogs(host: HTMLElement, filter?: string): void {
    showLogsDialog(host, {
      provider: "supervisor",
      title: this._modeLocalize(
        "ui.dialogs.more_info_control.update.supervisor_logs"
      ),
      filter,
    });
  }

  private _isShown(): boolean {
    if (!this.isConnected) {
      return false;
    }

    // The dialog keeps its content mounted while its close animation runs.
    let element = closestWithProperty(this, "open", false);

    while (element) {
      if (DIALOG_ELEMENTS.has(element.localName)) {
        return element.hasAttribute("open");
      }

      element = closestWithProperty(element, "open", false);
    }

    return true;
  }

  private async _localizeInstallError(err: any): Promise<string> {
    if (err?.translation_domain && err?.translation_key) {
      const localize = await this._i18n.loadBackendTranslation(
        "exceptions",
        err.translation_domain
      );

      const localizedMessage = localize(
        `component.${err.translation_domain}.exceptions.${err.translation_key}.message`,
        err.translation_placeholders
      );

      if (localizedMessage) {
        return localizedMessage;
      }
    }

    return err?.message ?? String(err);
  }

  private _handleSkip(): void {
    if (this.stateObj!.attributes.auto_update) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.dialogs.more_info_control.update.auto_update_enabled_title"
        ),
        text: this._modeLocalize(
          "ui.dialogs.more_info_control.update.auto_update_enabled_text"
        ),
      });
      return;
    }
    this._api.callService("update", "skip", {
      entity_id: this.stateObj!.entity_id,
    });
  }

  private _handleClearSkipped(): void {
    this._api.callService("update", "clear_skipped", {
      entity_id: this.stateObj!.entity_id,
    });
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
      justify-content: space-between;
    }
    hr {
      border-color: var(--divider-color);
      border-bottom: none;
      margin: var(--ha-space-4) 0;
    }
    ha-expansion-panel {
      margin: var(--ha-space-4) 0;
    }

    .summary {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--ha-space-1);
      text-align: center;
      margin-bottom: var(--ha-space-4);
    }

    .release-notes-message {
      display: block;
      margin-bottom: var(--ha-space-4);
    }

    ha-update-progress {
      margin-bottom: var(--ha-space-4);
    }

    .latest {
      font-size: clamp(28px, 7vw, 48px);
      line-height: 56px;
      font-weight: var(--ha-font-weight-medium);
      color: var(--primary-color);
      direction: ltr;
      overflow-wrap: anywhere;
    }

    .installed,
    .title {
      color: var(--secondary-text-color);
      direction: ltr;
    }

    .notes-card {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
      padding: var(--ha-space-4);
      border-radius: var(--ha-border-radius-2xl, 24px);
      background: var(--secondary-background-color);
    }

    .notes-title {
      font-weight: var(--ha-font-weight-semi-bold);
    }

    .notes-link {
      font-size: var(--ha-font-size-s);
    }

    .wait-error {
      font-family: var(--ha-font-family-code, monospace);
      font-size: 12px;
      overflow-wrap: anywhere;
      margin-top: var(--ha-space-1);
    }
    .footer {
      border-top: 1px solid var(--divider-color);
      background: var(
        --ha-dialog-surface-background,
        var(--mdc-theme-surface, #fff)
      );
      position: sticky;
      bottom: 0;
      margin: 0 calc(var(--ha-space-6) * -1) 0 calc(var(--ha-space-6) * -1);
      margin-bottom: calc(
        -1 * max(var(--safe-area-inset-bottom), var(--ha-space-6))
      );
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      align-items: center;
      overflow: hidden;
      z-index: 10;
    }

    .footer ha-alert {
      display: block;
      width: 100%;
      box-sizing: border-box;
      padding: var(--ha-space-2) var(--ha-space-4) 0;
    }

    .actions {
      width: 100%;
      display: flex;
      flex-direction: row;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      padding: var(--ha-space-4);
      z-index: 1;
      gap: var(--ha-space-2);
    }

    a {
      color: var(--primary-color);
    }
    .flex.center {
      display: flex;
      justify-content: center;
      align-items: center;
    }
    ha-markdown {
      direction: ltr;
      padding-bottom: var(--ha-space-4);
      box-sizing: border-box;
    }
    .release-notes-message ha-markdown {
      padding-bottom: 0;
    }
    ha-markdown.rtl {
      direction: rtl;
    }
    ha-markdown.hidden {
      display: none;
    }
    .loader {
      height: 80px;
      box-sizing: border-box;
      padding-bottom: var(--ha-space-4);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "more-info-update": MoreInfoUpdate;
  }
}
