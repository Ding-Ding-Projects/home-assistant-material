import "@home-assistant/webawesome/dist/components/divider/divider";
import {
  mdiClose,
  mdiClipboardTextOutline,
  mdiCog,
  mdiContentDuplicate,
  mdiDelete,
  mdiDownload,
  mdiFileImportOutline,
  mdiFilterVariant,
  mdiFilterVariantRemove,
  mdiFormatListChecks,
  mdiHelpCircleOutline,
  mdiInformationOutline,
  mdiMenuDown,
  mdiOpenInNew,
  mdiPalette,
  mdiPencil,
  mdiPlay,
  mdiPlus,
  mdiTag,
  mdiTextureBox,
} from "@mdi/js";
import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { searchCountText } from "../../../components/ha-top-bar-search";
import { DataTableSettingsController } from "../../../common/controllers/data-table-settings-controller";
import { QueryParamsController } from "../../../common/controllers/query-params-controller";
import { consume } from "../../../common/decorators/consume";
import { storage } from "../../../common/decorators/storage";
import type { HASSDomEvent } from "../../../common/dom/fire_event";
import { fireEvent } from "../../../common/dom/fire_event";
import { navigate } from "../../../common/navigate";
import { searchMatcher } from "../../../common/regex/filter";
import {
  scenesFilterQueryParamConfig,
  scenesFilterQueryParams,
  scenesFilterQueryString,
  scenesLinkFromUrl,
} from "../../../common/url/scenes-query-params";
import { deepEqual } from "../../../common/util/deep-equal";
import type {
  BulkAction,
  BulkPreview,
} from "../../../components/bulk/bulk-selection";
import {
  invertVisible,
  pruneSelection,
  selectVisible,
} from "../../../components/bulk/bulk-selection";
import "../../../components/bulk/ha-bulk-bar";
import { draftText } from "../automation/editor-frame/draft-strings";
import { exportConfigs } from "../automation/editor-frame/transfer-actions";
import type { ExportMode } from "../automation/editor-frame/transfer-actions";
import { showImportConfigDialog } from "../automation/editor-frame/show-dialog-import-config";
import "../../../components/chips/ha-assist-chip";
import type { SortingChangedEvent } from "../../../components/data-table/ha-data-table";
import "../../../components/ha-button";
import "../../../components/ha-checkbox";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-filter-categories";
import "../../../components/ha-filter-devices";
import "../../../components/ha-filter-entities";
import "../../../components/ha-filter-floor-areas";
import "../../../components/ha-filter-labels";
import "../../../components/ha-filter-voice-assistants";
import "../../../components/ha-icon-button";
import "../../../components/ha-icon-overflow-menu";
import "../../../components/ha-state-icon";
import "../../../components/ha-svg-icon";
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
import type { EntityRegistryEntry } from "../../../data/entity/entity_registry";
import { updateEntityRegistryEntry } from "../../../data/entity/entity_registry";
import { getEntityVoiceAssistantsIds } from "../../../data/expose";
import { forwardHaptic } from "../../../data/haptics";
import type { LabelRegistryEntry } from "../../../data/label/label_registry";
import { createLabelRegistryEntry } from "../../../data/label/label_registry";
import type { SceneEntity } from "../../../data/scene";
import {
  activateScene,
  deleteScene,
  getSceneConfig,
  saveScene,
  showSceneEditor,
} from "../../../data/scene";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../../dialogs/generic/show-dialog-box";
import { showMoreInfoDialog } from "../../../dialogs/more-info/show-ha-more-info-dialog";
import "../../../layouts/hass-tabs-subpage";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import "../../../components/entity/ha-entity-quick-row-actions";
import { documentationUrl } from "../../../util/documentation-url";
import { showToast } from "../../../util/toast";
import { showAreaRegistryDetailDialog } from "../areas/show-dialog-area-registry-detail";
import { showAssignCategoryDialog } from "../category/show-dialog-assign-category";
import { showCategoryRegistryDetailDialog } from "../category/show-dialog-category-registry-detail";
import { configSections } from "../config-sections";
import { showLabelDetailDialog } from "../labels/show-dialog-label-detail";
import type { BulkScene, SceneBulkActionId } from "./scene-bulk-actions";
import {
  buildSceneBulkPreview,
  failureLines,
  hiddenSceneSelection,
  planSceneBulkAction,
  selectionAfterBulk,
  summarizeBulkResults,
} from "./scene-bulk-actions";
import { showSceneSaveDialog } from "./scene-save-dialog/show-dialog-scene-save";

import { LanguageModeController } from "../../../common/language-mode/language-mode-controller";
import type { LocalizeFunc } from "../../../common/translations/localize";
// The card colours, taken from the theme's colour scales
const TINT_COUNT = 6;

type SceneItem = SceneEntity & {
  name: string;
  area: string | undefined;
  area_id: string | undefined;
  category: string | undefined;
  label_entries: LabelRegistryEntry[];
  labels: string[]; // search only
  entity_count: number;
  tint: number;
  selectable: boolean;
  editable: boolean;
};

const SORT_COLUMNS = ["name", "area", "state"];

const SORT_OPTIONS = [
  "name_asc",
  "name_desc",
  "area_asc",
  "area_desc",
  "state_desc",
  "state_asc",
] as const;

const GROUPINGS = ["none", "category", "area"] as const;

// Keeps a scene on the same colour whatever else is on the page
const tintOf = (entityId: string): number => {
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) % 9973;
  }
  return hash % TINT_COUNT;
};

@customElement("ha-scene-dashboard")
class HaSceneDashboard extends SubscribeMixin(LitElement) {
  // Draws the page again when the language mode changes.
  private _lang = new LanguageModeController(this);

  // The page's strings in the chosen language mode, where they have Cantonese.
  private get _modeLocalize(): LocalizeFunc {
    return this._lang.cachedLocalizer(this.hass.localize);
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

  @property({ attribute: false }) public route!: Route;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  @property({ attribute: false }) public scenes!: SceneEntity[];

  @state() private _selected: string[] = [];

  @state() private _selectMode = false;

  @state() private _showMoreFilters = false;

  @state() private _filteredSceneEntityIds?: string[] | null;

  // The search is kept for the session, the sorting and grouping for good, as
  // the table this page replaced did
  private _tableSettings = new DataTableSettingsController(
    this,
    {
      search: "scene-table-search",
      sorting: "scene-table-sort",
      grouping: "scene-table-grouping",
    },
    { defaultGrouping: "category" }
  );

  @state() private _sorting: SortingChangedEvent = {
    column: "name",
    direction: "asc",
  };

  @state()
  private _filters: DataTableFilters = {};

  @storage({
    storage: "sessionStorage",
    key: "scene-table-filters-full",
    state: false,
    subscribe: false,
    serializer: serializeFilters,
    deserializer: deserializeFilters,
  })
  private _storageFilters: DataTableFilters = {};

  // The filters are kept in the URL by the page
  private _filterParams = new QueryParamsController(
    this,
    scenesFilterQueryParamConfig,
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

  private _scenes = memoizeOne(
    (
      scenes: SceneEntity[],
      entityReg: EntityRegistryEntry[],
      areas: HomeAssistant["areas"],
      formatEntityName: HomeAssistant["formatEntityName"],
      categoryReg?: CategoryRegistryEntry[],
      labelReg?: LabelRegistryEntry[],
      filteredScenes?: string[] | null
    ): SceneItem[] => {
      if (filteredScenes === null) {
        return [];
      }
      return (
        filteredScenes
          ? scenes.filter((scene) => filteredScenes!.includes(scene.entity_id))
          : scenes
      )
        .map((scene) => {
          const entityRegEntry = entityReg.find(
            (reg) => reg.entity_id === scene.entity_id
          );
          const category = entityRegEntry?.categories.scene;
          const labels = labelReg && entityRegEntry?.labels;
          const label_entries = (labels || [])
            .map((lbl) => labelReg!.find((label) => label.label_id === lbl))
            .filter((lbl): lbl is LabelRegistryEntry => lbl !== undefined);
          const members = (scene.attributes as { entity_id?: string[] })
            .entity_id;
          return {
            ...scene,
            name: formatEntityName(scene),
            area: entityRegEntry?.area_id
              ? areas[entityRegEntry?.area_id]?.name
              : undefined,
            area_id: entityRegEntry?.area_id || undefined,
            category: category
              ? categoryReg?.find((cat) => cat.category_id === category)?.name
              : undefined,
            label_entries,
            labels: label_entries.map((lbl) => lbl.name),
            entity_count: Array.isArray(members) ? members.length : 0,
            tint: tintOf(scene.entity_id),
            selectable: entityRegEntry !== undefined,
            editable: Boolean(scene.attributes.id),
          };
        })
        .sort((a, b) =>
          a.name.localeCompare(b.name, this.hass.locale?.language, {
            numeric: true,
            sensitivity: "base",
          })
        );
    }
  );

  protected willUpdate(changedProps: PropertyValues) {
    super.willUpdate(changedProps);
    if (!this.hasUpdated) {
      const stored = this._tableSettings.sorting;
      if (stored && SORT_COLUMNS.includes(stored.column)) {
        this._sorting = stored;
      }
      this._filters = this._storageFilters;
      this._applyLink();
    }
    if (changedProps.has("scenes") && this._selected.length) {
      // A scene that was deleted elsewhere cannot stay selected
      const kept = pruneSelection(
        this._selected,
        this.scenes.map((scene) => scene.entity_id)
      );
      if (kept.length !== this._selected.length) {
        this._selected = kept;
      }
    }
  }

  // Links, like the ones on a device or area page, say in the URL what to
  // show. The router keeps the page open, so a link can land on it.
  private _applyLink() {
    const searchParams = this._filterParams.searchParams();

    const link = searchParams ? scenesLinkFromUrl(searchParams) : undefined;

    // Shown, but not stored as the user's choice
    if (link) {
      this._tableSettings.showSearch(link.search);
      this._filters = this._keepItems(link.filters);
      this._applyFilters();
    } else if (searchParams?.toString() === "") {
      // Opened again without params, like from the sidebar. Written once the
      // page has seen the URL without params, so it restores what it stored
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
    this._filterParams.write(scenesFilterQueryParams(this._filters));
  }

  protected updated(changedProps: PropertyValues) {
    super.updated(changedProps);
    if (changedProps.has("_entityReg")) {
      this._applyFilters();
    }
  }

  protected hassSubscribe(): (UnsubscribeFunc | Promise<UnsubscribeFunc>)[] {
    return [
      subscribeCategoryRegistry(this.hass.connection, "scene", (categories) => {
        this._categories = categories;
      }),
    ];
  }

  private get _filterCount(): number {
    return Object.values(this._filters).filter((filter) =>
      Array.isArray(filter.value)
        ? filter.value.length
        : filter.value &&
          Object.values(filter.value).some((val) =>
            Array.isArray(val) ? val.length : val
          )
    ).length;
  }

  protected render(): TemplateResult {
    const allScenes = this._scenes(
      this.scenes,
      this._entityReg,
      this.hass.areas,
      this.hass.formatEntityName,
      this._categories,
      this._labels,
      this._filteredSceneEntityIds
    );

    const matches = searchMatcher(this._tableSettings.search);
    const scenes = allScenes.filter((scene) =>
      matches(scene.name, scene.area, scene.category, ...scene.labels)
    );

    const filterCount = this._filterCount;
    const narrowedDown = Boolean(this._tableSettings.search) || filterCount > 0;
    const searchLabel = this._modeLocalize(
      "ui.panel.config.scene.picker.search",
      { number: scenes.length }
    );

    return html`
      <hass-tabs-subpage
        .hass=${this.hass}
        .narrow=${this.narrow}
        .isWide=${this.isWide}
        back-path="/config"
        .route=${this.route}
        .tabs=${configSections.automations}
        content-heading
        has-fab
        searchable
        .searchLabel=${searchLabel}
        .searchValue=${this._tableSettings.search}
        .searchCountText=${
          this._tableSettings.search
            ? searchCountText(this._modeLocalize, {
                current: scenes.length,
                total: allScenes.length,
              })
            : undefined
        }
        .searchSamples=${allScenes.map((scene) => scene.name)}
        @top-bar-search-input=${this._searchChanged}
      >
        <ha-icon-button
          slot="toolbar-icon"
          @click=${this._importYaml}
          .label=${draftText(this.hass, "import_title")}
          .path=${mdiFileImportOutline}
        ></ha-icon-button>
        <ha-icon-button
          slot="toolbar-icon"
          @click=${this._showHelp}
          .label=${this._modeLocalize("ui.common.help")}
          .path=${mdiHelpCircleOutline}
        ></ha-icon-button>
        <div class="page">
          <div class="page-heading">
            <h1>${this._modeLocalize("ui.panel.config.scene.caption")}</h1>
            ${
              // With no scenes the empty card below already explains them.
              this.scenes.length
                ? html`<p>
                    ${this._modeLocalize(
                      "ui.panel.config.scene.picker.summary",
                      { number: this.scenes.length }
                    )}.
                    ${this._modeLocalize(
                      "ui.panel.config.scene.picker.description"
                    )}
                  </p>`
                : nothing
            }
          </div>
          ${
            this.scenes.length
              ? html`
                  ${this._renderToolbar(filterCount)}
                  ${this._selectMode ? this._renderSelectionBar() : nothing}
                `
              : nothing
          }
          <div class="filter-panel" ?hidden=${!this._showMoreFilters}>
            ${this._renderFilterPanes()}
          </div>
          ${
            !this.scenes.length
              ? this._renderEmpty()
              : scenes.length
                ? this._renderScenes(scenes)
                : html`<div class="no-match">
                    <p>
                      ${this._modeLocalize(
                        "ui.panel.config.scene.picker.no_match"
                      )}
                    </p>
                    ${
                      narrowedDown
                        ? html`<ha-button
                            appearance="plain"
                            size="s"
                            @click=${this._clearAll}
                          >
                            ${this._modeLocalize(
                              "ui.panel.config.scene.picker.clear_filters"
                            )}
                          </ha-button>`
                        : nothing
                    }
                  </div>`
          }
          ${this._selected.length ? this._renderBulkBar() : nothing}
        </div>
        <ha-button href="/config/scene/edit/new" size="l" slot="fab">
          <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.scene.picker.add_scene")}
        </ha-button>
      </hass-tabs-subpage>
    `;
  }

  private _compare(a: SceneItem, b: SceneItem): number {
    const language = this.hass.locale?.language;
    const byName = (x: SceneItem, y: SceneItem) =>
      x.name.localeCompare(y.name, language, {
        numeric: true,
        sensitivity: "base",
      });
    const { column, direction } = this._sorting;
    const sign = direction === "desc" ? -1 : 1;
    let result = 0;
    if (column === "area") {
      // Scenes without an area go last either way
      if (!a.area !== !b.area) {
        return a.area ? -1 : 1;
      }
      result = (a.area ?? "").localeCompare(b.area ?? "", language, {
        numeric: true,
        sensitivity: "base",
      });
    } else if (column === "state") {
      const time = (scene: SceneItem) => {
        const value = Date.parse(scene.state);
        return Number.isNaN(value) ? undefined : value;
      };
      const ta = time(a);
      const tb = time(b);
      // Scenes never activated go last either way
      if ((ta === undefined) !== (tb === undefined)) {
        return ta === undefined ? 1 : -1;
      }
      result = (ta ?? 0) - (tb ?? 0);
    }
    return result ? result * sign : byName(a, b);
  }

  private get _grouping(): (typeof GROUPINGS)[number] {
    const value = this._tableSettings.grouping;
    return GROUPINGS.includes(value as any)
      ? (value as (typeof GROUPINGS)[number])
      : "none";
  }

  private _renderScenes(scenes: SceneItem[]) {
    const sorted = [...scenes].sort((a, b) => this._compare(a, b));
    const grouping = this._grouping;
    if (grouping === "none") {
      return html`<div class="grid">
        ${sorted.map((scene) => this._renderCard(scene))}
      </div>`;
    }
    const groups = new Map<string, SceneItem[]>();
    for (const scene of sorted) {
      const key = (grouping === "category" ? scene.category : scene.area) ?? "";
      groups.set(key, [...(groups.get(key) ?? []), scene]);
    }
    const language = this.hass.locale?.language;
    const keys = [...groups.keys()].sort((a, b) =>
      !a || !b
        ? Number(!a) - Number(!b)
        : a.localeCompare(b, language, { numeric: true, sensitivity: "base" })
    );
    return keys.map(
      (key) => html`
        <section class="group">
          <h2 class="group-title">
            ${
              key ||
              this._modeLocalize(
                `ui.panel.config.scene.picker.group_no_${grouping}`
              )
            }
            <span class="group-count">${groups.get(key)!.length}</span>
          </h2>
          <div class="grid">
            ${groups.get(key)!.map((scene) => this._renderCard(scene))}
          </div>
        </section>
      `
    );
  }

  private _renderSortGroup() {
    const localize = this._modeLocalize;
    const sortKey = `${this._sorting.column}_${this._sorting.direction}`;
    const grouping = this._grouping;
    return html`
      <ha-dropdown @wa-select=${this._handleSort}>
        <ha-assist-chip
          slot="trigger"
          .label=${localize("ui.panel.config.scene.picker.filter_value", {
            name: localize("ui.panel.config.scene.picker.sort"),
            value: localize(
              `ui.panel.config.scene.picker.sort_${sortKey as (typeof SORT_OPTIONS)[number]}`
            ),
          })}
        >
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        ${SORT_OPTIONS.map(
          (option) =>
            html`<ha-dropdown-item
              .value=${`sort_${option}`}
              .selected=${option === sortKey}
            >
              ${localize(`ui.panel.config.scene.picker.sort_${option}`)}
            </ha-dropdown-item>`
        )}
      </ha-dropdown>
      <ha-dropdown @wa-select=${this._handleGroup}>
        <ha-assist-chip
          slot="trigger"
          .label=${localize("ui.panel.config.scene.picker.filter_value", {
            name: localize("ui.panel.config.scene.picker.group"),
            value: localize(`ui.panel.config.scene.picker.group_${grouping}`),
          })}
        >
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        ${GROUPINGS.map(
          (option) =>
            html`<ha-dropdown-item
              .value=${`group_${option}`}
              .selected=${option === grouping}
            >
              ${localize(`ui.panel.config.scene.picker.group_${option}`)}
            </ha-dropdown-item>`
        )}
      </ha-dropdown>
    `;
  }

  private _handleSort(ev: HaDropdownSelectEvent) {
    const value = ev.detail.item.value;
    if (!value?.startsWith("sort_")) {
      return;
    }
    const [column, direction] = value.substring(5).split("_");
    if (!SORT_COLUMNS.includes(column)) {
      return;
    }
    const sorting = { column, direction } as SortingChangedEvent;
    this._sorting = sorting;
    this._tableSettings.sortingChanged({
      detail: sorting,
    } as HASSDomEvent<SortingChangedEvent>);
  }

  private _handleGroup(ev: HaDropdownSelectEvent) {
    const value = ev.detail.item.value;
    if (!value?.startsWith("group_")) {
      return;
    }
    this._tableSettings.groupingChanged({
      detail: { value: value.substring(6) },
    } as unknown as HASSDomEvent<HASSDomEvents["grouping-changed"]>);
  }

  private _renderToolbar(filterCount: number) {
    const areaId = this._selectedAreas[0];
    const categoryIds = this._selectedCategories;
    const labelIds = this._selectedLabels;
    return html`<div class="toolbar">
      <ha-dropdown @wa-select=${this._handleAreaFilter}>
        <ha-assist-chip
          slot="trigger"
          .label=${this._chipLabel(
            this._modeLocalize("ui.panel.config.scene.picker.filter_area"),
            this._selectedAreas.length > 1
              ? undefined
              : areaId
                ? this.hass.areas[areaId]?.name
                : "",
            this._selectedAreas.length
          )}
        >
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        <ha-dropdown-item value="area_any" .selected=${!areaId}>
          ${this._modeLocalize("ui.panel.config.scene.picker.filter_any_item")}
        </ha-dropdown-item>
        ${Object.values(this.hass.areas).map(
          (area) =>
            html`<ha-dropdown-item
              .value=${`area_${area.area_id}`}
              .selected=${this._selectedAreas.includes(area.area_id)}
            >
              ${area.name}
            </ha-dropdown-item>`
        )}
      </ha-dropdown>
      <ha-dropdown @wa-select=${this._handleCategoryFilter}>
        <ha-assist-chip
          slot="trigger"
          .label=${this._chipLabel(
            this._modeLocalize("ui.panel.config.scene.picker.filter_category"),
            categoryIds.length === 1
              ? this._categories?.find(
                  (cat) => cat.category_id === categoryIds[0]
                )?.name
              : undefined,
            categoryIds.length
          )}
        >
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        <ha-dropdown-item value="category_any" .selected=${!categoryIds.length}>
          ${this._modeLocalize("ui.panel.config.scene.picker.filter_any_item")}
        </ha-dropdown-item>
        ${this._categories?.map(
          (category) =>
            html`<ha-dropdown-item
              .value=${`category_${category.category_id}`}
              .selected=${categoryIds.includes(category.category_id)}
            >
              ${category.name}
            </ha-dropdown-item>`
        )}
      </ha-dropdown>
      <ha-dropdown @wa-select=${this._handleLabelFilter}>
        <ha-assist-chip
          slot="trigger"
          .label=${this._chipLabel(
            this._modeLocalize("ui.panel.config.scene.picker.filter_label"),
            labelIds.length === 1
              ? this._labels?.find((lbl) => lbl.label_id === labelIds[0])?.name
              : undefined,
            labelIds.length
          )}
        >
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        <ha-dropdown-item value="label_any" .selected=${!labelIds.length}>
          ${this._modeLocalize("ui.panel.config.scene.picker.filter_any_item")}
        </ha-dropdown-item>
        ${this._labels?.map(
          (label) =>
            html`<ha-dropdown-item
              .value=${`label_${label.label_id}`}
              .selected=${labelIds.includes(label.label_id)}
            >
              ${label.name}
            </ha-dropdown-item>`
        )}
      </ha-dropdown>
      <ha-assist-chip
        .label=${this._modeLocalize(
          "ui.panel.config.scene.picker.more_filters"
        )}
        .active=${this._showMoreFilters}
        @click=${this._toggleMoreFilters}
      >
        <ha-svg-icon slot="icon" .path=${mdiFilterVariant}></ha-svg-icon>
      </ha-assist-chip>
      ${
        filterCount
          ? html`<ha-icon-button
              .path=${mdiFilterVariantRemove}
              .label=${this._modeLocalize(
                "ui.panel.config.scene.picker.clear_filters"
              )}
              @click=${this._clearFilter}
            ></ha-icon-button>`
          : nothing
      }
      <span class="spacer"></span>
      ${this._renderSortGroup()}
      <ha-icon-button
        .path=${mdiFormatListChecks}
        .label=${this._modeLocalize(
          "ui.panel.config.scene.picker.select_scenes"
        )}
        aria-pressed=${this._selectMode ? "true" : "false"}
        @click=${this._toggleSelectMode}
      ></ha-icon-button>
    </div>`;
  }

  private _chipLabel(
    name: string,
    value: string | undefined,
    count: number
  ): string {
    if (!count) {
      return this._modeLocalize("ui.panel.config.scene.picker.filter_any", {
        name,
      });
    }
    return this._modeLocalize("ui.panel.config.scene.picker.filter_value", {
      name,
      value:
        value ??
        this._modeLocalize("ui.panel.config.scene.picker.filter_count", {
          count,
        }),
    });
  }

  private get _selectedAreas(): string[] {
    const value = this._filters["ha-filter-floor-areas"]?.value;
    return value && !Array.isArray(value) ? (value.areas ?? []) : [];
  }

  private get _selectedCategories(): string[] {
    const value = this._filters["ha-filter-categories"]?.value;
    return Array.isArray(value) ? value : [];
  }

  private get _selectedLabels(): string[] {
    const value = this._filters["ha-filter-labels"]?.value;
    return Array.isArray(value) ? value : [];
  }

  private _renderSelectionBar() {
    return html`<div class="selection-bar">
      <ha-icon-button
        .path=${mdiClose}
        .label=${this._modeLocalize(
          "ui.components.subpage-data-table.exit_selection_mode"
        )}
        @click=${this._toggleSelectMode}
      ></ha-icon-button>
      <ha-dropdown @wa-select=${this._handleSelect}>
        <ha-assist-chip
          slot="trigger"
          .label=${this._modeLocalize("ui.components.subpage-data-table.select")}
        >
          <ha-svg-icon slot="icon" .path=${mdiFormatListChecks}></ha-svg-icon>
          <ha-svg-icon slot="trailing-icon" .path=${mdiMenuDown}></ha-svg-icon>
        </ha-assist-chip>
        <ha-dropdown-item value="all">
          ${this._modeLocalize("ui.components.subpage-data-table.select_all")}
        </ha-dropdown-item>
        <ha-dropdown-item value="none">
          ${this._modeLocalize("ui.components.subpage-data-table.select_none")}
        </ha-dropdown-item>
      </ha-dropdown>
      <p>
        ${this._modeLocalize("ui.components.subpage-data-table.selected", {
          selected: this._selected.length || "0",
        })}
      </p>
    </div>`;
  }

  private _bulkLocalize = (
    key: string,
    values?: Record<string, string | number>
  ): string => this._modeLocalize(key as any, values);

  private _bulkScenes(): BulkScene[] {
    return this.scenes.map((scene) => ({
      entityId: scene.entity_id,
      name: this.hass.formatEntityName(scene),
      editable: Boolean(scene.attributes.id),
      unavailable: scene.state === "unavailable",
    }));
  }

  // The scenes the list shows after the search and filters
  private _visibleIds(): string[] {
    const matches = searchMatcher(this._tableSettings.search);
    return this._scenes(
      this.scenes,
      this._entityReg,
      this.hass.areas,
      this.hass.formatEntityName,
      this._categories,
      this._labels,
      this._filteredSceneEntityIds
    )
      .filter(
        (scene) =>
          scene.selectable &&
          matches(scene.name, scene.area, scene.category, ...scene.labels)
      )
      .map((scene) => scene.entity_id);
  }

  private _bulkActions(): BulkAction[] {
    return [
      {
        id: "apply",
        label: this._modeLocalize("ui.panel.config.scene.picker.bulk.apply"),
        path: mdiPlay,
        preview: true,
      },
      {
        id: "delete",
        label: this._modeLocalize("ui.panel.config.scene.picker.bulk.delete"),
        path: mdiDelete,
        preview: true,
        destructive: true,
      },
    ];
  }

  private _bulkPreview = (id: string): BulkPreview | undefined =>
    id === "apply" || id === "delete"
      ? buildSceneBulkPreview(
          id,
          this._bulkScenes(),
          this._selected,
          this._bulkLocalize
        )
      : undefined;

  private _renderBulkBar() {
    const visible = this._visibleIds();
    return html`<div class=${this.narrow ? "bulk narrow" : "bulk"}>
      <ha-bulk-bar
        .localize=${this._bulkLocalize}
        .count=${this._selected.length}
        .pageCount=${visible.length}
        .matchCount=${visible.length}
        .hiddenCount=${hiddenSceneSelection(visible, this._selected)}
        .actions=${this._bulkActions()}
        .getPreview=${this._bulkPreview}
        @bulk-select-page=${this._selectVisible}
        @bulk-select-matches=${this._selectVisible}
        @bulk-invert=${this._invertVisible}
        @bulk-clear=${this._clearSelection}
        @bulk-confirm=${this._bulkConfirmed}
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
        <ha-dropdown slot="actions" @wa-select=${this._handleBulkCategory}>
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
        <ha-dropdown slot="actions" @wa-select=${this._handleBulkLabelAdd}>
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
          ${this._renderLabelItems("add")}
        </ha-dropdown>
        <ha-dropdown slot="actions" @wa-select=${this._handleBulkLabelRemove}>
          <ha-button
            slot="trigger"
            size="s"
            appearance="outlined"
            variant="brand"
          >
            ${this._modeLocalize(
              "ui.panel.config.scene.picker.bulk.remove_label"
            )}
            <ha-svg-icon slot="end" .path=${mdiMenuDown}></ha-svg-icon>
          </ha-button>
          ${this._renderLabelItems("remove")}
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
      </ha-bulk-bar>
    </div>`;
  }

  private _selectVisible = () => {
    this._selected = selectVisible(this._visibleIds(), this._selected);
  };

  private _invertVisible = () => {
    this._selected = invertVisible(this._visibleIds(), this._selected);
  };

  private _clearSelection = () => {
    this._selected = [];
  };

  private _bulkConfirmed = (ev: HASSDomEvent<{ id: string }>) => {
    const id = ev.detail.id as SceneBulkActionId;
    if (id === "apply") {
      this._bulkApply();
    } else if (id === "delete") {
      this._bulkDelete();
    }
  };

  // Runs one call for each scene and reports every failure by scene name.
  // `release` lets the scenes that worked leave the selection; the ones that
  // failed always stay selected.
  private async _runBulk(
    scenes: BulkScene[],
    call: (scene: BulkScene) => Promise<unknown>,
    release: boolean,
    sequential = false
  ) {
    let results: PromiseSettledResult<unknown>[];
    if (sequential) {
      // Scenes that touch the same devices must land in selection order.
      results = [];
      for (const scene of scenes) {
        try {
          // eslint-disable-next-line no-await-in-loop
          results.push({ status: "fulfilled", value: await call(scene) });
        } catch (reason) {
          results.push({ status: "rejected", reason });
        }
      }
    } else {
      results = await Promise.allSettled(
        scenes.map(async (scene) => call(scene))
      );
    }
    const outcome = summarizeBulkResults(scenes, results);
    if (release) {
      this._selected = selectionAfterBulk(this._selected, outcome);
    }
    if (outcome.failed.length) {
      const lines = failureLines(outcome.failed, this._bulkLocalize);
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.scene.picker.bulk.failed_title",
          { count: outcome.failed.length }
        ),
        text: html`<pre>${lines.join("\r\n")}</pre>
          <p>
            ${this._modeLocalize("ui.panel.config.scene.picker.bulk.failed_note")}
          </p>`,
      });
    }
    return outcome;
  }

  private async _bulkApply() {
    const { actionable } = planSceneBulkAction(
      "apply",
      this._bulkScenes(),
      this._selected
    );
    const outcome = await this._runBulk(
      actionable,
      (scene) => activateScene(this.hass.callService, scene.entityId),
      true,
      true
    );
    if (outcome.succeeded.length) {
      showToast(this, {
        message: this._modeLocalize(
          "ui.panel.config.scene.picker.bulk.applied",
          { count: outcome.succeeded.length }
        ),
      });
      forwardHaptic(this, "light");
    }
  }

  private async _bulkDelete() {
    const { actionable } = planSceneBulkAction(
      "delete",
      this._bulkScenes(),
      this._selected
    );
    const outcome = await this._runBulk(
      actionable,
      (scene) => {
        const configId = this.scenes.find(
          (item) => item.entity_id === scene.entityId
        )?.attributes.id;
        if (!configId) {
          return Promise.reject(new Error("No scene id"));
        }
        return deleteScene(this.hass, configId);
      },
      true
    );
    if (outcome.succeeded.length) {
      showToast(this, {
        message: this._modeLocalize(
          "ui.panel.config.scene.picker.bulk.deleted",
          { count: outcome.succeeded.length }
        ),
      });
    }
  }

  private _renderFilterPanes() {
    return html`
      <ha-filter-floor-areas
        .type=${"scene"}
        .value=${this._filters["ha-filter-floor-areas"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-floor-areas"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-floor-areas>
      <ha-filter-devices
        .type=${"scene"}
        .value=${this._filters["ha-filter-devices"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-devices"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-devices>
      <ha-filter-entities
        .type=${"scene"}
        .value=${this._filters["ha-filter-entities"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-entities"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-entities>
      <ha-filter-labels
        .value=${this._filters["ha-filter-labels"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-labels"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-labels>
      <ha-filter-categories
        scope="scene"
        .value=${this._filters["ha-filter-categories"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-categories"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-categories>
      <ha-filter-voice-assistants
        .value=${this._filters["ha-filter-voice-assistants"]?.value}
        @data-table-filter-changed=${this._filterChanged}
        .expanded=${this._expandedFilter === "ha-filter-voice-assistants"}
        .narrow=${this.narrow}
        @expanded-changed=${this._filterExpanded}
      ></ha-filter-voice-assistants>
    `;
  }

  private _renderEmpty() {
    return html`<div class="empty">
      <ha-svg-icon .path=${mdiPalette}></ha-svg-icon>
      <h2>
        ${this._modeLocalize("ui.panel.config.scene.picker.empty_header")}
      </h2>
      <p>${this._modeLocalize("ui.panel.config.scene.picker.empty_text")}</p>
      <ha-button
        appearance="plain"
        href=${documentationUrl(this.hass, "/docs/scene/editor/")}
        target="_blank"
        rel="noreferrer"
        size="s"
      >
        ${this._modeLocalize("ui.panel.config.common.learn_more")}
        <ha-svg-icon slot="end" .path=${mdiOpenInNew}></ha-svg-icon>
      </ha-button>
    </div>`;
  }

  private _renderCard(scene: SceneItem) {
    const selected = this._selected.includes(scene.entity_id);
    const subtitle = [
      this._modeLocalize("ui.panel.config.scene.picker.entity_count", {
        count: scene.entity_count,
      }),
      scene.area,
    ]
      .filter(Boolean)
      .join(", ");

    return html`
      <div
        class="card tint-${scene.tint} ${selected ? "selected" : ""}"
        title=${
          scene.editable
            ? ""
            : this._modeLocalize("ui.panel.config.scene.picker.only_editable")
        }
      >
        <button
          type="button"
          class="open"
          aria-label=${scene.name}
          aria-pressed=${this._selectMode ? String(selected) : nothing}
          .entityId=${scene.entity_id}
          @click=${this._cardClicked}
        ></button>
        <div class="card-top">
          <div class="icon-tile">
            <ha-state-icon .stateObj=${scene}></ha-state-icon>
          </div>
          ${
            this._selectMode
              ? html`<ha-checkbox
                  class="check"
                  .checked=${selected}
                  .disabled=${!scene.selectable}
                  .ariaLabel=${scene.name}
                  .entityId=${scene.entity_id}
                  @change=${this._checkChanged}
                ></ha-checkbox>`
              : html`<ha-icon-overflow-menu
                  narrow
                  .items=${this._cardActions(scene)}
                ></ha-icon-overflow-menu>`
          }
        </div>
        <div class="card-text">
          <h2>${scene.name}</h2>
          <p>${subtitle}</p>
        </div>
        <ha-button
          class="turn-on"
          size="s"
          appearance="filled"
          variant="neutral"
          .entityId=${scene.entity_id}
          @click=${this._turnOnClicked}
        >
          <ha-svg-icon slot="start" .path=${mdiPlay}></ha-svg-icon>
          ${this._modeLocalize("ui.panel.config.scene.picker.turn_on")}
        </ha-button>
        ${
          this.hass.states[scene.entity_id]
            ? html`<ha-entity-quick-row-actions
                class="quick"
                .hass=${this.hass}
                .entityId=${scene.entity_id}
              ></ha-entity-quick-row-actions>`
            : nothing
        }
      </div>
    `;
  }

  private _cardActions(scene: SceneItem) {
    return [
      {
        path: mdiPlay,
        label: this._modeLocalize("ui.panel.config.scene.picker.apply"),
        action: () => this._activateScene(scene),
      },
      {
        path: mdiInformationOutline,
        label: this._modeLocalize("ui.panel.config.scene.picker.show_info"),
        action: () => this._showInfo(scene),
      },
      {
        path: mdiCog,
        label: this._modeLocalize(
          "ui.panel.config.automation.picker.show_settings"
        ),
        action: () => this._openSettings(scene),
      },
      {
        path: mdiTag,
        label: this._modeLocalize(
          `ui.panel.config.scene.picker.${scene.category ? "edit_category" : "assign_category"}`
        ),
        action: () => this._editCategory(scene),
      },
      {
        path: mdiPencil,
        label: this._modeLocalize("ui.panel.config.scene.editor.rename"),
        action: () => this._rename(scene),
        disabled: !scene.editable,
      },
      {
        divider: true,
      },
      {
        path: mdiContentDuplicate,
        label: this._modeLocalize("ui.panel.config.scene.picker.duplicate"),
        action: () => this._duplicate(scene),
        disabled: !scene.editable,
      },
      {
        path: mdiDownload,
        label: draftText(this.hass, "export_download"),
        action: () => this._exportScenes([scene], "download"),
        disabled: !scene.editable,
      },
      {
        path: mdiClipboardTextOutline,
        label: draftText(this.hass, "export_copy"),
        action: () => this._exportScenes([scene], "copy"),
        disabled: !scene.editable,
      },
      {
        label: this._modeLocalize("ui.panel.config.scene.picker.delete"),
        path: mdiDelete,
        action: () => this._deleteConfirm(scene),
        warning: scene.editable,
        disabled: !scene.editable,
      },
    ];
  }

  private _searchChanged(ev: CustomEvent<{ value: string }>) {
    const value = ev.detail.value;
    this._tableSettings.searchChanged({
      detail: { value },
    } as unknown as HASSDomEvent<HASSDomEvents["search-changed"]>);
  }

  private _importYaml() {
    showImportConfigDialog(this, { kind: "scene" });
  }

  private async _exportScenes(
    scenes: SceneEntity[],
    mode: ExportMode
  ): Promise<void> {
    const configs: Record<string, any>[] = [];
    for (const scene of scenes) {
      if (scene.attributes.id) {
        try {
          // eslint-disable-next-line no-await-in-loop
          configs.push(await getSceneConfig(this.hass, scene.attributes.id));
        } catch {
          // A scene that cannot be read is left out of the export.
        }
      }
    }
    await exportConfigs(this, this.hass, "scene", configs, mode);
  }

  private _exportSelected = (ev: HaDropdownSelectEvent) => {
    const mode = ev.detail.item.value === "export_copy" ? "copy" : "download";
    const selected = new Set(this._selected);
    void this._exportScenes(
      this.scenes.filter((scene) => selected.has(scene.entity_id)),
      mode
    );
  };

  private _toggleMoreFilters() {
    this._showMoreFilters = !this._showMoreFilters;
  }

  private _toggleSelectMode() {
    this._selectMode = !this._selectMode;
    if (!this._selectMode) {
      this._selected = [];
    }
  }

  private _handleSelect(ev: HaDropdownSelectEvent) {
    const value = ev.detail.item.value;
    if (value === "all") {
      this._selected = this._scenes(
        this.scenes,
        this._entityReg,
        this.hass.areas,
        this.hass.formatEntityName,
        this._categories,
        this._labels,
        this._filteredSceneEntityIds
      )
        .filter((scene) => {
          const matches = searchMatcher(this._tableSettings.search);
          return (
            scene.selectable &&
            matches(scene.name, scene.area, scene.category, ...scene.labels)
          );
        })
        .map((scene) => scene.entity_id);
    } else if (value === "none") {
      this._selected = [];
    }
  }

  private _entityIdOf(ev: Event): string | undefined {
    return (ev.currentTarget as HTMLElement & { entityId?: string }).entityId;
  }

  private _toggleSelected(entityId: string) {
    // Only scenes in the entity registry can take part in bulk actions
    if (!this._entityReg.some((reg) => reg.entity_id === entityId)) {
      return;
    }
    this._selected = this._selected.includes(entityId)
      ? this._selected.filter((id) => id !== entityId)
      : [...this._selected, entityId];
  }

  private _checkChanged(ev: Event) {
    const entityId = this._entityIdOf(ev);
    if (entityId) {
      this._toggleSelected(entityId);
    }
  }

  private _turnOnClicked(ev: Event) {
    const scene = this.scenes.find(
      (item) => item.entity_id === this._entityIdOf(ev)
    );
    if (scene) {
      this._activateScene(scene);
    }
  }

  private _cardClicked(ev: Event) {
    const entityId = this._entityIdOf(ev);
    const scene = this.scenes.find((item) => item.entity_id === entityId);
    if (!scene) {
      return;
    }
    if (this._selectMode) {
      this._toggleSelected(scene.entity_id);
      return;
    }
    if (scene.attributes.id) {
      navigate(`/config/scene/edit/${scene.attributes.id}`);
    } else {
      this._showInfo(scene);
    }
  }

  private _handleAreaFilter = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (!value?.startsWith("area_")) {
      return;
    }
    const id = value.substring(5);
    this._setFilter("ha-filter-floor-areas", {
      value: id === "any" ? undefined : { floors: [], areas: [id] },
      items: undefined,
    });
  };

  private _handleCategoryFilter = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (!value?.startsWith("category_")) {
      return;
    }
    const id = value.substring(9);
    this._setFilter("ha-filter-categories", {
      value: id === "any" ? undefined : [id],
      items: undefined,
    });
  };

  private _handleLabelFilter = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (!value?.startsWith("label_")) {
      return;
    }
    const id = value.substring(6);
    this._setFilter("ha-filter-labels", {
      value: id === "any" ? undefined : [id],
      items: undefined,
    });
  };

  private _filterExpanded(ev) {
    if (ev.detail.expanded) {
      this._expandedFilter = ev.target.localName;
    } else if (this._expandedFilter === ev.target.localName) {
      this._expandedFilter = undefined;
    }
  }

  private _filterChanged(ev) {
    this._setFilter(ev.target.localName, ev.detail);
  }

  private _setFilter(type: string, filter: DataTableFilter) {
    const filters = { ...this._filters, [type]: filter };

    // A filter also sends the value it was given, once it has found its items.
    // Only a change to what the URL holds is the user's, so a link isn't stored.
    if (
      scenesFilterQueryString(filters) !==
      scenesFilterQueryString(this._filters)
    ) {
      this._storageFilters = { ...this._storageFilters, [type]: filter };
    }

    this._filters = filters;
    this._applyFilters();
    this._writeFilters();
  }

  private _applyFilters() {
    const filters = Object.entries(this._filters);
    let filteredEntityIds = this.scenes.map((scene) => scene.entity_id);
    for (const [key, filter] of filters) {
      if (
        // these 3 filters actually apply any selected options, and expose
        // the list of scenes that match these options as filter.items
        isRelatedItemsFilterUsed(key, filter, [
          "ha-filter-floor-areas",
          "ha-filter-devices",
          "ha-filter-entities",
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
          )?.categories.scene;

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
    this._filteredSceneEntityIds = filteredEntityIds;
  }

  private _clearFilter() {
    this._filters = {};
    this._storageFilters = {};
    this._applyFilters();
    this._writeFilters();
  }

  private _clearAll() {
    this._clearFilter();
    this._tableSettings.searchChanged({
      detail: { value: "" },
    } as unknown as HASSDomEvent<HASSDomEvents["search-changed"]>);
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
    await this._runBulk(
      this._selectedBulkScenes(),
      (scene) =>
        updateEntityRegistryEntry(this.hass.callWS, scene.entityId, {
          categories: { scene: category },
        }),
      false
    );
  }

  private _selectedBulkScenes(): BulkScene[] {
    const selected = new Set(this._selected);
    return this._bulkScenes().filter((scene) => selected.has(scene.entityId));
  }

  private _handleBulkLabelAdd = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (value === "label_create") {
      this._bulkCreateLabel();
    } else if (value?.startsWith("label_")) {
      this._bulkLabel(value.substring(6), "add");
    }
  };

  private _handleBulkLabelRemove = (ev: HaDropdownSelectEvent) => {
    const value = ev.detail.item.value;
    if (value?.startsWith("label_")) {
      this._bulkLabel(value.substring(6), "remove");
    }
  };

  private async _bulkLabel(label: string, action: "add" | "remove") {
    await this._runBulk(
      this._selectedBulkScenes(),
      (scene) => {
        const current = this.hass.entities[scene.entityId].labels;
        return updateEntityRegistryEntry(this.hass.callWS, scene.entityId, {
          labels:
            action === "add"
              ? current.includes(label)
                ? current
                : current.concat(label)
              : current.filter((lbl) => lbl !== label),
        });
      },
      false
    );
  }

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
    await this._runBulk(
      this._selectedBulkScenes(),
      (scene) =>
        updateEntityRegistryEntry(this.hass.callWS, scene.entityId, {
          area_id: area,
        }),
      false
    );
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

  private _editCategory(scene: any) {
    const entityReg = this._entityReg.find(
      (reg) => reg.entity_id === scene.entity_id
    );
    if (!entityReg) {
      showAlertDialog(this, {
        title: this._modeLocalize(
          "ui.panel.config.scene.picker.no_category_support"
        ),
        text: this._modeLocalize(
          "ui.panel.config.scene.picker.no_category_entity_reg"
        ),
      });
      return;
    }
    showAssignCategoryDialog(this, {
      scope: "scene",
      entityReg,
    });
  }

  private _showInfo(scene: SceneEntity) {
    fireEvent(this, "hass-more-info", { entityId: scene.entity_id });
  }

  private _openSettings(scene: SceneEntity) {
    showMoreInfoDialog(this, {
      entityId: scene.entity_id,
      view: "settings",
    });
  }

  private _activateScene = async (scene: SceneEntity) => {
    await activateScene(this.hass.callService, scene.entity_id);
    showToast(this, {
      message: this._modeLocalize("ui.panel.config.scene.activated", {
        name: this.hass.formatEntityName(scene),
      }),
    });
    forwardHaptic(this, "light");
  };

  private _deleteConfirm(scene: SceneEntity): void {
    showConfirmationDialog(this, {
      title: this._modeLocalize(
        "ui.panel.config.scene.picker.delete_confirm_title"
      ),
      text: this._modeLocalize(
        "ui.panel.config.scene.picker.delete_confirm_text",
        { name: this.hass.formatEntityName(scene) }
      ),
      confirmText: this._modeLocalize("ui.common.delete"),
      dismissText: this._modeLocalize("ui.common.cancel"),
      confirm: () => this._delete(scene),
      destructive: true,
    });
  }

  private async _delete(scene: SceneEntity): Promise<void> {
    if (scene.attributes.id) {
      await deleteScene(this.hass, scene.attributes.id);
      this._selected = this._selected.filter(
        (entityId) => entityId !== scene.entity_id
      );
    }
  }

  private async _duplicate(scene: SceneEntity) {
    if (scene.attributes.id) {
      const config = await getSceneConfig(this.hass, scene.attributes.id);
      const entityRegEntry = this._entityReg.find(
        (reg) => reg.entity_id === scene.entity_id
      );
      showSceneEditor(
        {
          ...config,
          id: undefined,
          name: `${config?.name} (${this._modeLocalize(
            "ui.panel.config.scene.picker.duplicate"
          )})`,
        },
        entityRegEntry?.area_id || undefined
      );
    }
  }

  private async _rename(scene: SceneEntity): Promise<void> {
    if (!scene.attributes.id) {
      return;
    }
    const config = await getSceneConfig(this.hass, scene.attributes.id);
    const entityRegEntry = this._entityReg.find(
      (reg) => reg.entity_id === scene.entity_id
    );
    showSceneSaveDialog(this, {
      config,
      domain: "scene",
      entityRegistryEntry: entityRegEntry,
      updateConfig: async (newConfig, entityRegistryUpdate) => {
        await saveScene(this.hass, scene.attributes.id!, newConfig);
        if (entityRegEntry) {
          await updateEntityRegistryEntry(this.hass.callWS, scene.entity_id, {
            area_id: entityRegistryUpdate.area || null,
            labels: entityRegistryUpdate.labels,
            categories: { scene: entityRegistryUpdate.category || null },
          });
        }
      },
    });
  }

  private _showHelp() {
    showAlertDialog(this, {
      title: this._modeLocalize("ui.panel.config.scene.picker.header"),
      text: html`
        ${this._modeLocalize("ui.panel.config.scene.picker.introduction")}
        <p>
          <a
            href=${documentationUrl(this.hass, "/docs/scene/editor/")}
            target="_blank"
            rel="noreferrer"
          >
            ${this._modeLocalize("ui.panel.config.scene.picker.learn_more")}
          </a>
        </p>
      `,
    });
  }

  private _bulkCreateCategory = () => {
    showCategoryRegistryDetailDialog(this, {
      scope: "scene",
      createEntry: async (values) => {
        const category = await createCategoryRegistryEntry(
          this.hass.callWS,
          "scene",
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

  private _renderCategoryItems = () =>
    html`${this._categories?.map(
        (category) =>
          html`<ha-dropdown-item .value=${`category_${category.category_id}`}>
            ${
              category.icon
                ? html`<ha-icon slot="icon" .icon=${category.icon}></ha-icon>`
                : html`<ha-svg-icon slot="icon" .path=${mdiTag}></ha-svg-icon>`
            }
            ${category.name}
          </ha-dropdown-item>`
      )}
      <ha-dropdown-item value="category_none">
        ${this._modeLocalize(
          "ui.panel.config.automation.picker.bulk_actions.no_category"
        )}
      </ha-dropdown-item>
      <wa-divider></wa-divider>
      <ha-dropdown-item value="category_create">
        ${this._modeLocalize("ui.panel.config.category.editor.add")}
      </ha-dropdown-item>`;

  private _renderLabelItems = (action: "add" | "remove") => {
    const has = (entityId: string, labelId: string) =>
      Boolean(this.hass.entities[entityId]?.labels.includes(labelId));
    // Adding lists the labels not yet on every selected scene; removing lists
    // the labels at least one selected scene carries
    const labels = (this._labels ?? []).filter((label) =>
      action === "add"
        ? !this._selected.every((id) => has(id, label.label_id))
        : this._selected.some((id) => has(id, label.label_id))
    );
    return html`${labels.map(
      (label) =>
        html`<ha-dropdown-item .value=${`label_${label.label_id}`}>
          <ha-label .color=${label.color} .description=${label.description}>
            ${
              label.icon
                ? html`<ha-icon slot="icon" .icon=${label.icon}></ha-icon>`
                : nothing
            }
            ${label.name}
          </ha-label>
        </ha-dropdown-item>`
    )}
    ${
      action === "add"
        ? html`<wa-divider></wa-divider>
            <ha-dropdown-item value="label_create">
              ${this._modeLocalize("ui.panel.config.labels.add_label")}
            </ha-dropdown-item>`
        : nothing
    }`;
  };

  private _renderAreaItems = () =>
    html`${Object.values(this.hass.areas).map(
        (area) =>
          html`<ha-dropdown-item .value=${`area_${area.area_id}`}>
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
      <ha-dropdown-item value="area_none">
        ${this._modeLocalize(
          "ui.panel.config.devices.picker.bulk_actions.no_area"
        )}
      </ha-dropdown-item>
      <wa-divider></wa-divider>
      <ha-dropdown-item value="area_create">
        ${this._modeLocalize(
          "ui.panel.config.devices.picker.bulk_actions.add_area"
        )}
      </ha-dropdown-item>`;

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          display: block;
          height: 100%;
        }
        .page {
          box-sizing: border-box;
          width: 100%;
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 var(--ha-space-8) var(--ha-space-20);
        }
        :host([narrow]) .page {
          padding: 0 var(--ha-space-3) var(--ha-space-20);
        }
        .page-heading {
          padding: var(--ha-space-6) var(--ha-space-2) var(--ha-space-2);
        }
        :host([narrow]) .page-heading {
          padding-top: var(--ha-space-3);
        }
        .page-heading h1 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: var(--ha-font-size-4xl);
          font-weight: var(--ha-font-weight-medium);
          line-height: var(--ha-line-height-condensed);
          color: var(--primary-text-color);
        }
        .page-heading p {
          margin: var(--ha-space-1) 0 0;
          font-size: var(--ha-font-size-l);
          line-height: var(--ha-line-height-normal);
          color: var(--secondary-text-color);
        }
        .toolbar,
        .selection-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-3) 0;
        }
        .selection-bar {
          padding-top: 0;
        }
        .selection-bar p {
          margin: 0 var(--ha-space-2);
          color: var(--secondary-text-color);
        }
        .spacer {
          flex: 1;
        }
        .search {
          flex: 0 1 320px;
          min-width: 200px;
          --ha-input-search-height: var(--ha-space-12);
          --ha-input-search-border-radius: var(--ha-border-radius-pill);
        }
        :host([narrow]) .search {
          flex: 1 1 100%;
        }
        ha-assist-chip {
          --ha-assist-chip-container-shape: 10px;
          --ha-assist-chip-trailing-space: 8px;
        }
        ha-icon-button[aria-pressed="true"] {
          color: var(--primary-color);
        }
        .filter-panel {
          margin-bottom: var(--ha-space-3);
          border-radius: var(--ha-border-radius-xl);
          background: var(--card-background-color);
          overflow: hidden;
        }
        .filter-panel[hidden] {
          display: none;
        }
        .grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
          gap: var(--ha-space-4);
          padding-top: var(--ha-space-2);
        }
        .group {
          padding-top: var(--ha-space-4);
        }
        .group-title {
          margin: 0;
          font-size: var(--ha-font-size-l);
          font-weight: var(--ha-font-weight-medium);
          color: var(--primary-text-color);
        }
        .group-count {
          margin-inline-start: var(--ha-space-2);
          font-weight: var(--ha-font-weight-normal);
          color: var(--secondary-text-color);
        }
        .card {
          --card-tint: var(--ha-color-primary-60);
          position: relative;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
          min-width: 0;
          padding: var(--ha-space-5);
          border-radius: var(--ha-border-radius-3xl);
          background: color-mix(
            in srgb,
            var(--card-tint) 24%,
            var(--card-background-color)
          );
          color: var(--primary-text-color);
          transition: box-shadow var(--ha-animation-duration-fast, 150ms);
        }
        .card:hover {
          box-shadow: 0 0 0 2px
            color-mix(in srgb, var(--card-tint) 55%, transparent);
        }
        .card.selected {
          box-shadow: 0 0 0 3px var(--primary-color);
        }
        .card.tint-1 {
          --card-tint: var(--ha-color-red-60);
        }
        .card.tint-2 {
          --card-tint: var(--ha-color-neutral-60);
        }
        .card.tint-3 {
          --card-tint: var(--ha-color-orange-70);
        }
        .card.tint-4 {
          --card-tint: var(--ha-color-green-60);
        }
        .card.tint-5 {
          --card-tint: var(--ha-color-orange-60);
        }
        /* The whole card opens the scene; the controls sit above it */
        .card .open {
          position: absolute;
          inset: 0;
          z-index: 0;
          border: 0;
          border-radius: inherit;
          background: transparent;
          cursor: pointer;
        }
        .card .open:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: 2px;
        }
        .card-top,
        .card-text,
        .turn-on,
        .quick {
          position: relative;
          z-index: 1;
        }
        /* The details open inside the card, which grows to hold them */
        .quick {
          margin-top: calc(-1 * var(--ha-space-2));
        }
        .card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          pointer-events: none;
        }
        .card-top > * {
          pointer-events: auto;
        }
        .icon-tile {
          display: flex;
          align-items: center;
          justify-content: center;
          width: var(--ha-space-14, 56px);
          height: var(--ha-space-14, 56px);
          border-radius: var(--ha-border-radius-xl);
          background: var(--card-background-color);
          --mdc-icon-size: 28px;
          pointer-events: none;
        }
        .card-text {
          min-width: 0;
          pointer-events: none;
        }
        .card-text h2 {
          margin: 0;
          font-family: var(--ha-font-family-heading, inherit);
          font-size: var(--ha-font-size-2xl);
          font-weight: var(--ha-font-weight-medium);
          line-height: var(--ha-line-height-condensed);
          overflow-wrap: anywhere;
        }
        .card-text p {
          margin: var(--ha-space-1) 0 0;
          color: var(--secondary-text-color);
        }
        .turn-on {
          align-self: flex-start;
        }
        .empty,
        .no-match {
          display: flex;
          flex-direction: column;
          align-items: center;
          margin: var(--ha-space-10) auto;
          max-width: 500px;
          text-align: center;
          color: var(--secondary-text-color);
        }
        .empty > ha-svg-icon {
          --mdc-icon-size: 80px;
        }
        .empty h2 {
          margin-block: var(--ha-space-5);
          font-family: var(--ha-font-family-heading);
          font-size: var(--ha-font-size-3xl);
          font-weight: var(--ha-font-weight-normal);
          line-height: var(--ha-line-height-condensed);
          color: var(--primary-text-color);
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
        ha-dropdown-item[selected]::part(base) {
          font-weight: var(--ha-font-weight-medium);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-scene-dashboard": HaSceneDashboard;
  }
}
