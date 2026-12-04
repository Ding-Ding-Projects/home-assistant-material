import { provide } from "@lit/context";
import {
  html,
  nothing,
  type LitElement,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { property, query, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { styleMap } from "lit/directives/style-map";
import { consume } from "../../../common/decorators/consume";
import { storage } from "../../../common/decorators/storage";
import type { HASSDomEvent } from "../../../common/dom/fire_event";
import { fireEvent } from "../../../common/dom/fire_event";
import { replaceCurrentUrl } from "../../../common/navigate";
import { constructUrlCurrentPath } from "../../../common/url/construct-url";
import { nextRender } from "../../../common/util/render-status";
import {
  extractSearchParam,
  removeSearchParam,
} from "../../../common/url/search-params";
import "../../../components/editor/ha-editor-save-bar";
import "../../../components/ha-button";
import "../../../components/ha-icon-button";
import "../../../components/ha-markdown";
import type { SidebarConfig } from "../../../data/automation";
import type { ConfigValidationError } from "../../../data/config";
import {
  dirtyStateContext,
  type DirtyStateContext,
} from "../../../data/context/dirty-state";
import type {
  Constructor,
  HomeAssistant,
  ValueChangedEvent,
} from "../../../types";
import { showToast } from "../../../util/toast";
import {
  automationErrorsContext,
  errorOwner,
  errorsEqual,
  NO_ERRORS,
  ownedErrors,
} from "./automation-errors";
import { renderErrorsAlert } from "./automation-error-templates";
import {
  AutomationRowRegistry,
  automationRowRegistryContext,
  type AutomationPathRow,
} from "./automation-path";
import { scrollRowIntoView } from "./scroll-row-into-view";
import "./ha-automation-sidebar";
import "./search/ha-automation-search-scope";
import type HaAutomationSidebar from "./ha-automation-sidebar";

export const SIDEBAR_DEFAULT_WIDTH = 500;

export const PASTED_CONFIG_TOAST_ID = "pasted-config";

export const ManualEditorMixin = <TConfig>(
  superClass: Constructor<LitElement>
) => {
  class ManualEditorClass extends superClass {
    @property({ attribute: false }) public hass!: HomeAssistant;

    @property({ attribute: "is-wide", type: Boolean }) public isWide = false;

    @property({ type: Boolean }) public narrow = false;

    @property({ type: Boolean }) public disabled = false;

    @property({ type: Boolean }) public saving = false;

    @property({ attribute: false }) public config!: TConfig;

    @consume({ context: dirtyStateContext, subscribe: true })
    @state()
    private _dirtyState?: DirtyStateContext;

    protected get dirty(): boolean {
      return this._dirtyState?.isDirty ?? false;
    }

    @state() protected pastedConfig?: TConfig;

    @state() protected sidebarConfig?: SidebarConfig;

    @state() protected sidebarKey = 0;

    @state() private _bottomSheetHeight?: number;

    @storage({
      key: "automation-sidebar-width",
      state: false,
      subscribe: false,
    })
    protected sidebarWidthPx = SIDEBAR_DEFAULT_WIDTH;

    @query("ha-automation-sidebar")
    protected sidebarElement?: HaAutomationSidebar;

    @provide({ context: automationRowRegistryContext })
    protected rowRegistry = new AutomationRowRegistry();

    /** The validation errors of the config, paths from its root. */
    @property({ attribute: false })
    public configErrors: ConfigValidationError[] = NO_ERRORS;

    // The errors rows show. A row the user opened without errors gets no new
    // ones while it is open, so a row being filled in isn't marked yet.
    @provide({ context: automationErrorsContext })
    @state()
    private _shownErrors: ConfigValidationError[] = NO_ERRORS;

    private _sidebarRow?: AutomationPathRow;

    private _sidebarRowHadErrors = false;

    declare protected collapsableElements?: NodeListOf<
      Element & {
        expandAll(): void;
        collapseAll(): void;
      }
    >;

    private _prevSidebarWidthPx?: number;

    protected handlePaste = async (_ev: ClipboardEvent): Promise<void> => {
      throw new Error("Not implemented");
    };

    private _unsubscribeRows?: () => void;

    // Rows register while they render, so errors only count as without a
    // row once the rows had a frame to render
    @state() private _rowsRendered = false;

    public connectedCallback() {
      super.connectedCallback();
      window.addEventListener("paste", this.handlePaste);
      // Which errors have a row changes as rows render
      this._unsubscribeRows = this.rowRegistry.subscribe(() => {
        if (this.configErrors.length) {
          this.requestUpdate();
        }
      });
    }

    public disconnectedCallback() {
      window.removeEventListener("paste", this.handlePaste);
      this._unsubscribeRows?.();
      this._unsubscribeRows = undefined;
      super.disconnectedCallback();
    }

    protected willUpdate(changedProps: PropertyValues): void {
      super.willUpdate(changedProps);
      // Also runs when rows render, as they decide which row owns an error
      if (
        changedProps.has("sidebarConfig") ||
        this.configErrors.length ||
        this._shownErrors.length
      ) {
        this._updateShownErrors();
      }
    }

    private _updateShownErrors() {
      const selectedPath = this.sidebarConfig
        ? this.rowRegistry.selectedPath()
        : undefined;
      const row = selectedPath
        ? this.rowRegistry.rowAt(selectedPath)
        : undefined;
      if (row !== this._sidebarRow) {
        this._sidebarRow = row;
        this._sidebarRowHadErrors =
          !!row &&
          ownedErrors(this.rowRegistry, this.configErrors, row).length > 0;
      }
      const shown =
        row && !this._sidebarRowHadErrors
          ? this.configErrors.filter(
              (error) => errorOwner(this.rowRegistry, error) !== row
            )
          : this.configErrors;
      if (!errorsEqual(shown, this._shownErrors)) {
        this._shownErrors = shown.length ? shown : NO_ERRORS;
      }
    }

    private _renderUnownedErrors() {
      if (!this._rowsRendered) {
        return nothing;
      }
      return renderErrorsAlert(
        this.hass.localize,
        this._shownErrors.filter(
          (error) => !errorOwner(this.rowRegistry, error)
        )
      );
    }

    protected renderContent(): TemplateResult | typeof nothing {
      throw new Error("Not implemented");
    }

    protected saveConfig() {
      throw new Error("Not implemented");
    }

    /**
     * Whether the save bar stays out of the way while nothing is unsaved, and
     * offers Discard beside Save while something is. An editor opts in.
     */
    protected hideSaveBarWhenClean = false;

    /**
     * Whether this editor draws its own save bar. An editor whose page already
     * floats one bar with Save (the automation editor) turns this off, so the
     * page never shows two bars and two Save buttons.
     */
    protected renderSaveBar = true;

    private _saveBarSave = (ev: Event) => {
      ev.stopPropagation();
      this.saveConfig();
    };

    protected render() {
      return html`
        <div
          class=${classMap({
            "has-sidebar": this.sidebarConfig && !this.narrow,
          })}
        >
          <div
            class="content-wrapper ${
              this.sidebarConfig && this.narrow ? "has-bottom-sheet" : ""
            }"
            style=${styleMap({
              "--automation-bottom-sheet-settled-height":
                this._bottomSheetHeight === undefined
                  ? undefined
                  : `${this._bottomSheetHeight}px`,
            })}
          >
            <div class="content">
              <slot name="alerts"></slot>
              ${this._renderUnownedErrors()}
              <ha-automation-search-scope
                .hass=${this.hass}
                .config=${this.config}
              >
                ${this.renderContent()}
              </ha-automation-search-scope>
            </div>
            ${
              this.renderSaveBar
                ? html`<ha-editor-save-bar
                    .hass=${this.hass}
                    .dirty=${this.dirty}
                    .saving=${this.saving}
                    .disabled=${this.disabled}
                    .hideWhenClean=${this.hideSaveBarWhenClean}
                    .showDiscard=${this.hideSaveBarWhenClean}
                    show-shortcut
                    @save-bar-save=${this._saveBarSave}
                  ></ha-editor-save-bar>`
                : nothing
            }
          </div>
          <div class="sidebar-positioner">
            <ha-automation-sidebar
              tabindex="-1"
              class=${classMap({ hidden: !this.sidebarConfig })}
              .isWide=${this.isWide}
              .hass=${this.hass}
              .narrow=${this.narrow}
              .config=${this.sidebarConfig}
              .disabled=${this.disabled}
              .sidebarKey=${this.sidebarKey}
              @value-changed=${this.sidebarConfigChanged}
              @sidebar-resized=${this.resizeSidebar}
              @sidebar-resizing-stopped=${this.stopResizeSidebar}
              @sidebar-reset-size=${this.resetSidebarWidth}
              @bottom-sheet-resized=${this._handleBottomSheetResized}
            ></ha-automation-sidebar>
          </div>
        </div>
      `;
    }

    protected firstUpdated(changedProps: PropertyValues<this>): void {
      super.firstUpdated(changedProps);
      nextRender().then(() => {
        this._rowsRendered = true;
      });

      this.style.setProperty(
        "--sidebar-dynamic-width",
        `${this.sidebarWidthPx}px`
      );

      const expanded = extractSearchParam("expanded");
      if (expanded === "1") {
        this.clearParam("expanded");
        this.expandAll();
      }
    }

    protected clearParam(param: string) {
      replaceCurrentUrl(constructUrlCurrentPath(removeSearchParam(param)));
    }

    protected async openSidebar(ev: CustomEvent<SidebarConfig>) {
      // deselect previous selected row
      this.sidebarConfig?.close?.();
      this.sidebarConfig = ev.detail;
      // The sheet opens items at half height, so make room before rows scroll
      this._bottomSheetHeight = undefined;
      this.dispatchEvent(
        new CustomEvent("sidebar-config-changed", {
          detail: { value: this.sidebarConfig },
          bubbles: true,
          composed: true,
        })
      );

      // be sure the sidebar editor is recreated
      this.sidebarKey++;

      await this.sidebarElement?.updateComplete;
      this.sidebarElement?.focus();
    }

    protected sidebarConfigChanged(ev: ValueChangedEvent<SidebarConfig>) {
      ev.stopPropagation();
      if (!this.sidebarConfig) {
        return;
      }

      this.sidebarConfig = {
        ...this.sidebarConfig,
        ...ev.detail.value,
      };
      this.dispatchEvent(
        new CustomEvent("sidebar-config-changed", {
          detail: { value: this.sidebarConfig },
          bubbles: true,
          composed: true,
        })
      );
    }

    public get sidebarOpen(): boolean {
      return !!this.sidebarConfig;
    }

    /** The side pane element, for a page bar that must stay clear of it. */
    public get sidebarLayoutElement(): HTMLElement | undefined {
      return this.sidebarElement;
    }

    /**
     * The horizontal range, in viewport pixels, that the open side pane takes
     * at the end of the page (the right in a left-to-right layout, the left in
     * a right-to-left one), or undefined when no pane sits beside the content
     * (closed, or shown as a bottom sheet). The pane is fixed and may be
     * sliding in, so the range is worked out from its positioner and its
     * width rather than from its own moving box.
     */
    public get sidebarRange(): { left: number; right: number } | undefined {
      if (!this.sidebarConfig || this.narrow || !this.sidebarElement) {
        return undefined;
      }
      const positioner = this.renderRoot.querySelector(".sidebar-positioner");
      if (!positioner) {
        return undefined;
      }
      const rect = positioner.getBoundingClientRect();
      const width = this.sidebarElement.clientWidth;
      return getComputedStyle(positioner).direction === "rtl"
        ? { left: rect.left, right: rect.left + width }
        : { left: rect.right - width, right: rect.right };
    }

    public triggerCloseSidebar() {
      if (this.sidebarConfig) {
        if (this.sidebarElement) {
          this.sidebarElement.triggerCloseSidebar();
          return;
        }
        this.sidebarConfig?.close();
        this.sidebarKey = 0;
      }
    }

    public get canToggleSidebarYamlMode(): boolean {
      return !!this.sidebarElement?.canToggleYamlMode;
    }

    public toggleSidebarYamlMode() {
      this.sidebarElement?.toggleYamlMode();
    }

    private _handleBottomSheetResized(
      ev: HASSDomEvent<HASSDomEvents["bottom-sheet-resized"]>
    ) {
      this._bottomSheetHeight = ev.detail.height;
    }

    protected handleCloseSidebar() {
      this.sidebarConfig = undefined;
      this._bottomSheetHeight = undefined;
      this.dispatchEvent(
        new CustomEvent("sidebar-config-changed", {
          detail: { value: undefined },
          bubbles: true,
          composed: true,
        })
      );
    }

    protected replaceExistingConfig(config: TConfig) {
      this.pastedConfig = config;

      this.showPastedToastWithUndo();

      fireEvent(this, "value-changed", {
        value: {
          ...config,
        },
      });
    }

    protected showPastedToastWithUndo() {
      // Override in subclass with appropriate localize key
    }

    public resetPastedConfig() {
      this.pastedConfig = undefined;

      showToast(this, {
        id: PASTED_CONFIG_TOAST_ID,
        message: "",
        duration: 0,
      });
    }

    /**
     * Expands the rows along the path of every error, then scrolls to the
     * first one and opens it in the sidebar. Does nothing while a row with an
     * error is open, so the user stays where they are.
     */
    public async revealErrors() {
      // Errors to reveal also show on the open row
      this._sidebarRow = undefined;
      this.requestUpdate();
      await this.updateComplete;
      const errorRows = () =>
        this.configErrors.map((error) =>
          this.rowRegistry.rowsAlong(error.path)
        );
      const owners = (rows: AutomationPathRow[][]) =>
        rows
          .map((along) => along[along.length - 1])
          .filter((owner) => owner !== undefined);
      let rows = errorRows();
      if (owners(rows).some((owner) => owner.selected)) {
        return;
      }
      const depthOf = (along: AutomationPathRow[][]) =>
        along.reduce((sum, path) => sum + path.length, 0);
      // Collapsed rows don't render their children, so expand one level at a
      // time until no deeper row shows up
      let depth = -1;
      while (depthOf(rows) > depth) {
        depth = depthOf(rows);
        rows.flat().forEach((row) => row.expand());
        // eslint-disable-next-line no-await-in-loop
        await nextRender();
        rows = errorRows();
      }
      // Errors aren't in config order, so take the topmost row
      const first = owners(rows).reduce<AutomationPathRow | undefined>(
        (top, row) =>
          !top ||
          row.getBoundingClientRect().top < top.getBoundingClientRect().top
            ? row
            : top,
        undefined
      );
      if (!first) {
        return;
      }
      first.openSidebar();
      await nextRender();
      scrollRowIntoView(first);
    }

    public expandAll() {
      this.collapsableElements?.forEach((element) => {
        element.expandAll();
      });
    }

    public collapseAll() {
      this.collapsableElements?.forEach((element) => {
        element.collapseAll();
      });
    }

    protected tryInsertAfterSelected(config: any): boolean {
      if (this.sidebarConfig && "insertAfter" in this.sidebarConfig) {
        return this.sidebarConfig.insertAfter(config as any);
      }
      return false;
    }

    public copySelectedRow() {
      if (this.sidebarConfig && "copy" in this.sidebarConfig) {
        this.sidebarConfig.copy();
      }
    }

    public cutSelectedRow() {
      if (this.sidebarConfig && "cut" in this.sidebarConfig) {
        this.sidebarConfig.cut();
      }
    }

    public deleteSelectedRow() {
      if (this.sidebarConfig && "delete" in this.sidebarConfig) {
        this.sidebarConfig.delete();
      }
    }

    protected resizeSidebar(ev) {
      ev.stopPropagation();
      const delta = ev.detail.deltaInPx as number;

      // set initial resize width to add / reduce delta from it
      if (!this._prevSidebarWidthPx) {
        this._prevSidebarWidthPx =
          this.sidebarElement?.clientWidth || SIDEBAR_DEFAULT_WIDTH;
      }

      const widthPx = delta + this._prevSidebarWidthPx;

      this.sidebarWidthPx = widthPx;

      this.style.setProperty(
        "--sidebar-dynamic-width",
        `${this.sidebarWidthPx}px`
      );
    }

    protected stopResizeSidebar(ev) {
      ev.stopPropagation();
      this._prevSidebarWidthPx = undefined;
    }

    protected resetSidebarWidth(ev: Event) {
      ev.stopPropagation();
      this._prevSidebarWidthPx = undefined;
      this.sidebarWidthPx = SIDEBAR_DEFAULT_WIDTH;
      this.style.setProperty(
        "--sidebar-dynamic-width",
        `${this.sidebarWidthPx}px`
      );
    }
  }
  return ManualEditorClass;
};
