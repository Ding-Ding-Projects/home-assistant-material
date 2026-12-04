import "@home-assistant/webawesome/dist/components/divider/divider";
import {
  mdiClipboardTextOutline,
  mdiCog,
  mdiContentDuplicate,
  mdiDelete,
  mdiDownload,
  mdiHelpCircleOutline,
  mdiInformationOutline,
  mdiMenuDown,
  mdiOpenInNew,
  mdiPlay,
  mdiStop,
  mdiPlus,
  mdiScriptText,
  mdiTag,
  mdiTextureBox,
  mdiTransitConnection,
} from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { styleMap } from "lit/directives/style-map";
import memoizeOne from "memoize-one";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { DataTableSettingsController } from "../../../common/controllers/data-table-settings-controller";
import { QueryParamsController } from "../../../common/controllers/query-params-controller";
import { consume } from "../../../common/decorators/consume";
import { storage } from "../../../common/decorators/storage";
import type { HASSDomEvent } from "../../../common/dom/fire_event";
import { fireEvent } from "../../../common/dom/fire_event";
import { navigate } from "../../../common/navigate";
import type { LocalizeFunc } from "../../../common/translations/localize";
import {
  scriptsFilterQueryParamConfig,
  scriptsFilterQueryParams,
  scriptsFilterQueryString,
  scriptsLinkFromUrl,
} from "../../../common/url/scripts-query-params";
import { deepEqual } from "../../../common/util/deep-equal";
import {
  hasRejectedItems,
  rejectedItems,
} from "../../../common/util/promise-all-settled-results";
import "../../../components/bulk/ha-bulk-bar";
import {
  filteredTableCount,
  hiddenTableSelection,
  invertTableRows,
  selectAllTableRows,
} from "../../../components/bulk/table-selection";
import type {
  DataTableColumnContainer,
  RowClickedEvent,
  SelectionChangedEvent,
} from "../../../components/data-table/ha-data-table";
import "../../../components/data-table/ha-data-table-labels";
import { modeText } from "../../../common/language-mode/language-mode";
import {
  entityQuickActionsColumn,
  entityRowDetailsRenderer,
} from "../../../components/entity/entity-row-details";
import "../../../components/chips/ha-assist-chip";
import "../../../components/ha-button";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-filter-blueprints";
import "../../../components/ha-filter-categories";
import "../../../components/ha-filter-devices";
import "../../../components/ha-filter-entities";
import "../../../components/ha-filter-floor-areas";
import "../../../components/ha-filter-labels";
import "../../../components/ha-filter-voice-assistants";
import "../../../components/ha-icon-button";
import "../../../components/ha-icon-overflow-menu";
import "../../../components/ha-svg-icon";
import "../../../components/ha-tooltip";
import { createAreaRegistryEntry } from "../../../data/area/area_registry";
import type { CategoryRegistryEntry } from "../../../data/category_registry";
import {
  createCategoryRegistryEntry,
  subscribeCategoryRegistry,
} from "../../../data/category_registry";
import type { CloudStatus } from "../../../data/cloud";
import { fullEntitiesContext, labelsContext } from "../../../data/context";
import type {
  DataTableFilter,
  DataTableFilters,
} from "../../../data/data_table_filters";
import {
  deserializeFilters,
  isFilterUsed,
  isRelatedItemsFilterUsed,
  serializeFilters,
} from "../../../data/data_table_filters";
import { UNAVAILABLE } from "../../../data/entity/entity";
import type {
  EntityRegistryEntry,
  UpdateEntityRegistryEntryResult,
} from "../../../data/entity/entity_registry";
import { updateEntityRegistryEntry } from "../../../data/entity/entity_registry";
import { getEntityVoiceAssistantsIds } from "../../../data/expose";
import type { LabelRegistryEntry } from "../../../data/label/label_registry";
import { createLabelRegistryEntry } from "../../../data/label/label_registry";
import type { ScriptEntity } from "../../../data/script";
import {
  deleteScript,
  fetchScriptFileConfig,
  getScriptStateConfig,
  hasScriptFields,
  showScriptEditor,
  triggerScript,
} from "../../../data/script";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../../dialogs/generic/show-dialog-box";
import { showMoreInfoDialog } from "../../../dialogs/more-info/show-ha-more-info-dialog";
import { withFilterKeys } from "../../../components/layout/collapsible-statistics-logic";
import { buildListStatistics } from "../../../components/layout/list-statistics";
import "../../../layouts/hass-tabs-subpage-data-table";
import type { HaTabsSubpageDataTable } from "../../../layouts/hass-tabs-subpage-data-table";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import { documentationUrl } from "../../../util/documentation-url";
import { showToast } from "../../../util/toast";
import { showAreaRegistryDetailDialog } from "../areas/show-dialog-area-registry-detail";
import { showNewAutomationDialog } from "../automation/show-dialog-new-automation";
import { draftText } from "../automation/editor-frame/draft-strings";
import { exportConfigs } from "../automation/editor-frame/transfer-actions";
import type { ExportMode } from "../automation/editor-frame/transfer-actions";
import { showAssignCategoryDialog } from "../category/show-dialog-assign-category";
import { categoryGroupActions } from "../category/category-group-actions";
import { showCategoryRegistryDetailDialog } from "../category/show-dialog-category-registry-detail";
import {
  getAreaTableColumn,
  getCategoryTableColumn,
  getEntityIdHiddenTableColumn,
  getLabelsTableColumn,
  getTriggeredAtTableColumn,
  renderRelativeTimeColumn,
} from "../common/data-table-columns";
import { configSections } from "../config-sections";
import { showLabelDetailDialog } from "../labels/show-dialog-label-detail";
import {
  getAssistantsSortableKey,
  getAssistantsTableColumn,
} from "../voice-assistants/expose/assistants-table-column";
import { getAvailableAssistants } from "../voice-assistants/expose/available-assistants";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";

type ScriptItem = ScriptEntity & {
  name: string;
  area: string | undefined;
  last_triggered: string | undefined;
  category: string | undefined;
  label_entries: LabelRegistryEntry[];
  labels: string[]; // search only
  assistants: string[];
  assistants_sortable_key: string | undefined;
};

@customElement("ha-script-picker")
class HaScriptPicker extends SubscribeMixin(LitElement) {
  // Draws the page again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // The page's strings in the chosen language mode, where they have Cantonese.
  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  /** How many scripts are shown, then what scripts are for. */
  // Built once per language, so each sentence uses its own punctuation.
  private _summary(count: number): string {
    return this._lang.compose(this.hass.localize, (part) => {
      const countText = part("ui.panel.config.script.picker.summary", {
        number: count,
      });
      const description = part("ui.panel.config.script.picker.description");
      return part.cantonese
        ? `${countText}。${description}`
        : `${countText}. ${description}`;
    });
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public scripts!: ScriptEntity[];

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  @state() private _selected: string[] = [];

  @state() private _activeFilters?: string[];

  @state() private _filteredEntityIds?: string[] | null;

  // Rows are one flat list with the category in a column, as the board shows;
  // grouping stays available from the table menu
  private _tableSettings = new DataTableSettingsController(this, {
    search: "script-table-search",
    sorting: "script-table-sort",
    grouping: "script-table-grouping",
  });

  @state()
  private _filters: DataTableFilters = {};

  @storage({
    storage: "sessionStorage",
    key: "script-table-filters-full",
    state: false,
    subscribe: false,
    serializer: serializeFilters,
    deserializer: deserializeFilters,
  })
  private _storageFilters: DataTableFilters = {};

  // The filters are kept in the URL by the page, the search, sorting and
  // grouping by the table
  private _filterParams = new QueryParamsController(
    this,
    scriptsFilterQueryParamConfig,
    {
      enabled: () => true,
      navigated: () => this._applyLink(),
    }
  );

  @state() private _expandedFilter?: string;

  @state()
  _categories!: CategoryRegistryEntry[];

  @consume({ context: labelsContext, subscribe: true })
  @state()
  _labels?: LabelRegistryEntry[];

  @state()
  @consume({ context: fullEntitiesContext, subscribe: true })
  _entityReg: EntityRegistryEntry[] = [];

  @storage({
    key: "script-table-collapsed",
    state: false,
    subscribe: false,
  })
  private _activeCollapsed?: string;

  @storage({
    key: "script-table-column-order",
    state: false,
    subscribe: false,
  })
  private _activeColumnOrder?: string[];

  @storage({
    key: "script-table-hidden-columns",
    state: false,
    subscribe: false,
  })
  private _activeHiddenColumns?: string[];

  // Not cached, the table only renders once the scripts have loaded
  @query("hass-tabs-subpage-data-table")
  private _dataTable?: HaTabsSubpageDataTable;

  private get _availableAssistants() {
    return getAvailableAssistants(this.cloudStatus, this.hass);
  }

  private _scripts = memoizeOne(
    (
      scripts: ScriptEntity[],
      entityReg: EntityRegistryEntry[],
      areas: HomeAssistant["areas"],
      formatEntityName: HomeAssistant["formatEntityName"],
      categoryReg?: CategoryRegistryEntry[],
      labelReg?: LabelRegistryEntry[],
      filteredScripts?: string[] | null
    ): ScriptItem[] => {
      if (filteredScripts === null) {
        return [];
      }
      return (
        filteredScripts
          ? scripts.filter((script) =>
              filteredScripts!.includes(script.entity_id)
            )
          : scripts
      ).map((script) => {
        const entityRegEntry = entityReg.find(
          (reg) => reg.entity_id === script.entity_id
        );
        const category = entityRegEntry?.categories.script;
        const labels = labelReg && entityRegEntry?.labels;
        const label_entries = (labels || [])
          .map((lbl) => labelReg!.find((label) => label.label_id === lbl))
          .filter((lbl): lbl is LabelRegistryEntry => lbl !== undefined);
        const assistants = getEntityVoiceAssistantsIds(
          entityReg,
          script.entity_id
        );
        return {
          ...script,
          name: formatEntityName(script),
          area: entityRegEntry?.area_id
            ? areas[entityRegEntry?.area_id]?.name
            : undefined,
          last_triggered: script.attributes.last_triggered || undefined,
          category: category
            ? categoryReg?.find((cat) => cat.category_id === category)?.name
            : undefined,
          label_entries,
          labels: label_entries.map((lbl) => lbl.name),
          assistants,
          assistants_sortable_key: getAssistantsSortableKey(assistants),
          selectable: entityRegEntry !== undefined,
        };
      });
    }
  );

  // Opens a script's details in the row right under it.
  // On a phone the details also hold "Run a quick action", which the row
  // leaves out.
  private _rowDetails = memoizeOne((hass: HomeAssistant, narrow: boolean) =>
    entityRowDetailsRenderer(hass, undefined, narrow)
  );

  private _columns = memoizeOne(
    (
      localize: LocalizeFunc,
      entitiesToCheck: any[]
    ): DataTableColumnContainer<ScriptItem> => {
      const columns: DataTableColumnContainer<ScriptItem> = {
        icon: {
          title: "",
          showNarrow: true,
          moveable: false,
          label: localize("ui.panel.config.script.picker.headers.icon"),
          type: "icon",
          template: (script) =>
            html`<ha-state-icon
              .stateObj=${script}
              style=${styleMap({
                color:
                  script.state === UNAVAILABLE ? "var(--error-color)" : "unset",
              })}
            ></ha-state-icon>`,
        },
        entity_id: getEntityIdHiddenTableColumn(),
        name: {
          title: localize("ui.panel.config.script.picker.headers.name"),
          main: true,
          sortable: true,
          filterable: true,
          direction: "asc",
          flex: 2,
          extraTemplate: (script) =>
            script.label_entries.length
              ? html`<ha-data-table-labels
                  clickable
                  @label-clicked=${this._labelClicked}
                  .labels=${script.label_entries}
                ></ha-data-table-labels>`
              : nothing,
        },
        area: { ...getAreaTableColumn(localize), defaultHidden: true },
        category: { ...getCategoryTableColumn(localize), defaultHidden: false },
        labels: getLabelsTableColumn(),
        last_triggered: {
          ...getTriggeredAtTableColumn(localize, this.hass),
          template: (script) =>
            script.state === "on"
              ? html`<ha-assist-chip
                  .label=${localize("ui.panel.config.script.picker.running")}
                ></ha-assist-chip>`
              : renderRelativeTimeColumn(
                  script.last_triggered as string,
                  "last-triggered",
                  script.entity_id,
                  localize,
                  this.hass
                ),
        },
        run: {
          title: "",
          label: localize("ui.panel.config.script.picker.run"),
          showNarrow: true,
          moveable: false,
          minWidth: "112px",
          maxWidth: "112px",
          template: (script) =>
            script.state === "on"
              ? html`<ha-button
                  size="s"
                  appearance="outlined"
                  variant="neutral"
                  .entityId=${script.entity_id}
                  @click=${this._stopClicked}
                >
                  <ha-svg-icon slot="start" .path=${mdiStop}></ha-svg-icon>
                  ${localize("ui.panel.config.script.picker.stop")}
                </ha-button>`
              : html`<ha-button
                  size="s"
                  appearance="accent"
                  .disabled=${script.state === UNAVAILABLE}
                  .entityId=${script.entity_id}
                  @click=${this._runClicked}
                >
                  <ha-svg-icon slot="start" .path=${mdiPlay}></ha-svg-icon>
                  ${localize("ui.panel.config.script.picker.run")}
                </ha-button>`,
        },
        quick_actions: entityQuickActionsColumn<ScriptItem>(
          modeText(
            this.hass.localize,
            "ui.components.quick_control.actions_column"
          ),
          this
        ),
        actions: {
          lastFixed: true,
          title: "",
          label: this._modeLocalize("ui.panel.config.generic.headers.actions"),
          type: "overflow-menu",
          showNarrow: true,
          template: (script) => html`
            <ha-icon-overflow-menu
              narrow
              .items=${[
                {
                  path: mdiInformationOutline,
                  label: this._modeLocalize(
                    "ui.panel.config.script.picker.show_info"
                  ),
                  action: () => this._showInfo(script),
                },
                {
                  path: mdiCog,
                  label: this._modeLocalize(
                    "ui.panel.config.automation.picker.show_settings"
                  ),
                  action: () => this._openSettings(script),
                },
                {
                  path: mdiTag,
                  label: this._modeLocalize(
                    `ui.panel.config.script.picker.${script.category ? "edit_category" : "assign_category"}`
                  ),
                  action: () => this._editCategory(script),
                },
                {
                  path: mdiPlay,
                  label: this._modeLocalize(
                    "ui.panel.config.script.picker.run"
                  ),
                  action: () => this._runScript(script),
                },
                {
                  path: mdiTransitConnection,
                  label: this._modeLocalize(
                    "ui.panel.config.script.picker.show_trace"
                  ),
                  action: () => this._showTrace(script),
                },
                {
                  divider: true,
                },
                {
                  path: mdiContentDuplicate,
                  label: this._modeLocalize(
                    "ui.panel.config.script.picker.duplicate"
                  ),
                  action: () => this._duplicate(script),
                },
                {
                  path: mdiDownload,
                  label: draftText(this.hass, "export_download"),
                  action: () => this._exportScripts([script], "download"),
                },
                {
                  path: mdiClipboardTextOutline,
                  label: draftText(this.hass, "export_copy"),
                  action: () => this._exportScripts([script], "copy"),
                },
                {
                  label: this._modeLocalize(
                    "ui.panel.config.script.picker.delete"
                  ),
                  path: mdiDelete,
                  action: () => this._deleteConfirm(script),
                  warning: true,
                },
              ]}
            >
            </ha-icon-overflow-menu>
          `,
        },
        assistants: getAssistantsTableColumn(
          localize,
          this.hass,
          this._availableAssistants,
          entitiesToCheck
        ),
      };
      return columns;
    }
  );

  protected hassSubscribe(): (UnsubscribeFunc | Promise<UnsubscribeFunc>)[] {
    return [
      subscribeCategoryRegistry(
        this.hass.connection,
        "script",
        (categories) => {
          this._categories = categories;
        }
      ),
    ];
  }

  protected render(): TemplateResult {
    const scripts = this._scripts(
      this.scripts,
      this._entityReg,
      this.hass.areas,
      this.hass.formatEntityName,
      this._categories,
      this._labels,
      this._filteredEntityIds
    );
    return html`
      <hass-tabs-subpage-data-table
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config"
        .route=${this.route}
        .tabs=${configSections.automations}
        .searchLabel=${this._modeLocalize(
          "ui.panel.config.script.picker.search",
          { number: scripts.length }
        )}
        .summary=${this._summary(scripts.length)}
        .statistics=${withFilterKeys(
          buildListStatistics(this._modeLocalize, {
            total: this.scripts.length,
            shown: scripts.length,
            selected: this._selected.length,
            extras: [
              {
                key: "unavailable",
                value: this.scripts.filter(
                  (script) => script.state === "unavailable"
                ).length,
              },
            ],
          }),
          // This page has no status filter yet, so only the total acts
          []
        )}
        @statistic-selected=${this._clearFilter}
        .emptyActionLabel=${this._modeLocalize(
          "ui.panel.config.script.picker.add_script"
        )}
        @empty-action=${this._createNew}
        has-filters
        .initialGroupColumn=${this._tableSettings.grouping}
        .renderGroupActions=${this._groupActions(
          "script",
          this._categories,
          this._tableSettings.grouping,
          this._categoryDeleted
        )}
        .initialCollapsedGroups=${this._activeCollapsed}
        .initialSorting=${this._tableSettings.sorting}
        .columnOrder=${this._activeColumnOrder}
        .hiddenColumns=${this._activeHiddenColumns}
        @columns-changed=${this._handleColumnsChanged}
        @sorting-changed=${this._tableSettings.sortingChanged}
        @grouping-changed=${this._tableSettings.groupingChanged}
        @collapsed-changed=${this._handleCollapseChanged}
        selectable
        keep-hidden-selection
        .selected=${this._selected.length}
        ?bulk-bar=${this._selected.length > 0}
        @selection-changed=${this._handleSelectionChanged}
        @filtered-rows-changed=${this._filteredRowsChanged}
        .filters=${
          Object.values(this._filters).filter((filter) =>
            Array.isArray(filter.value)
              ? filter.value.length
              : filter.value &&
                Object.values(filter.value).some((val) =>
                  Array.isArray(val) ? val.length : val
                )
          ).length
        }
        .columns=${this._columns(this._modeLocalize, scripts)}
        .data=${scripts}
        .empty=${!this.scripts.length}
        .activeFilters=${this._activeFilters}
        id="entity_id"
        .renderRowDetails=${this._rowDetails(this.hass, this.narrow)}
        .noDataText=${this._modeLocalize(
          "ui.panel.config.script.picker.no_scripts"
        )}
        @clear-filter=${this._clearFilter}
        .filter=${this._tableSettings.search}
        @search-changed=${this._tableSettings.searchChanged}
        sync-url
        has-fab
        clickable
        class=${this.narrow ? "narrow" : ""}
        @row-click=${this._handleRowClicked}
      >
        <ha-icon-button
          slot="toolbar-icon"
          .label=${this._modeLocalize("ui.common.help")}
          .path=${mdiHelpCircleOutline}
          @click=${this._showHelp}
        ></ha-icon-button>
        <ha-filter-floor-areas
          .type=${"script"}
          .value=${this._filters["ha-filter-floor-areas"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-floor-areas"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-floor-areas>
        <ha-filter-devices
          .type=${"script"}
          .value=${this._filters["ha-filter-devices"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-devices"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-devices>
        <ha-filter-entities
          .type=${"script"}
          .value=${this._filters["ha-filter-entities"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-entities"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-entities>
        <ha-filter-labels
          .value=${this._filters["ha-filter-labels"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-labels"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-labels>
        <ha-filter-categories
          scope="script"
          .value=${this._filters["ha-filter-categories"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-categories"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-categories>
        <ha-filter-voice-assistants
          .value=${this._filters["ha-filter-voice-assistants"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-voice-assistants"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-voice-assistants>
        <ha-filter-blueprints
          .type=${"script"}
          .value=${this._filters["ha-filter-blueprints"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-blueprints"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-blueprints>

        ${
          !this.scripts.length
            ? html` <div class="empty" slot="empty">
                <ha-svg-icon .path=${mdiScriptText}></ha-svg-icon>
                <h2>
                  ${this._modeLocalize(
                    "ui.panel.config.script.picker.empty_header"
                  )}
                </h2>
                <p>
                  ${this._modeLocalize(
                    "ui.panel.config.script.picker.empty_text"
                  )}
                </p>
                <ha-button
                  appearance="plain"
                  href=${documentationUrl(this.hass, "/docs/script/editor/")}
                  target="_blank"
                  rel="noreferrer"
                  size="s"
                >
                  ${this._modeLocalize("ui.panel.config.common.learn_more")}
                  <ha-svg-icon slot="end" .path=${mdiOpenInNew}></ha-svg-icon>
                </ha-button>
              </div>`
            : nothing
        }
        <ha-button slot="fab" size="l" @click=${this._createNew}>
          <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.script.picker.add_script")}
        </ha-button>
      </hass-tabs-subpage-data-table>
      ${
        this._selected.length
          ? html`<div class=${this.narrow ? "bulk narrow" : "bulk"}>
              <ha-bulk-bar
                .localize=${this._bulkLocalize}
                .count=${this._selected.length}
                .pageCount=${filteredTableCount(this._dataTable)}
                .matchCount=${filteredTableCount(this._dataTable)}
                .hiddenCount=${hiddenTableSelection(this._dataTable)}
                @bulk-select-page=${this._selectAllRows}
                @bulk-select-matches=${this._selectAllRows}
                @bulk-invert=${this._invertRows}
                @bulk-clear=${this._clearRows}
              >
                <ha-dropdown slot="actions" @wa-select=${this._exportSelected}>
                  <ha-button
                    slot="trigger"
                    size="s"
                    appearance="outlined"
                    variant="brand"
                  >
                    ${draftText(this.hass, "export_several")}
                    <ha-svg-icon slot="end" .path=${mdiMenuDown}></ha-svg-icon>
                  </ha-button>
                  <ha-dropdown-item value="export_download">
                    ${draftText(this.hass, "export_download")}
                  </ha-dropdown-item>
                  <ha-dropdown-item value="export_copy">
                    ${draftText(this.hass, "export_copy")}
                  </ha-dropdown-item>
                </ha-dropdown>
                <ha-dropdown
                  slot="actions"
                  @wa-select=${this._handleBulkCategory}
                >
                  <ha-button
                    slot="trigger"
                    size="s"
                    appearance="outlined"
                    variant="brand"
                  >
                    ${this._modeLocalize(
                      "ui.panel.config.automation.picker.bulk_actions.move_category"
                    )}
                    <ha-svg-icon slot="end" .path=${mdiMenuDown}></ha-svg-icon>
                  </ha-button>
                  ${this._renderCategoryItems()}
                </ha-dropdown>
                <ha-dropdown slot="actions" @wa-select=${this._handleBulkLabel}>
                  <ha-button
                    slot="trigger"
                    size="s"
                    appearance="outlined"
                    variant="brand"
                  >
                    ${this._modeLocalize(
                      "ui.panel.config.automation.picker.bulk_actions.add_label"
                    )}
                    <ha-svg-icon slot="end" .path=${mdiMenuDown}></ha-svg-icon>
                  </ha-button>
                  ${this._renderLabelItems()}
                </ha-dropdown>
                <ha-dropdown slot="actions" @wa-select=${this._handleBulkArea}>
                  <ha-button
                    slot="trigger"
                    size="s"
                    appearance="outlined"
                    variant="brand"
                  >
                    ${this._modeLocalize(
                      "ui.panel.config.devices.picker.bulk_actions.move_area"
                    )}
                    <ha-svg-icon slot="end" .path=${mdiMenuDown}></ha-svg-icon>
                  </ha-button>
                  ${this._renderAreaItems()}
                </ha-dropdown>
                <ha-button
                  slot="actions"
                  size="s"
                  appearance="outlined"
                  variant="danger"
                  @click=${this._deleteSelected}
                >
                  <ha-svg-icon slot="start" .path=${mdiDelete}></ha-svg-icon>
                  ${this.hass.localize(
                    "ui.panel.config.script.picker.bulk_actions.delete_selected.button"
                  )}
                </ha-button>
              </ha-bulk-bar>
            </div>`
          : nothing
      }
    `;
  }

  private _filterExpanded(ev) {
    if (ev.detail.expanded) {
      this._expandedFilter = ev.target.localName;
    } else if (this._expandedFilter === ev.target.localName) {
      this._expandedFilter = undefined;
    }
  }

  private _labelClicked = (ev: CustomEvent) => {
    const label = ev.detail.label;
    this._setFilter("ha-filter-labels", {
      value: [label.label_id],
      items: undefined,
    });
  };

  private _groupActions = memoizeOne(categoryGroupActions);

  private _categoryDeleted = (categoryId: string) => {
    const value = this._filters["ha-filter-categories"]?.value;

    if (!Array.isArray(value) || !value.includes(categoryId)) {
      return;
    }

    const remaining = value.filter((id) => id !== categoryId);

    this._setFilter("ha-filter-categories", {
      value: remaining.length ? remaining : undefined,
      items: undefined,
    });
  };

  private _filterChanged(ev) {
    this._setFilter(ev.target.localName, ev.detail);
  }

  private _setFilter(type: string, filter: DataTableFilter) {
    const filters = { ...this._filters, [type]: filter };

    // A filter also sends the value it was given, once it has found its items.
    // Only a change to what the URL holds is the user's, so a link isn't stored.
    if (
      scriptsFilterQueryString(filters) !==
      scriptsFilterQueryString(this._filters)
    ) {
      this._storageFilters = { ...this._storageFilters, [type]: filter };
    }

    this._filters = filters;
    this._applyFilters();
    this._writeFilters();
  }

  private _clearFilter() {
    this._filters = {};
    this._storageFilters = {};
    this._applyFilters();
    this._writeFilters();
  }

  private _applyFilters() {
    const filters = Object.entries(this._filters);
    let filteredEntityIds = this.scripts.map((script) => script.entity_id);
    for (const [key, filter] of filters) {
      if (
        // these 4 filters actually apply any selected options, and expose
        // the list of scripts that match these options as filter.items
        isRelatedItemsFilterUsed(key, filter, [
          "ha-filter-floor-areas",
          "ha-filter-devices",
          "ha-filter-entities",
          "ha-filter-blueprints",
        ])
      ) {
        filteredEntityIds = filteredEntityIds.filter((entityId) =>
          filter.items!.has(entityId)
        );

        // the filters below only expose the selected options (as filter.value);
        // applying the filter must be done here
      } else if (isFilterUsed(key, filter, "ha-filter-categories")) {
        filteredEntityIds = filteredEntityIds.filter((entityId) => {
          const category = this._entityReg.find(
            (reg) => reg.entity_id === entityId
          )?.categories.script;

          return (
            category !== undefined &&
            Array.isArray(filter.value) &&
            filter.value.includes(category)
          );
        });
      } else if (isFilterUsed(key, filter, "ha-filter-labels")) {
        filteredEntityIds = filteredEntityIds.filter((entityId) =>
          this._entityReg
            .find((reg) => reg.entity_id === entityId)
            ?.labels.some((lbl) => (filter.value as string[]).includes(lbl))
        );
      } else if (isFilterUsed(key, filter, "ha-filter-voice-assistants")) {
        filteredEntityIds = filteredEntityIds.filter((entityId) =>
          getEntityVoiceAssistantsIds(this._entityReg, entityId).some((va) =>
            (filter.value as string[]).includes(va)
          )
        );
      }
    }
    this._filteredEntityIds = filteredEntityIds;
  }

  protected willUpdate(changedProps: PropertyValues) {
    super.willUpdate(changedProps);
    if (!this.hasUpdated) {
      this._filters = this._storageFilters;
      this._applyLink();
    }
  }

  // Links, like the ones on a device or area page, say in the URL what to
  // show. The router keeps the page open, so a link can land on it.
  private _applyLink() {
    const searchParams = this._filterParams.searchParams();

    const link = searchParams ? scriptsLinkFromUrl(searchParams) : undefined;

    // Shown, but not stored as the user's choice
    if (link) {
      this._tableSettings.showSearch(link.search);
      this._filters = this._keepItems(link.filters);
      this._applyFilters();
    } else if (searchParams?.toString() === "") {
      // Opened again without params, like from the sidebar. Written once the
      // table has seen the URL without params, so it restores what it stored
      this._filters = this._keepItems(this._storageFilters);
      this._applyFilters();
      queueMicrotask(() => this._writeFilters());

      return;
    }

    this._writeFilters();
  }

  // The filters only work out their items again when their value changes, so
  // keep the items of the ones that stay as they are
  private _keepItems(filters: DataTableFilters): DataTableFilters {
    return Object.fromEntries(
      Object.entries(filters).map(([key, filter]) => {
        const current = this._filters[key];

        return [
          key,
          current && deepEqual(filter.value, current.value) ? current : filter,
        ];
      })
    );
  }

  private _writeFilters() {
    this._filterParams.write(scriptsFilterQueryParams(this._filters));
  }

  protected updated(changedProps: PropertyValues) {
    super.updated(changedProps);
    if (changedProps.has("_entityReg")) {
      this._applyFilters();
    }
  }

  private _editCategory(script: any) {
    const entityReg = this._entityReg.find(
      (reg) => reg.entity_id === script.entity_id
    );
    if (!entityReg) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.script.picker.no_category_support"
        ),
        text: this._modeLocalize(
          "ui.panel.config.script.picker.no_category_entity_reg"
        ),
      });
      return;
    }
    showAssignCategoryDialog(this, {
      scope: "script",
      entityReg,
    });
  }

  private _handleSelectionChanged(
    ev: HASSDomEvent<SelectionChangedEvent>
  ): void {
    this._selected = ev.detail.value;
  }

  private _handleBulkCategory = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (value === "category_create") {
      this._bulkCreateCategory();
      return;
    }
    if (value === "category_none") {
      this._bulkAddCategory(null);
      return;
    }
    if (value?.startsWith("category_")) {
      this._bulkAddCategory(value.substring(9));
    }
  };

  private async _bulkAddCategory(category: string | null) {
    const promises: Promise<UpdateEntityRegistryEntryResult>[] = [];
    this._selected.forEach((entityId) => {
      promises.push(
        updateEntityRegistryEntry(this.hass.callWS, entityId, {
          categories: { script: category },
        })
      );
    });
    const result = await Promise.allSettled(promises);
    if (hasRejectedItems(result)) {
      const rejected = rejectedItems(result);
      showAlertDialog(this, {
        title: this._modeLocalize("ui.panel.config.common.multiselect.failed", {
          number: rejected.length,
        }),
        text: html`<pre>
${rejected
            .map((r) => r.reason.message || r.reason.code || r.reason)
            .join("\r\n")}</pre>`,
      });
    }
  }

  private _handleBulkLabel = (ev: HaDropdownSelectEvent) => {
    ev.preventDefault();
    const value = ev.detail.item.value;
    if (value === "label_create") {
      this._bulkCreateLabel();
      return;
    }
    if (value?.startsWith("label_")) {
      const action = (ev.detail.item as any).action;
      this._bulkLabel(value.substring(6), action);
    }
  };

  private async _bulkLabel(label: string, action: "add" | "remove") {
    const promises: Promise<UpdateEntityRegistryEntryResult>[] = [];
    this._selected.forEach((entityId) => {
      promises.push(
        updateEntityRegistryEntry(this.hass.callWS, entityId, {
          labels:
            action === "add"
              ? this.hass.entities[entityId].labels.concat(label)
              : this.hass.entities[entityId].labels.filter(
                  (lbl) => lbl !== label
                ),
        })
      );
    });
    const result = await Promise.allSettled(promises);
    if (hasRejectedItems(result)) {
      const rejected = rejectedItems(result);
      showAlertDialog(this, {
        title: this._modeLocalize("ui.panel.config.common.multiselect.failed", {
          number: rejected.length,
        }),
        text: html`<pre>
${rejected
            .map((r) => r.reason.message || r.reason.code || r.reason)
            .join("\r\n")}</pre>`,
      });
    }
  }

  private _handleRowClicked(ev: HASSDomEvent<RowClickedEvent>) {
    const entry = this._entityReg.find((e) => e.entity_id === ev.detail.id);
    if (entry) {
      navigate(`/config/script/edit/${entry.unique_id}`);
    } else {
      navigate(`/config/script/show/${ev.detail.id}`);
    }
  }

  private async _exportScripts(
    scripts: ScriptEntity[],
    mode: ExportMode
  ): Promise<void> {
    const configs: Record<string, any>[] = [];
    for (const script of scripts) {
      const entry = this._entityReg.find(
        (e) => e.entity_id === script.entity_id
      );
      if (entry) {
        try {
          // eslint-disable-next-line no-await-in-loop
          configs.push(await fetchScriptFileConfig(this.hass, entry.unique_id));
        } catch {
          // A script that cannot be read is left out of the export.
        }
      }
    }
    await exportConfigs(this, this.hass, "script", configs, mode);
  }

  private _exportSelected = (ev: HaDropdownSelectEvent) => {
    const mode = ev.detail.item.value === "export_copy" ? "copy" : "download";
    const selected = new Set(this._selected);
    void this._exportScripts(
      this.scripts.filter((script) => selected.has(script.entity_id)),
      mode
    );
  };

  private _createNew() {
    if (isComponentLoaded(this.hass.config, "blueprint")) {
      showNewAutomationDialog(this, { mode: "script" });
    } else {
      navigate("/config/script/edit/new");
    }
  }

  private _runScript = async (script: any) => {
    const entry = this._entityReg.find((e) => e.entity_id === script.entity_id);
    if (!entry) {
      return;
    }

    if (hasScriptFields(this.hass.services, entry.unique_id)) {
      this._showInfo(script);
    } else {
      await triggerScript(this.hass, entry.unique_id);
      showToast(this, {
        message: this._modeLocalize("ui.notification_toast.triggered", {
          name: this.hass.formatEntityName(script),
        }),
      });
    }
  };

  private _scriptOfClick(ev: Event): ScriptEntity | undefined {
    const entityId = (ev.currentTarget as HTMLElement & { entityId?: string })
      .entityId;
    return this.scripts.find((script) => script.entity_id === entityId);
  }

  private _runClicked = (ev: Event) => {
    const script = this._scriptOfClick(ev);
    if (script) {
      this._runScript(script);
    }
  };

  private _stopClicked = (ev: Event) => {
    const script = this._scriptOfClick(ev);
    if (script) {
      this._stopScript(script);
    }
  };

  private _stopScript = async (script: ScriptEntity) => {
    await this.hass.callService("script", "turn_off", {
      entity_id: script.entity_id,
    });
    showToast(this, {
      message: this._modeLocalize("ui.panel.config.script.picker.stopped", {
        name: this.hass.formatEntityName(script),
      }),
    });
  };

  private _showInfo(script: any) {
    fireEvent(this, "hass-more-info", { entityId: script.entity_id });
  }

  private _openSettings(script: any) {
    showMoreInfoDialog(this, {
      entityId: script.entity_id,
      view: "settings",
    });
  }

  private _showTrace(script: any) {
    const entry = this._entityReg.find((e) => e.entity_id === script.entity_id);
    if (entry) {
      navigate(`/config/script/trace/${entry.unique_id}`);
    }
  }

  private _showHelp() {
    showAlertDialog(this, {
      title: this._modeLocalize("ui.panel.config.script.caption"),
      text: html`
        ${this._modeLocalize("ui.panel.config.script.picker.introduction")}
        <p>
          <a
            href=${documentationUrl(this.hass, "/docs/scripts/")}
            target="_blank"
            rel="noreferrer"
          >
            ${this._modeLocalize("ui.panel.config.script.picker.learn_more")}
          </a>
        </p>
      `,
    });
  }

  private async _duplicate(script: any) {
    try {
      const entry = this._entityReg.find(
        (e) => e.entity_id === script.entity_id
      );
      if (!entry) {
        return;
      }
      const config = await fetchScriptFileConfig(this.hass, entry.unique_id);
      showScriptEditor({ ...config, alias: undefined });
    } catch (err: any) {
      if (err.status_code === 404) {
        const response = await getScriptStateConfig(
          this.hass,
          script.entity_id
        );
        showScriptEditor(response.config);
        return;
      }
      await showAlertDialog(this, {
        text: this._modeLocalize(
          "ui.panel.config.script.editor.load_error_unknown",
          { err_no: err.status_code }
        ),
      });
    }
  }

  private async _deleteConfirm(script: any) {
    showConfirmationDialog(this, {
      title: this._modeLocalize(
        "ui.panel.config.script.editor.delete_confirm_title"
      ),
      text: this._modeLocalize(
        "ui.panel.config.script.editor.delete_confirm_text",
        { name: script.name }
      ),
      confirmText: this._modeLocalize("ui.common.delete"),
      dismissText: this._modeLocalize("ui.common.cancel"),
      confirm: () => this._delete(script),
      destructive: true,
    });
  }

  private async _delete(script: any) {
    try {
      const entry = this._entityReg.find(
        (e) => e.entity_id === script.entity_id
      );
      if (entry) {
        await deleteScript(this.hass, entry.unique_id);
        this._selected = this._selected.filter(
          (entityId) => entityId !== script.entity_id
        );
      }
    } catch (err: any) {
      await showAlertDialog(this, {
        text:
          err.status_code === 400
            ? this._modeLocalize(
                "ui.panel.config.script.editor.load_error_not_deletable"
              )
            : this._modeLocalize(
                "ui.panel.config.script.editor.load_error_unknown",
                { err_no: err.status_code }
              ),
      });
    }
  }

  private _bulkCreateCategory = () => {
    showCategoryRegistryDetailDialog(this, {
      scope: "script",
      createEntry: async (values) => {
        const category = await createCategoryRegistryEntry(
          this.hass.callWS,
          "script",
          values
        );
        this._bulkAddCategory(category.category_id);
        return category;
      },
    });
  };

  private _bulkCreateLabel = () => {
    showLabelDetailDialog(this, {
      createEntry: async (values) => {
        const label = await createLabelRegistryEntry(this.hass.callWS, values);
        this._bulkLabel(label.label_id, "add");
      },
    });
  };

  private _handleBulkArea = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (value === "area_create") {
      this._bulkCreateArea();
      return;
    }
    if (value === "area_none") {
      this._bulkAddArea(null);
      return;
    }
    if (value?.startsWith("area_")) {
      this._bulkAddArea(value.substring(5));
    }
  };

  private async _bulkAddArea(area: string | null) {
    const promises: Promise<UpdateEntityRegistryEntryResult>[] = [];
    this._selected.forEach((entityId) => {
      promises.push(
        updateEntityRegistryEntry(this.hass.callWS, entityId, {
          area_id: area,
        })
      );
    });
    const result = await Promise.allSettled(promises);
    if (hasRejectedItems(result)) {
      const rejected = rejectedItems(result);
      showAlertDialog(this, {
        title: this._modeLocalize("ui.panel.config.common.multiselect.failed", {
          number: rejected.length,
        }),
        text: html`<pre>
${rejected
            .map((r) => r.reason.message || r.reason.code || r.reason)
            .join("\r\n")}</pre>`,
      });
    }
  }

  private _bulkCreateArea = () => {
    showAreaRegistryDetailDialog(this, {
      createEntry: async (values) => {
        const area = await createAreaRegistryEntry(this.hass, values);
        this._bulkAddArea(area.area_id);
        return area;
      },
    });
  };

  private _renderCategoryItems = (slot = "") =>
    html`${this._categories?.map(
        (category) =>
          html`<ha-dropdown-item
            .slot=${slot}
            .value=${`category_${category.category_id}`}
          >
            ${
              category.icon
                ? html`<ha-icon slot="icon" .icon=${category.icon}></ha-icon>`
                : html`<ha-svg-icon slot="icon" .path=${mdiTag}></ha-svg-icon>`
            }
            ${category.name}
          </ha-dropdown-item>`
      )}
      <ha-dropdown-item .slot=${slot} value="category_none">
        ${this._modeLocalize(
          "ui.panel.config.automation.picker.bulk_actions.no_category"
        )}
      </ha-dropdown-item>
      <wa-divider .slot=${slot}></wa-divider>
      <ha-dropdown-item .slot=${slot} value="category_create">
        ${this._modeLocalize("ui.panel.config.category.editor.add")}
      </ha-dropdown-item>`;

  private _renderLabelItems = (slot = "") =>
    html`${this._labels?.map((label) => {
        const selected = this._selected.every((entityId) =>
          this.hass.entities[entityId]?.labels.includes(label.label_id)
        );
        const partial =
          !selected &&
          this._selected.some((entityId) =>
            this.hass.entities[entityId]?.labels.includes(label.label_id)
          );
        return html`<ha-dropdown-item
          .slot=${slot}
          .value=${`label_${label.label_id}`}
          .action=${selected ? "remove" : "add"}
          type="checkbox"
          .checked=${selected}
          .indeterminate=${partial}
        >
          <ha-label .color=${label.color} .description=${label.description}>
            ${
              label.icon
                ? html`<ha-icon slot="icon" .icon=${label.icon}></ha-icon>`
                : nothing
            }
            ${label.name}
          </ha-label>
        </ha-dropdown-item>`;
      })}
      <wa-divider .slot=${slot}></wa-divider>
      <ha-dropdown-item .slot=${slot} value="label_create">
        ${this._modeLocalize("ui.panel.config.labels.add_label")}
      </ha-dropdown-item>`;

  private _renderAreaItems = (slot = "") =>
    html`${Object.values(this.hass.areas).map(
        (area) =>
          html`<ha-dropdown-item .slot=${slot} .value=${`area_${area.area_id}`}>
            ${
              area.icon
                ? html`<ha-icon slot="icon" .icon=${area.icon}></ha-icon>`
                : html`<ha-svg-icon
                    slot="icon"
                    .path=${mdiTextureBox}
                  ></ha-svg-icon>`
            }
            ${area.name}
          </ha-dropdown-item>`
      )}
      <ha-dropdown-item .slot=${slot} value="area_none">
        ${this._modeLocalize(
          "ui.panel.config.devices.picker.bulk_actions.no_area"
        )}
      </ha-dropdown-item>
      <wa-divider .slot=${slot}></wa-divider>
      <ha-dropdown-item .slot=${slot} value="area_create">
        ${this._modeLocalize(
          "ui.panel.config.devices.picker.bulk_actions.add_area"
        )}
      </ha-dropdown-item>`;

  private _bulkLocalize = (
    key: string,
    values?: Record<string, string | number>
  ): string => this._modeLocalize(key as any, values);

  private _deleteSelected = () => {
    // Only rows with an entity registry entry are selectable, so every selected
    // script has a unique ID. The backend still refuses the ones that aren't
    // stored in scripts.yaml, those end up in the failure alert.
    const entries = this._entityReg.filter((entry) =>
      this._selected.includes(entry.entity_id)
    );
    let failedCount = 0;

    showConfirmationDialog(this, {
      title: this.hass.localize(
        "ui.panel.config.script.picker.bulk_actions.delete_selected.confirm_title"
      ),
      text: this.hass.localize(
        "ui.panel.config.script.picker.bulk_actions.delete_selected.confirm_text",
        { count: entries.length }
      ),
      confirmText: this.hass.localize("ui.common.delete"),
      dismissText: this.hass.localize("ui.common.cancel"),
      destructive: true,
      action: async () => {
        const results = await Promise.allSettled(
          entries.map((entry) => deleteScript(this.hass, entry.unique_id))
        );
        failedCount = rejectedItems(results).length;
        this._dataTable?.clearSelection();
      },
    }).then((confirmed) => {
      if (confirmed && failedCount) {
        showAlertDialog(this, {
          title: this.hass.localize(
            "ui.panel.config.script.picker.bulk_actions.delete_selected.failed_title"
          ),
          text: this.hass.localize(
            "ui.panel.config.script.picker.bulk_actions.delete_selected.failed",
            { count: failedCount }
          ),
        });
      }
    });
  };

  private _filteredRowsChanged = () => {
    if (this._selected.length) {
      this.requestUpdate();
    }
  };

  private _selectAllRows = () => selectAllTableRows(this._dataTable);

  private _invertRows = () => invertTableRows(this._dataTable);

  private _clearRows = () => this._dataTable?.clearSelection();

  private _handleCollapseChanged(ev: CustomEvent) {
    this._activeCollapsed = ev.detail.value;
  }

  private _handleColumnsChanged(ev: CustomEvent) {
    this._activeColumnOrder = ev.detail.columnOrder;
    this._activeHiddenColumns = ev.detail.hiddenColumns;
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          display: block;
          height: 100%;
        }
        hass-tabs-subpage-data-table {
          --data-table-row-height: 52px;
        }
        hass-tabs-subpage-data-table.narrow {
          --data-table-row-height: 56px;
        }
        a {
          text-decoration: none;
        }
        .empty {
          --mdc-icon-size: 80px;
          max-width: 500px;
        }
        .empty ha-button {
          --mdc-icon-size: 24px;
        }
        .empty h2 {
          margin-block: var(--ha-space-5);
          font-family: var(--ha-font-family-heading);
          font-size: var(--ha-font-size-3xl);
          font-weight: var(--ha-font-weight-normal);
          line-height: var(--ha-line-height-condensed);
          white-space: normal;
          overflow: visible;
        }
        ha-assist-chip {
          --ha-assist-chip-container-shape: 10px;
        }
        ha-dropdown ha-assist-chip {
          --ha-assist-chip-trailing-space: 8px;
        }
        .bulk {
          position: fixed;
          z-index: 4;
          bottom: calc(
            var(--ha-phone-bar-height, 0px) +
              var(--ha-phone-viewport-inset-bottom, 0px) +
              var(--ha-time-awareness-height, 0px) +
              var(
                --app-safe-area-inset-bottom,
                env(safe-area-inset-bottom, 0px)
              ) +
              var(--ha-bottom-tabs-height, 0px) + var(--ha-space-4)
          );
          inset-inline: var(--ha-sidebar-width, 0px) 0;
          box-sizing: border-box;
          width: min(
            720px,
            calc(100% - var(--ha-sidebar-width, 0px) - var(--ha-space-8))
          );
          margin-inline: auto;
        }
        .bulk.narrow {
          inset-inline: 0;
          width: calc(100% - var(--ha-space-8));
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-script-picker": HaScriptPicker;
  }
}
