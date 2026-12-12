import type { CSSResultGroup, TemplateResult } from "lit";
import { css, html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators";
import {
  BESIDE_MENU_STORAGE_KEY,
  readBesideMenu,
  resetBeside,
  writeBesideMenu,
} from "../../common/beside/beside-state";
import { getStorage } from "../../common/decorators/storage";
import { LanguageModeController } from "../../common/language-mode/language-mode-controller";
import "../../components/ha-button";
import "../../components/ha-switch";
import "../../components/item/ha-row-item";
import type { HomeAssistant } from "../../types";
import { showToast } from "../../util/toast";
import { profileRowStyle } from "./profile-row-style";

/**
 * @element ha-beside-pages-row
 *
 * @summary
 * The settings of pages beside: whether the tab menu offers Open beside, and
 * a reset that closes every page beside and forgets their layout. It reads
 * and writes the same stored values as the tab menu and the side workspace,
 * so a change shows at once.
 */
@customElement("ha-beside-pages-row")
class HaBesidePagesRow extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _menu = readBesideMenu();

  private _lang = new LanguageModeController(this);

  private _refresh = () => {
    this._menu = readBesideMenu();
  };

  public connectedCallback(): void {
    super.connectedCallback();
    getStorage().subscribeChanges(BESIDE_MENU_STORAGE_KEY, this._refresh);
    this._refresh();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    getStorage().unsubscribeChanges(BESIDE_MENU_STORAGE_KEY, this._refresh);
  }

  private _t(key: string): string {
    return this._lang.text(this.hass.localize, `ui.page_tabs.beside.${key}`);
  }

  protected render(): TemplateResult {
    return html`
      <ha-row-item>
        <span slot="headline">${this._t("setting_header")}</span>
        <span slot="supporting-text">${this._t("setting_description")}</span>
      </ha-row-item>
      <ha-row-item class="inner">
        <span slot="headline">${this._t("menu_header")}</span>
        <span slot="supporting-text">${this._t("menu_description")}</span>
        <ha-switch
          slot="end"
          .checked=${this._menu}
          aria-label=${this._t("menu_header")}
          @change=${this._menuChanged}
        ></ha-switch>
      </ha-row-item>
      <ha-row-item class="inner">
        <span slot="headline">${this._t("reset_header")}</span>
        <span slot="supporting-text">${this._t("reset_description")}</span>
        <ha-button
          slot="end"
          appearance="filled"
          variant="neutral"
          size="s"
          @click=${this._reset}
          >${this._t("reset_button")}</ha-button
        >
      </ha-row-item>
    `;
  }

  private _menuChanged(ev: Event) {
    writeBesideMenu((ev.target as HTMLInputElement).checked);
  }

  private _reset() {
    resetBeside();
    showToast(this, { message: this._t("reset_done") });
  }

  static styles: CSSResultGroup = [
    profileRowStyle,
    css`
      ha-row-item.inner {
        padding-inline-start: var(--ha-space-4);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-beside-pages-row": HaBesidePagesRow;
  }
}
