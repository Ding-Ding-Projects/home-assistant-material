import type { ContextType } from "@lit/context";
import { mdiFilterVariantRemove } from "@mdi/js";
import type { CSSResultGroup } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { ifDefined } from "lit/directives/if-defined";
import { createRef, ref } from "lit/directives/ref";
import {
  FilterPanelController,
  filterPanelStyles,
} from "../common/controllers/filter-panel-controller";
import { arrayWith, arrayWithout } from "../common/array/array-with";
import type {
  HASSDomCurrentTargetEvent,
  HASSDomEvent,
} from "../common/dom/fire_event";
import { fireEvent } from "../common/dom/fire_event";
import { consume } from "../common/decorators/consume";
import { internationalizationContext } from "../data/context";
import "./ha-expansion-panel";
import "./ha-icon";
import "./ha-icon-button";
import "./ha-svg-icon";
import "./input/ha-input-search";
import "./item/ha-list-item-option";
import { searchMatcher } from "../common/regex/filter";
import "./list/ha-list-selectable";
import type { HaListSelectable } from "./list/ha-list-selectable";

export interface FilterStateOption {
  value: any;
  label?: string;
  /** An icon name, like `mdi:eye` */
  icon?: string;
  /** An icon path, like `mdiEye` */
  iconPath?: string;
}

@customElement("ha-filter-states")
export class HaFilterStates extends LitElement {
  @state()
  @consume({ context: internationalizationContext, subscribe: true })
  protected _i18n!: ContextType<typeof internationalizationContext>;

  @property() public label?: string;

  @property({ attribute: false }) public value?: string[];

  @property({ attribute: false }) public states?: FilterStateOption[];

  @property({ type: Boolean }) public narrow = false;

  @property({ type: Boolean, reflect: true }) public expanded = false;

  /** Shows a search field, with the pattern builder, above the options. */
  @property({ type: Boolean }) public searchable = false;

  @state() private _search = "";

  private _content = createRef<HTMLElement>();

  private _panel = new FilterPanelController(this, this._content);

  protected render() {
    if (!this.states) {
      return nothing;
    }
    const states = this._shownStates();
    return html`
      <ha-expansion-panel
        left-chevron
        .expanded=${this.expanded}
        @expanded-changed=${this._expandedChanged}
      >
        <div slot="header" class="header">
          ${this.label}
          ${
            this.value?.length
              ? html`<div class="badge">${this.value?.length}</div>
                  <ha-icon-button
                    .path=${mdiFilterVariantRemove}
                    .label=${this._i18n.localize(
                      "ui.components.subpage-data-table.clear_filter"
                    )}
                    @click=${this._clearFilter}
                  ></ha-icon-button>`
              : nothing
          }
        </div>
      </ha-expansion-panel>
      ${
        this._panel.showContent
          ? html`
              <div class="content" ${ref(this._content)}>
                ${
                  this.searchable
                    ? html`<ha-input-search
                        appearance="outlined"
                        .value=${this._search}
                        .patternSamples=${this.states.map(
                          (item) => item.label ?? String(item.value)
                        )}
                        @input=${this._searchChanged}
                      ></ha-input-search>`
                    : nothing
                }
                <ha-list-selectable
                  multi
                  controlled
                  aria-label=${ifDefined(this.label)}
                  @ha-list-item-selected=${this._handleItemToggled}
                  @ha-list-item-deselected=${this._handleItemToggled}
                >
                  ${states.map(
                    (item) =>
                      html`<ha-list-item-option
                        appearance="checkbox"
                        selection-position="end"
                        .value=${String(item.value)}
                        .selected=${this.value?.includes(item.value) ?? false}
                      >
                        ${
                          item.iconPath
                            ? html`<ha-svg-icon
                                slot="start"
                                .path=${item.iconPath}
                              ></ha-svg-icon>`
                            : item.icon
                              ? html`<ha-icon
                                  slot="start"
                                  .icon=${item.icon}
                                ></ha-icon>`
                              : nothing
                        }
                        <span slot="headline">${item.label}</span>
                      </ha-list-item-option>`
                  )}
                </ha-list-selectable>
              </div>
            `
          : nothing
      }
    `;
  }

  private _shownStates(): FilterStateOption[] {
    if (!this.states || !this.searchable || !this._search) {
      return this.states ?? [];
    }
    const matches = searchMatcher(this._search);
    return this.states.filter((item) =>
      matches(item.label, String(item.value))
    );
  }

  private _searchChanged(ev: Event) {
    this._search = (ev.target as HTMLInputElement).value ?? "";
  }

  private _expandedChanged(ev) {
    this.expanded = ev.detail.expanded;
  }

  private _handleItemToggled(
    ev: HASSDomEvent<number> & HASSDomCurrentTargetEvent<HaListSelectable>
  ) {
    const item = this._shownStates()[ev.detail];
    if (!item) {
      return;
    }
    const itemValue = item.value;

    this.value =
      ev.type === "ha-list-item-selected"
        ? arrayWith(this.value, itemValue)
        : arrayWithout(this.value, itemValue);

    fireEvent(this, "data-table-filter-changed", {
      value: this.value,
      items: undefined,
    });
  }

  private _clearFilter(ev) {
    ev.preventDefault();
    this.value = undefined;
    fireEvent(this, "data-table-filter-changed", {
      value: undefined,
      items: undefined,
    });
  }

  static get styles(): CSSResultGroup {
    return [
      filterPanelStyles,
      css`
        ha-list-selectable {
          display: flex;
          flex: 1;
          min-height: 0;
        }
        ha-list-selectable::part(base) {
          flex: 1;
          min-height: 0;
        }
        .header {
          display: flex;
          align-items: center;
        }
        ha-input-search {
          display: block;
          padding: 8px 8px 0;
        }
        .header ha-icon-button {
          margin-inline-start: auto;
          margin-inline-end: 8px;
        }
        .badge {
          display: inline-block;
          margin-left: 8px;
          margin-inline-start: 8px;
          margin-inline-end: 0;
          min-width: 16px;
          box-sizing: border-box;
          border-radius: var(--ha-border-radius-circle);
          font-size: var(--ha-font-size-xs);
          font-weight: var(--ha-font-weight-normal);
          background-color: var(--primary-color);
          line-height: var(--ha-line-height-normal);
          text-align: center;
          padding: 0px 2px;
          color: var(--text-primary-color);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-filter-states": HaFilterStates;
  }
}
