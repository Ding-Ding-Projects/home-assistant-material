import "@home-assistant/webawesome/dist/components/divider/divider";
import {
  mdiAlertCircle,
  mdiCancel,
  mdiChevronDown,
  mdiChevronUp,
  mdiCog,
  mdiContentDuplicate,
  mdiCounter,
  mdiDelete,
  mdiDownload,
  mdiGoogleCirclesGroup,
  mdiMenuDown,
  mdiPlus,
  mdiProgressHelper,
  mdiSigma,
  mdiTag,
  mdiTimerOutline,
  mdiToggleSwitchOutline,
  mdiTrashCan,
} from "@mdi/js";
import type { HassEntity } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { LitElement, css, html, nothing } from "lit";
import "../../../components/bulk/ha-bulk-bar";
import { customElement, property, query, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import {
  filteredTableCount,
  hiddenTableSelection,
  invertTableRows,
  selectAllTableRows,
} from "../../../components/bulk/table-selection";
import { DataTableSettingsController } from "../../../common/controllers/data-table-settings-controller";
import { QueryParamsController } from "../../../common/controllers/query-params-controller";
import { consume } from "../../../common/decorators/consume";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { storage } from "../../../common/decorators/storage";
import { fireEvent, type HASSDomEvent } from "../../../common/dom/fire_event";
import { mainWindow } from "../../../common/dom/get_main_window";
import { computeAreaName } from "../../../common/entity/compute_area_name";
import { computeStateDomain } from "../../../common/entity/compute_state_domain";
import { navigate, replaceCurrentUrl } from "../../../common/navigate";
import { currentPath } from "../../../common/url/current-path";
import type {
  LocalizeFunc,
  LocalizeKeys,
} from "../../../common/translations/localize";
import {
  helpersFilterQueryParamConfig,
  helpersFilterQueryParams,
  helpersFilterQueryString,
  helpersLinkFromUrl,
} from "../../../common/url/helpers-query-params";
import { debounce } from "../../../common/util/debounce";
import {
  hasRejectedItems,
  rejectedItems,
} from "../../../common/util/promise-all-settled-results";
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
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-filter-categories";
import "../../../components/ha-filter-devices";
import "../../../components/ha-filter-floor-areas";
import "../../../components/ha-filter-labels";
import "../../../components/ha-filter-voice-assistants";
import "../../../components/ha-icon";
import "../../../components/ha-icon-overflow-menu";
import "../../../components/ha-entity-id-icon";
import "../../../components/ha-svg-icon";
import "../../../components/ha-tooltip";
import { getSignedPath } from "../../../data/auth";
import type { CategoryRegistryEntry } from "../../../data/category_registry";
import {
  createCategoryRegistryEntry,
  subscribeCategoryRegistry,
} from "../../../data/category_registry";
import type { CloudStatus } from "../../../data/cloud";
import type { ConfigEntry } from "../../../data/config_entries";
import {
  ERROR_STATES,
  deleteConfigEntry,
  subscribeConfigEntries,
} from "../../../data/config_entries";
import { getConfigFlowHandlers } from "../../../data/config_flow";
import { fullEntitiesContext, labelsContext } from "../../../data/context";
import type {
  DataTableFiltersItems,
  DataTableFiltersValue,
  DataTableFiltersValues,
} from "../../../data/data_table_filters";
import { filtersMatchUnassignedItem } from "../../../data/data_table_filters";
import {
  fetchDiagnosticHandlers,
  getConfigEntryDiagnosticsDownloadUrl,
} from "../../../data/diagnostics";
import type {
  EntityRegistryEntry,
  UpdateEntityRegistryEntryResult,
} from "../../../data/entity/entity_registry";
import {
  entityRegistryByEntityId,
  updateEntityRegistryEntry,
} from "../../../data/entity/entity_registry";
import { fetchEntitySourcesWithCache } from "../../../data/entity/entity_sources";
import { getEntityVoiceAssistantsIds } from "../../../data/expose";
import { HELPERS_CRUD } from "../../../data/helpers_crud";
import type { IntegrationManifest } from "../../../data/integration";
import {
  domainToName,
  fetchIntegrationManifest,
  fetchIntegrationManifests,
} from "../../../data/integration";
import type { LabelRegistryEntry } from "../../../data/label/label_registry";
import { createLabelRegistryEntry } from "../../../data/label/label_registry";
import { showConfigFlowDialog } from "../../../dialogs/config-flow/show-dialog-config-flow";
import { showOptionsFlowDialog } from "../../../dialogs/config-flow/show-dialog-options-flow";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../../dialogs/generic/show-dialog-box";
import { showMoreInfoDialog } from "../../../dialogs/more-info/show-ha-more-info-dialog";
import "../../../layouts/hass-loading-screen";
import { withFilterKeys } from "../../../components/layout/collapsible-statistics-logic";
import { buildListStatistics } from "../../../components/layout/list-statistics";
import "../../../layouts/hass-tabs-subpage-data-table";
import type { HaTabsSubpageDataTable } from "../../../layouts/hass-tabs-subpage-data-table";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import { fileDownload } from "../../../util/file_download";
import { showAssignCategoryDialog } from "../category/show-dialog-assign-category";
import { categoryGroupActions } from "../category/category-group-actions";
import { showCategoryRegistryDetailDialog } from "../category/show-dialog-category-registry-detail";
import {
  getAreaTableColumn,
  getCategoryTableColumn,
  getEditableTableColumn,
  getEntityIdTableColumn,
  getLabelsTableColumn,
} from "../common/data-table-columns";
import { configSections } from "../config-sections";
import { renderConfigEntryError } from "../integrations/ha-config-integration-page";
import "../integrations/ha-integration-overflow-menu";
import { showLabelDetailDialog } from "../labels/show-dialog-label-detail";
import {
  getAssistantsSortableKey,
  getAssistantsTableColumn,
} from "../voice-assistants/expose/assistants-table-column";
import { getAvailableAssistants } from "../voice-assistants/expose/available-assistants";
import { HELPER_DOMAINS, isHelperDomain, type HelperDomain } from "./const";
import "./ha-helper-state-text";
import { showHelperDetailDialog } from "./show-dialog-helper-detail";
import { computeDomain } from "../../../common/entity/compute_domain";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";

function equalHelperEntity(
  a: HassEntity,
  b: HassEntity,
  formatEntityName: HomeAssistant["formatEntityName"]
): boolean {
  return (
    a === b ||
    (a.entity_id === b.entity_id &&
      formatEntityName(a) === formatEntityName(b) &&
      a.attributes?.editable === b.attributes?.editable)
  );
}

// The kinds offered first in the "Create a helper" card. The last two are
// config flows, so they are only offered when the instance has them.
const QUICK_CREATE_KINDS: {
  domain: string;
  path: string;
  nameKey: string;
  descriptionKey: string;
}[] = [
  {
    domain: "input_boolean",
    path: mdiToggleSwitchOutline,
    nameKey: "ui.panel.config.helpers.types.input_boolean",
    descriptionKey: "ui.panel.config.helpers.picker.kinds.input_boolean",
  },
  {
    domain: "counter",
    path: mdiCounter,
    nameKey: "ui.panel.config.helpers.types.counter",
    descriptionKey: "ui.panel.config.helpers.picker.kinds.counter",
  },
  {
    domain: "timer",
    path: mdiTimerOutline,
    nameKey: "ui.panel.config.helpers.types.timer",
    descriptionKey: "ui.panel.config.helpers.picker.kinds.timer",
  },
  {
    domain: "group",
    path: mdiGoogleCirclesGroup,
    nameKey: "ui.panel.config.helpers.picker.kinds.group_name",
    descriptionKey: "ui.panel.config.helpers.picker.kinds.group",
  },
  {
    domain: "template",
    path: mdiSigma,
    nameKey: "ui.panel.config.helpers.picker.kinds.template_name",
    descriptionKey: "ui.panel.config.helpers.picker.kinds.template",
  },
];

interface HelperItem {
  id: string;
  name: string;
  icon?: string;
  entity_id: string;
  editable?: boolean;
  type: string;
  configEntry?: ConfigEntry;
  entity?: HassEntity;
  category: string | undefined;
  area?: string;
  label_entries: LabelRegistryEntry[];
  labels: string[]; // search only
  assistants: string[];
  assistants_sortable_key: string | undefined;
  disabled?: boolean;
}

const getConfigEntry = (
  entityEntries: Record<string, EntityRegistryEntry>,
  configEntries: Record<string, ConfigEntry>,
  entityId: string
) => {
  const configEntryId = entityEntries![entityId]?.config_entry_id;
  return configEntryId ? configEntries![configEntryId] : undefined;
};

@customElement("ha-config-helpers")
export class HaConfigHelpers extends SubscribeMixin(LitElement) {
  // Draws the page again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // The page's strings in the chosen language mode, where they have Cantonese.
  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  private _tableSettings = new DataTableSettingsController(
    this,
    {
      search: "helpers-table-search",
      sorting: "helpers-table-sort",
      grouping: "helpers-table-grouping",
    },
    { defaultGrouping: "category" }
  );

  @storage({
    key: "helpers-table-collapsed",
    state: false,
    subscribe: false,
  })
  private _activeCollapsed?: string;

  @storage({
    key: "helpers-table-column-order",
    state: false,
    subscribe: false,
  })
  private _activeColumnOrder?: string[];

  @storage({
    key: "helpers-table-hidden-columns",
    state: false,
    subscribe: false,
  })
  private _activeHiddenColumns?: string[];

  // On a phone the create card rests on one line; its kinds open on a press.
  @state() private _createOpen = false;

  @state() private _helperEntities?: HassEntity[];

  @state() private _disabledEntityEntries?: EntityRegistryEntry[];

  @state() private _configEntries?: Record<string, ConfigEntry>;

  @state() private _entitySource?: Record<string, string>;

  @state() private _selected: string[] = [];

  @state() private _activeFilters?: string[];

  @state() private _helperManifests?: Record<string, IntegrationManifest>;

  @state() private _diagnosticHandlers?: Record<string, boolean>;

  // The kinds of helper that are set up through a config flow
  @state() private _flowKinds?: string[];

  @state()
  private _filters: DataTableFiltersValues = {};

  @storage({
    storage: "sessionStorage",
    key: "helpers-table-filters",
    state: false,
    subscribe: false,
  })
  private _storageFilters: DataTableFiltersValues = {};

  @state() private _filteredItems: DataTableFiltersItems = {};

  @state() private _expandedFilter?: string;

  @state()
  _categories!: CategoryRegistryEntry[];

  @consume({ context: labelsContext, subscribe: true })
  @state()
  _labels?: LabelRegistryEntry[];

  @state()
  @consume({ context: fullEntitiesContext, subscribe: true })
  _entityReg?: EntityRegistryEntry[];

  @state() private _filteredHelperEntityIds?: string[] | null;

  // Not cached, the table only renders once the helpers have loaded
  @query("hass-tabs-subpage-data-table")
  private _dataTable?: HaTabsSubpageDataTable;

  // The filters are kept in the URL by the page, the search, sorting and
  // grouping by the table
  private _filterParams = new QueryParamsController(
    this,
    helpersFilterQueryParamConfig,
    {
      enabled: () => true,
      navigated: () => this._applyLink(),
    }
  );

  private get _availableAssistants() {
    return getAvailableAssistants(this.cloudStatus, this.hass);
  }

  private _debouncedFetchEntitySources = debounce(
    () => this._fetchEntitySources(),
    500,
    false
  );

  public hassSubscribe() {
    return [
      subscribeConfigEntries(
        this.hass,
        async (messages) => {
          const newEntries = this._configEntries
            ? { ...this._configEntries }
            : {};
          messages.forEach((message) => {
            if (message.type === null || message.type === "added") {
              newEntries[message.entry.entry_id] = message.entry;
            } else if (message.type === "removed") {
              delete newEntries[message.entry.entry_id];
            } else if (message.type === "updated") {
              newEntries[message.entry.entry_id] = message.entry;
            }
            if (
              this._entitySource &&
              this._configEntries &&
              message.entry.state === "loaded" &&
              this._configEntries[message.entry.entry_id]?.state !== "loaded"
            ) {
              this._debouncedFetchEntitySources();
            }
          });
          this._configEntries = newEntries;
        },
        { type: ["helper"] }
      ),
      subscribeCategoryRegistry(
        this.hass.connection,
        "helpers",
        (categories) => {
          this._categories = categories;
        }
      ),
    ];
  }

  // Opens a helper's details in the row right under it.
  // On a phone the details also hold "Run a quick action", which the row
  // leaves out.
  private _rowDetails = memoizeOne((hass: HomeAssistant, narrow: boolean) =>
    entityRowDetailsRenderer(
      hass,
      (helper) => (helper.entity ? helper.entity_id : undefined),
      narrow
    )
  );

  private _columns = memoizeOne(
    (
      localize: LocalizeFunc,
      entitiesToCheck?: any[]
    ): DataTableColumnContainer<HelperItem> => ({
      icon: {
        title: "",
        label: localize("ui.panel.config.helpers.picker.headers.icon"),
        type: "icon",
        showNarrow: true,
        moveable: false,
        template: (helper) =>
          helper.entity
            ? html`<ha-entity-id-icon
                .entityId=${helper.entity_id}
                state-title
              ></ha-entity-id-icon>`
            : html`<ha-svg-icon
                .path=${helper.icon}
                role="img"
                aria-label=${
                  !helper.configEntry
                    ? localize(
                        "ui.panel.config.entities.picker.status.disabled"
                      )
                    : helper.configEntry.state === "loaded"
                      ? localize(
                          "ui.panel.config.entities.picker.status.unavailable"
                        )
                      : localize(
                          `ui.panel.config.integrations.config_entry.state.${helper.configEntry.state}`
                        )
                }
                style="color: var(--error-color)"
              ></ha-svg-icon>`,
      },
      name: {
        title: localize("ui.panel.config.helpers.picker.headers.name"),
        main: true,
        sortable: true,
        filterable: true,
        flex: 2,
        direction: "asc",
        extraTemplate: (helper) =>
          helper.label_entries.length
            ? html`
                <ha-data-table-labels
                  .labels=${helper.label_entries}
                ></ha-data-table-labels>
              `
            : nothing,
      },
      localized_type: {
        title: localize("ui.panel.config.helpers.picker.headers.type"),
        sortable: true,
        filterable: true,
        groupable: true,
        urlName: "type",
      },
      entity_id: getEntityIdTableColumn(localize),
      state: {
        title: localize("ui.panel.config.helpers.picker.headers.state"),
        minWidth: "100px",
        template: (helper) =>
          helper.entity
            ? html`<ha-helper-state-text
                .entityId=${helper.entity_id}
              ></ha-helper-state-text>`
            : nothing,
      },
      category: getCategoryTableColumn(localize),
      area: getAreaTableColumn(localize),
      labels: getLabelsTableColumn(),
      editable: getEditableTableColumn(
        localize,
        localize("ui.panel.config.entities.picker.status.unmanageable")
      ),
      quick_actions: entityQuickActionsColumn<HelperItem>(
        modeText(
          this.hass.localize,
          "ui.components.quick_control.actions_column"
        ),
        this,
        (helper) => (helper.entity ? helper.entity_id : undefined),
        (helper) => helper.id
      ),
      actions: {
        lastFixed: true,
        title: "",
        label: this._modeLocalize("ui.panel.config.generic.headers.actions"),
        type: "overflow-menu",
        showNarrow: true,
        template: (helper) => html`
          <ha-icon-overflow-menu
            narrow
            .label=${this._modeLocalize("ui.common.overflow_menu_for", {
              name: helper.name,
            })}
            .items=${[
              ...(helper.configEntry &&
              ERROR_STATES.includes(helper.configEntry.state)
                ? [
                    {
                      path: mdiAlertCircle,
                      label: this._modeLocalize(
                        "ui.panel.config.helpers.picker.error_information"
                      ),
                      warning: true,
                      action: () => this._showError(helper),
                    },
                  ]
                : []),
              {
                path: mdiCog,
                label: this._modeLocalize(
                  "ui.panel.config.automation.picker.show_settings"
                ),
                action: () => this._openSettings(helper),
              },
              {
                path: mdiTag,
                label: this._modeLocalize(
                  `ui.panel.config.automation.picker.${helper.category ? "edit_category" : "assign_category"}`
                ),
                action: () => this._editCategory(helper),
              },
              ...(helper.configEntry &&
              helper.editable &&
              ERROR_STATES.includes(helper.configEntry.state) &&
              helper.entity === undefined
                ? [
                    {
                      path: mdiTrashCan,
                      label: this._modeLocalize("ui.common.delete"),
                      warning: true,
                      action: () => this._deleteEntry(helper),
                    },
                  ]
                : []),
              ...(this._diagnosticHandlers?.[helper.type] && helper.configEntry
                ? [
                    {
                      path: mdiDownload,
                      label: this._modeLocalize(
                        "ui.panel.config.integrations.config_entry.download_diagnostics"
                      ),
                      action: () => this._downloadDiagnostics(helper),
                    },
                  ]
                : []),
              ...(helper.editable && helper.entity_id
                ? [
                    {
                      divider: true,
                    },
                    ...(isHelperDomain(helper.type)
                      ? [
                          {
                            path: mdiContentDuplicate,
                            label: this._modeLocalize("ui.common.duplicate"),
                            action: () => this._duplicateHelper(helper),
                          },
                        ]
                      : []),
                    {
                      path: mdiDelete,
                      label: this._modeLocalize("ui.common.delete"),
                      warning: true,
                      action: () => this._deleteHelper(helper),
                    },
                  ]
                : []),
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
    })
  );

  private _helperEntityIds = memoizeOne(
    (
      entityReg: EntityRegistryEntry[],
      entitySource: Record<string, string>,
      helperManifests: Record<string, IntegrationManifest>
    ) => {
      const entityIds = new Set<string>();
      //Entity registry entities have their source in the registry.
      for (const entry of entityReg) {
        if (entry.platform in helperManifests) {
          entityIds.add(entry.entity_id);
        }
      }

      //Entities without registry get their source from fetchEntitySources
      for (const entityId of Object.keys(entitySource)) {
        entityIds.add(entityId);
      }

      return entityIds;
    }
  );

  private _getItems = memoizeOne(
    (
      localize: LocalizeFunc,
      stateItems: HassEntity[],
      formatEntityName: HomeAssistant["formatEntityName"],
      disabledEntries: EntityRegistryEntry[],
      configEntries: Record<string, ConfigEntry>,
      entityReg: EntityRegistryEntry[],
      categoryReg?: CategoryRegistryEntry[],
      labelReg?: LabelRegistryEntry[],
      filteredStateItems?: string[] | null,
      includeUnassigned = true
    ): HelperItem[] => {
      if (filteredStateItems === null) {
        return [];
      }

      const configEntriesCopy = { ...configEntries };

      const states = stateItems.map((entityState) => {
        const configEntry = getConfigEntry(
          entityRegistryByEntityId(entityReg),
          configEntries,
          entityState.entity_id
        );

        if (configEntry) {
          delete configEntriesCopy[configEntry!.entry_id];
        }

        return {
          id: entityState.entity_id,
          name: formatEntityName(entityState),
          entity_id: entityState.entity_id,
          editable:
            configEntry !== undefined || entityState.attributes.editable,
          type: configEntry
            ? configEntry.domain
            : entityRegistryByEntityId(entityReg)[entityState.entity_id]
                ?.platform ||
              this._entitySource![entityState.entity_id] ||
              computeDomain(entityState.entity_id),
          configEntry,
          entity: entityState,
        };
      });

      const entries = Object.values(configEntriesCopy)
        .map((configEntry) => {
          const entityEntry = entityReg.find(
            (entry) => entry.config_entry_id === configEntry.entry_id
          );
          return {
            id: configEntry.entry_id,
            entity_id: "",
            icon:
              configEntry.state === "setup_in_progress"
                ? mdiProgressHelper
                : mdiAlertCircle,
            name: configEntry.title || "",
            editable: true,
            type: configEntry.domain,
            configEntry,
            entity: undefined,
            selectable: false,
            disabled: !!entityEntry?.disabled_by,
          };
        })
        .filter((e) => !e.disabled);

      const disabledItems = (disabledEntries || []).map((e) => ({
        id: e.entity_id,
        entity_id: e.entity_id,
        icon: mdiCancel,
        name: e.name || e.original_name || e.entity_id,
        editable: true,
        type: e.platform,
        configEntry: undefined,
        entity: undefined,
        selectable: true,
        disabled: true,
      }));

      return [...states, ...entries, ...disabledItems]
        .filter((item) => {
          if (!filteredStateItems) {
            return true;
          }
          // A config entry that has no entity yet has nothing assigned
          return item.entity_id
            ? filteredStateItems.includes(item.entity_id)
            : includeUnassigned;
        })
        .map((item) => {
          const entityRegEntry =
            entityRegistryByEntityId(entityReg)[item.entity_id];
          const labels = labelReg && entityRegEntry?.labels;
          const label_entries = (labels || [])
            .map((lbl) => labelReg!.find((label) => label.label_id === lbl))
            .filter((lbl): lbl is LabelRegistryEntry => lbl !== undefined);
          const category = entityRegEntry?.categories.helpers;
          const deviceId = entityRegEntry?.device_id;
          const areaId =
            entityRegEntry?.area_id || this.hass.devices?.[deviceId!]?.area_id;
          const area =
            areaId && this.hass.areas?.[areaId]
              ? computeAreaName(this.hass.areas[areaId])
              : undefined;
          const assistants = getEntityVoiceAssistantsIds(
            entityReg,
            item.entity_id
          );
          return {
            ...item,
            localized_type:
              domainToName(localize, item.type) ||
              localize(
                `ui.panel.config.helpers.types.${item.type}` as LocalizeKeys
              ) ||
              item.type,
            label_entries,
            labels: label_entries.map((lbl) => lbl.name),
            category: category
              ? categoryReg?.find((cat) => cat.category_id === category)?.name
              : undefined,
            area,
            assistants,
            assistants_sortable_key: getAssistantsSortableKey(assistants),
          };
        });
    }
  );

  private _labelsForEntity(entityId: string): string[] {
    return (
      this.hass.entities[entityId]?.labels ||
      entityRegistryByEntityId(this._entityReg || [])[entityId]?.labels ||
      []
    );
  }

  protected render(): TemplateResult {
    if (
      !this.hass ||
      this._helperEntities === undefined ||
      this._entityReg === undefined ||
      this._configEntries === undefined
    ) {
      return html`<hass-loading-screen></hass-loading-screen>`;
    }

    const helpers = this._getItems(
      this._modeLocalize,
      this._helperEntities,
      this.hass.formatEntityName,
      this._disabledEntityEntries || [],
      this._configEntries,
      this._entityReg,
      this._categories,
      this._labels,
      this._filteredHelperEntityIds,
      filtersMatchUnassignedItem(this._filters)
    );
    return html`
      <hass-tabs-subpage-data-table
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config"
        .route=${this.route}
        .tabs=${configSections.devices}
        .renderRowDetails=${this._rowDetails(this.hass, this.narrow)}
        .searchLabel=${this._modeLocalize(
          "ui.panel.config.helpers.picker.search",
          { number: helpers.length }
        )}
        .summary=${this._modeLocalize(
          "ui.panel.config.helpers.picker.summary",
          {
            number: helpers.length,
          }
        )}
        .statistics=${withFilterKeys(
          buildListStatistics(this._modeLocalize, {
            total:
              this._helperEntities.length +
              (this._disabledEntityEntries?.length ?? 0),
            shown: helpers.length,
            selected: this._selected.length,
            extras: [
              {
                key: "unavailable",
                value: this._helperEntities.filter(
                  (entity) => entity.state === "unavailable"
                ).length,
              },
              {
                key: "disabled",
                value: this._disabledEntityEntries?.length ?? 0,
              },
            ],
          }),
          // This page has no status filter yet, so only the total acts
          []
        )}
        @statistic-selected=${this._clearFilter}
        .emptyActionLabel=${this._modeLocalize(
          "ui.panel.config.helpers.picker.create_helper"
        )}
        @empty-action=${this._createHelper}
        selectable
        keep-hidden-selection
        .selected=${this._selected.length}
        @selection-changed=${this._handleSelectionChanged}
        has-filters
        .filters=${
          Object.values(this._filters).filter((filter) =>
            Array.isArray(filter)
              ? filter.length
              : filter &&
                Object.values(filter).some((val) =>
                  Array.isArray(val) ? val.length : val
                )
          ).length
        }
        .columns=${this._columns(this._modeLocalize, helpers)}
        .data=${helpers}
        .initialGroupColumn=${this._tableSettings.grouping}
        .renderGroupActions=${this._groupActions(
          "helpers",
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
        .activeFilters=${this._activeFilters}
        @clear-filter=${this._clearFilter}
        @row-click=${this._openEditDialog}
        @filtered-rows-changed=${this._filteredRowsChanged}
        ?bulk-bar=${this._selected.length > 0}
        sync-url
        .filter=${this._tableSettings.search}
        @search-changed=${this._tableSettings.searchChanged}
        has-fab
        clickable
        .noDataText=${this._modeLocalize(
          "ui.panel.config.helpers.picker.no_helpers"
        )}
        class=${this.narrow ? "narrow" : ""}
      >
        ${this._renderCreateCard()}
        <ha-filter-floor-areas
          .type=${"entity"}
          include-disabled-entities
          .value=${this._filters["ha-filter-floor-areas"]}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-floor-areas"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-floor-areas>
        <ha-filter-devices
          .type=${"entity"}
          .value=${this._filters["ha-filter-devices"]}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-devices"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-devices>
        <ha-filter-labels
          .value=${this._filters["ha-filter-labels"]}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-labels"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-labels>
        <ha-filter-categories
          scope="helpers"
          .value=${this._filters["ha-filter-categories"]}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-categories"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-categories>
        <ha-filter-voice-assistants
          .value=${this._filters["ha-filter-voice-assistants"]}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-voice-assistants"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-voice-assistants>

        <ha-integration-overflow-menu
          .hass=${this.hass}
          slot="toolbar-icon"
        ></ha-integration-overflow-menu>
        <ha-button slot="fab" size="l" @click=${this._createHelper}>
          <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.helpers.picker.create_helper")}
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
              </ha-bulk-bar>
            </div>`
          : nothing
      }
    `;
  }

  /** The kinds people reach for most, one press from creating one. */
  private _renderCreateCard() {
    const flows = this._flowKinds;
    const kinds = QUICK_CREATE_KINDS.filter(
      (kind) => isHelperDomain(kind.domain) || flows?.includes(kind.domain)
    );
    const total = flows
      ? new Set<string>([...HELPER_DOMAINS, ...flows]).size
      : undefined;

    return html`<section
      slot="top-header"
      class="create-card"
      aria-labelledby="create-card-title"
    >
      <h2 id="create-card-title">
        ${this._modeLocalize("ui.panel.config.helpers.picker.create_title")}
      </h2>
      ${
        this.narrow
          ? html`<ha-icon-button
              class="kinds-toggle"
              .path=${this._createOpen ? mdiChevronUp : mdiChevronDown}
              .label=${this._modeLocalize(
                this._createOpen
                  ? "ui.panel.config.helpers.picker.hide_common_kinds"
                  : "ui.panel.config.helpers.picker.show_common_kinds"
              )}
              aria-expanded=${this._createOpen ? "true" : "false"}
              aria-controls="create-card-kinds"
              @click=${this._toggleCreateKinds}
            ></ha-icon-button>`
          : nothing
      }
      <ul
        class="kinds"
        id="create-card-kinds"
        ?hidden=${this.narrow && !this._createOpen}
      >
        ${kinds.map(
          (kind) =>
            html`<li>
              <button
                type="button"
                class="kind"
                @click=${this._createKind}
                data-domain=${kind.domain}
              >
                <span class="kind-icon">
                  <ha-svg-icon .path=${kind.path}></ha-svg-icon>
                </span>
                <span class="kind-text">
                  <span class="kind-name"
                    >${this._modeLocalize(kind.nameKey as LocalizeKeys)}</span
                  >
                  <span class="kind-description"
                    >${this._modeLocalize(kind.descriptionKey as LocalizeKeys)}</span
                  >
                </span>
              </button>
            </li>`
        )}
      </ul>
      <ha-button appearance="plain" @click=${this._createHelper}>
        ${
          total === undefined
            ? this._modeLocalize(
                "ui.panel.config.helpers.picker.see_all_kinds_unknown"
              )
            : this._modeLocalize(
                "ui.panel.config.helpers.picker.see_all_kinds",
                {
                  count: total,
                }
              )
        }
      </ha-button>
    </section>`;
  }

  private async _createKind(ev: Event) {
    const domain = (ev.currentTarget as HTMLElement).dataset.domain;
    if (!domain) {
      return;
    }
    if (isHelperDomain(domain)) {
      showHelperDetailDialog(this, { domain });
      return;
    }
    showConfigFlowDialog(this, {
      startFlowHandler: domain,
      manifest: await fetchIntegrationManifest(this.hass, domain),
    });
  }

  private _filterExpanded(ev) {
    if (ev.detail.expanded) {
      this._expandedFilter = ev.target.localName;
    } else if (this._expandedFilter === ev.target.localName) {
      this._expandedFilter = undefined;
    }
  }

  private _filterChanged(ev) {
    this._setFilter(ev.target.localName, ev.detail.value, ev.detail.items);
  }

  private _setFilter(
    type: string,
    value: DataTableFiltersValue,
    items: Set<string> | undefined
  ) {
    const filters = { ...this._filters, [type]: value };

    // A filter also sends the value it was given, once it has found its items.
    // Only a change to what the URL holds is the user's, so a link isn't stored.
    if (
      helpersFilterQueryString(filters) !==
      helpersFilterQueryString(this._filters)
    ) {
      this._storageFilters = {
        ...this._storageFilters,
        [type]: value,
      };
    }

    this._filters = filters;
    this._filteredItems = { ...this._filteredItems, [type]: items };
    this._writeFilters();
    this._applyFilters();
  }

  private _groupActions = memoizeOne(categoryGroupActions);

  private _categoryDeleted = (categoryId: string) => {
    const value = this._filters["ha-filter-categories"];

    if (!Array.isArray(value) || !value.includes(categoryId)) {
      return;
    }

    const remaining = value.filter((id) => id !== categoryId);

    this._setFilter(
      "ha-filter-categories",
      remaining.length ? remaining : undefined,
      undefined
    );
  };

  private _applyFilters() {
    if (!this._helperEntities) {
      return;
    }
    const filters = Object.entries(this._filters);

    let items: Set<string> | undefined;

    Object.values(this._filteredItems).forEach((itms) => {
      if (!itms) {
        return;
      }
      if (!items) {
        items = itms;
        return;
      }
      items =
        "intersection" in items
          ? // @ts-ignore
            items.intersection(itms)
          : new Set([...items].filter((x) => itms!.has(x)));
    });

    for (const [key, filter] of filters) {
      if (
        key === "ha-filter-labels" &&
        Array.isArray(filter) &&
        filter.length
      ) {
        const labelItems = new Set<string>();
        this._helperEntities
          .filter((stateItem) =>
            entityRegistryByEntityId(this._entityReg || [])[
              stateItem.entity_id
            ]?.labels.some((lbl) => filter.includes(lbl))
          )
          .forEach((stateItem) => labelItems.add(stateItem.entity_id));
        (this._disabledEntityEntries || [])
          .filter((entry) => entry.labels.some((lbl) => filter.includes(lbl)))
          .forEach((entry) => labelItems.add(entry.entity_id));
        if (!items) {
          items = labelItems;
          continue;
        }
        items =
          "intersection" in items
            ? // @ts-ignore
              items.intersection(labelItems)
            : new Set([...items].filter((x) => labelItems!.has(x)));
      } else if (
        key === "ha-filter-categories" &&
        Array.isArray(filter) &&
        filter.length
      ) {
        const categoryItems = new Set<string>();
        this._helperEntities
          .filter((stateItem) => {
            const category = entityRegistryByEntityId(this._entityReg || [])[
              stateItem.entity_id
            ]?.categories.helpers;

            return category !== undefined && filter.includes(category);
          })
          .forEach((stateItem) => categoryItems.add(stateItem.entity_id));
        (this._disabledEntityEntries || [])
          .filter((entry) => filter.includes(entry.categories.helpers))
          .forEach((entry) => categoryItems.add(entry.entity_id));
        if (!items) {
          items = categoryItems;
          continue;
        }
        items =
          "intersection" in items
            ? // @ts-ignore
              items.intersection(categoryItems)
            : new Set([...items].filter((x) => categoryItems!.has(x)));
      } else if (
        key === "ha-filter-voice-assistants" &&
        Array.isArray(filter) &&
        filter.length
      ) {
        const assistItems = new Set<string>();
        this._helperEntities
          .filter((stateItem) =>
            getEntityVoiceAssistantsIds(
              this._entityReg || [],
              stateItem.entity_id
            ).some((va) => (filter as string[]).includes(va))
          )
          .forEach((stateItem) => assistItems.add(stateItem.entity_id));
        (this._disabledEntityEntries || [])
          .filter((entry) =>
            getEntityVoiceAssistantsIds(
              this._entityReg || [],
              entry.entity_id
            ).some((va) => (filter as string[]).includes(va))
          )
          .forEach((entry) => assistItems.add(entry.entity_id));
        if (!items) {
          items = assistItems;
          continue;
        }
        items =
          "intersection" in items
            ? // @ts-ignore
              items.intersection(assistItems)
            : new Set([...items].filter((x) => assistItems!.has(x)));
      }
    }
    this._filteredHelperEntityIds = items ? [...items] : undefined;
  }

  // The domain an add link asked for, started once the page has hass
  private _addDomain?: string;

  public connectedCallback() {
    // Leave the add path before the URL is read, so the table params are kept
    // on the helpers page itself. The route isn't set yet on the first
    // connect, so this reads the URL. navigate() would only replace it after
    // the table params are written, and drop them.
    if (currentPath() === "/config/helpers/add") {
      const params = new URLSearchParams(mainWindow.location.search);
      this._addDomain = params.get("domain") ?? undefined;
      params.delete("domain");
      const queryString = params.toString() ? `?${params}` : "";
      replaceCurrentUrl(
        __DEMO__
          ? `${mainWindow.location.pathname}${queryString}#/config/helpers`
          : `/config/helpers${queryString}`
      );
      fireEvent(mainWindow, "location-changed", { replace: true });
      // Opened once the table is there, see updated()
      this.requestUpdate();
    }
    super.connectedCallback();
  }

  // Links, like the ones on a device page, say in the URL what to show. The
  // router keeps the page open, so a link can land on it.
  private _applyLink() {
    const searchParams = this._filterParams.searchParams();
    const link = searchParams ? helpersLinkFromUrl(searchParams) : undefined;

    // Shown, but not stored as the user's choice
    if (link) {
      this._tableSettings.showSearch(link.search);
      this._filters = link.filters;
      this._applyFilters();
    } else if (searchParams?.toString() === "") {
      // Opened again without params, like from the sidebar. Written once the
      // table has seen the URL without params, so it restores what it stored
      this._filters = this._storageFilters;
      this._applyFilters();
      queueMicrotask(() => this._writeFilters());

      return;
    }

    this._writeFilters();
  }

  private _writeFilters() {
    this._filterParams.write(helpersFilterQueryParams(this._filters));
  }

  private _clearFilter() {
    this._filters = {};
    this._filteredItems = {};
    this._storageFilters = {};
    this._writeFilters();
    this._applyFilters();
  }

  private _editCategory(helper: any) {
    const entityReg = entityRegistryByEntityId(this._entityReg || [])[
      helper.entity_id
    ];
    if (!entityReg) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.helpers.picker.no_category_support"
        ),
        text: this._modeLocalize(
          "ui.panel.config.helpers.picker.no_category_entity_reg"
        ),
      });
      return;
    }
    showAssignCategoryDialog(this, {
      scope: "helpers",
      entityReg,
    });
  }

  private _bulkLocalize = (
    key: string,
    values?: Record<string, string | number>
  ): string => this._modeLocalize(key as any, values);

  private _filteredRowsChanged = () => {
    if (this._selected.length) {
      this.requestUpdate();
    }
  };

  private _selectAllRows = () => selectAllTableRows(this._dataTable);

  private _invertRows = () => invertTableRows(this._dataTable);

  private _clearRows = () => this._dataTable?.clearSelection();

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
          categories: { helpers: category },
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
      const labels = this._labelsForEntity(entityId);
      promises.push(
        updateEntityRegistryEntry(this.hass.callWS, entityId, {
          labels:
            action === "add"
              ? labels.concat(label)
              : labels.filter((lbl) => lbl !== label),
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

  private _handleSelectionChanged(
    ev: HASSDomEvent<SelectionChangedEvent>
  ): void {
    this._selected = ev.detail.value;
  }

  protected firstUpdated(changedProps: PropertyValues<this>) {
    super.firstUpdated(changedProps);
    this._fetchEntitySources();

    getConfigFlowHandlers(this.hass.callApi, "helper").then(
      (flows) => {
        this._flowKinds = flows;
      },
      () => {
        // The card still offers the built-in kinds without the count
      }
    );

    if (isComponentLoaded(this.hass.config, "diagnostics")) {
      fetchDiagnosticHandlers(this.hass).then((infos) => {
        const handlers = {};
        for (const info of infos) {
          handlers[info.domain] = info.handlers.config_entry;
        }
        this._diagnosticHandlers = handlers;
      });
    }
  }

  protected updated(changedProps: PropertyValues<this>) {
    super.updated(changedProps);

    if (this._addDomain && this._dataTable) {
      this._handleAdd(this._dataTable);
    }
  }

  private async _fetchEntitySources() {
    const [entitySources, fetchedManifests] = await Promise.all([
      fetchEntitySourcesWithCache(this.hass.callWS, this.hass.states),
      fetchIntegrationManifests(this.hass),
    ]);

    const manifests: Record<string, IntegrationManifest> = {};

    for (const manifest of fetchedManifests) {
      if (manifest.integration_type === "helper") {
        manifests[manifest.domain] = manifest;
      }
    }

    this._helperManifests = manifests;

    const entityDomains = {};
    const domains = new Set<string>();

    for (const [entity, source] of Object.entries(entitySources)) {
      const domain = source.domain;
      if (!(domain in manifests)) {
        continue;
      }
      entityDomains[entity] = domain;
      domains.add(domain);
    }

    if (domains.size) {
      this.hass.loadBackendTranslation("title", [...domains]);
    }

    this._entitySource = entityDomains;
  }

  private async _handleAdd(dataTable: HaTabsSubpageDataTable) {
    const domain = this._addDomain;
    this._addDomain = undefined;
    if (!domain) {
      return;
    }

    // The dialog adds a history entry. Let the table write its search,
    // sorting and grouping first, or they would only be on that entry and
    // be lost when it closes.
    await dataTable.updateComplete;

    if (isHelperDomain(domain)) {
      showHelperDetailDialog(this, {
        domain,
        navigateToResult: true,
      });
      return;
    }
    const handlers = await getConfigFlowHandlers(this.hass.callApi, "helper");

    if (!handlers.includes(domain)) {
      const integrations = await getConfigFlowHandlers(
        this.hass.callApi,
        "integration"
      );
      if (integrations.includes(domain)) {
        navigate(`/config/integrations/add?domain=${domain}`, {
          replace: true,
        });
        return;
      }
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.integrations.config_flow.error"
        ),
        text: this._modeLocalize(
          "ui.panel.config.integrations.config_flow.no_config_flow"
        ),
      });
      return;
    }
    const localize = await this.hass.loadBackendTranslation(
      "title",
      domain,
      true
    );
    if (
      !(await showConfirmationDialog(this, {
        title: this._modeLocalize("ui.panel.config.integrations.confirm_new", {
          integration: domainToName(localize, domain),
        }),
      }))
    ) {
      return;
    }
    showConfigFlowDialog(this, {
      startFlowHandler: domain,
      manifest: await fetchIntegrationManifest(this.hass, domain),
      navigateToResult: true,
    });
  }

  protected willUpdate(changedProps: PropertyValues) {
    super.willUpdate(changedProps);

    if (!this.hasUpdated) {
      this._filters = this._storageFilters;
      this._applyLink();
    }

    if (
      !this._entityReg ||
      !this._configEntries ||
      !this._entitySource ||
      !this._helperManifests
    ) {
      return;
    }

    if (
      (changedProps.has("_helperManifests") ||
        changedProps.has("_entityReg") ||
        changedProps.has("_configEntries")) &&
      this._helperManifests
    ) {
      this._disabledEntityEntries = this._entityReg.filter(
        (e) =>
          e.disabled_by &&
          (e.platform in this._helperManifests! ||
            (e.config_entry_id && e.config_entry_id in this._configEntries!))
      );
    }

    let changed =
      !this._helperEntities ||
      changedProps.has("_entityReg") ||
      changedProps.has("_configEntries") ||
      changedProps.has("_entitySource");

    if (!changed && changedProps.has("hass")) {
      const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
      changed = !oldHass || oldHass.states !== this.hass.states;
    }
    if (!changed) {
      return;
    }

    const entityIds = this._helperEntityIds(
      this._entityReg,
      this._entitySource,
      this._helperManifests
    );

    const newHelpers = Object.values(this.hass!.states).filter(
      (entity) =>
        isHelperDomain(computeStateDomain(entity)) ||
        (entityIds.has(entity.entity_id) && !entity.attributes.restored)
    );

    if (
      !this._helperEntities ||
      this._helperEntities.length !== newHelpers.length ||
      !this._helperEntities.every((val, idx) =>
        equalHelperEntity(newHelpers[idx], val, this.hass.formatEntityName)
      )
    ) {
      this._helperEntities = newHelpers;
      if (Object.keys(this._filters).length > 0) {
        this._applyFilters();
      }
    }
  }

  private async _openEditDialog(ev: CustomEvent): Promise<void> {
    const id = (ev.detail as RowClickedEvent).id;
    if (id.includes(".")) {
      showMoreInfoDialog(this, { entityId: id });
    } else {
      showOptionsFlowDialog(this, this._configEntries![id]);
    }
  }

  private _showError(helper: HelperItem) {
    showAlertDialog(this, {
      title: this._modeLocalize("ui.errors.config.configuration_error"),
      text: renderConfigEntryError(this.hass, helper.configEntry!),
      warning: true,
    });
  }

  private async _deleteEntry(helper: HelperItem) {
    const confirmed = await showConfirmationDialog(this, {
      title: this._modeLocalize(
        "ui.panel.config.integrations.config_entry.delete_confirm_title",
        { title: helper.configEntry!.title }
      ),
      text: this._modeLocalize(
        "ui.panel.config.integrations.config_entry.delete_confirm_text"
      ),
      confirmText: this._modeLocalize("ui.common.delete"),
      dismissText: this._modeLocalize("ui.common.cancel"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }
    deleteConfigEntry(this.hass, helper.id);
  }

  private async _downloadDiagnostics(helper: HelperItem) {
    const url = getConfigEntryDiagnosticsDownloadUrl(
      helper.configEntry!.entry_id
    );
    const signedUrl = await getSignedPath(this.hass, url);
    fileDownload(signedUrl.path);
  }

  private _openSettings(helper: HelperItem) {
    if (helper.entity) {
      showMoreInfoDialog(this, {
        entityId: helper.entity_id,
        view: "settings",
      });
    } else {
      showOptionsFlowDialog(this, helper.configEntry!);
    }
  }

  private async _deleteHelper(helper: HelperItem) {
    if (!helper.entity_id) {
      return;
    }

    const confirmed = await showConfirmationDialog(this, {
      title: this._modeLocalize(
        "ui.panel.config.helpers.picker.delete_confirm_title"
      ),
      text: this._modeLocalize(
        "ui.panel.config.helpers.picker.delete_confirm_text",
        { name: helper.name }
      ),
      confirmText: this._modeLocalize("ui.common.delete"),
      dismissText: this._modeLocalize("ui.common.cancel"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    try {
      // For old-style helpers (input_boolean, etc.), use HELPERS_CRUD
      if (isHelperDomain(helper.type)) {
        const entityReg = this._entityReg?.find(
          (e) => e.entity_id === helper.entity_id
        );
        if (
          !entityReg?.unique_id ||
          !isComponentLoaded(this.hass.config, helper.type)
        ) {
          throw new Error(
            this._modeLocalize("ui.panel.config.helpers.picker.delete_failed")
          );
        }
        await HELPERS_CRUD[helper.type as HelperDomain].delete(
          this.hass,
          entityReg.unique_id
        );
        return;
      }

      // For config entry-based helpers, delete the config entry
      if (helper.configEntry) {
        await deleteConfigEntry(this.hass, helper.configEntry.entry_id);
      }
    } catch (err: any) {
      showAlertDialog(this, {
        text:
          err.message ||
          this._modeLocalize("ui.panel.config.helpers.picker.delete_failed"),
      });
    }
  }

  private async _duplicateHelper(helper: HelperItem) {
    if (!isHelperDomain(helper.type)) {
      return;
    }

    const entityReg = this._entityReg?.find(
      (entry) => entry.entity_id === helper.entity_id
    );
    if (!entityReg?.unique_id) {
      showAlertDialog(this, {
        text: this._modeLocalize(
          "ui.panel.config.helpers.picker.duplicate_failed"
        ),
      });
      return;
    }

    const config = (
      await HELPERS_CRUD[helper.type].fetch(this.hass).catch(() => [])
    ).find((item) => item.id === entityReg.unique_id);
    if (!config) {
      showAlertDialog(this, {
        text: this._modeLocalize(
          "ui.panel.config.helpers.picker.duplicate_failed"
        ),
      });
      return;
    }

    const { id: _id, ...item } = config;
    showHelperDetailDialog(this, {
      domain: helper.type,
      item: {
        ...item,
        name: this.hass.localize(
          "ui.panel.config.helpers.picker.duplicate_name",
          { name: config.name }
        ),
      },
      navigateToResult: true,
    });
  }

  private _toggleCreateKinds() {
    this._createOpen = !this._createOpen;
  }

  private _createHelper() {
    showHelperDetailDialog(this, { navigateToResult: true });
  }

  private _bulkCreateCategory = () => {
    showCategoryRegistryDetailDialog(this, {
      scope: "helpers",
      createEntry: async (values) => {
        const category = await createCategoryRegistryEntry(
          this.hass.callWS,
          "helpers",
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
          this._labelsForEntity(entityId).includes(label.label_id)
        );
        const partial =
          !selected &&
          this._selected.some((entityId) =>
            this._labelsForEntity(entityId).includes(label.label_id)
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
        }
        hass-tabs-subpage-data-table {
          --data-table-row-height: 52px;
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
        hass-tabs-subpage-data-table.narrow {
          --data-table-row-height: 56px;
        }
        ha-assist-chip {
          --ha-assist-chip-container-shape: 10px;
        }
        ha-dropdown ha-assist-chip {
          --ha-assist-chip-trailing-space: 8px;
        }
        .create-card {
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: var(--ha-space-3);
          margin: 0 var(--ha-space-4) var(--ha-space-3);
          padding: var(--ha-space-4);
          border-radius: var(--ha-border-radius-3xl);
          background: var(--card-background-color);
        }
        .create-card h2 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: var(--ha-font-size-l);
          font-weight: var(--ha-font-weight-medium);
        }
        .kinds {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: var(--ha-space-2);
          align-self: stretch;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .kind {
          box-sizing: border-box;
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          width: 100%;
          min-height: 56px;
          padding: var(--ha-space-2) var(--ha-space-3);
          border: none;
          border-radius: var(--ha-border-radius-xl);
          background: var(--secondary-background-color);
          color: var(--primary-text-color);
          font: inherit;
          text-align: start;
          cursor: pointer;
        }
        .kind:hover {
          background: var(
            --ha-color-fill-neutral-quiet-hover,
            var(--divider-color)
          );
        }
        .kind:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: 2px;
        }
        .kind-icon {
          display: flex;
          flex: none;
          align-items: center;
          justify-content: center;
          width: 40px;
          height: 40px;
          border-radius: var(--ha-border-radius-lg);
          background: var(--card-background-color);
          color: var(--secondary-text-color);
        }
        .kind-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .kind-name {
          font-weight: var(--ha-font-weight-medium);
        }
        .kind-description {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }
        /* On a phone the card must not take the list's room: the title and
           the "see all" button share one line, and the kinds sit in a single
           row that scrolls sideways inside the card. */
        hass-tabs-subpage-data-table.narrow .create-card {
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
          gap: var(--ha-space-2);
          margin: 0 var(--ha-space-3) var(--ha-space-2);
          padding: var(--ha-space-3);
        }
        hass-tabs-subpage-data-table.narrow .create-card h2 {
          flex: 1 1 auto;
          min-width: 0;
          font-size: var(--ha-font-size-m);
          overflow-wrap: anywhere;
        }
        hass-tabs-subpage-data-table.narrow .create-card ha-button,
        hass-tabs-subpage-data-table.narrow .create-card .kinds-toggle {
          flex: none;
        }
        .kinds[hidden] {
          display: none !important;
        }
        hass-tabs-subpage-data-table.narrow .kinds {
          order: 1;
          flex: 1 0 100%;
          display: flex;
          gap: var(--ha-space-2);
          min-width: 0;
          overflow-x: auto;
          overscroll-behavior-x: contain;
          scroll-snap-type: x proximity;
          scrollbar-width: none;
        }
        hass-tabs-subpage-data-table.narrow .kinds li {
          flex: 0 0 min(240px, 78%);
          scroll-snap-align: start;
        }
        hass-tabs-subpage-data-table.narrow .kind {
          height: 100%;
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-helpers": HaConfigHelpers;
  }
}
