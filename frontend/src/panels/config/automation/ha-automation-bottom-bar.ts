import {
  mdiCheckCircleOutline,
  mdiClose,
  mdiContentSave,
  mdiFlask,
  mdiHelpCircleOutline,
  mdiMinusCircleOutline,
  mdiPlay,
  mdiTestTube,
} from "@mdi/js";
import type { HassEntity } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { styleMap } from "lit/directives/style-map";
import { fireEvent } from "../../../common/dom/fire_event";
import { playTickDraw, playTilePop } from "../../../common/motion/moments";
import { ctrlOrCmdLabel } from "../../../common/keyboard/ctrl-or-cmd";
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-svg-icon";
import type {
  Condition,
  ManualAutomationConfig,
} from "../../../data/automation";
import { describeCondition } from "../../../data/automation_i18n";
import type { Action } from "../../../data/script";
import { describeAction } from "../../../data/script_i18n";
import { haStyle } from "../../../resources/styles";
import { isMac } from "../../../util/is_mac";
import type { HomeAssistant } from "../../../types";
import type { AutomationCheckResult } from "./automation-check";
import { checkAutomation } from "./automation-check";
import type {
  DryRunReason,
  DryRunResult,
  DryRunStep,
  DryRunStepKind,
  DryRunVerdict,
} from "./automation-dry-run";
import { dryRunAutomation } from "./automation-dry-run";
import { showAutomationDryRunDialog } from "./dry-run/show-dialog-automation-dry-run";
import { isSaveDisabled } from "./run-helpers";
import {
  registerProblemCover,
  releaseProblemCover,
} from "../../../common/problems/covers";

const PREFIX = "ui.panel.config.automation.editor.bottom_bar.";
const DRY = "ui.panel.config.automation.editor.dry_run.";
const CHECK = "ui.panel.config.automation.editor.status_bar.";
const REPLAY = "ui.panel.config.automation.editor.dry_run_replay.";

/** Set on the document while the bar is shown; read by the toast strip. */
const BAR_HEIGHT_PROPERTY = "--ha-editor-bottom-bar-height";

/** The keyboard is up when the visible height drops by more than this. */
const KEYBOARD_PX = 150;

const VERDICT_ICON: Record<DryRunVerdict, string> = {
  would_run: mdiCheckCircleOutline,
  would_skip: mdiMinusCircleOutline,
  cannot_tell: mdiHelpCircleOutline,
};

type VerdictKey = DryRunVerdict | "pass" | "fail" | "taken" | "not_taken";

const CONDITION_VERDICT: Record<DryRunVerdict, VerdictKey> = {
  would_run: "pass",
  would_skip: "fail",
  cannot_tell: "cannot_tell",
};

const BRANCH_VERDICT: Record<DryRunVerdict, VerdictKey> = {
  would_run: "taken",
  would_skip: "not_taken",
  cannot_tell: "cannot_tell",
};

const BRANCH_KINDS = new Set<DryRunStepKind>([
  "option",
  "default",
  "then",
  "else",
]);

declare global {
  interface HASSDomEvents {
    "automation-bar-save": undefined;
    "automation-bar-run": undefined;
  }
  interface HTMLElementTagNameMap {
    "ha-automation-bottom-bar": HaAutomationBottomBar;
  }
}

/**
 * The bar at the bottom of the automation editor, in every mode. It holds
 * Save, Check, Dry run and Run now. It saves and runs nothing itself: it fires
 * `automation-bar-save` and `automation-bar-run` and the editor does what it
 * always did. Check and Dry run only read; the dry run lists, step by step,
 * what the automation on screen would do against the live states.
 */
@customElement("ha-automation-bottom-bar")
export class HaAutomationBottomBar extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public config?: ManualAutomationConfig;

  @property({ attribute: false }) public stateObj?: HassEntity;

  @property({ type: Boolean }) public dirty = false;

  @property({ type: Boolean }) public saving = false;

  @property({ type: Boolean, attribute: "read-only" }) public readOnly = false;

  /** True while the on-screen keyboard is up. */
  @property({ type: Boolean, reflect: true }) public keyboard = false;

  /**
   * Room in pixels kept free at the end of the bar, so that it stops before a
   * side pane that is fixed over that part of the page.
   */
  @property({ type: Number }) public reserve = 0;

  /**
   * True when the header already shows every action (the unsaved pill, Run
   * now, Check, Dry run and Save). The bar then holds no buttons and only
   * appears to show a check or dry run result, so each action appears once.
   */
  @property({ type: Boolean, attribute: "frame-in-header" })
  public frameInHeader = false;

  /** True while there is nothing to show; the bar then takes no room. */
  @property({ type: Boolean, reflect: true }) public idle = false;

  @state() private _checking = false;

  @state() private _dryRunning = false;

  @state() private _checkResult?: AutomationCheckResult;

  @state() private _dryResult?: DryRunResult;

  private _resultKey?: string;

  private _resizeObserver?: ResizeObserver;

  public connectedCallback() {
    super.connectedCallback();
    registerProblemCover(this);
    window.visualViewport?.addEventListener("resize", this._handleViewport);
    this._handleViewport();
    // Toasts sit above this bar, never over it: tell the strip how tall it is.
    this._resizeObserver = new ResizeObserver(() => this._publishHeight());
    this._resizeObserver.observe(this);
  }

  public disconnectedCallback() {
    super.disconnectedCallback();
    window.clearTimeout(this._savedTickTimer);
    releaseProblemCover(this);
    window.visualViewport?.removeEventListener("resize", this._handleViewport);
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    document.documentElement.style.removeProperty(BAR_HEIGHT_PROPERTY);
  }

  private _publishHeight(): void {
    const height = this.offsetHeight;
    if (height) {
      document.documentElement.style.setProperty(
        BAR_HEIGHT_PROPERTY,
        `${height}px`
      );
    } else {
      document.documentElement.style.removeProperty(BAR_HEIGHT_PROPERTY);
    }
  }

  private _handleViewport = () => {
    const viewport = window.visualViewport;
    if (viewport) {
      this.keyboard = window.innerHeight - viewport.height > KEYBOARD_PX;
    }
  };

  private _configKey() {
    const { triggers, conditions, actions } = this.config ?? {};
    return JSON.stringify([triggers, conditions, actions]);
  }

  /** True for a moment after a save went through, to draw the tick. */
  @state() private _savedTick = false;

  private _savedTickTimer?: number;

  protected willUpdate(changedProps: PropertyValues<this>) {
    if (
      changedProps.has("saving") &&
      changedProps.get("saving") === true &&
      !this.saving &&
      !this.dirty
    ) {
      this._savedTick = true;
      window.clearTimeout(this._savedTickTimer);
      this._savedTickTimer = window.setTimeout(() => {
        this._savedTick = false;
      }, 1500);
    }
    if (
      changedProps.has("config") &&
      (this._checkResult || this._dryResult) &&
      this._resultKey !== this._configKey()
    ) {
      // A result must never describe a config that is no longer on screen.
      this._checkResult = undefined;
      this._dryResult = undefined;
      this._resultKey = undefined;
    }
    this.idle = !this._showBar() && !this._dryResult;
  }

  private _showBar(): boolean {
    return !this.frameInHeader || Boolean(this._checkResult);
  }

  protected render() {
    const t = this.hass.localize;
    const runDisabled = !this.stateObj || this.dirty;
    this.style.setProperty("--automation-bar-reserve", `${this.reserve}px`);
    // With every action in the header, the bar only carries a result.
    const buttonsInHeader = this.frameInHeader;
    if (!this._showBar()) {
      return this._renderDryRun();
    }
    return html`
      ${this._renderDryRun()}
      <div class="bar" role="group" aria-label=${t(`${PREFIX}label`)}>
        ${
          this.frameInHeader && !this._checkResult
            ? nothing
            : html`<span
                class=${this._checkResult ? "status" : "status short"}
                role="status"
                aria-live="polite"
                title=${this._statusText()}
              >
                ${this._statusText()}
              </span>`
        }
        ${
          this.readOnly || this.frameInHeader
            ? nothing
            : html`<span class="hint"
                >${t(`${PREFIX}shortcut`, {
                  keys: `${ctrlOrCmdLabel(t)}${isMac ? "" : " "}S`,
                })}</span
              >`
        }
        ${buttonsInHeader ? nothing : this._renderButtons(runDisabled)}
      </div>
    `;
  }

  private _renderButtons(runDisabled: boolean) {
    const t = this.hass.localize;
    return html`
      <div class="buttons">
        <ha-button
          appearance="plain"
          .disabled=${runDisabled}
          title=${t(
            `ui.panel.config.automation.editor.status_bar.${this.dirty ? "run_dirty" : "run_now_hint"}`
          )}
          aria-label=${t(`${CHECK}run_now`)}
          @click=${this._run}
        >
          <ha-svg-icon slot="start" .path=${mdiPlay}></ha-svg-icon>
          <span class="label">${t(`${CHECK}run_now`)}</span>
        </ha-button>
        <ha-button
          appearance="plain"
          .disabled=${this._checking || !this.config}
          title=${t(`${CHECK}check_hint`)}
          aria-label=${t(`${CHECK}${this._checking ? "checking" : "check"}`)}
          @click=${this._check}
        >
          <ha-svg-icon slot="start" .path=${mdiFlask}></ha-svg-icon>
          <span class="label"
            >${t(`${CHECK}${this._checking ? "checking" : "check"}`)}</span
          >
        </ha-button>
        ${
          this.frameInHeader
            ? nothing
            : html`<ha-button
                appearance="plain"
                .disabled=${this._dryRunning || !this.config}
                title=${t(`${DRY}hint`)}
                aria-label=${t(`${DRY}${this._dryRunning ? "running" : "button"}`)}
                @click=${this._dryRun}
              >
                <ha-svg-icon slot="start" .path=${mdiTestTube}></ha-svg-icon>
                <span class="label"
                  >${t(`${DRY}${this._dryRunning ? "running" : "button"}`)}</span
                >
              </ha-button>`
        }
        ${
          this.frameInHeader
            ? nothing
            : html`<ha-button
                .disabled=${isSaveDisabled({
                  readOnly: this.readOnly,
                  saving: this.saving,
                  dirty: this.dirty,
                })}
                .loading=${this.saving}
                @click=${this._save}
              >
                ${
                  this._savedTick
                    ? html`<svg
                        slot="start"
                        class="saved-tick"
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 12.5l4.5 4.5L19 7.5"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>`
                    : html`<ha-svg-icon
                        slot="start"
                        .path=${mdiContentSave}
                      ></ha-svg-icon>`
                }
                ${t("ui.common.save")}
              </ha-button>`
        }
      </div>
    `;
  }

  protected updated(changedProps: PropertyValues) {
    if (changedProps.has("_savedTick") && this._savedTick) {
      const root = this.renderRoot;
      playTickDraw(root.querySelector<SVGPathElement>(".saved-tick path"));
      playTilePop(root.querySelector(".saved-tick"));
      playTilePop(root.querySelector(".status"));
    }
  }

  private _statusText(): string {
    const t = this.hass.localize;
    const result = this._checkResult;
    if (result) {
      switch (result.status) {
        case "invalid":
          return t(`${CHECK}check_invalid`, {
            part: t(`${CHECK}check_part_${result.part}`),
            message: result.message,
          });
        case "error":
          return t(`${CHECK}check_error`, { message: result.message });
        default:
          return t(`${CHECK}check_ok_${result.conditions}`);
      }
    }
    if (this.readOnly) {
      return t(`${PREFIX}read_only`);
    }
    return t(
      `${PREFIX}${this.saving ? "saving" : this.dirty ? "unsaved" : "saved"}`
    );
  }

  private _renderDryRun() {
    const result = this._dryResult;
    if (!result) {
      return nothing;
    }
    const t = this.hass.localize;
    return html`
      <section class="dry" aria-label=${t(`${DRY}title`)}>
        <div class="dry-head">
          <strong>${t(`${DRY}title`)}</strong>
          <ha-icon-button
            .label=${t(`${DRY}close`)}
            .path=${mdiClose}
            @click=${this._closeDryRun}
          ></ha-icon-button>
        </div>
        <p class="note">${t(`${DRY}note`)}</p>
        <ha-button appearance="plain" @click=${this._openReplay}>
          ${t(`${REPLAY}open`)}
        </ha-button>
        <p class="summary" role="status">
          ${t(`${DRY}conditions_${result.conditions}`)}
          ${t(`${DRY}counts`, {
            run: result.counts.would_run,
            skip: result.counts.would_skip,
            unknown: result.counts.cannot_tell,
          })}
        </p>
        <ol class="steps">
          ${result.steps.map((step) => this._renderStep(step))}
        </ol>
      </section>
    `;
  }

  private _renderStep(step: DryRunStep) {
    const t = this.hass.localize;
    const verdictKey: VerdictKey =
      step.kind === "condition"
        ? CONDITION_VERDICT[step.verdict]
        : BRANCH_KINDS.has(step.kind)
          ? BRANCH_VERDICT[step.verdict]
          : step.verdict;
    return html`
      <li
        class="step ${step.verdict}"
        style=${styleMap({ "--dry-run-depth": String(step.depth) })}
      >
        <ha-svg-icon
          .path=${VERDICT_ICON[step.verdict]}
          aria-hidden="true"
        ></ha-svg-icon>
        <span class="step-text">
          <span class="verdict">${t(`${DRY}verdict_${verdictKey}`)}</span>
          <span class="title">${this._stepTitle(step)}</span>
          ${
            step.reason
              ? html`<span class="reason"
                  >${this._reasonText(step.reason, step.detail)}</span
                >`
              : nothing
          }
        </span>
      </li>
    `;
  }

  private _reasonText(reason: DryRunReason, detail?: string): string {
    return this.hass.localize(`${DRY}reason_${reason}`, {
      detail: detail ?? "",
    });
  }

  private _stepTitle(step: DryRunStep): string {
    const t = this.hass.localize;
    switch (step.kind) {
      case "option": {
        const alias = (step.item as { alias?: string } | undefined)?.alias;
        return t(`${DRY}step_option`, {
          number: (step.index ?? 0) + 1,
          alias: alias ?? "",
        });
      }
      case "default":
      case "then":
      case "else":
        return t(`${DRY}step_${step.kind}`);
      default:
    }
    if (!step.item) {
      return t(`${DRY}step_unknown`);
    }
    if (step.section === "condition" || step.kind === "condition") {
      return describeCondition(step.item as Condition, this.hass, []);
    }
    return describeAction(this.hass, [], step.item as Action);
  }

  private async _check() {
    if (this._checking || !this.config) {
      return;
    }
    const key = this._configKey();
    this._checking = true;
    this._checkResult = undefined;
    const result = await checkAutomation(this.hass, this.config);
    this._checking = false;
    if (key !== this._configKey()) {
      return;
    }
    this._resultKey = key;
    this._checkResult = result;
  }

  /** Checks the automation, for the Check button in the editor header. */
  public startCheck(): void {
    void this._check();
  }

  /** Runs the dry run, for the Dry run button in the editor header. */
  public startDryRun(): void {
    void this._dryRun();
  }

  public get dryRunBusy(): boolean {
    return this._dryRunning;
  }

  private async _dryRun() {
    if (this._dryRunning || !this.config) {
      return;
    }
    const key = this._configKey();
    this._dryRunning = true;
    this._dryResult = undefined;
    const result = await dryRunAutomation(this.hass, this.config);
    this._dryRunning = false;
    if (key !== this._configKey()) {
      return;
    }
    this._resultKey = key;
    this._dryResult = result;
  }

  private _closeDryRun() {
    this._dryResult = undefined;
  }

  /** Opens the past-period replay with the automation as it is on screen. */
  private _openReplay() {
    if (!this.config) {
      return;
    }
    showAutomationDryRunDialog(this, { config: this.config });
  }

  private _save() {
    fireEvent(this, "automation-bar-save");
  }

  private _run() {
    fireEvent(this, "automation-bar-run");
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          /* A footer of the editor: the page keeps its own scrolling area
             above it, so nothing scrolls under the bar. */
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: var(--ha-space-2);
          box-sizing: border-box;
          padding-block: var(--ha-space-2);
          padding-inline-start: var(--ha-space-3);
          /* Stops before a side pane that sits over the end of the page. */
          padding-inline-end: calc(
            var(--ha-space-3) + var(--automation-bar-reserve, 0px)
          );
          background: var(--primary-background-color);
          container-type: inline-size;
          /* Above the editor's own problem badges and outlined steps, which
             are positioned and would otherwise paint over the bar. */
          position: relative;
          z-index: 2;
        }
        /* Nothing to show: the header holds the actions, so no empty bar. */
        :host([idle]) {
          display: none;
        }
        /* Without much width (a side pane open beside the bar) the shortcut
           hint gives its room to the status text, which was being cut. */
        @container (max-width: 760px) {
          .hint {
            display: none;
          }
        }
        .bar,
        .dry {
          pointer-events: auto;
          background: var(
            --ha-color-surface-container,
            var(--card-background-color)
          );
          box-shadow: var(--ha-box-shadow-l, 0 6px 24px rgba(0, 0, 0, 0.18));
        }
        .bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: var(--ha-space-3);
          box-sizing: border-box;
          width: fit-content;
          max-width: 100%;
          padding: var(--ha-space-2) var(--ha-space-3);
          border-radius: var(--ha-border-radius-3xl, 32px);
        }
        /* With room, the status, the hint and the buttons stay on one row. */
        @media (min-width: 701px) {
          .bar {
            flex-wrap: nowrap;
            width: min(100%, 880px);
          }
          .buttons {
            flex-wrap: nowrap;
            flex: none;
          }
        }
        .status {
          /* Check messages can quote text in another language. */
          unicode-bidi: plaintext;
          flex: 1 1 200px;
          min-width: 0;
          overflow-wrap: anywhere;
          padding-inline: var(--ha-space-2);
          font-size: var(--ha-font-size-s, 0.875rem);
          color: var(--secondary-text-color);
        }
        /* The plain saved or unsaved text stays on one line and shortens
           with an ellipsis when there is no room, instead of breaking into
           words. The full text is in its title. */
        .status.short {
          overflow: hidden;
          overflow-wrap: normal;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .hint {
          flex: none;
          font-size: var(--ha-font-size-s, 0.875rem);
          color: var(--secondary-text-color);
          white-space: nowrap;
        }
        .buttons {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: flex-end;
          gap: var(--ha-space-2);
          margin-inline-start: auto;
        }
        ha-button {
          min-height: 48px;
          min-width: 48px;
        }
        ha-button::part(base) {
          border-radius: var(--ha-border-radius-pill, 999px);
        }
        ha-icon-button {
          min-width: 44px;
          min-height: 44px;
        }
        /* On a phone the bar is two short rows: the status beside Save, and
           the three other buttons under them. Every button keeps its 44 px
           touch target, and the bar stays near 120 px high. */
        @media (max-width: 480px) {
          .hint {
            display: none;
          }
          /* One compact row: every action is an icon with its label under
             it, 56 px high. The plain saved or unsaved text stays available
             to screen readers; a check result still shows in full. */
          .bar {
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: var(--ha-space-1);
            width: 100%;
            padding: var(--ha-space-1) var(--ha-space-2);
          }
          .status.short {
            position: absolute;
            width: 1px;
            height: 1px;
            margin: -1px;
            padding: 0;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
          }
          /* A check result is a short line above the buttons, never a tall
             block: the row stops growing and the full text stays in its
             title and for screen readers. */
          .status:not(.short) {
            flex: none;
            display: -webkit-box;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            overflow: hidden;
            padding-block: 0;
            font-size: var(--ha-font-size-s, 0.875rem);
            line-height: 1.3;
          }
          .buttons {
            display: flex;
            flex-wrap: nowrap;
            justify-content: space-around;
            margin-inline-start: 0;
            gap: var(--ha-space-1);
          }
          .buttons ha-button {
            flex: 1 1 0;
            min-width: 48px;
            min-height: 56px;
            --wa-form-control-padding-inline: var(--ha-space-1);
          }
          .buttons ha-button::part(base) {
            flex-direction: column;
            gap: 0;
            min-height: 56px;
            height: 56px;
            font-size: var(--ha-font-size-xs, 0.75rem);
            line-height: 1.1;
          }
          .buttons ha-button::part(start) {
            margin: 0;
          }
          .buttons ha-button .label {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
          }
        }
        .dry {
          box-sizing: border-box;
          max-height: 50dvh;
          overflow-y: auto;
          width: min(100%, 640px);
          padding: var(--ha-space-3) var(--ha-space-4);
          border-radius: var(--ha-border-radius-2xl, 24px);
        }
        .dry-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--ha-space-2);
        }
        .note,
        .summary {
          margin: var(--ha-space-1) 0;
          font-size: var(--ha-font-size-s, 0.875rem);
          color: var(--secondary-text-color);
          overflow-wrap: anywhere;
        }
        .summary {
          color: var(--primary-text-color);
        }
        .steps {
          list-style: none;
          margin: var(--ha-space-2) 0 0;
          padding: 0;
        }
        .step {
          display: flex;
          gap: var(--ha-space-2);
          align-items: flex-start;
          padding: var(--ha-space-1) 0;
          padding-inline-start: calc(var(--dry-run-depth, 0) * 16px);
        }
        .step ha-svg-icon {
          flex: none;
          --mdc-icon-size: 20px;
        }
        .step.would_run ha-svg-icon {
          color: var(--success-color, var(--primary-color));
        }
        .step.cannot_tell ha-svg-icon {
          color: var(--warning-color, var(--primary-color));
        }
        .step.would_skip ha-svg-icon {
          color: var(--secondary-text-color);
        }
        .step-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
          overflow-wrap: anywhere;
        }
        .verdict {
          font-weight: var(--ha-font-weight-medium, 500);
          font-size: var(--ha-font-size-s, 0.875rem);
        }
        .reason {
          font-size: var(--ha-font-size-s, 0.875rem);
          color: var(--secondary-text-color);
        }
      `,
    ];
  }
}
