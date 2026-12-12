import {
  mdiCheckCircle,
  mdiCloseCircle,
  mdiStethoscope,
  mdiTrayFull,
} from "@mdi/js";
import type { CSSResultGroup } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { fireEvent } from "../../../../../common/dom/fire_event";
import { computeDeviceNameDisplay } from "../../../../../common/entity/compute_device_name";
import "../../../../../components/ha-button";
import "../../../../../components/ha-dialog";
import "../../../../../components/ha-dialog-footer";
import "../../../../../components/ha-spinner";
import type { DeviceRegistryEntry } from "../../../../../data/device/device_registry";
import type { ZWaveJSNetwork } from "../../../../../data/zwave_js";
import {
  fetchZwaveNetworkStatus,
  rebuildZwaveNodeRoutes,
} from "../../../../../data/zwave_js";
import { haStyleDialog } from "../../../../../resources/styles";
import type { HomeAssistant } from "../../../../../types";
import type { ZWaveJSRebuildNodeRoutesDialogParams } from "./show-dialog-zwave_js-rebuild-node-routes";
import "../../../../../components/ha-queued-actions";
import {
  isActionQueueLoaded,
  queueAction,
} from "../../../../../data/action_queue";
import { modeText } from "../../../../../common/language-mode/language-mode";

@customElement("dialog-zwave_js-rebuild-node-routes")
class DialogZWaveJSRebuildNodeRoutes extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private device?: DeviceRegistryEntry;

  @state() private _status?: string;

  @state() private _error?: string;

  @state() private _open = false;

  @state() private _queueing = false;

  private _q = (key: string, values?: Record<string, unknown>) =>
    modeText(
      this.hass.localize as any,
      `ui.panel.config.action_queue.${key}`,
      values as any
    );

  private get _canQueue(): boolean {
    return isActionQueueLoaded(this.hass);
  }

  public showDialog(params: ZWaveJSRebuildNodeRoutesDialogParams): void {
    this.device = params.device;
    this._open = true;
    this._fetchData();
  }

  public closeDialog(): void {
    this._open = false;
  }

  private _dialogClosed(): void {
    this._status = undefined;
    this.device = undefined;
    this._error = undefined;

    fireEvent(this, "dialog-closed", { dialog: this.localName });
  }

  protected render() {
    if (!this.device) {
      return nothing;
    }

    return html`
      <ha-dialog
        .open=${this._open}
        header-title=${this.hass.localize(
          "ui.panel.config.zwave_js.rebuild_node_routes.title"
        )}
        @closed=${this._dialogClosed}
      >
        ${
          !this._status
            ? html`
                <div class="flex-container">
                  <ha-svg-icon
                    .path=${mdiStethoscope}
                    class="introduction"
                  ></ha-svg-icon>
                  <div class="status">
                    <p>
                      ${this.hass.localize(
                        "ui.panel.config.zwave_js.rebuild_node_routes.introduction",
                        {
                          device: html`<em>
                            ${computeDeviceNameDisplay(this.device, this.hass!.localize)}
                          </em>`,
                        }
                      )}
                    </p>
                  </div>
                </div>
                <p>
                  <em>
                    ${this.hass.localize(
                      "ui.panel.config.zwave_js.rebuild_node_routes.traffic_warning"
                    )}
                  </em>
                </p>
              `
            : ``
        }
        ${
          this._status === "started"
            ? html`
                <div class="flex-container">
                  <ha-spinner></ha-spinner>
                  <div class="status">
                    <p>
                      ${this.hass.localize(
                        "ui.panel.config.zwave_js.rebuild_node_routes.in_progress",
                        {
                          device: html`<em>
                            ${computeDeviceNameDisplay(this.device, this.hass!.localize)}
                          </em>`,
                        }
                      )}
                    </p>
                  </div>
                </div>
              `
            : ``
        }
        ${
          this._status === "failed"
            ? html`
                <div class="flex-container">
                  <ha-svg-icon
                    .path=${mdiCloseCircle}
                    class="failed"
                  ></ha-svg-icon>
                  <div class="status">
                    <p>
                      ${this.hass.localize(
                        "ui.panel.config.zwave_js.rebuild_node_routes.rebuilding_routes_failed",
                        {
                          device: html`<em
                            >${computeDeviceNameDisplay(this.device, this.hass!.localize)}</em
                          >`,
                        }
                      )}
                    </p>
                    <p>
                      ${
                        this._error
                          ? html` <em>${this._error}</em> `
                          : `
                  ${this.hass.localize(
                    "ui.panel.config.zwave_js.rebuild_node_routes.rebuilding_routes_failed_check_logs"
                  )}
                  `
                      }
                    </p>
                  </div>
                </div>
              `
            : ``
        }
        ${
          this._status === "finished"
            ? html`
                <div class="flex-container">
                  <ha-svg-icon
                    .path=${mdiCheckCircle}
                    class="success"
                  ></ha-svg-icon>
                  <div class="status">
                    <p>
                      ${this.hass.localize(
                        "ui.panel.config.zwave_js.rebuild_node_routes.rebuilding_routes_complete",
                        {
                          device: html`<em>
                            ${computeDeviceNameDisplay(this.device, this.hass!.localize)}
                          </em>`,
                        }
                      )}
                    </p>
                  </div>
                </div>
              `
            : ``
        }
        ${
          this._status === "rebuilding-routes" && this._canQueue
            ? html`
                <div class="flex-container">
                  <ha-svg-icon .path=${mdiTrayFull}></ha-svg-icon>
                  <div class="status">
                    <p>${this._q("zwave.busy_note")}</p>
                  </div>
                </div>
              `
            : ``
        }
        ${
          this._status === "queued"
            ? html`
                <div class="flex-container">
                  <ha-svg-icon
                    .path=${mdiTrayFull}
                    class="success"
                  ></ha-svg-icon>
                  <div class="status">
                    <p>${this._q("zwave.queued")}</p>
                  </div>
                </div>
                <ha-queued-actions
                  .hass=${this.hass}
                  .kinds=${["zwave_rebuild_node_routes"]}
                  .params=${{ device_id: this.device.id }}
                ></ha-queued-actions>
              `
            : ``
        }
        ${
          this._status === "rebuilding-routes" && !this._canQueue
            ? html`
                <div class="flex-container">
                  <ha-svg-icon
                    .path=${mdiCloseCircle}
                    class="failed"
                  ></ha-svg-icon>
                  <div class="status">
                    <p>
                      ${this.hass.localize(
                        "ui.panel.config.zwave_js.rebuild_node_routes.routes_rebuild_in_progress"
                      )}
                    </p>
                  </div>
                </div>
              `
            : ``
        }
        <ha-dialog-footer slot="footer">
          ${
            !this._status
              ? html`
                  <ha-button
                    slot="primaryAction"
                    @click=${this._startRebuildingRoutes}
                  >
                    ${this.hass.localize(
                      "ui.panel.config.zwave_js.rebuild_node_routes.start_rebuilding_routes"
                    )}
                  </ha-button>
                `
              : this._status === "rebuilding-routes" && this._canQueue
                ? html`
                    <ha-button
                      slot="secondaryAction"
                      appearance="plain"
                      @click=${this.closeDialog}
                    >
                      ${this.hass.localize("ui.common.close")}
                    </ha-button>
                    <ha-button
                      slot="primaryAction"
                      .loading=${this._queueing}
                      @click=${this._queueRebuild}
                    >
                      ${this._q("zwave.queue_button")}
                    </ha-button>
                  `
                : html`
                    <ha-button slot="primaryAction" @click=${this.closeDialog}>
                      ${this.hass.localize("ui.common.close")}
                    </ha-button>
                  `
          }
        </ha-dialog-footer>
      </ha-dialog>
    `;
  }

  private async _fetchData(): Promise<void> {
    if (!this.hass) {
      return;
    }
    const network: ZWaveJSNetwork = await fetchZwaveNetworkStatus(
      this.hass!.connection,
      {
        device_id: this.device!.id,
      }
    );
    if (network.controller.is_rebuilding_routes) {
      this._status = "rebuilding-routes";
    }
  }

  private async _startRebuildingRoutes(): Promise<void> {
    if (!this.hass) {
      return;
    }
    this._status = "started";
    try {
      this._status = (await rebuildZwaveNodeRoutes(this.hass, this.device!.id))
        ? "finished"
        : "failed";
    } catch (err: any) {
      this._error = err.message;
      this._status = "failed";
    }
  }

  private async _queueRebuild(): Promise<void> {
    if (!this.device || this._queueing) {
      return;
    }
    this._queueing = true;
    try {
      await queueAction(this.hass, {
        kind: "zwave_rebuild_node_routes",
        title: this._q("kind.zwave_rebuild_node_routes", {
          device: computeDeviceNameDisplay(this.device, this.hass.localize),
        }),
        params: { device_id: this.device.id },
      });
      this._status = "queued";
    } catch (err: any) {
      this._error = this._q("action_failed", {
        error: err?.message ?? String(err),
      });
      this._status = "failed";
    } finally {
      this._queueing = false;
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyleDialog,
      css`
        .success {
          color: var(--success-color);
        }

        .failed {
          color: var(--error-color);
        }

        .flex-container {
          display: flex;
          align-items: center;
        }

        ha-svg-icon {
          width: 68px;
          height: 48px;
        }

        ha-svg-icon.introduction {
          color: var(--primary-color);
        }

        .flex-container ha-svg-icon,
        .flex-container ha-spinner {
          margin-right: 20px;
          margin-inline-end: 20px;
          margin-inline-start: initial;
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "dialog-zwave_js-rebuild-node-routes": DialogZWaveJSRebuildNodeRoutes;
  }
}
