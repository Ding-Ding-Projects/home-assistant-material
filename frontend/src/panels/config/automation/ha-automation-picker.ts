import "@home-assistant/webawesome/dist/components/divider/divider";
import {
  mdiCloseThick,
  mdiClipboardTextOutline,
  mdiCog,
  mdiContentDuplicate,
  mdiDelete,
  mdiDotsVertical,
  mdiDownload,
  mdiExclamationThick,
  mdiFileDocumentOutline,
  mdiHelpCircleOutline,
  mdiHistory,
  mdiInformationOutline,
  mdiLabelOutline,
  mdiMenuDown,
  mdiOpenInNew,
  mdiPlay,
  mdiPlus,
  mdiRobotHappy,
  mdiTag,
  mdiTextureBox,
  mdiToggleSwitch,
  mdiToggleSwitchOffOutline,
  mdiTransitConnection,
} from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { styleMap } from "lit/directives/style-map";
import memoizeOne from "memoize-one";
import { ensureArray } from "../../../common/array/ensure-array";
import { DataTableSettingsController } from "../../../common/controllers/data-table-settings-controller";
import { QueryParamsController } from "../../../common/controllers/query-params-controller";
import { consume } from "../../../common/decorators/consume";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { storage } from "../../../common/decorators/storage";
import type { HASSDomEvent } from "../../../common/dom/fire_event";
import { fireEvent } from "../../../common/dom/fire_event";
import { stopPropagation } from "../../../common/dom/stop_propagation";
import { navigate } from "../../../common/navigate";
import { repositoryUrl } from "../automation-history/automation-history-query-params";
import type { LocalizeFunc } from "../../../common/translations/localize";
import {
  automationsFilterQueryParamConfig,
  automationsFilterQueryParams,
  automationsFilterQueryString,
  automationsLinkFromUrl,
} from "../../../common/url/automations-query-params";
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
import "../../../components/chips/ha-assist-chip";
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
import "../../../components/ha-dropdown";
import type {
  HaDropdown,
  HaDropdownSelectEvent,
} from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-filter-chip-menu";
import type {
  FilterChipOption,
  FilterChipSelectDetail,
} from "../../../components/ha-filter-chip-menu";
import "../../../components/ha-filter-blueprints";
import "../../../components/ha-filter-categories";
import "../../../components/ha-filter-devices";
import "../../../components/ha-filter-entities";
import "../../../components/ha-filter-floor-areas";
import "../../../components/ha-filter-labels";
import "../../../components/ha-filter-voice-assistants";
import "../../../components/ha-icon-button";
import "../../../components/ha-svg-icon";
import "../../../components/ha-switch";
import type { HaSwitch } from "../../../components/ha-switch";
import "../../../components/ha-tooltip";
import { createAreaRegistryEntry } from "../../../data/area/area_registry";
import type {
  AutomationConfig,
  AutomationEntity,
  Trigger,
} from "../../../data/automation";
import { describeTrigger } from "../../../data/automation_i18n";
import type { Blueprints } from "../../../data/blueprint";
import { fetchBlueprints } from "../../../data/blueprint";
import {
  deleteAutomation,
  duplicateAutomation,
  fetchAutomationFileConfig,
  getAutomationStateConfig,
  migrateAutomationTrigger,
  showAutomationEditor,
  triggerAutomationActions,
} from "../../../data/automation";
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
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../../dialogs/generic/show-dialog-box";
import { withFilterKeys } from "../../../components/layout/collapsible-statistics-logic";
import { buildListStatistics } from "../../../components/layout/list-statistics";
import "../../../layouts/hass-tabs-subpage-data-table";
import type { HaTabsSubpageDataTable } from "../../../layouts/hass-tabs-subpage-data-table";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route, ServiceCallResponse } from "../../../types";
import { documentationUrl } from "../../../util/documentation-url";
import { turnOnOffEntity } from "../../lovelace/common/entity/turn-on-off-entity";
import { showAreaRegistryDetailDialog } from "../areas/show-dialog-area-registry-detail";
import { showAssignCategoryDialog } from "../category/show-dialog-assign-category";
import { categoryGroupActions } from "../category/category-group-actions";
import { showCategoryRegistryDetailDialog } from "../category/show-dialog-category-registry-detail";
import {
  getAreaTableColumn,
  getCategoryTableColumn,
  getEntityIdHiddenTableColumn,
  getLabelsTableColumn,
  getTriggeredAtTableColumn,
} from "../common/data-table-columns";
import { configSections } from "../config-sections";
import { showLabelDetailDialog } from "../labels/show-dialog-label-detail";
import {
  getAssistantsSortableKey,
  getAssistantsTableColumn,
} from "../voice-assistants/expose/assistants-table-column";
import { getAvailableAssistants } from "../voice-assistants/expose/available-assistants";
import { showNewAutomationDialog } from "./show-dialog-new-automation";
import { draftText } from "./editor-frame/draft-strings";
import { exportConfigs } from "./editor-frame/transfer-actions";
import type { ExportMode } from "./editor-frame/transfer-actions";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";

const renderIconBadge = (path: string, color: string) => html`
  <div
    style=${styleMap({
      position: "absolute",
      top: "-5px",
      insetInlineEnd: "-7px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "18px",
      height: "18px",
      borderRadius: "50%",
      backgroundColor: color,
      boxShadow: "0 0 0 2px var(--data-table-background-color)",
      color: "var(--data-table-background-color)",
      "--mdc-icon-size": "12px",
    })}
  >
    <ha-svg-icon style="margin: 0;" .path=${path}></ha-svg-icon>
  </div>
`;

type AutomationItem = AutomationEntity & {
  name: string;
  area: string | undefined;
  last_triggered: string | undefined;
  /** What starts the automation, in words; read from its configuration. */
  trigger_text: string | undefined;
  formatted_state: string;
  category: string | undefined;
  label_entries: LabelRegistryEntry[];
  labels: string[]; // search only
  assistants: string[];
  assistants_sortable_key: string | undefined;
};

@customElement("ha-automation-picker")
class HaAutomationPicker extends SubscribeMixin(LitElement) {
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

  @property({ attribute: false }) public automations!: AutomationEntity[];

  @state() private _filteredEntityIds?: string[] | null;

  private _tableSettings = new DataTableSettingsController(
    this,
    {
      search: "automation-table-search",
      sorting: "automation-table-sort",
      grouping: "automation-table-grouping",
    },
    { defaultGrouping: "category" }
  );

  @state()
  private _filters: DataTableFilters = {};

  @storage({
    storage: "sessionStorage",
    key: "automation-table-filters-full",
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
    automationsFilterQueryParamConfig,
    {
      enabled: () => true,
      navigated: () => this._applyLink(),
    }
  );

  @state() private _expandedFilter?: string;

  @state() private _blueprints?: Blueprints;

  /** The blueprint list could not be read; the Blueprint chip offers Try again. */
  @state() private _blueprintsFailed = false;

  // What starts each automation, by entity ID. Read one automation at a time
  // after the page opens, so the list shows at once and fills in.
  @state() private _triggerTexts: Record<string, string> = {};

  private _loadedConfigs: Record<string, AutomationConfig> = {};

  private _requestedTexts = new Set<string>();

  @state() private _selected: string[] = [];

  @state()
  _categories!: CategoryRegistryEntry[];

  @consume({ context: labelsContext, subscribe: true })
  @state()
  _labels: LabelRegistryEntry[] = [];

  @state()
  @consume({ context: fullEntitiesContext, subscribe: true })
  _entityReg: EntityRegistryEntry[] = [];

  @state() private _overflowAutomation?: AutomationItem;

  @storage({
    key: "automation-table-collapsed",
    state: false,
    subscribe: false,
  })
  private _activeCollapsed?: string;

  @storage({
    key: "automation-table-column-order",
    state: false,
    subscribe: false,
  })
  private _activeColumnOrder?: string[];

  @storage({
    key: "automation-table-hidden-columns",
    state: false,
    subscribe: false,
  })
  private _activeHiddenColumns?: string[];

  @query("#overflow-menu") private _overflowMenu!: HaDropdown;

  // Not cached, the table only renders once the automations have loaded
  @query("hass-tabs-subpage-data-table")
  private _dataTable?: HaTabsSubpageDataTable;

  private get _availableAssistants() {
    return getAvailableAssistants(this.cloudStatus, this.hass);
  }

  private _openingOverflow = false;

  private _automations = memoizeOne(
    (
      automations: AutomationEntity[],
      entityReg: EntityRegistryEntry[],
      areas: HomeAssistant["areas"],
      formatEntityName: HomeAssistant["formatEntityName"],
      categoryReg?: CategoryRegistryEntry[],
      labelReg?: LabelRegistryEntry[],
      filteredAutomations?: string[] | null,
      triggerTexts: Record<string, string> = {}
    ): AutomationItem[] => {
      if (filteredAutomations === null) {
        return [];
      }
      // Build lookups once instead of scanning the registries for every row.
      const entityRegLookup = new Map(
        entityReg.map((reg) => [reg.entity_id, reg])
      );
      const labelLookup = labelReg
        ? new Map(labelReg.map((label) => [label.label_id, label]))
        : undefined;
      return (
        filteredAutomations
          ? automations.filter((automation) =>
              filteredAutomations!.includes(automation.entity_id)
            )
          : automations
      ).map((automation) => {
        const entityRegEntry = entityRegLookup.get(automation.entity_id);
        const category = entityRegEntry?.categories.automation;
        const labels = labelReg && entityRegEntry?.labels;
        const label_entries = (labels || [])
          .map((lbl) => labelLookup!.get(lbl))
          .filter((lbl): lbl is LabelRegistryEntry => lbl !== undefined);

        const assistants = getEntityVoiceAssistantsIds(
          entityReg,
          automation.entity_id
        );
        return {
          ...automation,
          name: formatEntityName(automation),
          area: entityRegEntry?.area_id
            ? areas[entityRegEntry?.area_id]?.name
            : undefined,
          last_triggered: automation.attributes.last_triggered || undefined,
          trigger_text: triggerTexts[automation.entity_id],
          formatted_state: this.hass.formatEntityState(automation),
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

  // Opens an automation's details in the row right under it. On a phone the
  // details also hold "Run a quick action", which the row leaves out.
  private _rowDetails = memoizeOne((hass: HomeAssistant, narrow: boolean) =>
    entityRowDetailsRenderer(hass, undefined, narrow)
  );

  private _columns = memoizeOne(
    (
      narrow: boolean,
      localize: LocalizeFunc,
      entitiesToCheck?: any[]
    ): DataTableColumnContainer<AutomationItem> => {
      const triggeredAtColumn = getTriggeredAtTableColumn<AutomationItem>(
        localize,
        this.hass
      );

      const columns: DataTableColumnContainer<AutomationItem> = {
        icon: {
          title: "",
          label: localize("ui.panel.config.automation.picker.headers.icon"),
          type: "icon",
          moveable: false,
          showNarrow: true,
          template: (automation) => {
            const unavailable = automation.state === UNAVAILABLE;
            const disabled = automation.state === "off";
            return html`<div
              style="position: relative; display: inline-flex; width: 24px; height: 24px;"
            >
              <ha-state-icon
                .stateObj=${automation}
                .stateValue=${unavailable || disabled ? "on" : undefined}
                style=${styleMap({
                  display: "flex",
                  margin: "0",
                  color: unavailable
                    ? "var(--error-color)"
                    : disabled
                      ? "var(--disabled-color)"
                      : "unset",
                })}
              ></ha-state-icon>
              ${
                unavailable
                  ? renderIconBadge(mdiExclamationThick, "var(--error-color)")
                  : disabled
                    ? renderIconBadge(mdiCloseThick, "var(--disabled-color)")
                    : nothing
              }
            </div>`;
          },
        },
        entity_id: getEntityIdHiddenTableColumn(),
        name: {
          title: localize("ui.panel.config.automation.picker.headers.name"),
          main: true,
          sortable: true,
          filterable: true,
          direction: "asc",
          flex: 2,
          extraTemplate: (automation) => html`
            ${
              automation.trigger_text
                ? html`<div
                    title=${automation.trigger_text}
                    style="color: var(--secondary-text-color); font-size: var(--ha-font-size-s); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"
                  >
                    ${automation.trigger_text}
                  </div>`
                : nothing
            }
            ${
              automation.label_entries.length
                ? html`<ha-data-table-labels
                    .clickable=${!narrow}
                    @label-clicked=${narrow ? undefined : this._labelClicked}
                    .labels=${automation.label_entries}
                  ></ha-data-table-labels>`
                : nothing
            }
          `,
        },
        area: getAreaTableColumn(localize),
        category: getCategoryTableColumn(localize),
        labels: getLabelsTableColumn(),
        last_triggered: {
          ...triggeredAtColumn,
          template: (automation) =>
            narrow && automation.state === "off"
              ? nothing
              : triggeredAtColumn.template!(automation),
        },
        formatted_state: {
          minWidth: "82px",
          maxWidth: "82px",
          sortable: true,
          groupable: true,
          urlName: "state",
          type: "overflow",
          title: this._modeLocalize("ui.panel.config.automation.picker.state"),
          template: (automation) =>
            narrow
              ? automation.state === "off"
                ? localize("ui.panel.config.automation.picker.disabled")
                : nothing
              : html`
                  <ha-switch
                    .accessibleLabel=${automation.name}
                    @click=${stopPropagation}
                    @change=${this._handleSwitchToggle}
                    .automation=${automation}
                    .checked=${automation.state === "on"}
                  ></ha-switch>
                `,
        },
        quick_actions: entityQuickActionsColumn<AutomationItem>(
          modeText(
            this.hass.localize,
            "ui.components.quick_control.actions_column"
          ),
          this
        ),
        // Phone rows: the wide State column turns into "Disabled" text, so
        // the quick on/off switch sits beside the row's menu instead.
        enabled_switch: {
          title: "",
          label: this._modeLocalize("ui.panel.config.automation.picker.state"),
          type: "icon-button",
          showNarrow: true,
          hidden: !narrow,
          template: (automation) => html`
            <ha-switch
              @click=${stopPropagation}
              @change=${this._handleSwitchToggle}
              .automation=${automation}
              .checked=${automation.state === "on"}
              .disabled=${automation.state === "unavailable"}
              aria-label=${this._modeLocalize(
                automation.state === "on"
                  ? "ui.panel.config.automation.editor.disable"
                  : "ui.panel.config.automation.editor.enable"
              )}
            ></ha-switch>
          `,
        },
        actions: {
          lastFixed: true,
          title: "",
          label: this._modeLocalize("ui.panel.config.generic.headers.actions"),
          type: "icon-button",
          showNarrow: true,
          template: (automation) => html`
            <ha-icon-button
              .automation=${automation}
              .label=${this._modeLocalize("ui.common.overflow_menu")}
              .path=${mdiDotsVertical}
              @click=${this._showOverflowMenu}
            ></ha-icon-button>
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

  private _showOverflowMenu = (ev) => {
    if (this._overflowMenu.anchorElement === ev.target) {
      this._overflowMenu.anchorElement = undefined;
      return;
    }
    this._openingOverflow = true;
    this._overflowMenu.anchorElement = ev.target;
    this._overflowAutomation = ev.target.automation;
    this._overflowMenu.open = true;
  };

  private _overflowMenuOpened = () => {
    this._openingOverflow = false;
  };

  private _overflowMenuClosed = () => {
    // changing the anchorElement triggers a close event, ignore it
    if (this._openingOverflow) {
      return;
    }

    this._overflowMenu.anchorElement = undefined;
  };

  protected hassSubscribe(): (UnsubscribeFunc | Promise<UnsubscribeFunc>)[] {
    return [
      subscribeCategoryRegistry(
        this.hass.connection,
        "automation",
        (categories) => {
          this._categories = categories;
        }
      ),
    ];
  }

  protected firstUpdated(changedProps: PropertyValues) {
    super.firstUpdated(changedProps);
    this._loadBlueprints();
  }

  private _loadBlueprints() {
    if (isComponentLoaded(this.hass.config, "blueprint")) {
      this._blueprintsFailed = false;
      fetchBlueprints(this.hass.callWS, "automation").then(
        (blueprints) => {
          this._blueprints = blueprints;
          // Texts built before the blueprints arrived used the raw path
          const rebuilt = { ...this._triggerTexts };
          Object.entries(this._loadedConfigs).forEach(([entityId, config]) => {
            const text = this._describeTriggers(config);
            if (text) {
              rebuilt[entityId] = text;
            }
          });
          this._triggerTexts = rebuilt;
        },
        () => {
          // The Blueprint chip says the list could not be read and offers
          // Try again
          this._blueprintsFailed = true;
        }
      );
    }
  }

  // What starts an automation, in words. One automation at a time, four at
  // once, and only those not asked for yet.
  private async _loadTriggerTexts() {
    // Names of integration triggers come from these translations; without
    // them a row says "Unknown trigger" for every new style trigger.
    await this.hass.loadBackendTranslation("triggers");
    const pending = this.automations
      .map((automation) => automation.entity_id)
      .filter((entityId) => !this._requestedTexts.has(entityId));
    pending.forEach((entityId) => this._requestedTexts.add(entityId));
    let next = 0;
    const worker = async () => {
      while (next < pending.length) {
        const entityId = pending[next++];
        try {
          // The reads are one after another on purpose, to keep them few
          // eslint-disable-next-line no-await-in-loop
          const { config } = await getAutomationStateConfig(
            this.hass,
            entityId
          );
          this._loadedConfigs[entityId] = config;
          const text = this._describeTriggers(config);
          if (text) {
            this._triggerTexts = { ...this._triggerTexts, [entityId]: text };
          }
        } catch (_err: unknown) {
          // An automation that cannot be read simply has no second line
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  private _describeTriggers(config: AutomationConfig): string | undefined {
    const localize = this._modeLocalize;
    if ("use_blueprint" in config) {
      const path = config.use_blueprint.path;
      const blueprint = this._blueprints?.[path];
      const name =
        blueprint && !("error" in blueprint)
          ? blueprint.metadata.name || path
          : path;
      return localize("ui.panel.config.automation.picker.from_blueprint", {
        name,
      });
    }
    // Older files say platform; read them the way the editor does, on a copy
    const triggers = ensureArray(
      migrateAutomationTrigger(
        structuredClone(config.triggers ?? config.trigger) as Trigger[]
      )
    ) as Trigger[];
    if (!triggers.length) {
      return undefined;
    }
    const first = describeTrigger(triggers[0], this.hass, this._entityReg);
    return triggers.length > 1
      ? localize("ui.panel.config.automation.picker.trigger_more", {
          description: first,
          count: triggers.length - 1,
        })
      : first;
  }

  // The options of a filter chip, which drives the same filter as the pane
  private _chipOptions(
    chip: "category" | "label" | "area" | "blueprint"
  ): FilterChipOption[] {
    let options: FilterChipOption[];
    if (chip === "category") {
      options = (this._categories ?? []).map((category) => ({
        value: category.category_id,
        label: category.name,
        icon: category.icon ?? undefined,
      }));
    } else if (chip === "label") {
      options = (this._labels ?? []).map((label) => ({
        value: label.label_id,
        label: label.name,
        icon: label.icon ?? undefined,
        color: label.color ?? undefined,
      }));
    } else if (chip === "area") {
      options = Object.values(this.hass.areas).map((area) => ({
        value: area.area_id,
        label: area.name,
        icon: area.icon ?? undefined,
      }));
    } else {
      options = Object.entries(this._blueprints ?? {}).flatMap(
        ([path, blueprint]) =>
          "error" in blueprint
            ? []
            : [{ value: path, label: blueprint.metadata.name || path }]
      );
    }
    return options.sort((a, b) => a.label.localeCompare(b.label));
  }

  private _chipFilterKey(chip: string): string {
    return {
      category: "ha-filter-categories",
      label: "ha-filter-labels",
      area: "ha-filter-floor-areas",
      blueprint: "ha-filter-blueprints",
    }[chip]!;
  }

  private _chipSelected(chip: string): { selected: string[]; total: number } {
    const value = this._filters[this._chipFilterKey(chip)]?.value;
    if (chip === "area") {
      const areaValue = value as Record<string, string[]> | undefined;
      const areas = areaValue?.areas ?? [];
      return {
        selected: areas,
        total: areas.length + (areaValue?.floors?.length ?? 0),
      };
    }
    const selected = Array.isArray(value) ? value : [];
    return { selected, total: selected.length };
  }

  private _renderChipMenu(
    chip: "category" | "label" | "area" | "blueprint"
  ): TemplateResult | typeof nothing {
    if (
      chip === "blueprint" &&
      !isComponentLoaded(this.hass.config, "blueprint")
    ) {
      return nothing;
    }
    const localize = this._modeLocalize;
    const options = this._chipOptions(chip);
    const { selected, total } = this._chipSelected(chip);
    const value =
      total === 0
        ? localize("ui.panel.config.automation.picker.chip_any")
        : total === 1 && selected.length === 1
          ? (options.find((option) => option.value === selected[0])?.label ??
            selected[0])
          : localize("ui.panel.config.automation.picker.chip_count", {
              count: total,
            });

    return html`<ha-filter-chip-menu
      slot="filter-chips"
      .kind=${chip}
      data-chip=${chip}
      .localize=${localize}
      .options=${options}
      .selected=${selected}
      .total=${total}
      .fallbackPath=${
        {
          category: mdiTag,
          label: mdiLabelOutline,
          area: mdiTextureBox,
          blueprint: mdiFileDocumentOutline,
        }[chip]
      }
      .loading=${
        (chip === "blueprint" &&
          !this._blueprints &&
          !this._blueprintsFailed) ||
        (chip === "category" && !this._categories)
      }
      .error=${chip === "blueprint" && this._blueprintsFailed}
      .clearLabel=${localize("ui.panel.config.automation.picker.chip_clear")}
      .chipLabel=${localize(`ui.panel.config.automation.picker.chip_${chip}`, {
        value,
      })}
      @chip-select=${this._handleChipSelect}
      @chip-retry=${this._loadBlueprints}
    ></ha-filter-chip-menu>`;
  }

  private _handleChipSelect(ev: HASSDomEvent<FilterChipSelectDetail>) {
    const chip = (ev.currentTarget as HTMLElement).dataset.chip!;
    const picked = ev.detail.value;

    const { selected } = this._chipSelected(chip);
    const next =
      picked === "__any"
        ? []
        : selected.includes(picked)
          ? selected.filter((item) => item !== picked)
          : [...selected, picked];
    const key = this._chipFilterKey(chip);

    if (chip === "area") {
      const current = this._filters[key]?.value as
        Record<string, string[]> | undefined;
      // Selected floors stay as they are, only the areas change
      const value = { ...current, areas: next };
      const empty = !next.length && !current?.floors?.length;
      this._setFilter(key, {
        value: empty ? undefined : value,
        items: undefined,
      });
      return;
    }
    this._setFilter(key, {
      value: next.length ? next : undefined,
      items: undefined,
    });
  }

  /** How many automations there are, and how many of them are on. */
  // Built once per language, so each sentence uses its own punctuation.
  private _summary(automations: { state: string }[]): string {
    const on = automations.filter(
      (automation) => automation.state === "on"
    ).length;
    return this._lang.compose(this.hass.localize, (part) => {
      const count = part("ui.panel.config.automation.picker.summary", {
        number: automations.length,
      });
      if (!automations.length) {
        return count;
      }
      const onText = part("ui.panel.config.automation.picker.summary_on", {
        number: on,
      });
      return part.cantonese ? `${count}，${onText}` : `${count}. ${onText}`;
    });
  }

  private _footerFor = (shown: number): string =>
    this._modeLocalize("ui.panel.config.automation.picker.footer", {
      shown,
      total: this.automations.length,
    });

  protected render(): TemplateResult {
    const automations = this._automations(
      this.automations,
      this._entityReg,
      this.hass.areas,
      this.hass.formatEntityName,
      this._categories,
      this._labels,
      this._filteredEntityIds,
      this._triggerTexts
    );
    return html`
      <hass-tabs-subpage-data-table
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config"
        id="entity_id"
        .renderRowDetails=${this._rowDetails(this.hass, this.narrow)}
        .route=${this.route}
        .tabs=${configSections.automations}
        .searchLabel=${this._modeLocalize(
          "ui.panel.config.automation.picker.search",
          { number: automations.length }
        )}
        .summary=${this._summary(automations)}
        .statistics=${withFilterKeys(
          buildListStatistics(this._modeLocalize, {
            total: this.automations.length,
            shown: automations.length,
            selected: this._selected.length,
            extras: [
              {
                key: "turned_off",
                value: this.automations.filter(
                  (automation) => automation.state === "off"
                ).length,
              },
              {
                key: "unavailable",
                value: this.automations.filter(
                  (automation) => automation.state === "unavailable"
                ).length,
              },
            ],
          }),
          // This page has no status filter yet, so only the total acts
          []
        )}
        @statistic-selected=${this._clearFilter}
        .emptyActionLabel=${this._modeLocalize(
          "ui.panel.config.automation.picker.add_automation"
        )}
        @empty-action=${this._createNew}
        selectable
        keep-hidden-selection
        always-show-checkboxes
        footer-select
        .footerFor=${this._footerFor}
        ?bulk-bar=${this._selected.length > 0}
        @selection-changed=${this._handleSelectionChanged}
        @filtered-rows-changed=${this._filteredRowsChanged}
        has-filters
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
        .columns=${this._columns(this.narrow, this._modeLocalize, automations)}
        .initialGroupColumn=${this._tableSettings.grouping}
        .renderGroupActions=${this._groupActions(
          "automation",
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
        .data=${automations}
        .empty=${!this.automations.length}
        @row-click=${this._handleRowClicked}
        .noDataText=${this._modeLocalize(
          "ui.panel.config.automation.picker.no_automations"
        )}
        @clear-filter=${this._clearFilter}
        .filter=${this._tableSettings.search}
        @search-changed=${this._tableSettings.searchChanged}
        sync-url
        has-fab
        clickable
        class=${this.narrow ? "narrow" : ""}
      >
        <ha-icon-button
          slot="toolbar-icon"
          .label=${this._modeLocalize("ui.common.help")}
          .path=${mdiHelpCircleOutline}
          @click=${this._showHelp}
        ></ha-icon-button>
        ${this._renderChipMenu("category")}${this._renderChipMenu("label")}${this._renderChipMenu("area")}${this._renderChipMenu("blueprint")}
        <ha-filter-floor-areas
          .type=${"automation"}
          .value=${this._filters["ha-filter-floor-areas"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-floor-areas"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-floor-areas>
        <ha-filter-devices
          .type=${"automation"}
          .value=${this._filters["ha-filter-devices"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-devices"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-devices>
        <ha-filter-entities
          .type=${"automation"}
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
          scope="automation"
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
          .type=${"automation"}
          .value=${this._filters["ha-filter-blueprints"]?.value}
          @data-table-filter-changed=${this._filterChanged}
          slot="filter-pane"
          .expanded=${this._expandedFilter === "ha-filter-blueprints"}
          .narrow=${this.narrow}
          @expanded-changed=${this._filterExpanded}
        ></ha-filter-blueprints>
        ${
          !this.automations.length
            ? html`<div class="empty" slot="empty">
                <ha-svg-icon .path=${mdiRobotHappy}></ha-svg-icon>
                <h2>
                  ${this._modeLocalize(
                    "ui.panel.config.automation.picker.empty_header"
                  )}
                </h2>
                <p>
                  ${this._modeLocalize(
                    "ui.panel.config.automation.picker.empty_text_1"
                  )}
                </p>
                <p>
                  ${this._modeLocalize(
                    "ui.panel.config.automation.picker.empty_text_2",
                    { user: this.hass.user?.name || "Alice" }
                  )}
                </p>
                <ha-button
                  href=${documentationUrl(this.hass, "/docs/automation/editor/")}
                  target="_blank"
                  appearance="plain"
                  rel="noreferrer"
                  size="s"
                >
                  ${this._modeLocalize("ui.panel.config.common.learn_more")}
                  <ha-svg-icon slot="end" .path=${mdiOpenInNew}> </ha-svg-icon>
                </ha-button>
              </div>`
            : nothing
        }
        <ha-button slot="fab" size="l" @click=${this._createNew}>
          <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
          ${this._modeLocalize(
            "ui.panel.config.automation.picker.add_automation"
          )}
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
                <ha-button
                  slot="actions"
                  size="s"
                  appearance="outlined"
                  variant="brand"
                  @click=${this._handleBulkEnable}
                >
                  <ha-svg-icon
                    slot="start"
                    .path=${mdiToggleSwitch}
                  ></ha-svg-icon>
                  ${this._modeLocalize(
                    "ui.panel.config.automation.picker.bulk_actions.enable"
                  )}
                </ha-button>
                <ha-button
                  slot="actions"
                  size="s"
                  appearance="outlined"
                  variant="brand"
                  @click=${this._handleBulkDisable}
                >
                  <ha-svg-icon
                    slot="start"
                    .path=${mdiToggleSwitchOffOutline}
                  ></ha-svg-icon>
                  ${this._modeLocalize(
                    "ui.panel.config.automation.picker.bulk_actions.disable"
                  )}
                </ha-button>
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
                    "ui.panel.config.automation.picker.bulk_actions.delete_selected.button"
                  )}
                </ha-button>
              </ha-bulk-bar>
            </div>`
          : nothing
      }
      <ha-dropdown
        id="overflow-menu"
        @wa-select=${this._handleOverflowAction}
        @wa-after-show=${this._overflowMenuOpened}
        @wa-after-hide=${this._overflowMenuClosed}
      >
        <ha-dropdown-item value="show_info">
          <ha-svg-icon .path=${mdiInformationOutline} slot="icon"></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.automation.editor.show_info")}
        </ha-dropdown-item>

        <ha-dropdown-item value="show_settings">
          <ha-svg-icon .path=${mdiCog} slot="icon"></ha-svg-icon>
          ${this._modeLocalize(
            "ui.panel.config.automation.picker.show_settings"
          )}
        </ha-dropdown-item>
        <ha-dropdown-item value="edit_category">
          <ha-svg-icon .path=${mdiTag} slot="icon"></ha-svg-icon>
          ${this._modeLocalize(
            `ui.panel.config.automation.picker.${this._overflowAutomation?.category ? "edit_category" : "assign_category"}`
          )}
        </ha-dropdown-item>
        <ha-dropdown-item value="run_actions">
          <ha-svg-icon .path=${mdiPlay} slot="icon"></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.automation.editor.run")}
        </ha-dropdown-item>
        <ha-dropdown-item value="show_trace">
          <ha-svg-icon .path=${mdiTransitConnection} slot="icon"></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.automation.editor.show_trace")}
        </ha-dropdown-item>
        ${
          this._overflowAutomation?.attributes.id
            ? html`<ha-dropdown-item value="show_history">
                <ha-svg-icon .path=${mdiHistory} slot="icon"></ha-svg-icon>
                ${this._modeLocalize(
                  "ui.panel.config.automation.picker.show_history"
                )}
              </ha-dropdown-item>`
            : nothing
        }
        <wa-divider></wa-divider>
        <ha-dropdown-item value="duplicate">
          <ha-svg-icon .path=${mdiContentDuplicate} slot="icon"></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.automation.picker.duplicate")}
        </ha-dropdown-item>
        <ha-dropdown-item value="export_download">
          <ha-svg-icon .path=${mdiDownload} slot="icon"></ha-svg-icon>
          ${draftText(this.hass, "export_download")}
        </ha-dropdown-item>
        <ha-dropdown-item value="export_copy">
          <ha-svg-icon
            .path=${mdiClipboardTextOutline}
            slot="icon"
          ></ha-svg-icon>
          ${draftText(this.hass, "export_copy")}
        </ha-dropdown-item>
        <ha-dropdown-item value="toggle">
          <ha-svg-icon
            .path=${
              this._overflowAutomation?.state === "off"
                ? mdiToggleSwitch
                : mdiToggleSwitchOffOutline
            }
            slot="icon"
          ></ha-svg-icon>
          ${
            this._overflowAutomation?.state === "off"
              ? this._modeLocalize("ui.panel.config.automation.editor.enable")
              : this._modeLocalize("ui.panel.config.automation.editor.disable")
          }
        </ha-dropdown-item>
        <ha-dropdown-item value="delete" variant="danger">
          <ha-svg-icon .path=${mdiDelete} slot="icon"></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.automation.picker.delete")}
        </ha-dropdown-item>
      </ha-dropdown>
    `;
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

    const link = searchParams
      ? automationsLinkFromUrl(searchParams)
      : undefined;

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
    this._filterParams.write(automationsFilterQueryParams(this._filters));
  }

  protected updated(changedProps: PropertyValues) {
    super.updated(changedProps);
    // The filtered list holds entity IDs, so also refresh it when automations
    // are added or removed
    if (changedProps.has("_entityReg") || changedProps.has("automations")) {
      this._applyFilters();
    }
    if (changedProps.has("automations") || changedProps.has("_entityReg")) {
      this._loadTriggerTexts();
    }
    // Wording that arrived late (backend translations): describe again
    const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
    if (oldHass && oldHass.localize !== this.hass.localize) {
      const rebuilt = { ...this._triggerTexts };
      Object.entries(this._loadedConfigs).forEach(([entityId, config]) => {
        const text = this._describeTriggers(config);
        if (text) {
          rebuilt[entityId] = text;
        }
      });
      this._triggerTexts = rebuilt;
    }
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
      automationsFilterQueryString(filters) !==
      automationsFilterQueryString(this._filters)
    ) {
      this._storageFilters = { ...this._storageFilters, [type]: filter };
    }

    this._filters = filters;
    this._applyFilters();
    this._writeFilters();
  }

  private _applyFilters() {
    const filters = Object.entries(this._filters);
    let filteredEntityIds = this.automations.map(
      (automation) => automation.entity_id
    );
    for (const [key, filter] of filters) {
      if (
        // these 4 filters actually apply any selected options, and expose
        // the list of automations that match these options as filter.items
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
          )?.categories.automation;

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
          getEntityVoiceAssistantsIds(this._entityReg || [], entityId).some(
            (va) => (filter.value as string[]).includes(va)
          )
        );
      }
    }
    this._filteredEntityIds = filteredEntityIds;
  }

  private _clearFilter() {
    this._filters = {};
    this._storageFilters = {};
    this._applyFilters();
    this._writeFilters();
  }

  private _handleOverflowAction = (ev: HaDropdownSelectEvent) => {
    const action = ev.detail.item.value;

    if (!action || !this._overflowAutomation) {
      return;
    }

    switch (action) {
      case "show_info":
        this._showInfo(this._overflowAutomation);
        break;
      case "show_settings":
        this._showSettings(this._overflowAutomation);
        break;
      case "edit_category":
        this._editCategory(this._overflowAutomation);
        break;
      case "run_actions":
        this._runActions(this._overflowAutomation);
        break;
      case "show_trace":
        this._showTrace(this._overflowAutomation);
        break;
      case "show_history":
        if (this._overflowAutomation.attributes.id) {
          navigate(repositoryUrl(this._overflowAutomation.attributes.id));
        }
        break;
      case "export_download":
      case "export_copy":
        void this._exportAutomations(
          [this._overflowAutomation],
          action === "export_copy" ? "copy" : "download"
        );
        break;
      case "toggle":
        this._toggle(this._overflowAutomation);
        break;
      case "delete":
        this._deleteConfirm(this._overflowAutomation);
        break;
      case "duplicate":
        this._duplicate(this._overflowAutomation);
        break;
    }
  };

  private _showInfo = (automation: AutomationItem) => {
    fireEvent(this, "hass-more-info", {
      entityId: automation.entity_id,
    });
  };

  private _showSettings = (automation: AutomationItem) => {
    fireEvent(this, "hass-more-info", {
      entityId: automation.entity_id,
      view: "settings",
    });
  };

  private _runActions = (automation: AutomationItem) => {
    triggerAutomationActions(this.hass, automation.entity_id);
  };

  private _editCategory = (automation: AutomationItem) => {
    const entityReg = this._entityReg.find(
      (reg) => reg.entity_id === automation.entity_id
    );
    if (!entityReg) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.automation.picker.no_category_support"
        ),
        text: this._modeLocalize(
          "ui.panel.config.automation.picker.no_category_entity_reg"
        ),
      });
      return;
    }
    showAssignCategoryDialog(this, {
      scope: "automation",
      entityReg,
    });
  };

  private _showTrace = (automation: AutomationItem) => {
    if (!automation.attributes.id) {
      showAlertDialog(this, {
        text: this._modeLocalize(
          "ui.panel.config.automation.picker.traces_not_available"
        ),
      });
      return;
    }
    navigate(
      `/config/automation/trace/${encodeURIComponent(automation.attributes.id)}`
    );
  };

  private _handleSwitchToggle = (ev: Event) => {
    const automation = (
      ev.currentTarget as HaSwitch & { automation: AutomationItem }
    ).automation;
    this._toggle(automation);
  };

  private _toggle = async (automation: AutomationItem): Promise<void> => {
    const service = automation.state === "off" ? "turn_on" : "turn_off";
    await this.hass.callService("automation", service, {
      entity_id: automation.entity_id,
    });
  };

  private _deleteConfirm = async (automation: AutomationItem) => {
    showConfirmationDialog(this, {
      title: this._modeLocalize(
        "ui.panel.config.automation.picker.delete_confirm_title"
      ),
      text: this._modeLocalize(
        "ui.panel.config.automation.picker.delete_confirm_text",
        { name: automation.name }
      ),
      confirmText: this._modeLocalize("ui.common.delete"),
      dismissText: this._modeLocalize("ui.common.cancel"),
      confirm: () => this._delete(automation),
      destructive: true,
    });
  };

  private async _delete(automation: AutomationItem) {
    try {
      await deleteAutomation(this.hass, automation.attributes.id!);
      this._selected = this._selected.filter(
        (entityId) => entityId !== automation.entity_id
      );
    } catch (err: any) {
      await showAlertDialog(this, {
        text:
          err.status_code === 400
            ? this._modeLocalize(
                "ui.panel.config.automation.editor.load_error_not_deletable"
              )
            : this._modeLocalize(
                "ui.panel.config.automation.editor.load_error_unknown",
                { err_no: err.status_code }
              ),
      });
    }
  }

  private _duplicate = async (automation: AutomationItem) => {
    try {
      const config = await fetchAutomationFileConfig(
        this.hass,
        automation.attributes.id!
      );
      duplicateAutomation(config);
    } catch (err: any) {
      if (err.status_code === 404) {
        const response = await getAutomationStateConfig(
          this.hass,
          automation.entity_id
        );
        showAutomationEditor({ ...response.config, id: undefined });
        return;
      }
      await showAlertDialog(this, {
        text: this._modeLocalize(
          "ui.panel.config.automation.editor.load_error_unknown",
          { err_no: err.status_code }
        ),
      });
    }
  };

  private _showHelp() {
    showAlertDialog(this, {
      title: this._modeLocalize("ui.panel.config.automation.caption"),
      text: html`
        ${this._modeLocalize("ui.panel.config.automation.picker.introduction")}
        <p>
          <a
            href=${documentationUrl(this.hass, "/docs/automation/editor/")}
            target="_blank"
            rel="noreferrer"
          >
            ${this._modeLocalize(
              "ui.panel.config.automation.picker.learn_more"
            )}
          </a>
        </p>
      `,
    });
  }

  private _handleRowClicked(ev: HASSDomEvent<RowClickedEvent>) {
    const automation = this.automations.find(
      (a) => a.entity_id === ev.detail.id
    );

    if (automation?.attributes.id) {
      navigate(
        `/config/automation/edit/${encodeURIComponent(automation.attributes.id)}`
      );
    } else {
      navigate(`/config/automation/show/${encodeURIComponent(ev.detail.id)}`);
    }
  }

  private _handleSelectionChanged(
    ev: HASSDomEvent<SelectionChangedEvent>
  ): void {
    this._selected = ev.detail.value;
  }

  private async _exportAutomations(
    automations: AutomationEntity[],
    mode: ExportMode
  ): Promise<void> {
    const configs: Record<string, any>[] = [];
    for (const automation of automations) {
      const id = automation.attributes.id;
      if (id) {
        try {
          // eslint-disable-next-line no-await-in-loop
          configs.push(await fetchAutomationFileConfig(this.hass, id));
        } catch {
          // An automation that cannot be read is left out of the export.
        }
      }
    }
    await exportConfigs(this, this.hass, "automation", configs, mode);
  }

  private _exportSelected = (ev: HaDropdownSelectEvent) => {
    const mode = ev.detail.item.value === "export_copy" ? "copy" : "download";
    const selected = new Set(this._selected);
    void this._exportAutomations(
      this.automations.filter((automation) =>
        selected.has(automation.entity_id)
      ),
      mode
    );
  };

  private _createNew() {
    if (isComponentLoaded(this.hass.config, "blueprint")) {
      showNewAutomationDialog(this, { mode: "automation" });
    } else {
      navigate("/config/automation/edit/new");
    }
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
          categories: { automation: category },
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

  private _handleBulkLabel = (ev) => {
    ev.preventDefault(); // keep menu open
    const item = ev.detail.item;
    const value = item.value;
    if (value === "label_create") {
      this._bulkCreateLabel();
      return;
    }

    if (value?.startsWith("label_")) {
      const action = item.action;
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

  private _handleBulkArea = (ev) => {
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

  private _bulkCreateArea = async () => {
    showAreaRegistryDetailDialog(this, {
      createEntry: async (values) => {
        const area = await createAreaRegistryEntry(this.hass, values);
        this._bulkAddArea(area.area_id);
        return area;
      },
    });
  };

  private _handleBulkEnable = async () => {
    const promises: Promise<ServiceCallResponse>[] = [];
    this._selected.forEach((entityId) => {
      promises.push(turnOnOffEntity(this.hass, entityId, true));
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
  };

  private _handleBulkDisable = async () => {
    const promises: Promise<ServiceCallResponse>[] = [];
    this._selected.forEach((entityId) => {
      promises.push(turnOnOffEntity(this.hass, entityId, false));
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
  };

  private _bulkCreateCategory = async () => {
    showCategoryRegistryDetailDialog(this, {
      scope: "automation",
      createEntry: async (values) => {
        const category = await createCategoryRegistryEntry(
          this.hass.callWS,
          "automation",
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
    // automation has an ID. The backend still refuses the ones that aren't
    // stored in automations.yaml, those end up in the failure alert.
    const automations = this.automations.filter((automation) =>
      this._selected.includes(automation.entity_id)
    );
    let failedCount = 0;

    showConfirmationDialog(this, {
      title: this.hass.localize(
        "ui.panel.config.automation.picker.bulk_actions.delete_selected.confirm_title"
      ),
      text: this.hass.localize(
        "ui.panel.config.automation.picker.bulk_actions.delete_selected.confirm_text",
        { count: automations.length }
      ),
      confirmText: this.hass.localize("ui.common.delete"),
      dismissText: this.hass.localize("ui.common.cancel"),
      destructive: true,
      action: async () => {
        const results = await Promise.allSettled(
          automations.map((automation) =>
            deleteAutomation(this.hass, automation.attributes.id!)
          )
        );
        failedCount = rejectedItems(results).length;
        this._dataTable?.clearSelection();
      },
    }).then((confirmed) => {
      if (confirmed && failedCount) {
        showAlertDialog(this, {
          title: this.hass.localize(
            "ui.panel.config.automation.picker.bulk_actions.delete_selected.failed_title"
          ),
          text: this.hass.localize(
            "ui.panel.config.automation.picker.bulk_actions.delete_selected.failed",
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
    "ha-automation-picker": HaAutomationPicker;
  }
}
