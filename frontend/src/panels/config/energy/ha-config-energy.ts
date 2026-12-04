import "../../../layouts/hass-error-screen";
import {
  mdiDotsVertical,
  mdiDownload,
  mdiEye,
  mdiEyeOff,
  mdiLightningBolt,
  mdiViewDashboardEdit,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import type { HASSDomEvent } from "../../../common/dom/fire_event";
import { navigate } from "../../../common/navigate";
import type {
  EnergyPreferencesValidation,
  EnergyInfo,
  EnergyPreferences,
} from "../../../data/energy";
import {
  getEnergyPreferenceValidation,
  getEnergyInfo,
  getEnergyPreferences,
  getReferencedStatisticIds,
} from "../../../data/energy";
import type { StatisticsMetaData } from "../../../data/recorder";
import { getStatisticMetadata } from "../../../data/recorder";
import "../../../layouts/hass-loading-screen";
import "../../../layouts/hass-subpage";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-svg-icon";
import "./components/ha-energy-color-settings";
import "./components/ha-energy-device-settings";
import "./components/ha-energy-device-settings-water-gas";
import "./components/ha-energy-grid-settings";
import "./components/ha-energy-solar-settings";
import "./components/ha-energy-home-settings";
import "./components/ha-energy-battery-settings";
import "./components/ha-energy-gas-settings";
import "./components/ha-energy-water-settings";
import "./components/ha-energy-suggestions";
import "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import { fileDownload } from "../../../util/file_download";
import { showToast } from "../../../util/toast";
import { showEnergyCustomiseDialog } from "./dialogs/show-dialog-energy-customise";

const INITIAL_CONFIG: EnergyPreferences = {
  energy_sources: [],
  device_consumption: [],
  device_consumption_water: [],
  device_consumption_gas: [],
};

// The addresses /config/energy/<section> keep working: each one scrolls its
// section of the page into view.
const SECTIONS = ["electricity", "gas", "water"] as const;

// Editor pages are at <tab>/<kind>/<key>, with `new` as the key of a new item
const EDITOR_KINDS: Record<string, string[]> = {
  electricity: ["grid", "solar", "home", "battery", "device"],
  gas: ["gas", "device"],
  water: ["water", "device"],
};

@customElement("ha-config-energy")
class HaConfigEnergy extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ attribute: false }) public route!: Route;

  @state() private _info?: EnergyInfo;

  @state() private _preferences?: EnergyPreferences;

  @state() private _validationResult?: EnergyPreferencesValidation;

  @state() private _error?: string;

  @state() private _statsMetadata?: Record<string, StatisticsMetaData>;

  // Dismissed meters on the current tab, as counted by the suggestions card
  @state() private _dismissedSuggestions = 0;

  @state() private _showDismissedSuggestions = false;

  private get _currTab(): (typeof SECTIONS)[number] {
    const tab = this.route.path.split("/")[1];
    return SECTIONS.find((section) => section === tab) ?? SECTIONS[0];
  }

  protected willUpdate(changedProperties: PropertyValues<this>) {
    if (changedProperties.has("route")) {
      const [, tab, kind, ...key] = this.route.path.split("/");
      const oldTab = changedProperties.get("route")?.path.split("/")[1];
      if (oldTab !== undefined && oldTab !== tab) {
        this._showDismissedSuggestions = false;
      }
      if (!tab || !SECTIONS.some((section) => section === tab)) {
        navigate(`${this.route.prefix}/electricity${location.search}`, {
          replace: true,
          keepDialogs: true,
        });
      } else if (
        kind &&
        (!key.join("/") || !EDITOR_KINDS[tab].includes(kind))
      ) {
        navigate(`${this.route.prefix}/${tab}${location.search}`, {
          replace: true,
          keepDialogs: true,
        });
      }
    }
  }

  protected firstUpdated() {
    this._fetchConfig();
  }

  protected updated(changedProperties: PropertyValues<this>) {
    super.updated(changedProperties);
    // Scroll back to the source section when leaving its editor page.
    if (this.route.path.split("/")[2]) {
      this._scrolledTo = undefined;
      return;
    }
    if (!this._preferences || this._scrolledTo === this._currTab) {
      return;
    }
    this._scrolledTo = this._currTab;
    if (this._currTab !== "electricity") {
      this.shadowRoot?.getElementById(this._currTab)?.scrollIntoView();
    }
  }

  private _scrolledTo?: string;

  protected render(): TemplateResult | typeof nothing {
    if (!this._preferences && !this._error) {
      return html`<hass-loading-screen
        .hass=${this.hass}
        .narrow=${this.narrow}
      ></hass-loading-screen>`;
    }

    if (this._error) {
      return html`<hass-error-screen
        .hass=${this.hass}
        .narrow=${this.narrow}
        .error=${this._error}
      ></hass-error-screen>`;
    }

    const [, , kind, ...key] = this.route.path.split("/");
    if (kind) {
      // The page labels statistics with their metadata
      return this._statsMetadata
        ? this._renderEditorPage(kind, decodeURIComponent(key.join("/")))
        : html`<hass-loading-screen
            .hass=${this.hass}
            .narrow=${this.narrow}
          ></hass-loading-screen>`;
    }

    return html`
      <hass-subpage
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config/lovelace/dashboards"
        .header=${this.hass.localize("ui.panel.config.energy.caption")}
      >
        <div slot="toolbar-icon" class="toolbar-icons">
          <ha-icon-button
            .path=${mdiViewDashboardEdit}
            .label=${this.hass.localize(
              "ui.panel.config.energy.customise.toolbar_action"
            )}
            @click=${this._customise}
          ></ha-icon-button>
          <ha-icon-button
            .path=${mdiDownload}
            .label=${this.hass.localize(
              "ui.panel.config.devices.download_diagnostics"
            )}
            @click=${this._downloadDiagnostics}
          ></ha-icon-button>
          ${
            this._dismissedSuggestions
              ? html`<ha-dropdown
                  @wa-select=${this._toggleDismissedSuggestions}
                >
                  <ha-icon-button
                    slot="trigger"
                    .label=${this.hass.localize("ui.common.menu")}
                    .path=${mdiDotsVertical}
                  ></ha-icon-button>
                  <ha-dropdown-item value="toggle_dismissed">
                    <ha-svg-icon
                      slot="icon"
                      .path=${this._showDismissedSuggestions ? mdiEyeOff : mdiEye}
                    ></ha-svg-icon>
                    ${
                      this._showDismissedSuggestions
                        ? this.hass.localize(
                            "ui.panel.config.energy.suggestions.hide_dismissed"
                          )
                        : this.hass.localize(
                            "ui.panel.config.energy.suggestions.show_dismissed",
                            { count: this._dismissedSuggestions }
                          )
                    }
                  </ha-dropdown-item>
                </ha-dropdown>`
              : nothing
          }
        </div>
        <div class="page">
          <div class="intro">
            <h2>${this.hass.localize("ui.panel.config.energy.title")}</h2>
            <p>${this.hass.localize("ui.panel.config.energy.summary")}</p>
          </div>
          <ha-energy-suggestions
            page
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${`${this.route.prefix}/${this._currTab}`}
            .tab=${this._currTab}
            .showDismissed=${this._showDismissedSuggestions}
            @energy-suggestions-dismissed-count=${this._dismissedSuggestionsChanged}
          ></ha-energy-suggestions>
          ${SECTIONS.map(
            (section) => html`
              <section
                class="cards"
                id=${section}
                aria-label=${this.hass.localize(
                  `ui.panel.config.energy.tabs.${section}`
                )}
              >
                ${this._renderTabContent(section)}
              </section>
            `
          )}
          <div class="cards">
            <ha-energy-color-settings
              page
              .hass=${this.hass}
              .preferences=${this._preferences!}
              .statsMetadata=${this._statsMetadata}
              @value-changed=${this._prefsChanged}
            ></ha-energy-color-settings>
          </div>
          <div class="footer">
            <p>
              ${this.hass.localize("ui.panel.config.energy.new_device_info")}
            </p>
            <ha-button appearance="filled" @click=${this._openDashboard}>
              <ha-svg-icon slot="start" .path=${mdiLightningBolt}></ha-svg-icon>
              ${this.hass.localize("ui.panel.config.energy.open_dashboard")}
            </ha-button>
          </div>
        </div>
      </hass-subpage>
    `;
  }

  private _openDashboard() {
    navigate("/energy");
  }

  private _renderTabContent(
    section: (typeof SECTIONS)[number]
  ): TemplateResult {
    const listPath = `${this.route.prefix}/${section}`;
    switch (section) {
      case "electricity":
        return html`
          <ha-energy-grid-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-grid-settings>
          <ha-energy-solar-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            .info=${this._info}
            @value-changed=${this._prefsChanged}
          ></ha-energy-solar-settings>
          <ha-energy-home-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-home-settings>
          <ha-energy-battery-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-battery-settings>
          <ha-energy-device-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-device-settings>
        `;
      case "gas":
        return html`
          <ha-energy-gas-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-gas-settings>
          <ha-energy-device-settings-water-gas
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .resource=${"gas"}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-device-settings-water-gas>
        `;
      case "water":
        return html`
          <ha-energy-water-settings
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-water-settings>
          <ha-energy-device-settings-water-gas
            page
            .narrow=${this.narrow}
            .hass=${this.hass}
            .resource=${"water"}
            .preferences=${this._preferences!}
            .listPath=${listPath}
            .statsMetadata=${this._statsMetadata}
            .validationResult=${this._validationResult}
            @value-changed=${this._prefsChanged}
          ></ha-energy-device-settings-water-gas>
        `;
    }
  }

  private _renderEditorPage(kind: string, key: string) {
    const listPath = `${this.route.prefix}/${this._currTab}`;
    switch (`${this._currTab}/${kind}`) {
      case "electricity/grid":
        return html`<ha-energy-grid-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-grid-settings>`;
      case "electricity/solar":
        return html`<ha-energy-solar-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .info=${this._info}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-solar-settings>`;
      case "electricity/home":
        return html`<ha-energy-home-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-home-settings>`;
      case "electricity/battery":
        return html`<ha-energy-battery-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-battery-settings>`;
      case "electricity/device":
        return html`<ha-energy-device-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-device-settings>`;
      case "gas/gas":
        return html`<ha-energy-gas-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-gas-settings>`;
      case "water/water":
        return html`<ha-energy-water-settings
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-water-settings>`;
      case "gas/device":
        return html`<ha-energy-device-settings-water-gas
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .resource=${"gas"}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-device-settings-water-gas>`;
      case "water/device":
        return html`<ha-energy-device-settings-water-gas
          class="editor-page"
          .hass=${this.hass}
          .narrow=${this.narrow}
          .resource=${"water"}
          .preferences=${this._preferences!}
          .statsMetadata=${this._statsMetadata}
          .listPath=${listPath}
          .editKey=${key}
          @value-changed=${this._prefsChanged}
        ></ha-energy-device-settings-water-gas>`;
      default:
        return nothing;
    }
  }

  private async _fetchConfig() {
    this._error = undefined;

    const validationPromise = getEnergyPreferenceValidation(this.hass);
    const energyInfoPromise = await getEnergyInfo(this.hass.callWS);
    try {
      this._preferences = await getEnergyPreferences(this.hass.callWS);
    } catch (err: any) {
      if (err.code === "not_found") {
        this._preferences = INITIAL_CONFIG;
      } else {
        this._error = err.message;
      }
    }
    try {
      this._validationResult = await validationPromise;
    } catch (err: any) {
      this._error = err.message;
    }
    this._info = await energyInfoPromise;
    try {
      await this._fetchMetaData();
    } catch (err: any) {
      this._error = err.message;
    }
  }

  private async _prefsChanged(ev: CustomEvent) {
    this._preferences = ev.detail.value;
    this._validationResult = undefined;
    try {
      this._validationResult = await getEnergyPreferenceValidation(this.hass);
    } catch (err: any) {
      this._error = err.message;
    }
    this._info = await getEnergyInfo(this.hass.callWS);
    await this._fetchMetaData();
  }

  private async _fetchMetaData() {
    if (!this._preferences || !this._info) {
      return;
    }
    const statIDs = getReferencedStatisticIds(this._preferences, this._info);
    const statsMetadataArray = await getStatisticMetadata(
      this.hass.callWS,
      statIDs
    );
    const statsMetadata: Record<string, StatisticsMetaData> = {};
    statsMetadataArray.forEach((x) => {
      statsMetadata[x.statistic_id] = x;
    });
    this._statsMetadata = statsMetadata;
  }

  private _dismissedSuggestionsChanged(
    ev: HASSDomEvent<HASSDomEvents["energy-suggestions-dismissed-count"]>
  ) {
    this._dismissedSuggestions = ev.detail.count;
    if (!this._dismissedSuggestions) {
      this._showDismissedSuggestions = false;
    }
  }

  private _toggleDismissedSuggestions() {
    this._showDismissedSuggestions = !this._showDismissedSuggestions;
  }

  private _customise() {
    if (!this._preferences) {
      return;
    }
    showEnergyCustomiseDialog(this, {
      preferences: this._preferences,
      saveCallback: () => {
        showToast(this, {
          message: this.hass.localize("ui.panel.config.energy.customise.saved"),
        });
      },
    });
  }

  private async _downloadDiagnostics() {
    const data = {
      version: this.hass.config.version,
      info: this._info,
      preferences: this._preferences,
      metadata: this._statsMetadata,
      entities: Object.fromEntries(
        Object.keys(this._statsMetadata || {}).map((key) => [
          key,
          this.hass.entities[key],
        ])
      ),
      states: Object.fromEntries(
        Object.keys(this._statsMetadata || {}).map((key) => [
          key,
          this.hass.states[key],
        ])
      ),
      issues: this._validationResult,
    };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    fileDownload(url, "energy_diagnostics.json");
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .toolbar-icons {
          display: flex;
          align-items: center;
        }
        .page {
          box-sizing: border-box;
          max-width: 1100px;
          margin: 0 auto;
          padding: var(--ha-space-4) var(--ha-space-8) var(--ha-space-8);
        }
        :host([narrow]) .page {
          padding: var(--ha-space-2) var(--ha-space-3) var(--ha-space-6);
        }
        .intro {
          margin-bottom: var(--ha-space-4);
        }
        .intro h2 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: var(--ha-font-size-3xl);
          font-weight: var(--ha-font-weight-medium);
          line-height: var(--ha-line-height-condensed);
        }
        .intro p {
          margin: var(--ha-space-1) 0 0;
          color: var(--secondary-text-color);
          line-height: var(--ha-line-height-normal);
        }
        ha-energy-suggestions {
          display: block;
          margin-bottom: var(--ha-space-4);
        }
        .cards {
          display: grid;
          grid-template-columns: repeat(
            auto-fill,
            minmax(min(100%, 320px), 1fr)
          );
          gap: var(--ha-space-4);
          align-items: stretch;
          scroll-margin-top: var(--ha-space-4);
        }
        .cards + .cards {
          margin-top: var(--ha-space-4);
        }
        .cards > * {
          display: block;
          min-width: 0;
        }
        .editor-page {
          height: 100%;
          max-width: none;
          margin: 0;
        }
        .footer {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: var(--ha-space-4);
          margin-top: var(--ha-space-6);
        }
        .footer p {
          flex: 1 1 280px;
          margin: 0;
          font-size: var(--ha-font-size-s);
          color: var(--secondary-text-color);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-energy": HaConfigEnergy;
  }
}
