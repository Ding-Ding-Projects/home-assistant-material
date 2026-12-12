import { mdiVideo } from "@mdi/js";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { isComponentLoaded } from "../../../../../common/config/is_component_loaded";
import "../../../../../components/ha-alert";
import "../../../../../components/ha-svg-icon";
import "../../../../../components/item/ha-list-item-switch";
import type { HaListItemSwitch } from "../../../../../components/item/ha-list-item-switch";
import "../../../../../components/list/ha-list-base";
import type { BackupCameraRecordingsInfo } from "../../../../../data/backup_camera_recordings";
import {
  fetchBackupCameraRecordings,
  recordingFolderLabels,
  setBackupCameraRecordings,
} from "../../../../../data/backup_camera_recordings";
import type { HomeAssistant } from "../../../../../types";
import { showToast } from "../../../../../util/toast";

/**
 * The switch that chooses whether camera recordings are saved in backups. It
 * saves at once and covers every backup, made by hand or on the schedule.
 */
@customElement("ha-backup-config-recordings")
class HaBackupConfigRecordings extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _info?: BackupCameraRecordingsInfo;

  @state() private _saving = false;

  @state() private _error?: string;

  protected firstUpdated(): void {
    this._load();
  }

  private async _load() {
    try {
      this._info = await fetchBackupCameraRecordings(this.hass);
      this._error = undefined;
    } catch (err: any) {
      this._error = err?.message ?? String(err);
    }
  }

  protected render() {
    if (!isComponentLoaded(this.hass.config, "camera_recording")) {
      return nothing;
    }
    const t = (key: string, values?: Record<string, string | number>) =>
      this.hass.localize(
        `ui.panel.config.backup.data.camera_recordings.${key}` as any,
        values
      );
    const folders = this._info ? recordingFolderLabels(this._info) : [];
    return html`
      <ha-list-base>
        <ha-list-item-switch
          wrap-headline
          wrap-supporting-text
          id="camera_recordings"
          .checked=${this._info?.include_camera_recordings ?? true}
          .disabled=${!this._info || this._saving}
          @change=${this._changed}
        >
          <ha-svg-icon slot="start" .path=${mdiVideo}></ha-svg-icon>
          <span slot="headline">${t("title")}</span>
          <span slot="supporting-text">
            ${
              this._info?.include_camera_recordings === false
                ? t("off_description")
                : t("on_description")
            }
            ${
              folders.length
                ? html`<span class="folders"
                    >${t("folders", { folders: folders.join(", ") })}</span
                  >`
                : nothing
            }
          </span>
        </ha-list-item-switch>
      </ha-list-base>
      ${
        this._error
          ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
          : nothing
      }
    `;
  }

  private async _changed(ev: Event) {
    const include = (ev.currentTarget as HaListItemSwitch).checked;
    this._saving = true;
    try {
      this._info = await setBackupCameraRecordings(this.hass, include);
      this._error = undefined;
      // The video recordings switch locks or unlocks with this setting.
      window.dispatchEvent(new Event("backup-camera-recordings-changed"));
      showToast(this, {
        message: this.hass.localize(
          `ui.panel.config.backup.data.camera_recordings.${include ? "saved_on" : "saved_off"}` as any
        ),
      });
    } catch (err: any) {
      this._error = err?.message ?? String(err);
      await this._load();
    } finally {
      this._saving = false;
    }
  }

  static styles = css`
    .folders {
      display: block;
      margin-top: 4px;
      font-family: var(--ha-font-family-code, monospace);
      font-size: var(--ha-font-size-s, 12px);
      overflow-wrap: anywhere;
    }
    ha-alert {
      display: block;
      margin-top: 8px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-backup-config-recordings": HaBackupConfigRecordings;
  }
}
