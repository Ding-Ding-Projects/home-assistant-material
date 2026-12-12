import {
  mdiAlertCircleOutline,
  mdiCheckCircleOutline,
  mdiRestart,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { fireEvent } from "../../common/dom/fire_event";
import "../../components/ha-adaptive-dialog";
import "../../components/ha-alert";
import "../../components/ha-button";
import "../../components/ha-dialog-footer";
import "../../components/ha-expansion-panel";
import "../../components/ha-spinner";
import "../../components/ha-svg-icon";
import "../../components/progress/ha-progress-bar";
import { formatQueueTime } from "../../components/update-progress/update-install-tracker";
import type { SupervisorRecoveryInfo } from "../../data/hassio/supervisor-recovery";
import {
  FORCE_RESTART_WAIT_MS,
  SUPERVISOR_CHECK_MS,
  fetchSupervisorRecoveryInfo,
  forceRestartSupervisor,
  formatRecoveryDuration,
  rebootHostWithoutSupervisor,
  supervisorErrorText,
} from "../../data/hassio/supervisor-recovery";
import { haStyle, haStyleDialog } from "../../resources/styles";
import type { HomeAssistant } from "../../types";
import { showConfirmationDialog } from "../generic/show-dialog-box";
import type { SupervisorUnreachableDialogParams } from "./show-dialog-supervisor-unreachable";

const CONSOLE_STEPS = ["login", "systemctl restart hassos-supervisor"];

type Forcing =
  | { kind: "restart"; askedAt: number; unit: string }
  | { kind: "reboot"; askedAt: number };

@customElement("dialog-supervisor-unreachable")
class DialogSupervisorUnreachable extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _params?: SupervisorUnreachableDialogParams;

  @state() private _open = false;

  @state() private _info?: SupervisorRecoveryInfo;

  @state() private _checking = false;

  @state() private _lastAsked?: number;

  @state() private _backAt?: number;

  @state() private _forcing?: Forcing;

  @state() private _busy = false;

  @state() private _actionError?: string;

  @state() private _now = Date.now();

  private _downSince = Date.now();

  private _timer?: number;

  private _tick?: number;

  public showDialog(params: SupervisorUnreachableDialogParams): void {
    this._params = params;
    this._info = params.info;
    this._downSince = params.failedAt ?? Date.now();
    this._lastAsked = this._downSince;
    this._backAt = undefined;
    this._forcing = undefined;
    this._actionError = undefined;
    this._now = Date.now();
    this._open = true;
    this._startTimers();
  }

  public closeDialog(): boolean {
    this._open = false;
    return true;
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTimers();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("_backAt") && this._backAt !== undefined) {
      this._stopTimers();
    }
  }

  private _startTimers() {
    this._stopTimers();
    this._timer = window.setInterval(() => this._check(), SUPERVISOR_CHECK_MS);
    this._tick = window.setInterval(() => {
      this._now = Date.now();
    }, 1000);
  }

  private _stopTimers() {
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
    if (this._tick !== undefined) {
      clearInterval(this._tick);
      this._tick = undefined;
    }
  }

  private _dialogClosed(): void {
    this._stopTimers();
    this._open = false;
    this._params = undefined;
    fireEvent(this, "dialog-closed", { dialog: this.localName });
  }

  private _t(key: string, values?: Record<string, string | number>) {
    return this.hass.localize(
      `ui.dialogs.supervisor_unreachable.${key}` as any,
      values
    );
  }

  private async _check() {
    if (this._checking || this._backAt !== undefined) {
      return;
    }
    this._checking = true;
    try {
      const info = await fetchSupervisorRecoveryInfo(this.hass);
      this._info = info;
      if (info.answers) {
        this._backAt = Date.now();
        this._forcing = undefined;
      }
    } catch (_err) {
      // Home Assistant itself is not answering, for instance while the machine
      // reboots. Keep asking.
    } finally {
      this._lastAsked = Date.now();
      this._checking = false;
    }
  }

  private async _forceRestart() {
    const confirmed = await showConfirmationDialog(this, {
      title: this._t("force_title"),
      text: this._t("force_text"),
      confirmText: this._t("force"),
      dismissText: this.hass.localize("ui.common.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    this._busy = true;
    this._actionError = undefined;
    try {
      const { unit } = await forceRestartSupervisor(this.hass);
      this._forcing = { kind: "restart", askedAt: Date.now(), unit };
    } catch (err) {
      this._actionError = this._t("force_failed", {
        error: supervisorErrorText(err) || String(err),
      });
    } finally {
      this._busy = false;
    }
  }

  private async _reboot() {
    const confirmed = await showConfirmationDialog(this, {
      title: this._t("reboot_title"),
      text: this._t("reboot_text"),
      confirmText: this._t("reboot"),
      dismissText: this.hass.localize("ui.common.cancel"),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    this._busy = true;
    this._actionError = undefined;
    try {
      await rebootHostWithoutSupervisor(this.hass);
      this._forcing = { kind: "reboot", askedAt: Date.now() };
    } catch (err) {
      // The connection may drop as the machine goes down; that is success.
      if (this.hass.connection.connected) {
        this._actionError = this._t("reboot_failed", {
          error: supervisorErrorText(err) || String(err),
        });
      } else {
        this._forcing = { kind: "reboot", askedAt: Date.now() };
      }
    } finally {
      this._busy = false;
    }
  }

  private async _runAgain() {
    const again = this._params?.again;
    this._open = false;
    await again?.();
  }

  private _close() {
    this._open = false;
  }

  private _renderStatus() {
    if (this._backAt !== undefined) {
      return html`<p class="stat ok" role="status">
        ${this._t("answered_at", { time: formatQueueTime(this._backAt) })}
      </p>`;
    }
    const forcing = this._forcing;
    if (forcing?.kind === "reboot") {
      return html`<p class="stat" role="status">
        ${this._t("reboot_asked_at", { time: formatQueueTime(forcing.askedAt) })}
      </p>`;
    }
    if (forcing?.kind === "restart") {
      const waited = this._now - forcing.askedAt;
      return html`<p
        class="stat ${waited >= FORCE_RESTART_WAIT_MS ? "bad" : ""}"
        role="status"
      >
        ${this._t("force_asked_at", {
          time: formatQueueTime(forcing.askedAt),
          waited: formatRecoveryDuration(waited),
        })}
      </p>`;
    }
    return html`<p class="stat" role="status">
      ${
        this._checking
          ? html`<ha-spinner size="small"></ha-spinner>${this._t("asking")}`
          : this._t("no_answer_since", {
              since: formatQueueTime(this._downSince),
              silent: formatRecoveryDuration(this._now - this._downSince),
              asked: formatQueueTime(this._lastAsked ?? this._downSince),
            })
      }
    </p>`;
  }

  private _renderSteps() {
    const info = this._info;
    const canForce = !!info?.force_restart;
    const canReboot = !!info?.reboot;
    const forcing = this._forcing;
    const stillDown =
      forcing?.kind === "restart" &&
      this._now - forcing.askedAt >= FORCE_RESTART_WAIT_MS;
    let n = 1;
    return html`
      <ol class="steps">
        <li>
          <span class="n">${n++}</span>
          <div class="grow">
            <span class="step">${this._t("step_wait")}</span>
            <span class="sub">${this._t("step_wait_text")}</span>
          </div>
        </li>
        ${
          canForce || canReboot
            ? html`
                ${
                  canForce
                    ? html`<li>
                        <span class="n">${n++}</span>
                        <div class="grow">
                          <span class="step">${this._t("step_force")}</span>
                          <span class="sub">${this._t("step_force_text")}</span>
                          <ha-button
                            appearance=${stillDown ? "plain" : "filled"}
                            variant="warning"
                            size="s"
                            .disabled=${this._busy || forcing?.kind === "reboot"}
                            @click=${this._forceRestart}
                          >
                            <ha-svg-icon
                              slot="start"
                              .path=${mdiRestart}
                            ></ha-svg-icon>
                            ${this._t("force")}
                          </ha-button>
                        </div>
                      </li>`
                    : nothing
                }
                ${
                  canReboot
                    ? html`<li>
                        <span class="n">${n++}</span>
                        <div class="grow">
                          <span class="step">${this._t("step_reboot")}</span>
                          <span class="sub"
                            >${this._t("step_reboot_text")}</span
                          >
                          <ha-button
                            appearance=${stillDown ? "filled" : "plain"}
                            variant="danger"
                            size="s"
                            .disabled=${this._busy || forcing?.kind === "reboot"}
                            @click=${this._reboot}
                          >
                            ${this._t("reboot")}
                          </ha-button>
                        </div>
                      </li>`
                    : nothing
                }
              `
            : html`<li>
                <span class="n">${n++}</span>
                <div class="grow">
                  <span class="step">${this._t("step_no_host")}</span>
                  <span class="sub">${this._t("step_no_host_text")}</span>
                </div>
              </li>`
        }
        <li>
          <span class="n">${n}</span>
          <div class="grow">
            <span class="step">${this._t("step_console")}</span>
            <span class="sub">${this._t("step_console_text")}</span>
            ${CONSOLE_STEPS.map((line) => html`<code class="cmd">${line}</code>`)}
          </div>
        </li>
      </ol>
    `;
  }

  protected render() {
    if (!this._params) {
      return nothing;
    }
    const back = this._backAt !== undefined;
    const forcing = this._forcing;
    const title = back
      ? this._t("title_back")
      : forcing?.kind === "reboot"
        ? this._t("title_rebooting")
        : forcing?.kind === "restart"
          ? this._now - forcing.askedAt >= FORCE_RESTART_WAIT_MS
            ? this._t("title_still")
            : this._t("title_restarting")
          : this._t("title");
    const lead = back
      ? this._t("lead_back", { action: this._params.actionLabel })
      : forcing?.kind === "reboot"
        ? this._t("lead_rebooting")
        : forcing?.kind === "restart"
          ? this._now - forcing.askedAt >= FORCE_RESTART_WAIT_MS
            ? this._t("lead_still")
            : this._t("lead_restarting")
          : this._t("lead", { action: this._params.actionLabel });

    return html`
      <ha-adaptive-dialog
        .open=${this._open}
        header-title=${title}
        prevent-scrim-close
        @closed=${this._dialogClosed}
      >
        <div class="content">
          <div class="hrow">
            <ha-svg-icon
              class=${back ? "ok" : "warn"}
              .path=${back ? mdiCheckCircleOutline : mdiAlertCircleOutline}
            ></ha-svg-icon>
            <p>${lead}</p>
          </div>
          ${
            forcing &&
            !back &&
            this._now - forcing.askedAt < FORCE_RESTART_WAIT_MS
              ? html`<ha-progress-bar indeterminate></ha-progress-bar>`
              : nothing
          }
          ${this._renderStatus()}
          ${
            this._actionError
              ? html`<ha-alert alert-type="error"
                  >${this._actionError}</ha-alert
                >`
              : nothing
          }
          ${back ? nothing : this._renderSteps()}
          ${
            back || !this._params.error
              ? nothing
              : html`<ha-expansion-panel outlined .header=${this._t("said")}>
                  <p class="reason">${this._params.error}</p>
                </ha-expansion-panel>`
          }
        </div>
        <ha-dialog-footer slot="footer">
          <ha-button
            slot="secondaryAction"
            appearance="plain"
            @click=${this._close}
          >
            ${this.hass.localize("ui.common.close")}
          </ha-button>
          ${
            back
              ? this._params.again
                ? html`<ha-button slot="primaryAction" @click=${this._runAgain}>
                    ${this._params.actionLabel}
                  </ha-button>`
                : nothing
              : html`<ha-button
                  slot="primaryAction"
                  appearance="filled"
                  .loading=${this._checking}
                  .disabled=${this._checking}
                  @click=${this._check}
                >
                  ${this._t("check_now")}
                </ha-button>`
          }
        </ha-dialog-footer>
      </ha-adaptive-dialog>
    `;
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      haStyleDialog,
      css`
        .content {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }
        p {
          margin: 0;
        }
        .hrow {
          display: flex;
          gap: var(--ha-space-3);
          align-items: flex-start;
        }
        .hrow ha-svg-icon {
          flex: none;
        }
        .hrow ha-svg-icon.warn {
          color: var(--warning-color);
        }
        .hrow ha-svg-icon.ok {
          color: var(--success-color);
        }
        .stat {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-2) var(--ha-space-3);
          border-radius: var(--ha-border-radius-lg);
          background: rgba(var(--rgb-warning-color), 0.14);
          font-size: var(--ha-font-size-s);
        }
        .stat.ok {
          background: rgba(var(--rgb-success-color), 0.16);
        }
        .stat.bad {
          background: rgba(var(--rgb-error-color), 0.14);
        }
        .steps {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .steps li {
          display: flex;
          gap: var(--ha-space-3);
          align-items: flex-start;
          padding: var(--ha-space-3);
          border-radius: var(--ha-border-radius-xl);
          background: var(--secondary-background-color);
        }
        .n {
          width: 26px;
          height: 26px;
          border-radius: 13px;
          display: grid;
          place-items: center;
          flex: none;
          background: var(--primary-color);
          color: var(--text-primary-color);
          font-weight: var(--ha-font-weight-bold);
          font-size: var(--ha-font-size-s);
        }
        .grow {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: var(--ha-space-2);
        }
        .step {
          font-weight: var(--ha-font-weight-medium);
        }
        .sub {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }
        .cmd {
          font-family: var(--ha-font-family-code);
          font-size: var(--ha-font-size-s);
          padding: var(--ha-space-1) var(--ha-space-2);
          border-radius: var(--ha-border-radius-md);
          background: var(--card-background-color);
        }
        .reason {
          font-family: var(--ha-font-family-code);
          font-size: var(--ha-font-size-s);
          overflow-wrap: anywhere;
          padding: var(--ha-space-2) 0;
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "dialog-supervisor-unreachable": DialogSupervisorUnreachable;
  }
}
