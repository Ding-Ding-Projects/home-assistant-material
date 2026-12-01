import type { CSSResultGroup } from "lit";
import { css, html, nothing } from "lit";
import { customElement } from "lit/decorators";
import { fireEvent } from "../../../../common/dom/fire_event";
import type { LocalizeKeys } from "../../../../common/translations/localize";
import type { HaFormSchema } from "../../../../components/ha-form/types";
import "../../../../components/ha-form/ha-form";
import type { LovelaceCardConfig } from "../../../../data/lovelace/config/card";
import type { StackCardConfig } from "../../cards/types";
import { HuiStackCardEditor } from "./hui-stack-card-editor";

/**
 * Visual editor for the community tabbed card (`custom:tabbed-card`).
 *
 * The card ships without a visual editor of its own, so dashboards fell back
 * to YAML only. This editor reuses the stack card editor for the tab cards
 * (add, pick, move, copy, cut, delete, nested visual editing) and adds the
 * per-tab label and icon plus the default tab.
 *
 * Config shape (unknown keys on the card and on each tab are preserved):
 *   type: custom:tabbed-card
 *   options: { defaultTabIndex: 0 }
 *   tabs:
 *     - card: { ... }
 *       attributes: { label: "Lights", icon: "mdi:lightbulb" }
 */

export const TABBED_CARD_TYPE = "custom:tabbed-card";

interface TabbedCardTab {
  card?: LovelaceCardConfig;
  attributes?: { label?: string; icon?: string; [key: string]: unknown };
  [key: string]: unknown;
}

interface TabbedCardConfig extends LovelaceCardConfig {
  tabs?: TabbedCardTab[];
  options?: { defaultTabIndex?: number; [key: string]: unknown };
}

type TabMeta = Omit<TabbedCardTab, "card">;

const CARD_SCHEMA: readonly HaFormSchema[] = [
  {
    name: "defaultTabIndex",
    selector: { number: { min: 1, mode: "box" } },
  },
];

const TAB_SCHEMA: readonly HaFormSchema[] = [
  {
    type: "grid",
    name: "",
    schema: [
      { name: "label", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ],
  },
];

@customElement("hui-tabbed-card-editor")
export class HuiTabbedCardEditor extends HuiStackCardEditor {
  private _tabbed?: TabbedCardConfig;

  private _meta: TabMeta[] = [];

  protected _schema: readonly HaFormSchema[] = CARD_SCHEMA;

  public setConfig(config: Readonly<TabbedCardConfig>): void {
    const tabs = Array.isArray(config.tabs) ? config.tabs : [];
    this._tabbed = config;
    this._meta = tabs.map(({ card: _card, ...rest }) => rest);
    this._config = {
      type: config.type,
      cards: tabs.map((tab) => tab.card ?? { type: "markdown", content: "" }),
    } as StackCardConfig;
  }

  // The stack editor fires config-changed with its own { cards } shape.
  // Translate every event it fires on itself back into the tabbed shape.
  public dispatchEvent(ev: Event): boolean {
    if (ev.type === "config-changed" && ev.target === null) {
      const detail = (ev as CustomEvent).detail as
        { config?: StackCardConfig } | undefined;
      if (detail?.config && Array.isArray(detail.config.cards)) {
        detail.config = this._toTabbed(
          detail.config.cards
        ) as unknown as StackCardConfig;
      }
    }
    return super.dispatchEvent(ev);
  }

  private _toTabbed(cards: LovelaceCardConfig[]): TabbedCardConfig {
    this._tabbed = {
      ...this._tabbed!,
      tabs: cards.map((card, i) => ({ ...(this._meta[i] ?? {}), card })),
    };
    return this._tabbed;
  }

  protected formData(): object {
    const index = this._tabbed?.options?.defaultTabIndex;
    return { defaultTabIndex: typeof index === "number" ? index + 1 : 1 };
  }

  protected _valueChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const value = ev.detail.value as { defaultTabIndex?: number };
    const options = { ...(this._tabbed?.options ?? {}) };
    const tab = Number(value.defaultTabIndex);
    if (Number.isFinite(tab) && tab > 1) {
      options.defaultTabIndex = Math.floor(tab) - 1;
    } else {
      delete options.defaultTabIndex;
    }
    const next: TabbedCardConfig = { ...this._tabbed!, options };
    if (!Object.keys(options).length) {
      delete next.options;
    }
    this._tabbed = next;
    fireEvent(this, "config-changed", {
      config: this._config!,
    });
  }

  protected _computeLabelCallback = (schema: HaFormSchema) =>
    this.hass!.localize(
      `ui.panel.lovelace.editor.card.tabbed.${schema.name}` as LocalizeKeys
    ) || schema.name;

  protected _handleCardPicked(ev) {
    this._meta = [
      ...this._meta,
      {
        attributes: {
          label: this.hass!.localize(
            "ui.panel.lovelace.editor.card.tabbed.new_tab",
            { number: this._meta.length + 1 }
          ),
        },
      },
    ];
    super._handleCardPicked(ev);
  }

  protected _handleDeleteCard() {
    const meta = [...this._meta];
    meta.splice(this._selectedCard, 1);
    this._meta = meta;
    super._handleDeleteCard();
  }

  protected _handleMove(ev: Event) {
    const move = (ev.currentTarget as unknown as { move: number }).move;
    const meta = [...this._meta];
    const [item] = meta.splice(this._selectedCard, 1);
    meta.splice(this._selectedCard + move, 0, item ?? {});
    this._meta = meta;
    super._handleMove(ev);
  }

  private _tabChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const index = this._selectedCard;
    const value = ev.detail.value as { label?: string; icon?: string };
    const meta = [...this._meta];
    const attributes = { ...(meta[index]?.attributes ?? {}) };
    for (const key of ["label", "icon"] as const) {
      if (value[key]) {
        attributes[key] = value[key];
      } else {
        delete attributes[key];
      }
    }
    meta[index] = { ...(meta[index] ?? {}), attributes };
    this._meta = meta;
    fireEvent(this, "config-changed", { config: this._config! });
    this.requestUpdate();
  }

  protected render() {
    if (!this.hass || !this._config) {
      return nothing;
    }
    const index = this._selectedCard;
    const hasTab = index < this._config.cards.length;
    const attributes: { label?: string; icon?: string } =
      this._meta[index]?.attributes ?? {};
    return html`
      ${super.render()}
      ${
        hasTab
          ? html`
              <div class="tab-options">
                <ha-form
                  .hass=${this.hass}
                  .data=${{ label: attributes.label, icon: attributes.icon }}
                  .schema=${TAB_SCHEMA}
                  .computeLabel=${this._computeLabelCallback}
                  @value-changed=${this._tabChanged}
                ></ha-form>
              </div>
            `
          : nothing
      }
    `;
  }

  static get styles(): CSSResultGroup {
    return [
      super.styles,
      css`
        .tab-options {
          margin-top: var(--ha-space-3, 12px);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hui-tabbed-card-editor": HuiTabbedCardEditor;
  }
}
