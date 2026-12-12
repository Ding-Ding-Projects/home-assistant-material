import { mdiFolderUpload } from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { isComponentLoaded } from "../../../../common/config/is_component_loaded";
import {
  fireEvent,
  type HASSDomEvent,
} from "../../../../common/dom/fire_event";
import "../../../../components/ha-alert";
import "../../../../components/ha-button";
import "../../../../components/ha-dialog";
import "../../../../components/ha-dialog-footer";
import "../../../../components/ha-file-upload";
import {
  CORE_LOCAL_AGENT,
  HASSIO_LOCAL_AGENT,
  INITIAL_UPLOAD_FORM_DATA,
  isSupportedBackupFile,
  SUPPORTED_UPLOAD_FORMAT,
  uploadBackup,
  type BackupUploadFileFormData,
} from "../../../../data/backup";
import type { HassDialog } from "../../../../dialogs/make-dialog-manager";
import { showConfirmationDialog } from "../../../../dialogs/generic/show-dialog-box";
import type { QueueBlocker } from "../../../../data/action_queue";
import { isBusyRefusal } from "../../../../data/action_queue";
import { subscribeBackupEvents } from "../../../../data/backup_manager";
import { blockerText } from "../../../../common/action-queue/queue-text";
import { modeText } from "../../../../common/language-mode/language-mode";
import { DirtyStateProviderMixin } from "../../../../mixins/dirty-state-provider-mixin";
import { haStyle, haStyleDialog } from "../../../../resources/styles";
import type { HomeAssistant } from "../../../../types";
import { showAlertDialog } from "../../../lovelace/custom-card-helpers";
import type { UploadBackupDialogParams } from "./show-dialog-upload-backup";

@customElement("ha-dialog-upload-backup")
export class DialogUploadBackup
  extends DirtyStateProviderMixin<BackupUploadFileFormData>()(LitElement)
  implements HassDialog<UploadBackupDialogParams>
{
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _params?: UploadBackupDialogParams;

  @state() private _uploading = false;

  @state() private _error?: string;

  @state() private _formData?: BackupUploadFileFormData;

  @state() private _open = false;

  /** What the backup manager is busy with, or undefined when it is idle. */
  @state() private _busyWith?: string;

  /** The upload waits on this page for the backup manager to be free. */
  @state() private _waiting = false;

  private _managerUnsub?: Promise<UnsubscribeFunc>;

  private _q = (key: string, values?: Record<string, unknown>) =>
    modeText(
      this.hass.localize as any,
      `ui.panel.config.action_queue.${key}`,
      values as any
    );

  public async showDialog(params: UploadBackupDialogParams): Promise<void> {
    this._params = params;
    this._formData = INITIAL_UPLOAD_FORM_DATA;
    this._open = true;
    this._initDirtyTracking({ type: "shallow" }, INITIAL_UPLOAD_FORM_DATA);
    this._updateDirtyState(this._formData);
    this._waiting = false;
    this._busyWith = undefined;
    this._watchManager();
  }

  private _watchManager() {
    this._stopWatchingManager();
    this._managerUnsub = subscribeBackupEvents(this.hass, (event) => {
      if ("agent_id" in event) {
        return;
      }
      this._busyWith =
        event.manager_state === "idle" ? undefined : event.manager_state;
      if (this._waiting && !this._busyWith) {
        // What it waited for ended: the upload starts by itself.
        this._waiting = false;
        this._upload();
      }
    });
    this._managerUnsub.catch(() => undefined);
  }

  private _stopWatchingManager() {
    if (this._managerUnsub) {
      this._managerUnsub.then((unsub) => unsub()).catch(() => undefined);
      this._managerUnsub = undefined;
    }
  }

  private get _blocker(): QueueBlocker {
    return this._busyWith === "restore_backup"
      ? { kind: "backup", state: "restore_backup" }
      : { kind: "backup", state: this._busyWith };
  }

  private _dialogClosed() {
    this._stopWatchingManager();
    this._waiting = false;
    if (this._params!.cancel) {
      this._params!.cancel();
    }
    this._formData = undefined;
    this._params = undefined;
    this._open = false;
    fireEvent(this, "dialog-closed", { dialog: this.localName });
  }

  public closeDialog() {
    this._open = false;
    return true;
  }

  protected render() {
    if (!this._params || !this._formData) {
      return nothing;
    }

    return html`
      <ha-dialog
        .open=${this._open}
        header-title=${this.hass.localize(
          "ui.panel.config.backup.dialogs.upload.title"
        )}
        .preventScrimClose=${
          this.isDirtyState || this._uploading || this._waiting
        }
        @closed=${this._dialogClosed}
      >
        ${
          this._error
            ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
            : nothing
        }
        ${
          this._waiting
            ? html`<ha-alert alert-type="info">
                ${this._q("wait.keep_open", {
                  what: blockerText(this._q, this._blocker),
                })}
                <ha-button
                  slot="action"
                  appearance="plain"
                  size="s"
                  @click=${this._stopWaiting}
                >
                  ${this._q("wait.stop")}
                </ha-button>
              </ha-alert>`
            : nothing
        }
        <ha-file-upload
          .uploading=${this._uploading || this._waiting}
          .icon=${mdiFolderUpload}
          .accept=${SUPPORTED_UPLOAD_FORMAT}
          .label=${this.hass.localize(
            "ui.panel.config.backup.dialogs.upload.input_label"
          )}
          .supports=${this.hass.localize(
            "ui.panel.config.backup.dialogs.upload.supports_tar"
          )}
          @file-picked=${this._filePicked}
          @files-cleared=${this._filesCleared}
        ></ha-file-upload>
        <ha-dialog-footer slot="footer">
          <ha-button
            slot="secondaryAction"
            appearance="plain"
            @click=${this.closeDialog}
            .disabled=${this._uploading || this._waiting}
          >
            ${this.hass.localize("ui.common.cancel")}
          </ha-button>
          <ha-button
            slot="primaryAction"
            @click=${this._upload}
            .disabled=${!this.isDirtyState || this._uploading || this._waiting}
          >
            ${this.hass.localize(
              "ui.panel.config.backup.dialogs.upload.action"
            )}
          </ha-button>
        </ha-dialog-footer>
      </ha-dialog>
    `;
  }

  private _filePicked(ev: HASSDomEvent<{ files: File[] }>) {
    this._error = undefined;
    const file = ev.detail.files[0];

    this._formData = {
      ...this._formData!,
      file,
    };
    this._updateDirtyState(this._formData);
  }

  private _filesCleared() {
    this._error = undefined;
    this._formData = INITIAL_UPLOAD_FORM_DATA;
    this._updateDirtyState(this._formData);
  }

  private async _upload() {
    const { file } = this._formData!;
    if (!file || !isSupportedBackupFile(file)) {
      showAlertDialog(this, {
        title: this.hass.localize(
          "ui.panel.config.backup.dialogs.upload.unsupported.title"
        ),
        text: this.hass.localize(
          "ui.panel.config.backup.dialogs.upload.unsupported.text"
        ),
        confirmText: this.hass.localize("ui.common.ok"),
      });
      return;
    }

    const agentIds = isComponentLoaded(this.hass.config, "hassio")
      ? [HASSIO_LOCAL_AGENT]
      : [CORE_LOCAL_AGENT];

    if (this._busyWith) {
      await this._offerToWait();
      return;
    }

    this._uploading = true;
    try {
      await uploadBackup(this.hass, file, agentIds);
      this._params!.submit?.();
      this._markDirtyStateClean();
      this.closeDialog();
    } catch (err: any) {
      if (isBusyRefusal(err)) {
        this._uploading = false;
        await this._offerToWait();
        return;
      }
      this._error = err.message;
    } finally {
      this._uploading = false;
    }
  }

  /**
   * The file is on this device, so the upload cannot go to the server queue.
   * It waits on this page instead and starts by itself when the backup
   * manager is free.
   */
  private async _offerToWait() {
    const yes = await showConfirmationDialog(this, {
      title: this._q("wait.upload_title"),
      text: this._q("wait.upload_text", {
        what: blockerText(this._q, this._blocker),
      }),
      confirmText: this._q("wait.upload_confirm"),
      dismissText: this._q("offer.not_now"),
    });
    if (!yes) {
      return;
    }
    this._error = undefined;
    this._waiting = true;
    if (!this._busyWith) {
      this._waiting = false;
      this._upload();
    }
  }

  private _stopWaiting() {
    this._waiting = false;
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      haStyleDialog,
      css`
        ha-alert {
          display: block;
          margin-bottom: var(--ha-space-4);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-dialog-upload-backup": DialogUploadBackup;
  }
}
