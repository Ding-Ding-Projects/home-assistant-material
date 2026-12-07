import { mdiMinus, mdiPlus, mdiTimerCogOutline } from "@mdi/js";
import type { CSSResultGroup, TemplateResult } from "lit";
import { LitElement, css, html } from "lit";
import { customElement, property, state } from "lit/decorators";
import { LanguageModeController } from "../../../../common/language-mode/language-mode-controller";
import "../../../../components/ha-button";
import "../../../../components/ha-svg-icon";
import "../../../../components/ha-switch";
import type { HaSwitch } from "../../../../components/ha-switch";
import type { AutoRetrySettings } from "../../../../components/update-progress/auto-retry-settings";
import {
  AUTO_RETRY_LIMITS,
  DEFAULT_AUTO_RETRY,
  currentAutoRetry,
  resetAutoRetry,
  saveAutoRetry,
  subscribeAutoRetry,
  totalRetryWaitMs,
} from "../../../../components/update-progress/auto-retry-settings";
import { haMotionKeyframes } from "../../../../resources/motion-styles";
import { haStyle } from "../../../../resources/styles";
import type { HomeAssistant } from "../../../../types";

const PREFIX = "ui.panel.config.updates.auto_retry.";

/** The waits a stepper moves through, in seconds. */
export const WAIT_STEPS = [
  5, 10, 15, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1800, 3600, 7200, 14400,
  21600, 43200, 86400,
];

/** The next wait up or down the ladder from any value, kept in limits. */
export const stepWait = (
  seconds: number,
  direction: 1 | -1,
  limits: { min: number; max: number }
): number => {
  const next =
    direction === 1
      ? WAIT_STEPS.find((step) => step > seconds)
      : [...WAIT_STEPS].reverse().find((step) => step < seconds);
  const value = next ?? seconds;
  return Math.min(limits.max, Math.max(limits.min, value));
};

/** Split a wait into hours, minutes and seconds for the words. */
export const waitParts = (
  seconds: number
): { hours: number; minutes: number; seconds: number } => ({
  hours: Math.floor(seconds / 3600),
  minutes: Math.floor((seconds % 3600) / 60),
  seconds: Math.round(seconds % 60),
});

type WaitField = "firstWaitSeconds" | "longestWaitSeconds";

/**
 * "When the Supervisor is busy": whether a refused update is queued and tried
 * again, how many times, and how long it waits between tries.
 */
@customElement("ha-update-auto-retry")
export class HaUpdateAutoRetry extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _settings: AutoRetrySettings = currentAutoRetry();

  private _lang = new LanguageModeController(this);

  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._settings = currentAutoRetry();
    this._unsubscribe = subscribeAutoRetry((settings) => {
      this._settings = settings;
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsubscribe?.();
    this._unsubscribe = undefined;
  }

  private _t(key: string, values?: Record<string, string | number>): string {
    return this._lang.text(this.hass.localize, `${PREFIX}${key}`, values);
  }

  private _wait(seconds: number): string {
    const parts = waitParts(seconds);
    const words: string[] = [];
    if (parts.hours) {
      words.push(this._t("hours", { count: parts.hours }));
    }
    if (parts.minutes) {
      words.push(this._t("minutes", { count: parts.minutes }));
    }
    if (parts.seconds || !words.length) {
      words.push(this._t("seconds", { count: parts.seconds }));
    }
    return words.join(" ");
  }

  protected render(): TemplateResult {
    const settings = this._settings;
    const isDefault =
      JSON.stringify(settings) === JSON.stringify(DEFAULT_AUTO_RETRY);
    return html`
      <section class="card" id="auto-retry">
        <h2>
          <ha-svg-icon .path=${mdiTimerCogOutline}></ha-svg-icon>
          ${this._t("title")}
        </h2>
        <p class="note">${this._t("description")}</p>
        <div class="row">
          <span class="text">
            <span class="name">${this._t("enabled")}</span>
            <span class="sub"
              >${this._t(settings.enabled ? "enabled_on" : "enabled_off")}</span
            >
          </span>
          <ha-switch
            .checked=${settings.enabled}
            haptic
            @change=${this._toggle}
            aria-label=${this._t("enabled")}
          ></ha-switch>
        </div>
        <div class="settings ${settings.enabled ? "" : "off"}">
          ${this._renderStepper(
            this._t("tries"),
            this._t("tries_help"),
            this._t("tries_count", { count: settings.tries }),
            settings.tries <= AUTO_RETRY_LIMITS.tries.min,
            settings.tries >= AUTO_RETRY_LIMITS.tries.max,
            "tries",
            () => this._setTries(-1),
            () => this._setTries(1)
          )}
          ${this._renderStepper(
            this._t("first_wait"),
            this._t("first_wait_help"),
            this._wait(settings.firstWaitSeconds),
            settings.firstWaitSeconds <= AUTO_RETRY_LIMITS.firstWaitSeconds.min,
            settings.firstWaitSeconds >= AUTO_RETRY_LIMITS.firstWaitSeconds.max,
            "first_wait",
            () => this._step("firstWaitSeconds", -1),
            () => this._step("firstWaitSeconds", 1)
          )}
          ${this._renderStepper(
            this._t("longest_wait"),
            this._t("longest_wait_help"),
            this._wait(settings.longestWaitSeconds),
            settings.longestWaitSeconds <= settings.firstWaitSeconds,
            settings.longestWaitSeconds >=
              AUTO_RETRY_LIMITS.longestWaitSeconds.max,
            "longest_wait",
            () => this._step("longestWaitSeconds", -1),
            () => this._step("longestWaitSeconds", 1)
          )}
          <p class="summary" aria-live="polite">
            ${
              settings.enabled
                ? this._t("summary", {
                    tries: settings.tries,
                    total: this._wait(
                      Math.round(totalRetryWaitMs(settings) / 1000)
                    ),
                  })
                : this._t("summary_off")
            }
          </p>
        </div>
        <div class="actions">
          <ha-button
            appearance="plain"
            .disabled=${isDefault}
            @click=${this._reset}
            >${this._t("reset")}</ha-button
          >
        </div>
      </section>
    `;
  }

  private _renderStepper(
    name: string,
    help: string,
    value: string,
    atMin: boolean,
    atMax: boolean,
    key: string,
    less: () => void,
    more: () => void
  ): TemplateResult {
    const disabled = !this._settings.enabled;
    return html`
      <div class="row">
        <span class="text">
          <span class="name">${name}</span>
          <span class="sub">${help}</span>
        </span>
        <span class="stepper" role="group" aria-label=${name}>
          <button
            type="button"
            class="step"
            .disabled=${disabled || atMin}
            aria-label=${this._t(`${key}_less`)}
            @click=${less}
          >
            <ha-svg-icon .path=${mdiMinus}></ha-svg-icon>
          </button>
          <span class="value" aria-live="polite">${value}</span>
          <button
            type="button"
            class="step"
            .disabled=${disabled || atMax}
            aria-label=${this._t(`${key}_more`)}
            @click=${more}
          >
            <ha-svg-icon .path=${mdiPlus}></ha-svg-icon>
          </button>
        </span>
      </div>
    `;
  }

  private _toggle(ev: Event): void {
    saveAutoRetry({ enabled: (ev.target as HaSwitch).checked });
  }

  private _setTries(direction: 1 | -1): void {
    saveAutoRetry({ tries: this._settings.tries + direction });
  }

  private _step(field: WaitField, direction: 1 | -1): void {
    const limits =
      field === "longestWaitSeconds"
        ? {
            min: this._settings.firstWaitSeconds,
            max: AUTO_RETRY_LIMITS.longestWaitSeconds.max,
          }
        : AUTO_RETRY_LIMITS.firstWaitSeconds;
    const value = stepWait(this._settings[field], direction, limits);
    const patch: Partial<AutoRetrySettings> = { [field]: value };
    // Raising the first wait past the longest wait raises the longest too.
    if (
      field === "firstWaitSeconds" &&
      value > this._settings.longestWaitSeconds
    ) {
      patch.longestWaitSeconds = value;
    }
    saveAutoRetry(patch);
  }

  private _reset(): void {
    resetAutoRetry();
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      haMotionKeyframes,
      css`
        :host {
          display: block;
        }
        .card {
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-1);
          padding: var(--ha-space-5) var(--ha-space-6);
          border-radius: calc(var(--ha-border-radius-6xl) + 4px);
          background: var(--card-background-color);
          animation: ha-rise var(--ha-animation-duration-enter, 450ms)
            var(--ha-motion-spring, ease) both;
        }
        h2 {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          margin: 0;
        }
        .note,
        .sub,
        .summary {
          font-size: var(--ha-font-size-s);
          color: var(--secondary-text-color);
          margin: 0;
        }
        .row {
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          min-height: 48px;
          padding: var(--ha-space-1) 0;
        }
        .text {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }
        .name {
          font-size: var(--ha-font-size-m);
        }
        .settings {
          transition: opacity 200ms ease;
        }
        .settings.off {
          opacity: 0.55;
        }
        .stepper {
          flex: none;
          display: inline-flex;
          align-items: center;
        }
        .step {
          width: 44px;
          height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: none;
          border-radius: 50%;
          background: none;
          color: var(--primary-text-color);
          cursor: pointer;
        }
        .step:disabled {
          opacity: 0.4;
          cursor: default;
        }
        .step:focus-visible {
          outline: 2px solid var(--primary-color);
        }
        .value {
          min-width: 72px;
          text-align: center;
          font-size: var(--ha-font-size-s);
          font-variant-numeric: tabular-nums;
        }
        .summary {
          padding-top: var(--ha-space-1);
        }
        .actions {
          display: flex;
          justify-content: flex-end;
        }
        @media (prefers-reduced-motion: reduce) {
          .card {
            animation: none;
          }
          .settings {
            transition: none;
          }
        }
        @media (max-width: 450px) {
          .row {
            flex-wrap: wrap;
          }
          .stepper {
            margin-left: auto;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-update-auto-retry": HaUpdateAutoRetry;
  }
}
