import type { ContextType } from "@lit/context";
import type { PropertyValues } from "lit";
import { css, html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators";
import { styleMap } from "lit/directives/style-map";
import { consume } from "../../common/decorators/consume";
import { computeAttributeNameDisplay } from "../../common/entity/compute_attribute_display";
import type { HASSDomEvent } from "../../common/dom/fire_event";
import { stateActive } from "../../common/entity/state_active";
import { stateColorCss } from "../../common/entity/state_color";
import { formatNumber } from "../../common/number/format_number";
import "../../components/ha-control-select";
import type { ControlSelectOption } from "../../components/ha-control-select";
import "../../components/ha-control-slider";
import {
  apiContext,
  entitiesContext,
  formattersContext,
  internationalizationContext,
} from "../../data/context";
import { UNAVAILABLE } from "../../data/entity/entity";
import { DOMAIN_ATTRIBUTES_UNITS } from "../../data/entity/entity_attributes";
import type { FanEntity, FanSpeed } from "../../data/fan";
import {
  computeDefaultFanSpeedStyle,
  computeFanSpeedIcon,
  computeFanSpeeds,
  fanPercentageToSpeed,
  fanSpeedToPercentage,
  isNumberedFanSpeed,
} from "../../data/fan";
import type { Localize } from "../../common/language-mode/language-mode";
import { withLanguageMode } from "../../common/language-mode/language-mode";

@customElement("ha-state-control-fan-speed")
export class HaStateControlFanSpeed extends LitElement {
  private get _modeLocalize(): Localize {
    return withLanguageMode(this._i18n.localize);
  }

  @state()
  @consume({ context: apiContext, subscribe: true })
  private _api!: ContextType<typeof apiContext>;

  @state()
  @consume({ context: formattersContext, subscribe: true })
  private _formatters!: ContextType<typeof formattersContext>;

  @state()
  @consume({ context: entitiesContext, subscribe: true })
  private _entities!: ContextType<typeof entitiesContext>;

  @state()
  @consume({ context: internationalizationContext, subscribe: true })
  private _i18n!: ContextType<typeof internationalizationContext>;

  @property({ attribute: false }) public stateObj!: FanEntity;

  /** Opt-in presentation used by the entity dialog: a slimmer, softer slider. */
  @property({ type: Boolean, reflect: true }) public board = false;

  @state() sliderValue?: number;

  @state() speedValue?: FanSpeed;

  protected updated(changedProp: PropertyValues<this>): void {
    if (changedProp.has("stateObj")) {
      const percentage = stateActive(this.stateObj)
        ? (this.stateObj.attributes.percentage ?? 0)
        : 0;
      this.sliderValue = Math.max(Math.round(percentage), 0);
      this.speedValue = fanPercentageToSpeed(this.stateObj, percentage);
    }
  }

  private _speedValueChanged(ev: HASSDomEvent<HASSDomEvents["value-changed"]>) {
    const speed = ev.detail.value as FanSpeed;

    this.speedValue = speed;

    const percentage = fanSpeedToPercentage(this.stateObj, speed);

    this._api.callService("fan", "set_percentage", {
      entity_id: this.stateObj!.entity_id,
      percentage: percentage,
    });
  }

  private _valueChanged(ev: HASSDomEvent<HASSDomEvents["value-changed"]>) {
    const { value } = ev.detail;
    if (typeof value !== "number" || isNaN(value)) return;

    this.sliderValue = value;

    this._api.callService("fan", "set_percentage", {
      entity_id: this.stateObj!.entity_id,
      percentage: value,
    });
  }

  private _localizeSpeed(speed: FanSpeed) {
    if (speed === "on" || speed === "off") {
      return this._formatters.formatEntityState(this.stateObj, speed);
    }
    if (isNumberedFanSpeed(speed)) {
      return this._modeLocalize("ui.card.fan.speed.numbered", {
        speed: formatNumber(speed, this._i18n.locale),
      });
    }
    return this._modeLocalize(`ui.card.fan.speed.${speed}`) || speed;
  }

  protected render() {
    const stateColor = stateColorCss(this.stateObj);
    // The state colour can be undefined; mixing an undefined colour makes the
    // whole declaration invalid, so fall back to the primary colour first.
    const mixBase = stateColor || "var(--primary-color)";
    const color = this.board
      ? `color-mix(in srgb, ${mixBase} 45%, var(--card-background-color))`
      : stateColor;
    const background = this.board ? "var(--secondary-text-color)" : stateColor;

    const speeds =
      computeDefaultFanSpeedStyle(this.stateObj) === "buttons"
        ? computeFanSpeeds(this.stateObj)
        : undefined;

    if (speeds) {
      const options = speeds.map<ControlSelectOption>((speed) =>
        isNumberedFanSpeed(speed)
          ? {
              value: speed,
              label: formatNumber(speed, this._i18n.locale),
              ariaLabel: this._localizeSpeed(speed),
            }
          : {
              value: speed,
              label: this._localizeSpeed(speed),
              path: computeFanSpeedIcon(this.stateObj, speed),
            }
      );

      return html`
        <ha-control-select
          .options=${options}
          .value=${this.speedValue}
          @value-changed=${this._speedValueChanged}
          .label=${computeAttributeNameDisplay(
            this._i18n.localize,
            this.stateObj,
            this._entities,
            "percentage"
          )}
          style=${styleMap({
            "--control-select-color": color,
            "--control-select-background": background,
          })}
          .disabled=${this.stateObj.state === UNAVAILABLE}
        >
        </ha-control-select>
      `;
    }

    return html`
      <ha-control-slider
        touch-action="none"
        min="0"
        max="100"
        .value=${this.sliderValue}
        .step=${this.stateObj.attributes.percentage_step ?? 1}
        round-value
        @value-changed=${this._valueChanged}
        .label=${computeAttributeNameDisplay(
          this._i18n.localize,
          this.stateObj,
          this._entities,
          "percentage"
        )}
        style=${styleMap({
          "--control-slider-color": color,
          "--control-slider-background": background,
        })}
        .disabled=${this.stateObj.state === UNAVAILABLE}
        .unit=${DOMAIN_ATTRIBUTES_UNITS.fan.percentage}
        .locale=${this._i18n.locale}
      >
      </ha-control-slider>
    `;
  }

  static styles = css`
    :host {
      display: block;
      width: 100%;
    }
    ha-control-slider {
      width: 100%;
      --control-slider-thickness: 52px;
      --control-slider-border-radius: var(--ha-border-radius-3xl);
      --control-slider-color: var(--primary-color);
      --control-slider-background: var(--disabled-color);
      --control-slider-background-opacity: 0.2;
      --control-slider-tooltip-font-size: var(--ha-font-size-m);
    }
    ha-control-select {
      width: 100%;
      --control-select-thickness: 52px;
      --control-select-border-radius: var(--ha-border-radius-3xl);
      --control-select-color: var(--primary-color);
      --control-select-background: var(--disabled-color);
      --control-select-background-opacity: 0.2;
    }
    :host([board]) ha-control-slider {
      --control-slider-background: var(--secondary-text-color);
      --control-slider-background-opacity: 0.1;
    }
    :host([board]) ha-control-select {
      --control-select-background-opacity: 0.1;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-state-control-fan-speed": HaStateControlFanSpeed;
  }
}
