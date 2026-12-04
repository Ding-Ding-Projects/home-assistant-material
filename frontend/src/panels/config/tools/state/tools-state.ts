import { mdiContentCopy, mdiRefresh } from "@mdi/js";
import type { ContextType } from "@lit/context";
import { addHours } from "date-fns";
import type {
  HassEntities,
  HassEntity,
  HassEntityAttributeBase,
} from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { searchCountText } from "../../../../components/ha-top-bar-search";
import { regexQuery } from "../../../../common/regex/filter";
import { modeText } from "../../../../common/language-mode/language-mode";
import { consume } from "../../../../common/decorators/consume";
import { formatDateTimeWithSeconds } from "../../../../common/datetime/format_date_time";
import { storage } from "../../../../common/decorators/storage";
import type { HASSDomTargetEvent } from "../../../../common/dom/fire_event";
import { escapeRegExp } from "../../../../common/string/escape_regexp";
import { computeAreaName } from "../../../../common/entity/compute_area_name";
import { computeDeviceName } from "../../../../common/entity/compute_device_name";
import { copyToClipboard } from "../../../../common/util/copy-clipboard";
import { QueryParamsController } from "../../../../common/controllers/query-params-controller";
import {
  decodeStatesToolQueryParams,
  statesToolQueryParamConfig,
} from "../../../../common/url/states-tool-query-params";
import "../../../../components/entity/ha-entity-picker";
import "../../../../components/ha-alert";
import "../../../../components/ha-button";
import "../../../../components/ha-checkbox";
import "../../../../components/ha-icon-button";
import "../../../../components/ha-input-helper-text";
import "../../../../components/ha-svg-icon";
import "../../../../components/ha-yaml-editor";
import type { HaYamlEditor } from "../../../../components/ha-yaml-editor";
import "../../../../components/input/ha-input";
import type { HaInput } from "../../../../components/input/ha-input";
import "../../../../components/input/ha-input-search";
import type { HaInputSearch } from "../../../../components/input/ha-input-search";
import {
  apiContext,
  configContext,
  internationalizationContext,
  registriesContext,
  statesContext,
} from "../../../../data/context";
import { showAlertDialog } from "../../../../dialogs/generic/show-dialog-box";
import { haStyle } from "../../../../resources/styles";
import { reportToolsSearch } from "../tools-search";
import type { HomeAssistant, HomeAssistantRegistries } from "../../../../types";
import { showToast } from "../../../../util/toast";
import "./tools-state-renderer";

// Use virtualizer after threshold to avoid performance issues
// NOTE: If virtualizer is used when filtered entiity state
// array size is 1, the virtualizer will scroll up the page on
// render updates until the view matches to near the top of the
// virtualized list, an undesirable effect.
const VIRTUALIZE_THRESHOLD = 100;

@customElement("tools-state")
class HaPanelDevState extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _error = "";

  @state() private _entityId = "";

  @state() private _entityFilter = "";

  @state() private _stateFilter = "";

  @state() private _attributeFilter = "";

  @state() private _deviceFilter = "";

  @state() private _areaFilter = "";

  @state() private _entity?: HassEntity;

  @state() private _state = "";

  @state() private _stateAttributes: HassEntityAttributeBase &
    Record<string, any> = {};

  @state() private _stateSet = false;

  @state() private _validJSON = true;

  @state()
  @storage({
    key: "devToolsShowAttributes",
    state: true,
  })
  private _showAttributes = true;

  @storage({
    key: "devToolsShowDevice",
    state: true,
  })
  private _showDevice = true;

  @storage({
    key: "devToolsShowArea",
    state: true,
  })
  private _showArea = true;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @state()
  @consume({ context: apiContext, subscribe: true })
  private _api!: ContextType<typeof apiContext>;

  @state()
  @consume({ context: configContext, subscribe: true })
  private _config!: ContextType<typeof configContext>;

  @state()
  @consume({ context: internationalizationContext, subscribe: true })
  private _i18n!: ContextType<typeof internationalizationContext>;

  @state()
  @consume({ context: registriesContext, subscribe: true })
  private _registries!: ContextType<typeof registriesContext>;

  @state()
  @consume({ context: statesContext, subscribe: true })
  private _states!: ContextType<typeof statesContext>;

  @query("ha-yaml-editor") private _yamlEditor?: HaYamlEditor;

  @query(".set-card") private _setCard?: HTMLElement;

  // An entity a link asked for, chosen once the states are known.
  private _linkedEntityId?: string;

  // The list was narrowed to the entity a link asked for; cleared when the
  // person changes the search or asks for every entity again.
  @state() private _linkedFilter?: string;

  // Scroll the form into view after a link chose an entity.
  private _scrollToForm = false;

  private _queryParams = new QueryParamsController(
    this,
    statesToolQueryParamConfig,
    {
      enabled: () => true,
      navigated: () => this._readUrl(),
    }
  );

  private _readUrl() {
    const params = this._queryParams.searchParams();
    if (!params) {
      return;
    }
    const { entity_id: entityId } = decodeStatesToolQueryParams(params);
    if (entityId) {
      this._linkedEntityId = entityId;
      this.requestUpdate();
    }
  }

  protected willUpdate(changedProps: PropertyValues<this>) {
    super.willUpdate(changedProps);
    if (!this.hasUpdated) {
      this._readUrl();
    }
    if (this._linkedEntityId && this._states) {
      const entityId = this._linkedEntityId;
      this._linkedEntityId = undefined;
      if (this._states[entityId]) {
        this._entityId = entityId;
        this._updateEntity();
        this._scrollToForm = true;
        // The list shows that entity too, with a way back to all of them.
        this._entityFilter = entityId;
        this._linkedFilter = entityId;
      }
    }
  }

  private _filteredEntities = memoizeOne(
    (
      entityFilter: string,
      stateFilter: string,
      attributeFilter: string,
      deviceFilter: string,
      areaFilter: string,
      deviceColumnShown: boolean,
      states: HassEntities,
      entities: HomeAssistantRegistries["entities"],
      devices: HomeAssistantRegistries["devices"],
      areas: HomeAssistantRegistries["areas"]
    ): HassEntity[] =>
      this._applyFiltersOnEntities(
        entityFilter,
        stateFilter,
        attributeFilter,
        deviceFilter,
        areaFilter,
        deviceColumnShown,
        states,
        entities,
        devices,
        areas
      )
  );

  // What the tools page last heard about this tab's main search
  private _reportedSearch?: string;

  protected updated(changedProps: PropertyValues<this>) {
    super.updated(changedProps);
    this._reportSearch();
    if (this._scrollToForm && this._setCard) {
      this._scrollToForm = false;
      // The yaml editor is drawn by now, so it can take the attributes.
      this._updateEditor();
      this._setCard.scrollIntoView({ block: "start" });
    }
  }

  // The main entity search lives in the tools page top bar. The state, device,
  // area and attribute fields stay in the list header as local column filters.
  private _reportSearch() {
    if (!this._i18n || !this._registries || !this._states) {
      return;
    }
    const entities = this._filteredEntities(
      this._entityFilter,
      this._stateFilter,
      this._attributeFilter,
      this._deviceFilter,
      this._areaFilter,
      !this.narrow && this._showDevice,
      this._states,
      this._registries.entities,
      this._registries.devices,
      this._registries.areas
    );
    const total = Object.keys(this._states).length;
    const filtering = [
      this._entityFilter,
      this._stateFilter,
      this._attributeFilter,
      this._deviceFilter,
      this._areaFilter,
    ].some((value) => value.trim() !== "");
    const key = `${this._entityFilter}
${filtering}
${entities.length}
${total}
${this._i18n.locale.language}`;
    if (key === this._reportedSearch) {
      return;
    }
    this._reportedSearch = key;
    reportToolsSearch(this, {
      panel: "state",
      searchable: true,
      label: this._i18n.localize(
        "ui.panel.config.tools.tabs.states.filter_entities"
      ),
      value: this._entityFilter,
      countText:
        this._entityFilter.trim() !== ""
          ? searchCountText(this._i18n.localize, {
              current: entities.length,
              total,
            })
          : undefined,
      samples: Object.keys(this._states).slice(0, 300),
      onInput: (value) => {
        this._entityFilter = value;
      },
    });
  }

  protected render() {
    const entities = this._filteredEntities(
      this._entityFilter,
      this._stateFilter,
      this._attributeFilter,
      this._deviceFilter,
      this._areaFilter,
      !this.narrow && this._showDevice,
      this._states,
      this._registries.entities,
      this._registries.devices,
      this._registries.areas
    );

    return html`
      <div class="page">
        <section class="list-column">
          <div class="heading">
            <div class="heading-text">
              <h1>
                ${this._i18n.localize(
                  "ui.panel.config.tools.tabs.states.current_entities"
                )}
              </h1>
              <p class="summary">
                ${modeText(
                  this._i18n.localize,
                  "ui.panel.config.tools.tabs.states.entity_count",
                  { count: entities.length }
                )}
              </p>
              ${
                this._linkedFilter && this._entityFilter === this._linkedFilter
                  ? html`<p class="linked">
                      <span
                        >${modeText(
                          this._i18n.localize,
                          "ui.components.quick_control.states_linked",
                          { entity: this._linkedFilter }
                        )}</span
                      >
                      <ha-button
                        size="s"
                        appearance="outlined"
                        @click=${this._showAllEntities}
                        >${modeText(
                          this._i18n.localize,
                          "ui.components.quick_control.states_show_all"
                        )}</ha-button
                      >
                    </p>`
                  : nothing
              }
            </div>
            ${
              !this.narrow
                ? html`
                    <div class="filters-toggles">
                      <ha-checkbox
                        .checked=${this._showDevice}
                        @change=${this._saveDeviceCheckboxState}
                      >
                        ${this._i18n.localize(
                          "ui.panel.config.entities.picker.headers.device"
                        )}
                      </ha-checkbox>
                      <ha-checkbox
                        .checked=${this._showArea}
                        @change=${this._saveAreaCheckboxState}
                      >
                        ${this._i18n.localize(
                          "ui.panel.config.generic.headers.area"
                        )}
                      </ha-checkbox>
                      <ha-checkbox
                        .checked=${this._showAttributes}
                        @change=${this._saveAttributeCheckboxState}
                      >
                        ${this._i18n.localize(
                          "ui.panel.config.tools.tabs.states.attributes"
                        )}
                      </ha-checkbox>
                    </div>
                  `
                : nothing
            }
          </div>
          <tools-state-renderer
            .hass=${this.hass}
            .narrow=${this.narrow}
            .entities=${entities}
            .virtualize=${entities.length > VIRTUALIZE_THRESHOLD}
            .showAttributes=${this._showAttributes}
            .showDevice=${this._showDevice}
            .showArea=${this._showArea}
            @states-tool-entity-selected=${this._entitySelected}
          >
            <ha-input-search
              slot="filter-states"
              .label=${this._i18n.localize(
                "ui.panel.config.tools.tabs.states.filter_states"
              )}
              type="search"
              .value=${this._stateFilter}
              @input=${this._stateFilterChanged}
            ></ha-input-search>
            <ha-input-search
              slot="filter-devices"
              .label=${this._i18n.localize(
                "ui.panel.config.entities.picker.headers.device"
              )}
              type="search"
              .value=${this._deviceFilter}
              @input=${this._deviceFilterChanged}
            ></ha-input-search>
            <ha-input-search
              slot="filter-areas"
              .label=${this._i18n.localize(
                "ui.panel.config.generic.headers.area"
              )}
              type="search"
              .value=${this._areaFilter}
              @input=${this._areaFilterChanged}
            ></ha-input-search>
            <ha-input-search
              slot="filter-attributes"
              .label=${this._i18n.localize(
                "ui.panel.config.tools.tabs.states.filter_attributes"
              )}
              type="search"
              .value=${this._attributeFilter}
              @input=${this._attributeFilterChanged}
            ></ha-input-search>
          </tools-state-renderer>
          <p class="hint">
            ${this._i18n.localize("ui.panel.config.tools.tabs.states.select_hint")}
          </p>
        </section>
        <section class="set-card">
          <h2>
            ${this._i18n.localize("ui.panel.config.tools.tabs.states.set_state")}
          </h2>
          <ha-alert alert-type="warning">
            ${this._i18n.localize(
              "ui.panel.config.tools.tabs.states.description1"
            )}
            ${this._i18n.localize(
              "ui.panel.config.tools.tabs.states.description2"
            )}
          </ha-alert>
          ${
            this._error
              ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
              : this._stateSet
                ? html`<ha-alert alert-type="success">
                    ${this._i18n.localize(
                      "ui.panel.config.tools.tabs.states.state_set"
                    )}
                  </ha-alert>`
                : nothing
          }
          <div class="inputs">
            <ha-entity-picker
              autofocus
              .value=${this._entityId}
              @value-changed=${this._entityIdChanged}
              show-entity-id
            ></ha-entity-picker>
            ${
              this._entityId
                ? html`
                    <div class="entity-id">
                      <span>${this._entityId}</span>
                      <ha-icon-button
                        .path=${mdiContentCopy}
                        @click=${this._copyStateEntity}
                        .label=${this._i18n.localize(
                          "ui.panel.config.tools.tabs.states.copy_id"
                        )}
                      ></ha-icon-button>
                    </div>
                  `
                : nothing
            }
            <ha-input
              .label=${this._i18n.localize(
                "ui.panel.config.tools.tabs.states.state"
              )}
              required
              autocapitalize="none"
              autocomplete="off"
              .autocorrect=${false}
              .spellcheck=${false}
              .value=${this._state}
              @change=${this._stateChanged}
              class="state-input"
            ></ha-input>
            <p class="field-label">
              ${this._i18n.localize(
                "ui.panel.config.tools.tabs.states.state_attributes"
              )}
            </p>
            <ha-yaml-editor
              .value=${this._stateAttributes}
              .error=${!this._validJSON}
              @value-changed=${this._yamlChanged}
              dir="ltr"
            ></ha-yaml-editor>
            ${
              this._entity
                ? html`<div class="info">
                    <p>
                      <b
                        >${this._i18n.localize(
                          "ui.panel.config.tools.tabs.states.last_changed"
                        )}:</b
                      >
                      <a href=${this._historyFromLastChanged(this._entity)}
                        >${this._lastChangedString(this._entity)}</a
                      >
                    </p>
                    <p>
                      <b
                        >${this._i18n.localize(
                          "ui.panel.config.tools.tabs.states.last_updated"
                        )}:</b
                      >
                      <a href=${this._historyFromLastUpdated(this._entity)}
                        >${this._lastUpdatedString(this._entity)}</a
                      >
                    </p>
                  </div>`
                : nothing
            }
            <div class="button-row">
              <ha-icon-button
                @click=${this._updateEntity}
                .label=${this._i18n.localize("ui.common.refresh")}
                .path=${mdiRefresh}
              ></ha-icon-button>
              <ha-button
                @click=${this._handleSetState}
                .disabled=${!this._validJSON}
                raised
                >${this._i18n.localize(
                  "ui.panel.config.tools.tabs.states.set_state"
                )}</ha-button
              >
            </div>
          </div>
        </section>
      </div>
    `;
  }

  private async _copyStateEntity(ev) {
    ev.preventDefault();
    await copyToClipboard(this._entityId);
    showToast(this, {
      message: this._i18n.localize("ui.common.copied_clipboard"),
    });
  }

  private _entitySelected(ev) {
    const entityState: HassEntity = ev.detail.entity;
    this._entityId = entityState.entity_id;
    this._entity = entityState;
    this._state = entityState.state;
    this._stateAttributes = entityState.attributes;
    this._updateEditor();
    this._stateSet = false;
    this._queryParams.write({ entity_id: this._entityId });
    ev.preventDefault();
    window.scrollTo({ top: 0 });
  }

  private _updateEditor() {
    this._yamlEditor?.setValue(this._stateAttributes);
  }

  private _showAllEntities() {
    this._entityFilter = "";
    this._linkedFilter = undefined;
  }

  private _entityIdChanged(ev: CustomEvent) {
    this._entityId = ev.detail.value;
    this._updateEntity();
    this._queryParams.write({ entity_id: this._entityId || undefined });
  }

  private _updateEntity() {
    const entityState = this._entityId
      ? this._states[this._entityId]
      : undefined;
    if (!entityState) {
      this._entity = undefined;
      this._state = "";
      this._stateAttributes = {};
      this._updateEditor();
      return;
    }
    this._entity = entityState;
    this._state = entityState.state;
    this._stateAttributes = entityState.attributes;
    this._updateEditor();
    this._stateSet = false;
  }

  private _stateChanged(ev: HASSDomTargetEvent<HaInput>) {
    this._state = ev.target.value ?? "";
  }

  private _stateFilterChanged(ev: HASSDomTargetEvent<HaInputSearch>) {
    this._stateFilter = ev.target.value ?? "";
  }

  private _attributeFilterChanged(ev: HASSDomTargetEvent<HaInputSearch>) {
    this._attributeFilter = ev.target.value ?? "";
  }

  private _deviceFilterChanged(ev: HASSDomTargetEvent<HaInputSearch>) {
    this._deviceFilter = ev.target.value ?? "";
  }

  private _areaFilterChanged(ev: HASSDomTargetEvent<HaInputSearch>) {
    this._areaFilter = ev.target.value ?? "";
  }

  private _getHistoryURL(entityId, inputDate) {
    const date = new Date(inputDate);
    const hourBefore = addHours(date, -1).toISOString();
    return `/history?entity_id=${entityId}&start_date=${hourBefore}`;
  }

  private _historyFromLastChanged(entity) {
    return this._getHistoryURL(entity.entity_id, entity.last_changed);
  }

  private _historyFromLastUpdated(entity) {
    return this._getHistoryURL(entity.entity_id, entity.last_updated);
  }

  private async _handleSetState() {
    this._error = "";
    this._stateSet = false;
    if (!this._entityId) {
      showAlertDialog(this, {
        text: this._i18n.localize(
          "ui.panel.config.tools.tabs.states.alert_entity_field"
        ),
      });
      return;
    }
    this._updateEditor();
    try {
      await this._api.callApi("POST", "states/" + this._entityId, {
        state: this._state,
        attributes: this._stateAttributes,
      });
      this._stateSet = true;
    } catch (e: any) {
      this._error = e.body?.message || "Unknown error";
    }
  }

  private _applyFiltersOnEntities(
    entityFilter: string,
    stateFilter: string,
    attributeFilter: string,
    deviceFilter: string,
    areaFilter: string,
    deviceColumnShown: boolean,
    states: HassEntities,
    entities: HomeAssistantRegistries["entities"],
    devices: HomeAssistantRegistries["devices"],
    areas: HomeAssistantRegistries["areas"]
  ) {
    // Plain text with * as a wildcard, or a regular expression written as
    // /pattern/flags.
    const toTest = (filter: string) =>
      filter &&
      (regexQuery(filter) ??
        RegExp(escapeRegExp(filter).replace(/\\\*/g, ".*"), "i"));

    const entityFilterRegExp = toTest(entityFilter);

    const stateFilterRegExp = toTest(stateFilter);

    const deviceFilterRegExp = toTest(deviceFilter);

    const areaFilterRegExp = toTest(areaFilter);

    let keyFilterRegExp;
    let valueFilterRegExp;
    let multiMode = false;

    const attributePattern = regexQuery(attributeFilter);
    if (attributePattern) {
      // A regular expression is tested against each attribute's name and
      // against its value; the name:value form is for plain text only.
      keyFilterRegExp = attributePattern;
      valueFilterRegExp = attributePattern;
    } else if (attributeFilter) {
      const colonIndex = attributeFilter.indexOf(":");
      multiMode = colonIndex !== -1;

      const keyFilter = multiMode
        ? attributeFilter.substring(0, colonIndex).trim()
        : attributeFilter;
      const valueFilter = multiMode
        ? attributeFilter.substring(colonIndex + 1).trim()
        : attributeFilter;

      keyFilterRegExp = RegExp(
        escapeRegExp(keyFilter).replace(/\\\*/g, ".*"),
        "i"
      );
      valueFilterRegExp = multiMode
        ? RegExp(escapeRegExp(valueFilter).replace(/\\\*/g, ".*"), "i")
        : keyFilterRegExp;
    }

    return Object.values(states)
      .filter((value) => {
        // Match the entity column's name; without the device column, match
        // the full name.
        if (
          entityFilterRegExp &&
          !entityFilterRegExp.test(value.entity_id) &&
          !entityFilterRegExp.test(
            this.hass.formatEntityName(
              value,
              deviceColumnShown ? { type: "entity" } : undefined
            )
          )
        ) {
          return false;
        }

        if (stateFilterRegExp && !stateFilterRegExp.test(value.state)) {
          return false;
        }

        if (deviceFilterRegExp) {
          const entry = entities[value.entity_id];
          const device = entry?.device_id
            ? devices[entry.device_id]
            : undefined;
          const deviceName = device ? computeDeviceName(device) : undefined;
          if (!deviceName || !deviceFilterRegExp.test(deviceName)) {
            return false;
          }
        }

        if (areaFilterRegExp) {
          const entry = entities[value.entity_id];
          const device = entry?.device_id
            ? devices[entry.device_id]
            : undefined;
          const areaId = entry?.area_id || device?.area_id;
          const area = areaId ? areas[areaId] : undefined;
          const areaName = area ? computeAreaName(area) : undefined;
          if (!areaName || !areaFilterRegExp.test(areaName)) {
            return false;
          }
        }

        if (keyFilterRegExp && valueFilterRegExp) {
          for (const [key, attributeValue] of Object.entries(
            value.attributes
          )) {
            const match = keyFilterRegExp.test(key);
            if (match && !multiMode) {
              return true; // in single mode we're already satisfied with this match
            }
            if (!match && multiMode) {
              continue;
            }

            if (
              attributeValue !== undefined &&
              valueFilterRegExp.test(JSON.stringify(attributeValue))
            ) {
              return true;
            }
          }

          // there are no attributes where the key and/or value can be matched
          return false;
        }

        return true;
      })
      .sort((entityA, entityB) => {
        if (entityA.entity_id < entityB.entity_id) {
          return -1;
        }
        if (entityA.entity_id > entityB.entity_id) {
          return 1;
        }
        return 0;
      });
  }

  private _lastChangedString(entity) {
    return formatDateTimeWithSeconds(
      new Date(entity.last_changed),
      this._i18n.locale,
      this._config.config
    );
  }

  private _lastUpdatedString(entity) {
    return formatDateTimeWithSeconds(
      new Date(entity.last_updated),
      this._i18n.locale,
      this._config.config
    );
  }

  private _saveAttributeCheckboxState(ev) {
    this._showAttributes = ev.target.checked;
  }

  private _saveDeviceCheckboxState(ev) {
    this._showDevice = ev.target.checked;
  }

  private _saveAreaCheckboxState(ev) {
    this._showArea = ev.target.checked;
  }

  private _yamlChanged(ev) {
    this._stateAttributes = ev.detail.value;
    this._validJSON = ev.detail.isValid;
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          user-select: initial;
          display: block;
          padding: var(--ha-space-4);
        }

        :host ha-input-search {
          width: 100%;
          --ha-input-padding-bottom: 0;
        }

        .page {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(300px, 420px);
          gap: var(--ha-space-4);
          align-items: start;
          max-width: 1400px;
          margin: 0 auto;
        }

        .list-column {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
        }

        .heading {
          display: flex;
          flex-wrap: wrap;
          justify-content: flex-start;
          align-items: center;
          gap: var(--ha-space-4);
        }

        .heading-text {
          margin-right: auto;
          margin-inline-end: auto;
          min-width: 0;
        }

        h1,
        h2 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-weight: var(--ha-font-weight-bold, 700);
          line-height: var(--ha-line-height-condensed);
          white-space: normal;
          overflow: visible;
          text-overflow: clip;
          overflow-wrap: anywhere;
        }

        h1 {
          font-size: clamp(22px, 6vw, 28px);
        }

        .set-card ha-alert {
          display: block;
          --ha-alert-padding: var(--ha-space-3);
        }

        .summary,
        .hint {
          margin: 0;
          color: var(--secondary-text-color);
        }

        .hint {
          font-size: var(--ha-font-size-s);
        }

        .linked {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: var(--ha-space-2);
          margin: var(--ha-space-2) 0 0;
          color: var(--secondary-text-color);
          overflow-wrap: anywhere;
        }

        .filters-toggles {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
        }

        .heading .filters-toggles ha-checkbox {
          margin-right: 0;
          width: max-content;
          display: inline-flex;
        }

        .set-card {
          box-sizing: border-box;
          position: relative;
          z-index: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
          padding: clamp(12px, 3vw, 20px);
          border-radius: var(--ha-border-radius-3xl);
          background: var(--card-background-color);
        }

        h2 {
          font-size: clamp(18px, 5vw, 24px);
        }

        .field-label {
          margin: var(--ha-space-2) 0 var(--ha-space-1);
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }

        .entity-id {
          display: block;
          font-family: var(--ha-font-family-code);
          color: var(--secondary-text-color);
          padding: 0 var(--ha-space-2);
          margin-bottom: var(--ha-space-2);
          margin-top: var(--ha-space-1);
          font-size: var(--ha-font-size-s);
          --mdc-icon-size: 14px;
          --ha-icon-button-size: 24px;
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
        }

        .entity-id ha-icon-button {
          flex: none;
        }

        .entity-id span {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .state-input {
          margin-top: var(--ha-space-4);
        }

        .inputs {
          width: 100%;
        }

        .info p {
          margin: var(--ha-space-2) 0 0;
          font-size: var(--ha-font-size-s);
        }

        .info a {
          color: var(--primary-color);
        }

        .button-row {
          display: flex;
          justify-content: flex-end;
          margin: var(--ha-space-4) 0 0;
          align-items: center;
          gap: var(--ha-space-2);
        }

        :host([narrow]) {
          padding: var(--ha-space-2) var(--ha-space-3) var(--ha-space-6);
        }

        :host([narrow]) .page {
          grid-template-columns: minmax(0, 1fr);
        }

        :host([narrow]) .set-card {
          order: -1;
          padding: var(--ha-space-4);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "tools-state": HaPanelDevState;
  }
}
