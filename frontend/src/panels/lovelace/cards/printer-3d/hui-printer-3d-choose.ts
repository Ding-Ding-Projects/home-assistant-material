import { mdiPrinter3d } from "@mdi/js";
import type { PropertyValues } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { fireEvent } from "../../../../common/dom/fire_event";
import { LanguageModeController } from "../../../../common/language-mode/language-mode-controller";
import "../../../../components/ha-button";
import "../../../../components/ha-svg-icon";
import type { Printer3DDevice } from "../../../../data/printer_3d";
import { listPrinter3DDevices } from "../../../../data/printer_3d";
import type { HomeAssistant } from "../../../../types";
import { printerDeviceName, radioKeyTarget } from "./printer-3d-common";

declare global {
  interface HASSDomEvents {
    "printer-chosen": { deviceId: string };
  }
  interface HTMLElementTagNameMap {
    "hui-printer-3d-choose": HuiPrinter3DChoose;
  }
}

/**
 * What a 3D printer card shows while it has no printer: the supported
 * printers as a radio group and a button that shows the one picked.
 */
@customElement("hui-printer-3d-choose")
export class HuiPrinter3DChoose extends LitElement {
  // Draws the list again when the language mode changes.
  private _lang = new LanguageModeController(this);

  @property({ attribute: false }) public hass?: HomeAssistant;

  /** `printer-status-card` or `printer-controls-card`. */
  @property({ attribute: false }) public cardType = "printer-status-card";

  /** The card's own translation prefix, for the sentences under the title. */
  @property({ attribute: false }) public prefix = "";

  @state() private _selected?: string;

  private _printers: Printer3DDevice[] = [];

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("hass") && this.hass) {
      const hass = this.hass;
      this._printers = listPrinter3DDevices(hass, (id) =>
        printerDeviceName(hass, id)
      );
      if (
        this._selected &&
        !this._printers.some((printer) => printer.deviceId === this._selected)
      ) {
        this._selected = undefined;
      }
    }
  }

  protected render() {
    if (!this.hass) {
      return nothing;
    }
    const localize = this._lang.localizer(this.hass.localize) as (
      key: string,
      values?: Record<string, string | number>
    ) => string;
    const printers = this._printers;
    const tabStop = this._selected ?? printers[0]?.deviceId;
    return html`
      <div class="head">
        <span class="lead"
          ><ha-svg-icon .path=${mdiPrinter3d}></ha-svg-icon
        ></span>
        <span class="grow">
          <span class="title" id="choose-title"
            >${localize(
              `ui.panel.lovelace.editor.card.${this.cardType}.name`
            )}</span
          >
          <span class="sub">${localize(`${this.prefix}.choose_printer`)}</span>
        </span>
      </div>
      ${
        printers.length
          ? html`<div
                class="list"
                role="radiogroup"
                aria-labelledby="choose-title"
                @keydown=${this._keys}
              >
                ${printers.map((printer) => {
                  const on = printer.deviceId === this._selected;
                  return html`<button
                    class=${classMap({ pick: true, sel: on })}
                    role="radio"
                    aria-checked=${on ? "true" : "false"}
                    tabindex=${printer.deviceId === tabStop ? 0 : -1}
                    .deviceId=${printer.deviceId}
                    @click=${this._pick}
                  >
                    <span class="rad" aria-hidden="true"></span>
                    <span class="grow">
                      <span class="name">${printer.name}</span>
                      ${
                        printer.model
                          ? html`<span class="sub">${printer.model}</span>`
                          : nothing
                      }
                    </span>
                  </button>`;
                })}
              </div>
              <span class="sub"
                >${localize(`${this.prefix}.choose_printer_hint`)}</span
              >
              <div class="actions">
                <ha-button .disabled=${!this._selected} @click=${this._show}
                  >${localize(`${this.prefix}.show_this_printer`)}</ha-button
                >
              </div>`
          : html`<span class="sub"
              >${localize(`${this.prefix}.no_printer_found`)}</span
            >`
      }
    `;
  }

  private _pick(ev: Event) {
    this._selected = (
      ev.currentTarget as HTMLButtonElement & { deviceId: string }
    ).deviceId;
  }

  /** Arrow keys, Home and End move through the printers, as in a radio group. */
  private _keys(ev: KeyboardEvent) {
    const group = ev.currentTarget as HTMLElement;
    const buttons = [
      ...group.querySelectorAll<HTMLButtonElement & { deviceId: string }>(
        "button"
      ),
    ];
    const index = buttons.indexOf(
      ev.target as HTMLButtonElement & { deviceId: string }
    );
    if (index < 0) {
      return;
    }
    const next = radioKeyTarget(ev, buttons.length, index);
    if (next === undefined) {
      return;
    }
    ev.preventDefault();
    buttons[next].focus();
    this._selected = buttons[next].deviceId;
  }

  private _show() {
    if (this._selected) {
      fireEvent(this, "printer-chosen", { deviceId: this._selected });
    }
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-3, 12px);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3, 12px);
    }
    .lead {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex: none;
      background: var(--secondary-background-color);
      color: var(--secondary-text-color);
    }
    .grow {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .title {
      font-size: var(--ha-font-size-l);
      font-weight: var(--ha-font-weight-medium);
    }
    .name {
      font-size: var(--ha-font-size-m);
      overflow-wrap: anywhere;
    }
    .sub {
      font-size: var(--ha-font-size-s);
      color: var(--secondary-text-color);
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2, 8px);
    }
    .pick {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3, 12px);
      min-height: 60px;
      width: 100%;
      box-sizing: border-box;
      padding-block: 6px;
      padding-inline: var(--ha-space-3, 12px);
      border: 0;
      border-radius: var(--ha-border-radius-xl, 16px);
      background: var(--secondary-background-color);
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color var(--ha-animation-duration-normal, 200ms)
        ease;
    }
    .pick:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .pick.sel {
      background: color-mix(
        in srgb,
        var(--primary-color) 20%,
        var(--card-background-color)
      );
    }
    .rad {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      box-shadow: inset 0 0 0 2px var(--secondary-text-color);
      display: grid;
      place-items: center;
      flex: none;
    }
    .pick.sel .rad {
      box-shadow: inset 0 0 0 2px var(--primary-color);
    }
    .pick.sel .rad::after {
      content: "";
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--primary-color);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
    }
    .actions ha-button {
      --ha-button-height: 48px;
    }
    @media (prefers-reduced-motion: reduce) {
      .pick {
        transition: none;
      }
    }
  `;
}
