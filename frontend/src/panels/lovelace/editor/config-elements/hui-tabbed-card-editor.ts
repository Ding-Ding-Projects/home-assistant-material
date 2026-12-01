import {
  mdiCodeBraces,
  mdiContentCopy,
  mdiContentCut,
  mdiContentDuplicate,
  mdiDelete,
  mdiListBoxOutline,
  mdiPalette,
  mdiPlus,
  mdiTab,
} from "@mdi/js";
import deepClone from "deep-clone-simple";
import type { CSSResultGroup } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { keyed } from "lit/directives/keyed";
import memoizeOne from "memoize-one";
import { storage } from "../../../../common/decorators/storage";
import type { HASSDomEvent } from "../../../../common/dom/fire_event";
import { fireEvent } from "../../../../common/dom/fire_event";
import type { LocalizeKeys } from "../../../../common/translations/localize";
import "../../../../components/ha-form/ha-form";
import type { HaFormSchema } from "../../../../components/ha-form/types";
import "../../../../components/ha-icon";
import "../../../../components/ha-icon-button";
import "../../../../components/ha-icon-button-arrow-next";
import "../../../../components/ha-icon-button-arrow-prev";
import "../../../../components/ha-tab-group";
import "../../../../components/ha-tab-group-tab";
import type { LovelaceCardConfig } from "../../../../data/lovelace/config/card";
import type { LovelaceConfig } from "../../../../data/lovelace/config/types";
import type { HomeAssistant } from "../../../../types";
import type { LovelaceCardEditor } from "../../types";
import "../card-editor/hui-card-element-editor";
import type { HuiCardElementEditor } from "../card-editor/hui-card-element-editor";
import "../card-editor/hui-card-picker";
import type { ConfigChangedEvent } from "../hui-element-editor";
import type { GUIModeChangedEvent } from "../types";
import { configElementStyle } from "./config-elements-style";

/**
 * Visual editor for the community tabbed card (`custom:tabbed-card`).
 *
 * Covers every option the card documents:
 *   type: custom:tabbed-card
 *   options: { defaultTabIndex }            tab shown first (0 based)
 *   attributes: { icon, stacked, minWidth, isMinWidthIndicator, isFadingIndicator }
 *   styles: { "--mdc-...": value }          CSS custom properties for all tabs
 *   tabs:
 *     - card: { ... }
 *       attributes: { label, icon, stacked, minWidth, ... }   override the card's
 *       styles: { ... }                                        override the card's
 *
 * Unknown keys on the card and on each tab are kept as they are.
 */

export const TABBED_CARD_TYPE = "custom:tabbed-card";

type Styles = Record<string, string>;

interface TabAttributes {
  label?: string;
  icon?: string;
  stacked?: boolean;
  minWidth?: boolean;
  isMinWidthIndicator?: boolean;
  isFadingIndicator?: boolean;
  [key: string]: unknown;
}

interface TabbedCardTab {
  card?: LovelaceCardConfig;
  attributes?: TabAttributes;
  styles?: Styles;
  [key: string]: unknown;
}

interface TabbedCardConfig extends LovelaceCardConfig {
  tabs?: TabbedCardTab[];
  options?: { defaultTabIndex?: number; [key: string]: unknown };
  attributes?: TabAttributes;
  styles?: Styles;
}

const FLAGS = [
  "stacked",
  "minWidth",
  "isMinWidthIndicator",
  "isFadingIndicator",
] as const;

// Form field name -> CSS custom property the card reads.
const STYLE_FIELDS = {
  active_color: "--mdc-theme-primary",
  inactive_color: "--mdc-tab-text-label-color-default",
  label_size: "--mdc-typography-button-font-size",
  tab_height: "--mdc-tab-height",
  icon_size: "--mdc-icon-size",
} as const;

type StyleField = keyof typeof STYLE_FIELDS;
const STYLE_FIELD_NAMES = Object.keys(STYLE_FIELDS) as StyleField[];
const KNOWN_STYLE_PROPS = new Set<string>(Object.values(STYLE_FIELDS));

const styleSchema = (name: string): HaFormSchema => ({
  type: "expandable",
  name,
  iconPath: mdiPalette,
  flatten: true,
  schema: [
    {
      type: "grid",
      name: "",
      schema: STYLE_FIELD_NAMES.map((field) => ({
        name: field,
        selector: { text: {} },
      })),
    },
    { name: "other_styles", selector: { object: {} } },
  ],
});

const blankCard = (): LovelaceCardConfig => ({ type: "markdown", content: "" });

@customElement("hui-tabbed-card-editor")
export class HuiTabbedCardEditor
  extends LitElement
  implements LovelaceCardEditor
{
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ attribute: false }) public lovelace?: LovelaceConfig;

  @storage({
    key: "dashboardCardClipboard",
    state: false,
    subscribe: false,
    storage: "sessionStorage",
  })
  protected _clipboard?: LovelaceCardConfig;

  @state() private _config?: TabbedCardConfig;

  @state() private _selected = 0;

  @state() private _GUImode = true;

  @state() private _guiModeAvailable? = true;

  // A stable key per tab, so a tab keeps its card editor when tabs move.
  private _keys: string[] = [];

  @query("hui-card-element-editor")
  private _cardEditorEl?: HuiCardElementEditor;

  public setConfig(config: Readonly<TabbedCardConfig>): void {
    const tabs = Array.isArray(config.tabs) ? config.tabs : [];
    while (this._keys.length < tabs.length) {
      this._keys.push(Math.random().toString(36).slice(2));
    }
    this._keys.length = tabs.length;
    this._config = { ...config, tabs };
    if (this._selected > tabs.length) {
      this._selected = tabs.length;
    }
  }

  public focusYamlEditor() {
    this._cardEditorEl?.focusYamlEditor();
  }

  private get _tabs(): TabbedCardTab[] {
    return this._config?.tabs ?? [];
  }

  private _tabName(index: number): string {
    return (
      this._tabs[index]?.attributes?.label ||
      this.hass!.localize("ui.panel.lovelace.editor.card.tabbed.new_tab", {
        number: index + 1,
      })
    );
  }

  // ---- Whole-card form ----------------------------------------------------

  private _cardSchema = memoizeOne(
    (tabNames: string[]): readonly HaFormSchema[] => [
      {
        name: "defaultTabIndex",
        selector: {
          select: {
            mode: "dropdown",
            options: tabNames.map((label, i) => ({
              value: String(i),
              label: `${i + 1} · ${label}`,
            })),
          },
        },
      },
      {
        type: "expandable",
        name: "all_tabs",
        iconPath: mdiTab,
        flatten: true,
        schema: [
          { name: "icon", selector: { icon: {} } },
          {
            type: "grid",
            name: "",
            schema: FLAGS.map((flag) => ({
              name: flag,
              selector: { boolean: {} },
            })),
          },
        ],
      },
      styleSchema("all_styles"),
    ]
  );

  private _cardData(): Record<string, unknown> {
    const config = this._config!;
    const attributes = config.attributes ?? {};
    const data: Record<string, unknown> = {
      defaultTabIndex: String(config.options?.defaultTabIndex ?? 0),
      icon: attributes.icon,
      ...this._styleData(config.styles),
    };
    for (const flag of FLAGS) {
      // Off is the default, so it is left out and not counted as set.
      data[flag] = attributes[flag] === true ? true : undefined;
    }
    return data;
  }

  private _cardChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const value = ev.detail.value as Record<string, unknown>;
    const next: TabbedCardConfig = { ...this._config! };

    const options = { ...(next.options ?? {}) };
    const index = Number(value.defaultTabIndex);
    if (Number.isInteger(index) && index > 0) {
      options.defaultTabIndex = index;
    } else {
      delete options.defaultTabIndex;
    }
    setOrDelete(next, "options", options);

    const attributes: TabAttributes = { ...(next.attributes ?? {}) };
    setOrDelete(attributes, "icon", value.icon || undefined);
    for (const flag of FLAGS) {
      setOrDelete(attributes, flag, value[flag] === true ? true : undefined);
    }
    setOrDelete(next, "attributes", attributes);
    setOrDelete(next, "styles", this._stylesFrom(value));

    this._update(next);
  }

  // ---- Selected-tab form --------------------------------------------------

  private _tabSchema = memoizeOne((): readonly HaFormSchema[] => {
    const choice = (name: string): HaFormSchema => ({
      name,
      // Following all tabs is the default, so it is not counted as set.
      default: "inherit",
      selector: {
        select: {
          mode: "dropdown",
          options: ["inherit", "on", "off"].map((value) => ({
            value,
            label: this.hass!.localize(
              `ui.panel.lovelace.editor.card.tabbed.flag_${value}` as LocalizeKeys
            ),
          })),
        },
      },
    });
    return [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "label", selector: { text: {} } },
          { name: "tab_icon", selector: { icon: {} } },
        ],
      },
      {
        type: "expandable",
        name: "tab_look",
        iconPath: mdiTab,
        flatten: true,
        schema: [
          {
            type: "grid",
            name: "",
            schema: FLAGS.map(choice),
          },
        ],
      },
      styleSchema("tab_styles"),
    ];
  });

  private _tabData(index: number): Record<string, unknown> {
    const tab = this._tabs[index] ?? {};
    const attributes = tab.attributes ?? {};
    const data: Record<string, unknown> = {
      label: attributes.label,
      tab_icon: attributes.icon,
      ...this._styleData(tab.styles),
    };
    for (const flag of FLAGS) {
      data[flag] =
        attributes[flag] === true
          ? "on"
          : attributes[flag] === false
            ? "off"
            : "inherit";
    }
    return data;
  }

  private _tabChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const value = ev.detail.value as Record<string, unknown>;
    const index = this._selected;
    const tabs = [...this._tabs];
    const tab: TabbedCardTab = { ...(tabs[index] ?? {}) };

    const attributes: TabAttributes = { ...(tab.attributes ?? {}) };
    setOrDelete(attributes, "label", value.label || undefined);
    setOrDelete(attributes, "icon", value.tab_icon || undefined);
    for (const flag of FLAGS) {
      setOrDelete(
        attributes,
        flag,
        value[flag] === "on" ? true : value[flag] === "off" ? false : undefined
      );
    }
    setOrDelete(tab, "attributes", attributes);
    setOrDelete(tab, "styles", this._stylesFrom(value));

    tabs[index] = tab;
    this._update({ ...this._config!, tabs });
  }

  // ---- Styles mapping -----------------------------------------------------

  private _styleData(styles?: Styles): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    for (const field of STYLE_FIELD_NAMES) {
      data[field] = styles?.[STYLE_FIELDS[field]];
    }
    const other = Object.fromEntries(
      Object.entries(styles ?? {}).filter(
        ([key]) => !KNOWN_STYLE_PROPS.has(key)
      )
    );
    data.other_styles = Object.keys(other).length ? other : undefined;
    return data;
  }

  private _stylesFrom(value: Record<string, unknown>): Styles | undefined {
    const styles: Styles = {};
    const other = value.other_styles;
    if (other && typeof other === "object" && !Array.isArray(other)) {
      for (const [key, val] of Object.entries(other)) {
        if (!KNOWN_STYLE_PROPS.has(key) && val != null && val !== "") {
          styles[key] = String(val);
        }
      }
    }
    for (const field of STYLE_FIELD_NAMES) {
      const val = value[field];
      if (typeof val === "string" && val.trim()) {
        styles[STYLE_FIELDS[field]] = val.trim();
      }
    }
    return Object.keys(styles).length ? styles : undefined;
  }

  // ---- Tab list actions ---------------------------------------------------

  private _update(config: TabbedCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _setTabs(tabs: TabbedCardTab[], keys: string[], selected: number) {
    this._keys = keys;
    this._selected = selected;
    const next: TabbedCardConfig = { ...this._config!, tabs };
    // Keep the tab shown first pointing at a tab that still exists.
    const first = next.options?.defaultTabIndex;
    if (typeof first === "number" && first >= tabs.length) {
      const options = { ...next.options };
      delete options.defaultTabIndex;
      setOrDelete(next, "options", options);
    }
    this._update(next);
  }

  private _handleSelectedTab(ev: CustomEvent): void {
    const index = parseInt(ev.detail.name, 10);
    if (Number.isNaN(index) || index === this._selected) {
      return;
    }
    this._GUImode = true;
    this._guiModeAvailable = true;
    this._selected = index;
  }

  private _handleAddTab(): void {
    this._GUImode = true;
    this._guiModeAvailable = true;
    this._selected = this._tabs.length;
  }

  private _handleCardPicked(ev: HASSDomEvent<ConfigChangedEvent>): void {
    ev.stopPropagation();
    const card = ev.detail.config as LovelaceCardConfig;
    const tabs = [
      ...this._tabs,
      {
        card,
        attributes: {
          label: this.hass!.localize(
            "ui.panel.lovelace.editor.card.tabbed.new_tab",
            { number: this._tabs.length + 1 }
          ),
        },
      },
    ];
    this._setTabs(
      tabs,
      [...this._keys, Math.random().toString(36).slice(2)],
      tabs.length - 1
    );
  }

  private _handleCardChanged(ev: HASSDomEvent<ConfigChangedEvent>): void {
    ev.stopPropagation();
    const tabs = [...this._tabs];
    tabs[this._selected] = {
      ...tabs[this._selected],
      card: ev.detail.config as LovelaceCardConfig,
    };
    this._guiModeAvailable = ev.detail.guiModeAvailable;
    this._update({ ...this._config!, tabs });
  }

  private _handleGUIModeChanged(ev: HASSDomEvent<GUIModeChangedEvent>): void {
    ev.stopPropagation();
    this._GUImode = ev.detail.guiMode;
    this._guiModeAvailable = ev.detail.guiModeAvailable;
  }

  private _toggleMode(): void {
    this._cardEditorEl?.toggleMode();
  }

  private _handleMove(ev: Event): void {
    const move = (ev.currentTarget as unknown as { move: number }).move;
    const from = this._selected;
    const to = from + move;
    const tabs = [...this._tabs];
    const keys = [...this._keys];
    tabs.splice(to, 0, tabs.splice(from, 1)[0]);
    keys.splice(to, 0, keys.splice(from, 1)[0]);
    this._setTabs(tabs, keys, to);
  }

  private _handleDuplicate(): void {
    const from = this._selected;
    const copy = deepClone(this._tabs[from]) as TabbedCardTab;
    const tabs = [...this._tabs];
    const keys = [...this._keys];
    tabs.splice(from + 1, 0, copy);
    keys.splice(from + 1, 0, Math.random().toString(36).slice(2));
    this._setTabs(tabs, keys, from + 1);
  }

  private _handleCopy(): void {
    const card = this._tabs[this._selected]?.card;
    if (card) {
      this._clipboard = deepClone(card);
    }
  }

  private _handleCut(): void {
    this._handleCopy();
    this._handleDelete();
  }

  private _handleDelete(): void {
    const tabs = [...this._tabs];
    const keys = [...this._keys];
    tabs.splice(this._selected, 1);
    keys.splice(this._selected, 1);
    this._setTabs(tabs, keys, Math.max(0, this._selected - 1));
  }

  // ---- Render -------------------------------------------------------------

  private _computeLabel = (schema: HaFormSchema) =>
    this.hass!.localize(
      `ui.panel.lovelace.editor.card.tabbed.${schema.name}` as LocalizeKeys
    ) || schema.name;

  private _computeHelper = (schema: HaFormSchema) =>
    schema.name in STYLE_FIELDS || schema.name === "other_styles"
      ? this.hass!.localize(
          `ui.panel.lovelace.editor.card.tabbed.${schema.name}_helper` as LocalizeKeys
        )
      : undefined;

  protected render() {
    if (!this.hass || !this._config) {
      return nothing;
    }
    const tabs = this._tabs;
    const selected = this._selected;
    const names = tabs.map((_tab, i) => this._tabName(i));
    const isGuiMode = !this._cardEditorEl || this._GUImode;
    const loc = (key: string) =>
      this.hass!.localize(key as LocalizeKeys) as string;

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this._cardData()}
        .schema=${this._cardSchema(names)}
        .computeLabel=${this._computeLabel}
        .computeHelper=${this._computeHelper}
        @value-changed=${this._cardChanged}
      ></ha-form>

      <div class="card-config">
        <div class="toolbar">
          <ha-tab-group @wa-tab-show=${this._handleSelectedTab}>
            ${tabs.map((tab, i) => {
              const icon =
                tab.attributes?.icon ?? this._config!.attributes?.icon;
              return html`<ha-tab-group-tab
                slot="nav"
                .panel=${String(i)}
                .active=${i === selected}
              >
                ${icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing}
                <span class="tab-name">${names[i]}</span>
              </ha-tab-group-tab>`;
            })}
          </ha-tab-group>
          <ha-icon-button
            .label=${loc("ui.panel.lovelace.editor.card.tabbed.add_tab")}
            .path=${mdiPlus}
            @click=${this._handleAddTab}
          ></ha-icon-button>
        </div>

        <div id="editor">
          ${
            selected < tabs.length
              ? html`
                  <div id="card-options">
                    <ha-icon-button
                      class="gui-mode-button"
                      @click=${this._toggleMode}
                      .disabled=${!this._guiModeAvailable}
                      .label=${loc(
                        isGuiMode
                          ? "ui.panel.lovelace.editor.edit_card.show_code_editor"
                          : "ui.panel.lovelace.editor.edit_card.show_visual_editor"
                      )}
                      .path=${isGuiMode ? mdiCodeBraces : mdiListBoxOutline}
                    ></ha-icon-button>
                    <ha-icon-button-arrow-prev
                      .disabled=${selected === 0}
                      .label=${loc("ui.panel.lovelace.editor.edit_card.move_before")}
                      @click=${this._handleMove}
                      .move=${-1}
                    ></ha-icon-button-arrow-prev>
                    <ha-icon-button-arrow-next
                      .disabled=${selected === tabs.length - 1}
                      .label=${loc("ui.panel.lovelace.editor.edit_card.move_after")}
                      @click=${this._handleMove}
                      .move=${1}
                    ></ha-icon-button-arrow-next>
                    <ha-icon-button
                      .label=${loc("ui.panel.lovelace.editor.card.tabbed.duplicate_tab")}
                      .path=${mdiContentDuplicate}
                      @click=${this._handleDuplicate}
                    ></ha-icon-button>
                    <ha-icon-button
                      .label=${loc("ui.panel.lovelace.editor.edit_card.copy")}
                      .path=${mdiContentCopy}
                      @click=${this._handleCopy}
                    ></ha-icon-button>
                    <ha-icon-button
                      .label=${loc("ui.panel.lovelace.editor.edit_card.cut")}
                      .path=${mdiContentCut}
                      @click=${this._handleCut}
                    ></ha-icon-button>
                    <ha-icon-button
                      .label=${loc("ui.panel.lovelace.editor.card.tabbed.delete_tab")}
                      .path=${mdiDelete}
                      @click=${this._handleDelete}
                    ></ha-icon-button>
                  </div>

                  <ha-form
                    class="tab-form"
                    .hass=${this.hass}
                    .data=${this._tabData(selected)}
                    .schema=${this._tabSchema()}
                    .computeLabel=${this._computeLabel}
                    .computeHelper=${this._computeHelper}
                    @value-changed=${this._tabChanged}
                  ></ha-form>

                  <h3 class="card-heading">
                    ${loc("ui.panel.lovelace.editor.card.tabbed.tab_card")}
                  </h3>
                  ${keyed(
                    this._keys[selected],
                    html`<hui-card-element-editor
                      .hass=${this.hass}
                      .value=${tabs[selected].card ?? blankCard()}
                      .lovelace=${this.lovelace}
                      @config-changed=${this._handleCardChanged}
                      @GUImode-changed=${this._handleGUIModeChanged}
                    ></hui-card-element-editor>`
                  )}
                `
              : html`
                  <p class="picker-hint">
                    ${loc("ui.panel.lovelace.editor.card.tabbed.pick_card")}
                  </p>
                  <hui-card-picker
                    .hass=${this.hass}
                    .lovelace=${this.lovelace}
                    @config-changed=${this._handleCardPicked}
                  ></hui-card-picker>
                `
          }
        </div>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return [
      configElementStyle,
      css`
        .card-config {
          margin-top: var(--ha-space-4, 16px);
        }
        .toolbar {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        ha-tab-group {
          flex-grow: 1;
          min-width: 0;
          --ha-tab-track-color: var(--card-background-color);
        }
        ha-tab-group-tab ha-icon {
          --mdc-icon-size: 18px;
          margin-inline-end: var(--ha-space-1, 4px);
        }
        .tab-name {
          max-width: 14ch;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        #card-options {
          display: flex;
          flex-wrap: wrap;
          justify-content: flex-end;
          width: 100%;
        }
        #editor {
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-md, 8px);
          padding: var(--ha-space-3, 12px);
        }
        @media (max-width: 450px) {
          #editor {
            margin: 0 -12px;
          }
        }
        .gui-mode-button {
          margin-inline-end: auto;
          margin-inline-start: initial;
        }
        .tab-form {
          display: block;
          margin-bottom: var(--ha-space-4, 16px);
        }
        .card-heading {
          margin: 0 0 var(--ha-space-2, 8px);
          font-size: var(--ha-font-size-m, 14px);
          font-weight: var(--ha-font-weight-medium, 500);
          color: var(--secondary-text-color);
        }
        .picker-hint {
          margin: 0 0 var(--ha-space-3, 12px);
          color: var(--secondary-text-color);
        }
      `,
    ];
  }
}

function setOrDelete<T extends object>(
  target: T,
  key: string,
  value: unknown
): void {
  const record = target as Record<string, unknown>;
  const empty =
    value === undefined ||
    (typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      !Object.keys(value).length);
  if (empty) {
    delete record[key];
  } else {
    record[key] = value;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hui-tabbed-card-editor": HuiTabbedCardEditor;
  }
}
