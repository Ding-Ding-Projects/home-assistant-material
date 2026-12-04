import {
  mdiAccount,
  mdiArrowLeft,
  mdiArrowRight,
  mdiClipboardTextClockOutline,
  mdiCodeBraces,
  mdiCommentProcessingOutline,
  mdiDevices,
  mdiDotsVertical,
  mdiDotsGrid,
  mdiDownload,
  mdiExportVariant,
  mdiDragHorizontalVariant,
  mdiFileMultiple,
  mdiFormatListBulletedTriangle,
  mdiFormatPaint,
  mdiGestureSwipeHorizontal,
  mdiLock,
  mdiHelpCircleOutline,
  mdiHistory,
  mdiMagnify,
  mdiPencil,
  mdiPlus,
  mdiPlusCircleMultipleOutline,
  mdiRedo,
  mdiRefresh,
  mdiRobot,
  mdiShape,
  mdiSofa,
  mdiToolbox,
  mdiUndo,
  mdiViewDashboard,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { ifDefined } from "lit/directives/if-defined";
import memoizeOne from "memoize-one";
import { isComponentLoaded } from "../../common/config/is_component_loaded";
import { UndoRedoController } from "../../common/controllers/undo-redo-controller";
import type { HASSDomEvent } from "../../common/dom/fire_event";
import { fireEvent } from "../../common/dom/fire_event";
import { ctrlOrCmdLabel } from "../../common/keyboard/ctrl-or-cmd";
import { storage } from "../../common/decorators/storage";
import type { NavigateOptions } from "../../common/navigate";
import { goBack, navigate, replaceCurrentUrl } from "../../common/navigate";
import { listDashboards, neighbourDashboard } from "../../data/dashboard-list";
import { DashboardSwipeController } from "./common/dashboard-swipe";
import type { LocalizeKeys } from "../../common/translations/localize";
import { constructUrlCurrentPath } from "../../common/url/construct-url";
import { sanitizeNavigationPath } from "../../common/url/sanitize-navigation-path";
import {
  addSearchParam,
  extractSearchParamsObject,
  removeSearchParam,
} from "../../common/url/search-params";
import { computeRTL } from "../../common/util/compute_rtl";
import { afterNextRender } from "../../common/util/render-status";
import "../../components/ha-button";
import type { HaDropdownSelectEvent } from "../../components/ha-dropdown";
import "../../components/ha-dropdown";
import "../../components/ha-dropdown-item";
import "../../components/ha-icon";
import "../../components/ha-icon-button";
import "../../components/ha-icon-button-arrow-prev";
import "../../components/ha-menu-button";
import "../../components/ha-svg-icon";
import "../../components/ha-tab-group";
import "../../components/ha-tab-group-tab";
import "../../components/ha-tooltip";
import { createAreaRegistryEntry } from "../../data/area/area_registry";
import type {
  LovelaceConfig,
  LovelaceRawConfig,
} from "../../data/lovelace/config/types";
import { isStrategyDashboard } from "../../data/lovelace/config/types";
import type { LovelaceViewConfig } from "../../data/lovelace/config/view";
import { isStrategyView } from "../../data/lovelace/config/view";
import {
  deleteDashboard,
  fetchDashboards,
  updateDashboard,
} from "../../data/lovelace/dashboard";
import { fetchLovelaceInfo } from "../../data/lovelace/resource";
import { getDefaultPanelUrlPath, getPanelTitle } from "../../data/panel";
import { createPerson } from "../../data/person";
import { showListItemsDialog } from "../../dialogs/dialog-list-items/show-list-items-dialog";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../dialogs/generic/show-dialog-box";
import { showQuickBar } from "../../dialogs/quick-bar/show-dialog-quick-bar";
import { showVoiceCommandDialog } from "../../dialogs/voice-command-dialog/show-ha-voice-command-dialog";
import { haStyle } from "../../resources/styles";
import { handleBackClick } from "../../layouts/back-navigation";
import { ChildPanelReady } from "../../layouts/panel-ready";
import { KeyboardShortcutMixin } from "../../mixins/keyboard-shortcut-mixin";
import type { HomeAssistant, PanelInfo } from "../../types";
import { openHelpUrl } from "../../components/help/open-help-article";
import { documentationUrl } from "../../util/documentation-url";
import { isMobileClient } from "../../util/is_mobile";
import { showToast } from "../../util/toast";
import { dashboardHistoryUrl } from "../../data/dashboard_repos";
import { showAreaRegistryDetailDialog } from "../config/areas/show-dialog-area-registry-detail";
import { showNewAutomationDialog } from "../config/automation/show-dialog-new-automation";
import { showAddIntegrationDialog } from "../config/integrations/show-add-integration-dialog";
import { showDashboardDetailDialog } from "../config/lovelace/dashboards/show-dialog-lovelace-dashboard-detail";
import { showPersonDetailDialog } from "../config/person/show-dialog-person-detail";
import { evaluateConditionsLocally } from "../../common/condition/evaluate-locally";
import { dropInvalidConditions } from "../../common/condition/sanitize";
import { ConditionEvaluatorController } from "../../common/controllers/condition-evaluator-controller";
import { showCardTargetsDialog } from "./editor/card-targets-dialog/show-dialog-card-targets";
import { duplicateView, indexAfterMove, moveView } from "./editor/config-util";
import { showDashboardStrategyEditorDialog } from "./editor/dashboard-strategy-editor/dialogs/show-dialog-dashboard-strategy-editor";
import { showSaveDialog } from "./editor/show-save-config-dialog";
import {
  exportDashboard,
  exportView,
  isGeneratedPage,
} from "./import-export/dashboard-actions";
import { showEditViewDialog } from "./editor/view-editor/show-edit-view-dialog";
import { getLovelaceStrategy } from "./strategies/get-strategy";
import { isLegacyStrategyConfig } from "./strategies/legacy-strategy";
import type { Lovelace } from "./types";
import "./views/hui-view";
import type { HUIView } from "./views/hui-view";
import "./views/hui-view-background";
import "./views/hui-view-container";
import type { PreviewWidth } from "./editor/dashboard-tools-dialog/show-dashboard-tools-dialog";
import { showDashboardToolsDialog } from "./editor/dashboard-tools-dialog/show-dashboard-tools-dialog";
import "../../components/page/ha-page-footer";
import "../../components/page/ha-page-lock-banner";
import "../../components/page/ha-page-tools";
import {
  dashboardOverflowTools,
  dashboardPageToolsMode,
  dashboardToolButtons,
  usesSharedPageTools,
} from "./dashboard-page-tools";
import type {
  DashboardPageToolsMode,
  DashboardToolButton,
} from "./dashboard-page-tools";
import { PageLockController } from "../../common/locks/page-lock-controller";
import { LOVELACE_EDIT_TOAST_ID } from "./types";

interface ActionItem {
  icon: string;
  key: LocalizeKeys;
  overflowAction?: any;
  buttonAction?: any;
  visible: boolean | undefined;
  overflow: boolean;
  overflow_can_promote?: boolean;
  suffix?: string;
  subItems?: SubActionItem[];
}

export interface ExtraActionItem {
  icon: string;
  labelKey: LocalizeKeys;
  action: () => void;
  /** Also shown as its own visible button on a narrow screen. */
  promoteOnNarrow?: boolean;
}

interface SubActionItem {
  icon: string;
  key: LocalizeKeys;
  overflowAction?: any;
  action?: any;
  visible: boolean | undefined;
}

interface UndoStackItem {
  location: string;
  config: LovelaceRawConfig;
}

@customElement("hui-root")
class HUIRoot extends KeyboardShortcutMixin(LitElement) {
  @property({ attribute: false }) public panel?: PanelInfo;

  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public lovelace?: Lovelace;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route?: {
    path: string;
    prefix: string;
  };

  @property({ attribute: false }) public extraActionItems?: ExtraActionItem[];

  @property({ type: Boolean, attribute: "no-edit" }) public noEdit = false;

  @property({ attribute: false }) public backButton = false;

  @property({ attribute: false }) public backPath?: string;

  /**
   * Inside another page, such as the demo embed. Views change through
   * `view-navigate` instead of the page's URL, the page's scroll position and
   * history stay untouched, and only the tabs and titles show in the toolbar.
   */
  @property({ type: Boolean, reflect: true }) public embedded = false;

  @state() private _curView?: number | "hass-unused-entities";

  @state() private _previewWidth: PreviewWidth;

  @state() private _resourceMode: "yaml" | "storage" = "storage";

  private _configChangedByUndo = false;

  private _viewCache: Record<string, HUIView> = {};

  private _viewScrollPositions: Record<string, number> = {};

  private _restoreScroll = false;

  private _pageLock = new PageLockController(this);

  /** Whether a swipe on a phone changes the dashboard; on unless switched off. */
  @storage({
    key: "dashboardSwipe",
    state: true,
    subscribe: true,
  })
  private _swipeEnabled?: boolean;

  protected _swipe = new DashboardSwipeController(
    this,
    (direction) => this._switchDashboard(direction),
    () => this._swipeActive()
  );

  private _swipeActive(): boolean {
    return (
      this.narrow &&
      !this._editMode &&
      !this.embedded &&
      this._swipeEnabled !== false &&
      !this._pageLock.locked &&
      Boolean(this._neighbour("next") || this._neighbour("previous"))
    );
  }

  /** The dashboard next to this one in the list of dashboards, if any. */
  private _neighbour(direction: "previous" | "next"): string | undefined {
    const current = this.route?.prefix.replace(/^\//, "");
    if (!this.hass || !current) {
      return undefined;
    }
    return neighbourDashboard(
      listDashboards(this.hass, getDefaultPanelUrlPath(this.hass), current),
      current,
      direction
    );
  }

  private _switchDashboard(direction: "previous" | "next"): void {
    const target = this._neighbour(direction);
    if (target) {
      navigate(`/${target}`);
    }
  }

  private _setSwipe(enabled: boolean) {
    this._swipeEnabled = enabled;
  }

  private _childPanelReady?: ChildPanelReady;

  private _undoRedoController = new UndoRedoController<UndoStackItem>(this, {
    apply: (config) => this._applyUndoRedo(config),
    currentConfig: () => ({
      location: this.route!.path.split("/")[1],
      config: this.lovelace!.rawConfig,
    }),
  });

  private _conversation = memoizeOne((_components) =>
    isComponentLoaded(this.hass.config, "conversation")
  );

  private _renderPageTools(locked: boolean): TemplateResult | typeof nothing {
    const mode = dashboardPageToolsMode(this._editMode, locked);
    // On a phone the tools live in the overflow menu ("Page tools") so the top
    // shows only search and the menu. A locked page keeps its own button, the
    // way to unlock it.
    if (this.narrow && mode === "view") {
      return nothing;
    }
    if (usesSharedPageTools(mode)) {
      return html`<ha-page-tools
        .compact=${this.narrow}
        .pill=${!this.narrow && !this._editMode}
        .pageTitle=${
          this.panel ? getPanelTitle(this.hass, this.panel) : undefined
        }
      ></ha-page-tools>`;
    }
    return html`<div class="page-tools">
      ${dashboardToolButtons(mode, this.narrow).map(
        (button) => html`
          <ha-icon-button
            .label=${this.hass.localize(button.label)}
            .path=${this._pageToolIcon(button)}
            @click=${this._pageToolClicked(button, mode)}
          ></ha-icon-button>
        `
      )}
    </div>`;
  }

  private _pageToolIcon(button: DashboardToolButton): string {
    switch (button.tool) {
      case "appearance":
        return mdiFormatPaint;
      case "history":
        return mdiHistory;
      case "export":
        return mdiExportVariant;
      case "lock":
        return mdiLock;
      case "help":
        return mdiHelpCircleOutline;
      default:
        return mdiDotsGrid;
    }
  }

  private _pageToolClicked(
    button: DashboardToolButton,
    mode: DashboardPageToolsMode
  ) {
    return () => {
      if (!button.panelTool) {
        fireEvent(this, "hass-pick-appearance");
        return;
      }
      fireEvent(this, "hass-page-tool", {
        tool: button.panelTool,
        root: this,
        title: (this.panel && getPanelTitle(this.hass, this.panel)) || "",
        // The panel lists the tools of this mode only, as the wide header does.
        available: dashboardOverflowTools(mode),
      });
    };
  }

  private _renderActionItems(): TemplateResult {
    const result: TemplateResult[] = [];

    if (this._editMode) {
      result.push(
        html`<ha-icon-button
            slot="toolbar-icon"
            .path=${mdiUndo}
            .label=${this.hass.localize("ui.common.undo")}
            hide-title
            @click=${this._undo}
            .disabled=${!this._undoRedoController.canUndo}
            id="button-undo"
          >
          </ha-icon-button>
          <ha-tooltip placement="bottom" for="button-undo">
            ${this.hass.localize("ui.common.undo")}
          </ha-tooltip>
          <ha-icon-button
            slot="toolbar-icon"
            .path=${mdiRedo}
            .label=${this.hass.localize("ui.common.redo")}
            hide-title
            @click=${this._redo}
            .disabled=${!this._undoRedoController.canRedo}
            id="button-redo"
          >
          </ha-icon-button>
          <ha-tooltip placement="bottom" for="button-redo">
            ${this.hass.localize("ui.common.redo")}
          </ha-tooltip>
          <ha-button
            appearance="filled"
            size="s"
            class="exit-edit-mode"
            @click=${this._editModeDisable}
          >
            ${this.hass!.localize("ui.panel.lovelace.menu.exit_edit_mode")}
          </ha-button>`
      );
    }

    const isLovelaceDashboard = this.panel?.component_name === "lovelace";

    const canExport =
      !!this.hass.user?.is_admin &&
      !this.hass.kioskMode &&
      !this.embedded &&
      !__DEMO__ &&
      !!this.lovelace;

    const canShowHistory =
      canExport &&
      isLovelaceDashboard &&
      this.lovelace!.mode === "storage" &&
      isComponentLoaded(this.hass.config, "dashboard_repos");

    const items: ActionItem[] = [
      {
        icon: mdiHistory,
        key: "ui.panel.lovelace.history.dashboard",
        overflowAction: this._handleDashboardHistory,
        visible: canShowHistory,
        overflow: true,
      },
      {
        icon: mdiHistory,
        key: "ui.panel.lovelace.history.view",
        overflowAction: this._handleViewHistory,
        visible: canShowHistory && this._editMode,
        overflow: true,
      },
      {
        icon: mdiArrowLeft,
        key: "ui.panel.lovelace.menu.previous_dashboard",
        overflowAction: () => this._switchDashboard("previous"),
        visible:
          this.narrow &&
          !this._editMode &&
          !this.embedded &&
          Boolean(this._neighbour("previous")),
        overflow: true,
      },
      {
        icon: mdiArrowRight,
        key: "ui.panel.lovelace.menu.next_dashboard",
        overflowAction: () => this._switchDashboard("next"),
        visible:
          this.narrow &&
          !this._editMode &&
          !this.embedded &&
          Boolean(this._neighbour("next")),
        overflow: true,
      },
      {
        icon: mdiGestureSwipeHorizontal,
        key: "ui.panel.lovelace.menu.swipe_off",
        overflowAction: () => this._setSwipe(false),
        visible:
          this.narrow &&
          !this._editMode &&
          !this.embedded &&
          this._swipeEnabled !== false &&
          Boolean(this._neighbour("next") || this._neighbour("previous")),
        overflow: true,
      },
      {
        icon: mdiGestureSwipeHorizontal,
        key: "ui.panel.lovelace.menu.swipe_on",
        overflowAction: () => this._setSwipe(true),
        visible:
          this.narrow &&
          !this._editMode &&
          !this.embedded &&
          this._swipeEnabled === false &&
          Boolean(this._neighbour("next") || this._neighbour("previous")),
        overflow: true,
      },
      {
        icon: mdiPlusCircleMultipleOutline,
        key: "ui.panel.lovelace.editor.menu.duplicate_view",
        overflowAction: this._handleDuplicateView,
        visible:
          this._editMode &&
          typeof this._curView === "number" &&
          !isStrategyView(this.config.views[this._curView]),
        overflow: true,
      },
      {
        icon: mdiClipboardTextClockOutline,
        key: "ui.panel.lovelace.editor.menu.paste_cards",
        overflowAction: this._handlePasteCards,
        visible:
          this._editMode &&
          typeof this._curView === "number" &&
          !isStrategyView(this.config.views[this._curView]),
        overflow: true,
      },
      {
        icon: mdiToolbox,
        key: "ui.panel.lovelace.editor.menu.dashboard_tools",
        overflowAction: this._handleDashboardTools,
        buttonAction: this._handleDashboardTools,
        visible: this._editMode,
        overflow: this.narrow,
      },
      {
        icon: mdiFormatListBulletedTriangle,
        key: "ui.panel.lovelace.unused_entities.title",
        overflowAction: this._handleUnusedEntities,
        visible: this._editMode && !__DEMO__,
        overflow: true,
      },
      {
        icon: mdiCodeBraces,
        key: "ui.panel.lovelace.editor.menu.raw_editor",
        overflowAction: this._handleRawEditor,
        visible: this._editMode,
        overflow: true,
      },
      {
        icon: mdiViewDashboard,
        key: "ui.panel.lovelace.editor.menu.manage_dashboards",
        overflowAction: this._handleManageDashboards,
        visible: this._editMode && !__DEMO__,
        overflow: true,
      },
      {
        icon: mdiFileMultiple,
        key: "ui.panel.lovelace.editor.menu.manage_resources",
        overflowAction: this._handleManageResources,
        visible: this._editMode,
        overflow: true,
      },
      {
        icon: mdiHelpCircleOutline,
        key: "ui.panel.lovelace.menu.help",
        overflowAction: this._handleHelp,
        visible: this._editMode,
        overflow: true,
      },
      {
        icon: mdiPlus,
        key: "ui.panel.lovelace.menu.add",
        visible:
          !this._editMode && this.hass.user?.is_admin && !this.hass.kioskMode,
        // The wide tool pill keeps to the board's set; Add lives in the menu.
        overflow: true,
        subItems: [
          {
            icon: mdiDevices,
            key: "ui.panel.lovelace.menu.add_device_or_integration",
            visible: true,
            action: this._addDevice,
            overflowAction: this._addDevice,
          },
          {
            icon: mdiRobot,
            key: "ui.panel.lovelace.menu.create_automation",
            visible: true,
            action: this._createAutomation,
          },
          {
            icon: mdiSofa,
            key: "ui.panel.lovelace.menu.create_area",
            visible: true,
            action: this._createArea,
            overflowAction: this._createArea,
          },
          {
            icon: mdiAccount,
            key: "ui.panel.lovelace.menu.add_person",
            visible: true,
            action: this._addPerson,
            overflowAction: this._addPerson,
          },
        ],
      },
      {
        icon: mdiMagnify,
        key: "ui.panel.lovelace.menu.search_home_assistant",
        buttonAction: this._showQuickBar,
        overflowAction: this._showQuickBar,
        suffix:
          this.hass.enableShortcuts && !isMobileClient
            ? `(${ctrlOrCmdLabel(this.hass.localize)} + K)`
            : undefined,
        visible: !this._editMode && !this.hass.kioskMode,
        overflow: true,
      },
      {
        // On a phone the page tools grid moves here from the top bar.
        icon: mdiDotsGrid,
        key: "ui.page_tools.label",
        overflowAction: this._openPageTools,
        visible:
          this.narrow &&
          !this._editMode &&
          !this.embedded &&
          !this._pageLock.locked,
        overflow: true,
      },
      {
        icon: mdiCommentProcessingOutline,
        key: "ui.panel.lovelace.menu.assist_tooltip",
        buttonAction: this._showVoiceCommandDialog,
        overflowAction: this._showVoiceCommandDialog,
        suffix:
          this.hass.enableShortcuts && !isMobileClient ? "(A)" : undefined,
        visible:
          !this._editMode && this._conversation(this.hass.config.components),
        overflow: true,
      },
      {
        icon: mdiDownload,
        key: "ui.panel.lovelace.import_export.export_dashboard",
        overflowAction: this._handleExportDashboard,
        visible: canExport,
        overflow: true,
      },
      {
        icon: mdiDownload,
        key: "ui.panel.lovelace.import_export.export_view",
        overflowAction: this._handleExportView,
        visible: canExport && typeof this._curView === "number",
        overflow: true,
      },
      {
        icon: mdiRefresh,
        key: "ui.common.refresh",
        overflowAction: this._handleRefresh,
        visible: !this._editMode && this._yamlMode,
        overflow: true,
      },
      {
        icon: mdiShape,
        key: "ui.panel.lovelace.unused_entities.title",
        overflowAction: this._handleUnusedEntities,
        visible: !this._editMode && this._yamlMode,
        overflow: true,
      },
      {
        icon: mdiRefresh,
        key: "ui.panel.lovelace.menu.reload_resources",
        overflowAction: this._handleReloadResources,
        visible:
          !this._editMode &&
          this._resourceMode === "yaml" &&
          isLovelaceDashboard,
        overflow: true,
      },
      {
        icon: mdiPencil,
        key: "ui.panel.lovelace.menu.configure_ui",
        overflowAction: this._enableEditMode,
        buttonAction: this._enableEditMode,
        visible:
          !this._editMode &&
          this.hass!.user?.is_admin &&
          !this.hass!.config.recovery_mode &&
          !this.hass.kioskMode &&
          !this.noEdit,
        // On a wide window Edit is the pill's primary action and comes first.
        overflow: this.narrow,
        overflow_can_promote: true,
      },
    ];

    // Add extra action items from parent components
    if (this.extraActionItems) {
      this.extraActionItems.forEach((extraItem) => {
        items.push({
          icon: extraItem.icon,
          key: extraItem.labelKey,
          buttonAction: extraItem.action,
          overflowAction: extraItem.action,
          visible: true,
          overflow: this.narrow,
        });
      });
    }

    const overflowItems = items.filter((i) => i.visible && i.overflow);
    const overflowCanPromote =
      overflowItems.length === 1 && overflowItems[0].overflow_can_promote;
    const buttonItems = items.filter(
      (i) => i.visible && (!i.overflow || overflowCanPromote)
    );

    buttonItems.forEach((item, index) => {
      const label = [this.hass!.localize(item.key), item.suffix].join(" ");
      const button = item.subItems
        ? html`
            <ha-dropdown
              slot="actionItems"
              @wa-select=${this._handleSubItemSelect}
              placement="bottom-end"
            >
              <ha-icon-button
                .id="button-${index}"
                .path=${item.icon}
                slot="trigger"
                .label=${label}
                hide-title
              ></ha-icon-button>
              ${item.subItems
                .filter((subItem) => subItem.visible)
                .map(
                  (subItem) => html`
                    <ha-dropdown-item .value=${subItem.key} .data=${subItem}>
                      <ha-svg-icon slot="icon" .path=${subItem.icon}>
                      </ha-svg-icon>
                      ${this.hass!.localize(subItem.key)}
                    </ha-dropdown-item>
                  `
                )}
            </ha-dropdown>
            <ha-tooltip placement="bottom" .for="button-${index}">
              ${label}
            </ha-tooltip>
          `
        : html`
            <ha-icon-button
              slot="actionItems"
              .id="button-${index}"
              .path=${item.icon}
              .label=${label}
              hide-title
              @click=${item.buttonAction}
            ></ha-icon-button>
            <ha-tooltip placement="bottom" .for="button-${index}">
              ${label}
            </ha-tooltip>
          `;
      result.push(button);
    });

    // On a phone the top shows search and the menu only; Edit and the other
    // dashboard buttons live in the menu. Search gets its own icon.
    if (this.narrow && !this._editMode && !this.embedded) {
      const searchItem = items.find(
        (i) =>
          i.visible && i.key === "ui.panel.lovelace.menu.search_home_assistant"
      );
      if (searchItem?.buttonAction) {
        result.push(
          html`<ha-icon-button
            slot="actionItems"
            class="narrow-search"
            .path=${searchItem.icon}
            .label=${this.hass!.localize(searchItem.key)}
            hide-title
            @click=${searchItem.buttonAction}
          ></ha-icon-button>`
        );
      }
    }

    // On a narrow screen only the menu shows, so an extra action that asks to
    // be promoted gets its own button. Edit itself stays in the menu.
    if (this.narrow && !overflowCanPromote) {
      const promoted = this.extraActionItems?.find((i) => i.promoteOnNarrow);
      const narrowAction = promoted?.action;
      const narrowIcon = promoted?.icon;
      const narrowLabel = promoted
        ? this.hass!.localize(promoted.labelKey)
        : undefined;
      if (narrowAction && narrowIcon && narrowLabel) {
        result.push(
          html`<ha-icon-button
            slot="actionItems"
            class="narrow-edit"
            .path=${narrowIcon}
            .label=${narrowLabel}
            hide-title
            @click=${narrowAction}
          ></ha-icon-button>`
        );
      }
    }

    if (overflowItems.length && !overflowCanPromote) {
      result.push(html`
        <ha-dropdown
          slot="actionItems"
          @wa-select=${this._handleOverflowItemSelect}
        >
          <ha-icon-button
            slot="trigger"
            id="dashboardmenu"
            .path=${mdiDotsVertical}
            .label=${this.hass!.localize("ui.panel.lovelace.editor.menu.open")}
            hide-title
          ></ha-icon-button>
          ${overflowItems.map((i) => {
            const title = [this.hass!.localize(i.key), i.suffix].join(" ");
            return html`<ha-dropdown-item .value=${i.key} .data=${i}>
              <ha-svg-icon slot="icon" .path=${i.icon}></ha-svg-icon>
              ${title}
            </ha-dropdown-item>`;
          })}
        </ha-dropdown>
      `);
    }
    return html`${result}`;
  }

  protected render(): TemplateResult {
    const views = this.lovelace?.config.views ?? [];

    const curViewConfig =
      typeof this._curView === "number" ? views[this._curView] : undefined;

    const dashboardTitle = this.panel
      ? getPanelTitle(this.hass, this.panel)
      : undefined;

    const background = curViewConfig?.background || this.config.background;

    const _isTabHiddenForUser = (view: LovelaceViewConfig) =>
      (view.visible !== undefined &&
        ((Array.isArray(view.visible) &&
          !view.visible.some((e) => e.user === this.hass!.user?.id)) ||
          view.visible === false)) ||
      !this._conditionsMet(view);

    // The move buttons point and are labelled in the on-screen direction.
    const rtl = computeRTL(
      this.hass.language,
      this.hass.translationMetadata.translations
    );

    const tabs = html`<ha-tab-group
      .active=${typeof this._curView === "number" ? String(this._curView) : ""}
      .sortable=${this._editMode}
      handle-selector=".handle"
      @wa-tab-show=${this._handleViewSelected}
      @item-moved=${this._viewMoved}
    >
      ${views.map((view, index) => {
        const icon_and_title =
          view.show_icon_and_title && view.icon && view.title;
        const icon_only = view.icon && !icon_and_title;
        const title_only = !icon_only && !icon_and_title;
        const current = this._curView === index;
        const hidden =
          !this._editMode &&
          !current &&
          (view.subview || _isTabHiddenForUser(view));
        const tabContent = html`
          ${
            icon_only || icon_and_title
              ? html`<ha-icon
                  class=${classMap({
                    "child-view-icon": Boolean(view.subview),
                  })}
                  title=${ifDefined(view.title)}
                  .icon=${view.icon}
                ></ha-icon>`
              : nothing
          }
          ${icon_and_title ? view.title : nothing}
          ${
            title_only
              ? view.title ||
                this.hass.localize("ui.panel.lovelace.views.unnamed_view")
              : nothing
          }
        `;
        return html`
          <ha-tab-group-tab
            slot="nav"
            panel=${index}
            .active=${current}
            .disabled=${hidden}
            aria-label=${ifDefined(view.title)}
            aria-keyshortcuts=${ifDefined(
              this._editMode ? "Alt+ArrowUp Alt+ArrowDown" : undefined
            )}
            data-path=${view.path || index}
            @auxclick=${this._handleViewTabNewTabClick}
            @click=${this._handleViewTabNewTabClick}
            class=${classMap({
              "icon-only": Boolean(icon_only),
              "icon-and-title": Boolean(icon_and_title),
              "hide-tab": Boolean(hidden),
            })}
          >
            ${
              this._editMode
                ? html`
                    <ha-svg-icon
                      class="edit-icon view handle"
                      .path=${mdiDragHorizontalVariant}
                    ></ha-svg-icon>
                    <ha-icon-button
                      .label=${this.hass!.localize(
                        `ui.panel.lovelace.editor.edit_view.${rtl ? "move_right" : "move_left"}`
                      )}
                      .path=${rtl ? mdiArrowRight : mdiArrowLeft}
                      class="edit-icon view move move-prev"
                      @click=${this._moveViewPrev}
                      .disabled=${index === 0}
                    ></ha-icon-button>
                    ${tabContent}
                    <ha-icon-button
                      .label=${this.hass!.localize(
                        "ui.panel.lovelace.editor.edit_view.edit"
                      )}
                      class="edit-icon view"
                      .path=${mdiPencil}
                      @click=${this._editView}
                    ></ha-icon-button>
                    <ha-icon-button
                      .label=${this.hass!.localize(
                        `ui.panel.lovelace.editor.edit_view.${rtl ? "move_left" : "move_right"}`
                      )}
                      .path=${rtl ? mdiArrowLeft : mdiArrowRight}
                      class="edit-icon view move move-next"
                      @click=${this._moveViewNext}
                      .disabled=${index === views.length - 1}
                    ></ha-icon-button>
                  `
                : tabContent
            }
          </ha-tab-group-tab>
        `;
      })}
    </ha-tab-group>`;

    const isSubview = curViewConfig?.subview;
    const hasTabViews = views.filter((view) => !view.subview).length > 1;
    const locked = !this._editMode && this._pageLock.locked;
    const showFooter = !this.narrow && !this.embedded && !this._editMode;

    const editingTitle = dashboardTitle
      ? curViewConfig?.title
        ? this.hass!.localize("ui.panel.lovelace.editor.editing_view", {
            dashboard: dashboardTitle,
            view: curViewConfig.title,
          })
        : this.hass!.localize("ui.panel.lovelace.editor.editing", {
            dashboard: dashboardTitle,
          })
      : this.hass!.localize("ui.panel.lovelace.editor.header");

    // Wide windows: breadcrumb, a large title and the views as a segmented
    // control under it, with the tools at the end of the title row.
    const wideHeader = !this.narrow && !this.embedded;
    const wideHeaderTemplate = wideHeader
      ? this._renderWideHeader({
          dashboardTitle,
          viewTitle: curViewConfig?.title,
          isSubview: Boolean(isSubview),
          showViews: this._editMode || (hasTabViews && !isSubview),
          tabs,
          locked,
        })
      : nothing;

    return html`
      <div
        class=${classMap({
          "edit-mode": this._editMode,
          narrow: this.narrow,
          embedded: this.embedded,
          "wide-head": wideHeader,
        })}
      >
        ${
          wideHeader
            ? wideHeaderTemplate
            : html`<div class="header">
                <slot name="toolbar">
                  <div class="toolbar">
                    ${
                      this._editMode
                        ? html`
                            <div class="main-title">
                              <span class="title-text" title=${editingTitle}
                                >${editingTitle}</span
                              >
                              <ha-icon-button
                                slot="actionItems"
                                .label=${this.hass!.localize(
                                  "ui.panel.lovelace.editor.edit_lovelace.edit_title"
                                )}
                                .path=${mdiPencil}
                                class="edit-icon"
                                @click=${this._editDashboard}
                              ></ha-icon-button>
                            </div>
                            ${this._renderPageTools(locked)}
                            <div class="action-items">
                              ${this._renderActionItems()}
                            </div>
                          `
                        : html`
                            ${
                              this.embedded && !isSubview
                                ? nothing
                                : isSubview || this.backButton
                                  ? html`
                                      <ha-icon-button-arrow-prev
                                        slot="navigationIcon"
                                        .href=${
                                          this.embedded
                                            ? undefined
                                            : this._backPath
                                        }
                                        @click=${this._handleBackClick}
                                      ></ha-icon-button-arrow-prev>
                                    `
                                  : html`
                                      <ha-menu-button
                                        slot="navigationIcon"
                                      ></ha-menu-button>
                                    `
                            }
                            ${
                              isSubview
                                ? html`
                                    <div class="main-title">
                                      ${curViewConfig.title}
                                    </div>
                                  `
                                : hasTabViews
                                  ? tabs
                                  : html`
                                      <div class="main-title">
                                        ${views[0]?.title ?? dashboardTitle}
                                      </div>
                                    `
                            }
                            ${
                              this.embedded
                                ? nothing
                                : html`<div
                                    class=${classMap({
                                      "tool-pill": true,
                                      wide: !this.narrow,
                                    })}
                                  >
                                    ${this._renderPageTools(locked)}
                                    <div class="action-items" ?inert=${locked}>
                                      ${this._renderActionItems()}
                                    </div>
                                  </div>`
                            }
                          `
                    }
                  </div>
                  ${
                    locked
                      ? html`<ha-page-lock-banner></ha-page-lock-banner>`
                      : nothing
                  }
                  ${
                    this._editMode
                      ? html`
                          <div class="tab-bar">
                            ${tabs}
                            <ha-icon-button
                              slot="nav"
                              id="add-view"
                              @click=${this._addView}
                              .label=${this.hass!.localize(
                                "ui.panel.lovelace.editor.edit_view.add"
                              )}
                              .path=${mdiPlus}
                            ></ha-icon-button>
                          </div>
                        `
                      : nothing
                  }
                </slot>
              </div>`
        }
        <hui-view-container
          class=${classMap({
            "has-tab-bar": this._editMode && !wideHeader,
            "under-wide-head": wideHeader,
            "has-footer": showFooter,
            "page-locked": locked,
            previewing: this._editMode && !!this._previewWidth,
          })}
          data-preview=${ifDefined(
            this._editMode ? this._previewWidth : undefined
          )}
          .hass=${this.hass}
          .theme=${curViewConfig?.theme}
          id="view"
          ?inert=${locked}
        >
          <hui-view-background .hass=${this.hass} .background=${background}>
          </hui-view-background>
        </hui-view-container>
        ${
          showFooter
            ? html`<ha-page-footer .locked=${locked}></ha-page-footer>`
            : nothing
        }
      </div>
    `;
  }

  private _renderWideHeader(options: {
    dashboardTitle?: string;
    viewTitle?: string;
    isSubview: boolean;
    showViews: boolean;
    tabs: TemplateResult;
    locked: boolean;
  }): TemplateResult {
    const { dashboardTitle, viewTitle, isSubview, showViews, tabs, locked } =
      options;
    const localize = this.hass.localize;
    const title =
      viewTitle ||
      dashboardTitle ||
      (this._editMode ? localize("ui.panel.lovelace.editor.header") : "");
    let breadcrumb: string;
    if (this._editMode) {
      breadcrumb = dashboardTitle
        ? localize("ui.panel.lovelace.editor.editing", {
            dashboard: dashboardTitle,
          })
        : "";
    } else {
      const root = localize("ui.panel.config.lovelace.caption");
      breadcrumb =
        dashboardTitle && dashboardTitle !== title
          ? [root, dashboardTitle].filter(Boolean).join(" › ")
          : root;
    }

    return html`<div
      class=${classMap({
        "wide-header": true,
        "edit-header": this._editMode,
      })}
    >
      <div class="head-row">
        ${
          isSubview || this.backButton
            ? html`<ha-icon-button-arrow-prev
                .href=${this._backPath}
                @click=${this._handleBackClick}
              ></ha-icon-button-arrow-prev>`
            : html`<ha-menu-button></ha-menu-button>`
        }
        <div class="title-block">
          ${breadcrumb ? html`<span class="breadcrumb">${breadcrumb}</span>` : nothing}
          <div class="title-line">
            <h1 class="page-title">${title}</h1>
            ${
              this._editMode
                ? html`<ha-icon-button
                    .label=${localize(
                      "ui.panel.lovelace.editor.edit_lovelace.edit_title"
                    )}
                    .path=${mdiPencil}
                    class="edit-icon"
                    @click=${this._editDashboard}
                  ></ha-icon-button>`
                : nothing
            }
          </div>
        </div>
        ${
          this._editMode
            ? html`<div class="edit-tools">
                ${this._renderPageTools(locked)}
                <div class="action-items">${this._renderActionItems()}</div>
              </div>`
            : html`<div class="tool-pill wide">
                ${this._renderPageTools(locked)}
                <div class="action-items" ?inert=${locked}>
                  ${this._renderActionItems()}
                </div>
              </div>`
        }
      </div>
      ${locked ? html`<ha-page-lock-banner></ha-page-lock-banner>` : nothing}
      ${
        showViews
          ? html`<div class="view-bar">
              <div class="segmented">
                ${tabs}
                ${
                  this._editMode
                    ? html`<ha-icon-button
                        id="add-view"
                        @click=${this._addView}
                        .label=${localize(
                          "ui.panel.lovelace.editor.edit_view.add"
                        )}
                        .path=${mdiPlus}
                      ></ha-icon-button>`
                    : nothing
                }
              </div>
            </div>`
          : nothing
      }
    </div>`;
  }

  private _handleWindowScroll = () => {
    this.toggleAttribute("scrolled", window.scrollY !== 0);
  };

  private _locationChanged = () => {
    this._handleUrlChanged();
  };

  private _handlePopState = () => {
    this._restoreScroll = true;
    // Edit mode is not part of history. An entry left while editing keeps
    // ?edit=1, so going back to it after leaving edit mode must not enter it
    // again: sync the URL to the current mode instead.
    if (!this.lovelace?.editMode && extractSearchParamsObject().edit === "1") {
      this._clearParam("edit");
      return;
    }
    this._handleUrlChanged();
  };

  /** The view's own conditions hold (or it has none). */
  private _conditionsMet = (view: LovelaceViewConfig) => {
    const conditions =
      view.visibility && dropInvalidConditions(view.visibility);
    if (!conditions?.length || !this.hass) {
      return true;
    }
    const result = this._viewEvaluators.get(JSON.stringify(conditions))?.result;
    if (result && result !== "unknown") {
      return result === "visible";
    }
    // Until core answers, only what can be judged here counts as shown.
    return evaluateConditionsLocally(conditions, this.hass, {}) === true;
  };

  /** One evaluator per distinct set of view conditions, keyed by content. */
  private _viewEvaluators = new Map<string, ConditionEvaluatorController>();

  private _observeViewConditions(): void {
    const wanted = new Set<string>();
    for (const view of this.lovelace?.config.views ?? []) {
      const conditions =
        view.visibility && dropInvalidConditions(view.visibility);
      if (!conditions?.length) {
        continue;
      }
      const key = JSON.stringify(conditions);
      wanted.add(key);
      let evaluator = this._viewEvaluators.get(key);
      if (!evaluator) {
        evaluator = new ConditionEvaluatorController(this, {
          onResult: () => this.requestUpdate(),
        });
        this._viewEvaluators.set(key, evaluator);
      }
      evaluator.observe(conditions, this.hass, () => ({}));
    }
    for (const [key, evaluator] of this._viewEvaluators) {
      if (!wanted.has(key)) {
        evaluator.observe(undefined, this.hass);
        this.removeController(evaluator);
        this._viewEvaluators.delete(key);
      }
    }
  }

  private _isVisible = (view: LovelaceViewConfig) =>
    Boolean(
      this._editMode ||
      ((view.visible === undefined ||
        view.visible === true ||
        (Array.isArray(view.visible) &&
          view.visible.some((show) => show.user === this.hass!.user?.id))) &&
        this._conditionsMet(view))
    );

  private _clearParam(param: string) {
    replaceCurrentUrl(constructUrlCurrentPath(removeSearchParam(param)));
  }

  protected firstUpdated(changedProps: PropertyValues<this>) {
    super.firstUpdated(changedProps);

    // The page's URL and scroll position belong to the page around it, and
    // the action items that need the resource mode aren't shown
    if (this.embedded) {
      return;
    }

    fetchLovelaceInfo(this.hass).then((info) => {
      this._resourceMode = info.resource_mode;
    });

    window.addEventListener("scroll", this._handleWindowScroll, {
      passive: true,
    });
    this._handleUrlChanged();
  }

  public connectedCallback(): void {
    super.connectedCallback();

    if (this.embedded) {
      return;
    }

    window.addEventListener("scroll", this._handleWindowScroll, {
      passive: true,
    });
    window.addEventListener("popstate", this._handlePopState);
    window.addEventListener("location-changed", this._locationChanged);
    // Disable history scroll restoration because it is managed manually here
    window.history.scrollRestoration = "manual";
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();

    if (this.embedded) {
      return;
    }

    window.removeEventListener("scroll", this._handleWindowScroll);
    window.removeEventListener("popstate", this._handlePopState);
    window.removeEventListener("location-changed", this._locationChanged);
    this.toggleAttribute("scrolled", window.scrollY !== 0);
    // Re-enable history scroll restoration when leaving the page
    window.history.scrollRestoration = "auto";
  }

  private _handleUrlChanged() {
    // Check for requested edit mode
    const searchParams = extractSearchParamsObject();
    // A page that cannot be edited leaves the edit request alone: it is
    // meant for the dashboard being navigated to, which has not mounted yet.
    // The conversation request is separate and is handled either way.
    if (searchParams.edit === "1" && !this.noEdit) {
      this._clearParam("edit");
      if (this.hass!.user?.is_admin && this.lovelace!.mode === "storage") {
        this.lovelace!.setEditMode(true);
      }
    }
    if (searchParams.conversation === "1") {
      this._clearParam("conversation");
      this._showVoiceCommandDialog();
    }
  }

  protected willUpdate(changedProperties: PropertyValues<this>): void {
    if (changedProperties.has("lovelace")) {
      const oldLovelace = changedProperties.get("lovelace") as
        Lovelace | undefined;

      if (
        oldLovelace &&
        this.lovelace!.rawConfig !== oldLovelace!.rawConfig &&
        !this._configChangedByUndo
      ) {
        const viewPath: string | undefined = this.route!.path.split("/")[1];
        this._undoRedoController.commit({
          location: viewPath,
          config: oldLovelace.rawConfig,
        });
      } else {
        this._configChangedByUndo = false;
      }
    }
  }

  protected updated(changedProperties: PropertyValues<this>): void {
    super.updated(changedProperties);

    if (changedProperties.has("lovelace") || changedProperties.has("hass")) {
      this._observeViewConditions();
    }

    const view = this._viewRoot;
    const huiView = view.lastChild as HUIView;

    if (changedProperties.has("hass") && huiView) {
      huiView.hass = this.hass;
    }

    if (changedProperties.has("narrow") && huiView) {
      huiView.narrow = this.narrow;
    }

    let newSelectView: HUIRoot["_curView"];

    let viewPath: string | undefined = this.route!.path.split("/")[1];
    viewPath = viewPath ? decodeURI(viewPath) : undefined;

    if (changedProperties.has("route")) {
      const views = this.config.views;

      if (!viewPath && views.length) {
        newSelectView = views.findIndex(this._isVisible);
        // Filling in the default view keeps the entry as is: a dialog restored
        // from the URL, like a more-info deep link, can already be open.
        this._navigateToView(views[newSelectView].path || newSelectView, {
          replace: true,
          keepDialogs: true,
        });
      } else if (viewPath === "hass-unused-entities") {
        newSelectView = "hass-unused-entities";
      } else if (viewPath) {
        const selectedView = viewPath;
        const selectedViewInt = Number(selectedView);
        let index = 0;
        for (let i = 0; i < views.length; i++) {
          if (views[i].path === selectedView || i === selectedViewInt) {
            index = i;
            break;
          }
        }
        newSelectView = index;
      }
    }

    if (changedProperties.has("lovelace")) {
      const oldLovelace = changedProperties.get("lovelace") as
        Lovelace | undefined;

      if (oldLovelace && oldLovelace.config !== this.lovelace!.config) {
        this._cleanupViewCache();
      }

      if (!oldLovelace || oldLovelace.editMode !== this.lovelace!.editMode) {
        const views = this.config && this.config.views;

        // Leave unused entities when leaving edit mode
        if (
          this.lovelace!.mode === "storage" &&
          viewPath === "hass-unused-entities"
        ) {
          newSelectView = views.findIndex(this._isVisible);
          this._navigateToView(views[newSelectView].path || newSelectView, {
            replace: true,
          });
        }
      }

      // A view the new configuration no longer has keeps its old one until
      // another view is selected, instead of failing to find its config
      if (huiView && !(huiView.index >= this.config.views.length)) {
        huiView.lovelace = this.lovelace!;
      }
    }

    if (newSelectView !== undefined) {
      // Will allow for ripples to start rendering
      afterNextRender(() => {
        if (changedProperties.has("route") && !this.embedded) {
          const position =
            (this._restoreScroll && this._viewScrollPositions[newSelectView]) ||
            0;
          this._restoreScroll = false;
          requestAnimationFrame(() =>
            scrollTo({ behavior: "auto", top: position })
          );
        }
        this._selectView(newSelectView);
      });
    }
  }

  private get config(): LovelaceConfig {
    return this.lovelace!.config;
  }

  private get _yamlMode(): boolean {
    return this.lovelace!.mode === "yaml";
  }

  private get _editMode() {
    return this.lovelace!.editMode;
  }

  private get _viewRoot(): HTMLDivElement {
    return this.shadowRoot!.getElementById("view") as HTMLDivElement;
  }

  private _handleRefresh = () => {
    fireEvent(this, "config-refresh");
  };

  private _handleReloadResources = () => {
    this.hass.callService("lovelace", "reload_resources");
    showConfirmationDialog(this, {
      title: this.hass!.localize(
        "ui.panel.lovelace.reload_resources.refresh_header"
      ),
      text: this.hass!.localize(
        "ui.panel.lovelace.reload_resources.refresh_body"
      ),
      confirmText: this.hass.localize("ui.common.refresh"),
      dismissText: this.hass.localize("ui.common.not_now"),
      confirm: () => location.reload(),
    });
  };

  private _openPageTools = () => {
    fireEvent(this, "hass-page-tool", {
      tool: "tools",
      root: this,
      title: (this.panel && getPanelTitle(this.hass, this.panel)) || "",
      available: dashboardOverflowTools("view"),
    });
  };

  private _showQuickBar = () => {
    showQuickBar(this, { showHint: this.hass.enableShortcuts });
  };

  private _goBack(): void {
    const configuredBackPath = this._configuredBackPath;
    if (configuredBackPath) {
      navigate(configuredBackPath, { replace: true });
      return;
    }

    const views = this.lovelace?.config.views ?? [];
    // Falling back to the dashboard root only makes sense when its first view
    // is a real one.
    goBack(views[0]?.subview ? undefined : this.route?.prefix);
  }

  private _handleBackClick(ev: MouseEvent): void {
    if (this.embedded) {
      // The view the subview goes back to, without the page's history
      const views = this.lovelace?.config.views ?? [];

      const curViewConfig =
        this._curView === "hass-unused-entities" || this._curView === undefined
          ? undefined
          : views[this._curView];

      fireEvent(this, "view-navigate", {
        path: curViewConfig?.back_path ?? "",
        back: true,
      });

      return;
    }

    handleBackClick(ev, this._backPath, () => this._goBack());
  }

  private get _configuredBackPath(): string | undefined {
    const views = this.lovelace?.config.views ?? [];
    const curViewConfig =
      typeof this._curView === "number" ? views[this._curView] : undefined;

    return sanitizeNavigationPath(curViewConfig?.back_path ?? this.backPath);
  }

  private get _backPath(): string | undefined {
    if (this._configuredBackPath) {
      return this._configuredBackPath;
    }

    const views = this.lovelace?.config.views ?? [];
    const curViewConfig =
      typeof this._curView === "number" ? views[this._curView] : undefined;

    return curViewConfig?.subview ? this.route!.prefix : undefined;
  }

  private _addDevice = async () => {
    await this.hass.loadFragmentTranslation("config");
    showAddIntegrationDialog(this, { navigateToResult: true });
  };

  private _createAutomation = async () => {
    await this.hass.loadFragmentTranslation("config");
    showNewAutomationDialog(this, { mode: "automation" });
  };

  private _createArea = async () => {
    await this.hass.loadFragmentTranslation("config");
    showAreaRegistryDetailDialog(this, {
      createEntry: async (values) => {
        const area = await createAreaRegistryEntry(this.hass, values);
        if (isStrategyDashboard(this.lovelace!.rawConfig)) {
          fireEvent(this, "config-refresh");
        }
        showToast(this, {
          message: this.hass.localize(
            "ui.panel.lovelace.menu.create_area_success"
          ),
          action: {
            action: () => {
              navigate(`/config/areas/area/${area.area_id}`);
            },
            text: this.hass.localize(
              "ui.panel.lovelace.menu.create_area_action"
            ),
          },
        });
      },
    });
  };

  private _addPerson = async () => {
    await this.hass.loadFragmentTranslation("config");
    showPersonDetailDialog(this, {
      users: [],
      createEntry: async (values) => {
        await createPerson(this.hass!, values);
        showToast(this, {
          message: this.hass.localize(
            "ui.panel.lovelace.menu.add_person_success"
          ),
          action: {
            action: () => {
              navigate(`/config/person`);
            },
            text: this.hass.localize(
              "ui.panel.lovelace.menu.add_person_action"
            ),
          },
        });
      },
    });
  };

  private _handleDashboardTools = () => {
    showDashboardToolsDialog(this, {
      lovelace: () => this.lovelace,
      openView: (view) => {
        const config = this.lovelace?.config.views[view];
        this._navigateToView(config?.path || view);
      },
      previewWidth: this._previewWidth,
      setPreviewWidth: (width) => {
        this._previewWidth = width;
      },
    });
  };

  private _handleRawEditor = () => {
    this.lovelace!.enableFullEditMode();
  };

  protected supportedShortcutsInInput(): SupportedShortcuts {
    return this.lovelace?.editMode ? { Y: this._handleRawEditor } : {};
  }

  private _handleManageDashboards = () => {
    navigate("/config/lovelace/dashboards");
  };

  private _handleManageResources = () => {
    navigate("/config/lovelace/resources");
  };

  private _handleUnusedEntities = () => {
    navigate(`${this.route?.prefix}/hass-unused-entities`);
  };

  private _showVoiceCommandDialog = () => {
    showVoiceCommandDialog(this, this.hass, { pipeline_id: "last_used" });
  };

  private _enableEditMode = async () => {
    if (this._yamlMode) {
      showAlertDialog(this, {
        text: this.hass!.localize("ui.panel.lovelace.editor.yaml_unsupported"),
      });
      return;
    }
    if (
      isStrategyDashboard(this.lovelace!.rawConfig) &&
      !isLegacyStrategyConfig(this.lovelace!.rawConfig.strategy)
    ) {
      const strategyClass = await getLovelaceStrategy(
        "dashboard",
        this.lovelace!.rawConfig.strategy.type
      ).catch((_err) => undefined);
      if (strategyClass?.noEditor) {
        showSaveDialog(this, {
          lovelace: this.lovelace!,
          mode: "storage",
          narrow: this.narrow!,
        });
        return;
      }

      const urlPath = this.route?.prefix.slice(1);
      await this.hass.loadFragmentTranslation("config");
      const dashboards = await fetchDashboards(this.hass);
      const dashboard = dashboards.find((d) => d.url_path === urlPath);

      showDashboardStrategyEditorDialog(this, {
        config: this.lovelace!.rawConfig,
        title: this.panel ? getPanelTitle(this.hass, this.panel) : undefined,
        saveConfig: this.lovelace!.saveConfig,
        takeControl: () => {
          showSaveDialog(this, {
            lovelace: this.lovelace!,
            mode: "storage",
            narrow: this.narrow!,
          });
        },
        deleteDashboard: async () => {
          const confirm = await showConfirmationDialog(this, {
            title: this.hass!.localize(
              "ui.panel.config.lovelace.dashboards.confirm_delete_title",
              { dashboard_title: dashboard!.title }
            ),
            text: this.hass!.localize(
              "ui.panel.config.lovelace.dashboards.confirm_delete_text"
            ),
            confirmText: this.hass!.localize("ui.common.delete"),
            destructive: true,
          });
          if (!confirm) {
            return false;
          }
          try {
            await deleteDashboard(this.hass!, dashboard!.id);
            return true;
          } catch (_err: any) {
            return false;
          }
        },
      });
      return;
    }
    this.lovelace!.setEditMode(true);
  };

  private _urlPath(): string {
    return this.route?.prefix.slice(1) ?? "lovelace";
  }

  private _handleExportDashboard = () => {
    const urlPath = this._urlPath();
    void exportDashboard({ hass: this.hass!, element: this }, urlPath, {
      rawConfig: isGeneratedPage(urlPath)
        ? undefined
        : this.lovelace?.rawConfig,
    });
  };

  private _handleExportView = () => {
    const urlPath = this._urlPath();
    if (typeof this._curView !== "number") {
      return;
    }
    void exportView(
      { hass: this.hass!, element: this },
      urlPath,
      isGeneratedPage(urlPath) ? undefined : this.lovelace?.rawConfig,
      this._curView
    );
  };

  /** The dashboard URL path as the history page names it: the default has none. */
  private _historyDashboard(): string | undefined {
    const urlPath = this._urlPath();
    return urlPath === "lovelace" ? undefined : urlPath;
  }

  private _handleDashboardHistory = () => {
    navigate(dashboardHistoryUrl(this._historyDashboard()));
  };

  /**
   * A view is recorded under its path when that is a safe name, so the
   * history of this tab opens directly. A view without one is picked from
   * the tab chips of the dashboard history instead.
   */
  private _handleViewHistory = () => {
    const path =
      typeof this._curView === "number"
        ? this.config.views[this._curView]?.path
        : undefined;
    navigate(
      dashboardHistoryUrl(
        this._historyDashboard(),
        path && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(path) ? path : undefined
      )
    );
  };

  /** Puts a copy of this view next to it and opens the copy. */
  private _handleDuplicateView = async () => {
    if (typeof this._curView !== "number" || !this.lovelace) {
      return;
    }
    const lovelace = this.lovelace;
    try {
      const copy = duplicateView(
        lovelace.config,
        this._curView,
        this.hass.localize("ui.panel.lovelace.editor.menu.view_copy_suffix")
      );
      await lovelace.saveConfig(copy.config);
      const view = copy.config.views[copy.index];
      this._navigateToView(view.path || copy.index);
    } catch (_err: unknown) {
      lovelace.showToast({
        message: this.hass.localize(
          "ui.panel.lovelace.editor.menu.duplicate_view_error"
        ),
      });
    }
  };

  private _handlePasteCards = () => {
    showCardTargetsDialog(this, {
      mode: "paste",
      lovelace: () => this.lovelace,
      viewIndex: typeof this._curView === "number" ? this._curView : 0,
    });
  };

  private _handleHelp = () => {
    openHelpUrl(
      this,
      documentationUrl(this.hass, "/dashboards/"),
      "_blank",
      "noreferrer"
    );
  };

  private _editModeDisable(): void {
    this.lovelace!.setEditMode(false);
    this._undoRedoController.reset();
  }

  private async _editDashboard() {
    const urlPath = this.route?.prefix.slice(1);
    await this.hass.loadFragmentTranslation("config");
    const dashboards = await fetchDashboards(this.hass);
    const dashboard = dashboards.find((d) => d.url_path === urlPath);
    const lovelace = this.lovelace;
    const lovelaceConfig =
      lovelace && !isStrategyDashboard(lovelace.rawConfig)
        ? lovelace.rawConfig
        : undefined;

    showDashboardDetailDialog(this, {
      dashboard,
      urlPath,
      ...(lovelace && lovelaceConfig
        ? { lovelaceConfig, saveConfig: lovelace.saveConfig }
        : {}),
      updateDashboard: async (values) => {
        await updateDashboard(this.hass!, dashboard!.id, values);
      },
      removeDashboard: async () => {
        const confirm = await showConfirmationDialog(this, {
          title: this.hass!.localize(
            "ui.panel.config.lovelace.dashboards.confirm_delete_title",
            { dashboard_title: dashboard!.title }
          ),
          text: this.hass!.localize(
            "ui.panel.config.lovelace.dashboards.confirm_delete_text"
          ),
          confirmText: this.hass!.localize("ui.common.delete"),
          destructive: true,
        });
        if (!confirm) {
          return false;
        }
        try {
          await deleteDashboard(this.hass!, dashboard!.id);
          return true;
        } catch (_err: any) {
          return false;
        }
      },
    });
  }

  private _navigateToView(path: string | number, options?: NavigateOptions) {
    if (this.embedded) {
      fireEvent(this, "view-navigate", { path: String(path) });

      return;
    }

    const url = this._viewUrl(path);

    const currentUrl = `${location.pathname}${location.search}`;
    if (currentUrl !== url) {
      navigate(url, options);
    }
  }

  private _viewUrl(path: string | number): string {
    return this.lovelace!.editMode
      ? `${this.route!.prefix}/${path}?${addSearchParam({ edit: "1" })}`
      : `${this.route!.prefix}/${path}${location.search}`;
  }

  private _handleViewTabNewTabClick(ev: MouseEvent): void {
    if (
      this._editMode ||
      this.embedded ||
      (ev.button !== 1 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey)
    ) {
      return;
    }

    ev.preventDefault();
    ev.stopPropagation();

    const tab = ev.currentTarget as HTMLElement;
    const path = tab.dataset.path;
    if (path) {
      window.open(this._viewUrl(path), "_blank", "noreferrer");
    }
  }

  private _editView() {
    showEditViewDialog(this, {
      lovelace: this.lovelace!,
      viewIndex: this._curView as number,
      saveCallback: (viewIndex: number, viewConfig: LovelaceViewConfig) => {
        const path = viewConfig.path || viewIndex;
        this._navigateToView(path);
      },
    });
  }

  private _viewMoved(ev: HASSDomEvent<HASSDomEvents["item-moved"]>) {
    ev.stopPropagation();
    this._moveView(ev.detail.oldIndex, ev.detail.newIndex);
  }

  private _moveViewPrev(ev: Event) {
    ev.stopPropagation();
    const index = this._curView as number;
    this._moveView(index, index - 1);
  }

  private _moveViewNext(ev: Event) {
    ev.stopPropagation();
    const index = this._curView as number;
    this._moveView(index, index + 1);
  }

  private async _moveView(oldIndex: number, newIndex: number) {
    if (oldIndex === newIndex) {
      return;
    }
    const focused = this.shadowRoot!.activeElement;
    const focusedTab = focused?.closest("ha-tab-group-tab");
    const lovelace = this.lovelace!;
    const curView = this._curView;
    let newCurView = curView;
    if (typeof curView === "number") {
      newCurView = indexAfterMove(curView, oldIndex, newIndex);
      // Views without a path are addressed by their index in the URL
      if (newCurView !== curView && !this.config.views[curView].path) {
        this._navigateToView(newCurView, { replace: true });
      }
    }
    lovelace.saveConfig(moveView(lovelace.config, oldIndex, newIndex));
    this._selectView(newCurView);

    // Tabs are rendered by position, so focus has to follow the moved view.
    if (!focusedTab) {
      return;
    }
    const focusedIndex = indexAfterMove(
      Number(focusedTab.getAttribute("panel")),
      oldIndex,
      newIndex
    );
    await this.updateComplete;
    const tab = this.shadowRoot!.querySelector<HTMLElement>(
      `ha-tab-group-tab[panel="${focusedIndex}"]`
    );
    const moveClass = ["move-prev", "move-next"].find((cls) =>
      focused!.classList.contains(cls)
    );
    const button = moveClass
      ? tab?.querySelector<HTMLElement & { disabled: boolean }>(`.${moveClass}`)
      : undefined;
    (button && !button.disabled ? button : tab)?.focus();
  }

  private _addView() {
    showEditViewDialog(this, {
      lovelace: this.lovelace!,
      saveCallback: (viewIndex: number, viewConfig: LovelaceViewConfig) => {
        const path = viewConfig.path || viewIndex;
        this._navigateToView(path);
      },
    });
  }

  private _handleViewSelected(ev) {
    ev.preventDefault();
    const viewIndex = Number(ev.detail.name);
    if (viewIndex !== this._curView) {
      const path = this.config.views[viewIndex].path || viewIndex;
      this._navigateToView(path);
    }
  }

  private _cleanupViewCache(): void {
    // Keep only the currently displayed view to avoid UI flash.
    // All other cached views are cleared and will be recreated on next visit.
    const currentView =
      this._curView != null ? this._viewCache[this._curView] : undefined;
    this._viewCache = {};
    if (currentView && this._curView != null) {
      this._viewCache[this._curView] = currentView;
    }
  }

  private _selectView(viewIndex: HUIRoot["_curView"]): void {
    if (this._curView === viewIndex) {
      return;
    }

    // Save scroll position of current view
    if (this._curView != null && !this.embedded) {
      this._viewScrollPositions[this._curView] = window.scrollY;
    }

    viewIndex = viewIndex === undefined ? 0 : viewIndex;

    this._curView = viewIndex;

    // Recreate a new element to clear the applied themes.
    const root = this._viewRoot;

    if (root.lastChild) {
      root.removeChild(root.lastChild);
    }

    if (viewIndex === "hass-unused-entities") {
      const unusedEntities = document.createElement("hui-unused-entities");
      // Wait for promise to resolve so that the element has been upgraded.
      import("./editor/unused-entities/hui-unused-entities").then(() => {
        unusedEntities.hass = this.hass!;
        unusedEntities.lovelace = this.lovelace!;
        unusedEntities.narrow = this.narrow;
      });
      root.appendChild(unusedEntities);
      return;
    }

    let view: HUIView;
    const viewConfig = this.config.views[viewIndex];

    if (!viewConfig) {
      this.lovelace!.setEditMode(true);
      return;
    }

    if (this._viewCache[viewIndex]) {
      view = this._viewCache[viewIndex];
    } else {
      if (!this._childPanelReady) {
        this._childPanelReady = new ChildPanelReady(this);
        this.requestUpdate();
      }
      view = document.createElement("hui-view");
      view.index = viewIndex;
      this._viewCache[viewIndex] = view;
    }

    view.lovelace = this.lovelace!;
    view.hass = this.hass;
    view.narrow = this.narrow;

    root.appendChild(view);
  }

  private async _applyUndoRedo(item: UndoStackItem) {
    this._configChangedByUndo = true;
    try {
      await this.lovelace!.saveConfig(item.config);
    } catch (err: any) {
      this._configChangedByUndo = false;
      showToast(this, {
        id: LOVELACE_EDIT_TOAST_ID,
        message: this.hass.localize(
          "ui.panel.lovelace.editor.undo_redo_failed_to_apply_changes",
          {
            error: err.message,
          }
        ),
        duration: 4000,
        dismissable: true,
      });
      return;
    }

    this._navigateToView(item.location);
  }

  private _undo() {
    this._undoRedoController.undo();
  }

  private _redo() {
    this._undoRedoController.redo();
  }

  private _handleSubItemSelect(
    ev: HaDropdownSelectEvent<SubActionItem["key"], SubActionItem>
  ) {
    const subItem = ev.detail.item.data;
    if (subItem?.action) {
      subItem.action();
    } else if (subItem?.overflowAction) {
      subItem.overflowAction();
    }
  }

  private _handleOverflowItemSelect(
    ev: HaDropdownSelectEvent<ActionItem["key"], ActionItem>
  ) {
    const item = ev.detail.item.data;
    if (item?.subItems) {
      const title = [this.hass!.localize(item.key), item.suffix].join(" ");
      showListItemsDialog(this, {
        title: title,
        mode: this.narrow ? "bottom-sheet" : "dialog",
        items: item.subItems!.map((si) => ({
          iconPath: si.icon,
          label: this.hass!.localize(si.key),
          action: si.action,
        })),
      });
    } else if (item?.overflowAction) {
      item.overflowAction();
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        :host {
          user-select: none;
        }
        .header {
          background-color: var(--app-header-background-color);
          color: var(--app-header-text-color, white);
          position: fixed;
          top: 0;
          width: var(--ha-top-app-bar-width, 100%);
          backdrop-filter: var(--app-header-backdrop-filter, none);
          padding-top: var(--safe-area-inset-top);
          z-index: 4;
        }
        :host([scrolled]) .header {
          box-shadow: var(
            --bar-box-shadow,
            0px 2px 4px -1px rgba(0, 0, 0, 0.2),
            0px 4px 5px 0px rgba(0, 0, 0, 0.14),
            0px 1px 10px 0px rgba(0, 0, 0, 0.12)
          );
        }
        .edit-mode .header {
          background-color: var(
            --app-header-edit-background-color,
            var(--ha-color-surface-tone-2)
          );
          color: var(--app-header-edit-text-color, var(--primary-text-color));
        }
        .toolbar {
          border-bottom: var(--app-header-border-bottom, none);
          height: var(--header-height);
          display: flex;
          align-items: center;
          font-size: var(--ha-font-size-xl);
          padding: 0px 12px;
          padding-right: 12px;
          font-weight: var(--ha-font-weight-medium);
          box-sizing: border-box;
        }
        .edit-mode .toolbar {
          border-bottom: none;
        }
        .narrow .toolbar {
          padding: 0 calc(4px + var(--safe-area-inset-right, 0px)) 0
            calc(4px + var(--safe-area-inset-left, 0px));
        }
        .main-title {
          margin-inline-start: var(--ha-space-6);
          line-height: var(--ha-line-height-normal);
          flex-grow: 1;
          text-overflow: ellipsis;
          overflow: hidden;
          white-space: nowrap;
          min-width: 0;
        }
        /* While editing, the title text shortens and the pencil beside it
           stays on screen. */
        .edit-mode .main-title {
          display: flex;
          align-items: center;
          gap: var(--ha-space-1);
          overflow: visible;
          text-overflow: clip;
        }
        .main-title .title-text {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .main-title .edit-icon {
          flex: none;
        }
        .edit-mode.narrow .main-title {
          font-size: var(--ha-font-size-l);
        }
        .narrow .main-title {
          margin-inline-start: var(--ha-space-2);
        }
        .page-tools {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }
        ha-page-tools {
          flex-shrink: 0;
          color: inherit;
        }
        .action-items {
          white-space: nowrap;
          display: flex;
          align-items: center;
        }
        /* Wide windows: the page tools and the dashboard's own buttons form
           one floating pill. Edit comes first, then the shared tools, a
           divider and help, then the overflow menu. */
        .tool-pill {
          display: contents;
        }
        .tool-pill.wide {
          position: relative;
          display: flex;
          flex: none;
          align-items: center;
          gap: var(--ha-space-1);
          padding: var(--ha-space-1) var(--ha-space-2);
          border-radius: var(--ha-border-radius-pill);
          background: var(--card-background-color);
          color: var(--sidebar-icon-color);
          box-shadow: var(--ha-shadow-card, var(--ha-box-shadow-m));
        }
        .tool-pill.wide .action-items {
          display: contents;
        }
        .tool-pill.wide .action-items > * {
          order: 0;
        }
        .tool-pill.wide
          .action-items
          > ha-dropdown:last-child:not(:first-child) {
          order: 4;
        }
        .edit-mode .action-items ha-icon-button[disabled] {
          --ha-color-on-disabled-quiet: color-mix(
            in srgb,
            var(--app-header-edit-text-color, var(--primary-text-color)) 50%,
            transparent
          );
        }
        ha-tab-group {
          --ha-tab-indicator-color: var(
            --app-header-selection-bar-color,
            var(--app-header-text-color, white)
          );
          --ha-tab-active-text-color: var(--app-header-text-color, white);
          --ha-tab-track-color: transparent;
          align-self: center;
          flex-grow: 1;
          min-width: 0;
          margin-inline-start: var(--ha-space-2);
        }
        ha-tab-group::part(nav) {
          padding: 0;
        }
        ha-tab-group::part(scroll-button) {
          inset-block-end: var(--safe-track-width);
          background-color: var(--app-header-background-color);
          background: linear-gradient(
            90deg,
            var(--app-header-background-color),
            transparent
          );
          z-index: 1;
        }
        ha-tab-group::part(scroll-button-end) {
          background: linear-gradient(
            270deg,
            var(--app-header-background-color),
            transparent
          );
        }
        .edit-mode ha-tab-group::part(scroll-button) {
          background-color: var(
            --app-header-edit-background-color,
            var(--ha-color-surface-tone-2)
          );
          background: linear-gradient(
            90deg,
            var(
              --app-header-edit-background-color,
              var(--ha-color-surface-tone-2)
            ),
            transparent
          );
        }
        .edit-mode ha-tab-group::part(scroll-button-end) {
          background: linear-gradient(
            270deg,
            var(
              --app-header-edit-background-color,
              var(--ha-color-surface-tone-2)
            ),
            transparent
          );
        }
        .edit-mode div[main-title] {
          pointer-events: auto;
        }
        .tab-bar {
          display: flex;
          padding-right: var(--safe-area-inset-right, 0px);
        }
        .narrow .tab-bar {
          padding-left: var(--safe-area-inset-left, 0px);
        }
        .edit-mode ha-tab-group {
          flex-grow: 0;
          color: var(--app-header-edit-text-color, var(--primary-text-color));
          --ha-tab-active-text-color: var(
            --app-header-edit-text-color,
            var(--primary-text-color)
          );
          --ha-tab-indicator-color: var(
            --app-header-edit-text-color,
            var(--primary-text-color)
          );
        }
        ha-tab-group-tab {
          --ha-tab-group-tab-height: var(--header-height, 56px);
          height: var(--ha-tab-group-tab-height);
        }
        .tab-bar ha-tab-group-tab {
          --ha-tab-group-tab-height: var(--tab-bar-height, 56px);
        }
        ha-tab-group-tab[aria-selected="true"] .edit-icon {
          display: inline-flex;
        }

        ha-tab-group-tab::part(base) {
          padding-inline-start: var(--ha-tab-padding-start, var(--wa-space-l));
          padding-inline-end: var(--ha-tab-padding-end, var(--wa-space-l));
          padding-top: calc((var(--ha-tab-group-tab-height) - 20px) / 2);
        }
        ha-tab-group-tab.icon-only::part(base),
        ha-tab-group-tab.icon-and-title::part(base) {
          padding-top: calc((var(--ha-tab-group-tab-height) - 20px) / 2 - 2px);
          padding-bottom: calc(
            (var(--ha-tab-group-tab-height) - 20px) / 2 - 4px
          );
        }
        ha-tab-group-tab.icon-and-title ha-icon {
          margin-inline-end: var(--ha-space-2);
        }
        .edit-mode ha-tab-group-tab[aria-selected="true"]::part(base) {
          padding: 0;
          margin-top: calc((var(--tab-bar-height, 56px) - 48px) / 2);
        }
        .edit-icon {
          color: var(--primary-color);
          padding: 0 8px;
          vertical-align: middle;
          --mdc-theme-text-disabled-on-light: var(--disabled-text-color);
          direction: var(--direction);
        }
        .edit-icon:last-child {
          padding-left: 0;
        }
        .edit-icon.view {
          display: none;
        }
        /* Only shown while focused, for keyboard and screen reader users */
        .edit-icon.move:not(:focus-within) {
          position: absolute;
          overflow: hidden;
          clip: rect(0 0 0 0);
          height: 1px;
          width: 1px;
          margin: -1px;
          padding: 0;
          border: 0;
        }
        .edit-icon.handle {
          padding: var(--ha-space-3);
          cursor: move; /* fallback if grab cursor is unsupported */
          cursor: grab;
          /* Drag the tab instead of scrolling the tab bar */
          touch-action: none;
        }
        #add-view {
          white-space: nowrap;
          display: flex;
          align-items: center;
        }
        #add-view ha-svg-icon {
          background-color: var(--primary-color);
          border-radius: var(--ha-border-radius-sm);
        }
        a {
          color: var(--text-primary-color, white);
        }
        hui-view-container {
          position: relative;
          display: flex;
          min-height: 100vh;
          /* On a phone browser 100vh includes the part under the browser bars,
             which pushes the foot of the view below the phone bar */
          min-height: 100dvh;
          box-sizing: border-box;
          --view-container-inset-left: 0px;
          --view-container-inset-right: var(--safe-area-inset-right);
          --view-container-inset-bottom: var(--safe-area-inset-bottom);
          padding-top: calc(
            var(--header-height) + var(--safe-area-inset-top) +
              var(--view-container-padding-top, 0px)
          );
          padding-right: var(--view-container-inset-right);
          padding-bottom: calc(
            var(--view-container-inset-bottom) +
              var(--view-container-padding-bottom, 0px) +
              var(--ha-toast-reserved-height, 0px) +
              var(--ha-dim-sum-reserved-height, 0px)
          );
        }
        /* The page footer follows the view, at the foot of the window or
           below it when the view is longer. */
        hui-view-container.has-footer {
          min-height: calc(100vh - var(--ha-page-footer-height, 40px));
          min-height: calc(100dvh - var(--ha-page-footer-height, 40px));
        }
        ha-page-footer {
          position: relative;
        }
        ha-page-lock-banner {
          position: absolute;
          top: 100%;
          inset-inline: 0;
          min-height: var(--ha-page-lock-banner-height, 40px);
          box-sizing: border-box;
        }
        /* On wide windows the banner sits in the flow of the header, so the
           view starts below it. */
        .wide-header ha-page-lock-banner {
          position: static;
        }
        /* On a phone the banner hangs under the fixed header, so the view
           reserves its height. */
        .narrow .page-locked {
          padding-top: calc(
            var(--header-height) + var(--safe-area-inset-top) +
              var(--ha-page-lock-banner-height, 40px) +
              var(--view-container-padding-top, 0px)
          );
        }
        /* At least as high as the element it is embedded in, rather than the
           window, so that panel views fill it */
        :host([embedded]),
        .embedded {
          display: block;
          height: 100%;
        }
        /* The view background sits below the view, above the opaque
           background of the element it is embedded in */
        :host([embedded]) hui-view-container {
          min-height: 100%;
          isolation: isolate;
        }
        .narrow hui-view-container {
          --view-container-inset-left: var(--safe-area-inset-left);
          padding-left: var(--view-container-inset-left);
        }
        hui-view-container > * {
          display: flex;
          flex-direction: column;
          flex: 1 1 100%;
          max-width: 100%;
        }
        /* Dashboard tools can show the view at a phone, tablet or desktop
           width while editing. */
        hui-view-container.previewing {
          justify-content: center;
        }
        hui-view-container.previewing > * {
          max-width: var(--dashboard-preview-width);
          outline: 1px dashed var(--divider-color);
        }
        hui-view-container[data-preview="phone"] {
          --dashboard-preview-width: 412px;
        }
        hui-view-container[data-preview="tablet"] {
          --dashboard-preview-width: 820px;
        }
        hui-view-container[data-preview="desktop"] {
          --dashboard-preview-width: 1440px;
        }
        /**
         * In edit mode we have the tab bar on a new line *
         */
        hui-view-container.has-tab-bar {
          padding-top: calc(
            var(--header-height, 56px) +
              calc(var(--tab-bar-height, 56px) - 2px) +
              var(--safe-area-inset-top, 0px)
          );
        }
        .hide-tab {
          display: none;
        }
        .exit-edit-mode {
          --mdc-theme-primary: var(
            --app-header-edit-text-color,
            var(--primary-text-color)
          );
          --mdc-button-outline-color: var(
            --app-header-edit-text-color,
            var(--primary-text-color)
          );
        }
        /* A touch screen needs a 44 px button. */
        @media (pointer: coarse) {
          .exit-edit-mode {
            --ha-button-height: 44px;
          }
        }
        .child-view-icon {
          opacity: 0.5;
        }
        /* Phone: a large title on the page itself, not a bar. */
        .narrow .main-title {
          font-size: var(--ha-font-size-2xl);
          font-weight: var(
            --ha-font-weight-title,
            var(--ha-font-weight-medium)
          );
        }
        /* Wide windows: breadcrumb, a large title and the views as a
           segmented control. The header scrolls with the page, except while
           editing, when it stays in reach. */
        .wide-head {
          display: flex;
          flex-direction: column;
          min-height: 100vh;
          min-height: 100dvh;
        }
        .wide-header {
          position: relative;
          flex: none;
          box-sizing: border-box;
          padding: var(--safe-area-inset-top, 0px)
            var(--safe-area-inset-right, 0px) 0 0;
          background-color: var(--app-header-background-color);
          color: var(--primary-text-color);
        }
        .wide-header.edit-header {
          position: sticky;
          top: 0;
          z-index: 4;
        }
        .head-row {
          display: flex;
          align-items: center;
          gap: var(--ha-space-1);
          padding: var(--ha-space-4) var(--ha-space-6) var(--ha-space-2);
          min-height: var(--header-height);
          box-sizing: border-box;
        }
        .head-row ha-menu-button,
        .head-row ha-icon-button-arrow-prev {
          flex-shrink: 0;
          color: var(--sidebar-icon-color);
        }
        .title-block {
          flex: 1;
          min-width: 0;
          margin-inline-start: var(--ha-space-2);
          line-height: var(--ha-line-height-condensed);
        }
        .title-block .breadcrumb {
          display: block;
          font-size: var(--ha-font-size-s);
          color: var(--secondary-text-color);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .title-line {
          display: flex;
          align-items: center;
          min-width: 0;
        }
        .page-title {
          margin: 0;
          font-size: var(--ha-font-size-3xl);
          font-weight: var(
            --ha-font-weight-title,
            var(--ha-font-weight-medium)
          );
          line-height: var(--ha-line-height-condensed);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .edit-tools {
          display: flex;
          align-items: center;
          flex: none;
          gap: var(--ha-space-1);
          color: var(--sidebar-icon-color);
        }
        .wide-header .exit-edit-mode {
          --mdc-theme-primary: var(--primary-color);
          --mdc-button-outline-color: var(--primary-color);
        }
        .view-bar {
          padding: var(--ha-space-2) var(--ha-space-6) var(--ha-space-3);
          min-width: 0;
        }
        .segmented {
          display: inline-flex;
          align-items: center;
          max-width: 100%;
          box-sizing: border-box;
          padding: var(--ha-space-1);
          border-radius: var(--ha-border-radius-pill);
          background: var(--ha-color-surface-tone-2, var(--divider-color));
        }
        .wide-header ha-tab-group,
        .wide-header.edit-header ha-tab-group {
          flex: 0 1 auto;
          min-width: 0;
          margin-inline-start: 0;
          color: var(--secondary-text-color);
          --ha-tab-active-text-color: var(--primary-text-color);
          --ha-tab-active-on-color: var(--primary-text-color);
          --ha-tab-active-background-color: var(--card-background-color);
          --ha-tab-indicator-color: transparent;
        }
        .wide-header ha-tab-group::part(scroll-button),
        .wide-header ha-tab-group::part(scroll-button-end) {
          background: transparent;
        }
        .wide-header ha-tab-group-tab {
          --ha-tab-group-tab-height: 36px;
          height: var(--ha-tab-group-tab-height);
        }
        .wide-header ha-tab-group-tab::part(base),
        .wide-header.edit-header
          ha-tab-group-tab[aria-selected="true"]::part(base) {
          padding-top: 0;
          padding-bottom: 0;
          margin-top: 0;
          min-height: 36px;
          align-items: center;
        }
        .wide-header ha-tab-group-tab[aria-selected="true"]::part(base) {
          box-shadow: var(--ha-shadow-card, none);
        }
        .wide-header #add-view {
          --ha-icon-button-size: 36px;
          color: var(--secondary-text-color);
          flex: none;
        }
        hui-view-container.under-wide-head {
          flex: 1 0 auto;
          min-height: 0;
          padding-top: var(--view-container-padding-top, 0px);
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "hui-root": HUIRoot;
  }

  interface HASSDomEvents {
    // A view to show, fired instead of navigating when embedded. `back` is
    // set for the back button of a subview.
    "view-navigate": { path: string; back?: boolean };
  }

  interface HTMLElementEventMap {
    "view-navigate": HASSDomEvent<HASSDomEvents["view-navigate"]>;
  }
}
