import {
  mdiClose,
  mdiDockWindow,
  mdiDrag,
  mdiSwapHorizontal,
  mdiTab,
  mdiViewSplitHorizontal,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import {
  customElement,
  property,
  query,
  queryAll,
  state,
} from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { repeat } from "lit/directives/repeat";
import { styleMap } from "lit/directives/style-map";
import type { BesideMode, BesideState } from "../../common/beside/beside-state";
import {
  BESIDE_STORAGE_KEY,
  besideFrameAddress,
  besideRecordedPath,
  DEFAULT_SIDE_FRACTION,
  MIN_SIDE_WIDTH,
  SASH_WIDTH,
  besideMode,
  clampFloat,
  clampSplit,
  closeAllBeside,
  closeBeside,
  dragPanelWidth,
  keyFloat,
  keyPanelWidth,
  keySplit,
  maxPanelWidth,
  newBesideId,
  openBeside,
  readBeside,
  setActiveBeside,
  setBesidePath,
  sideFractionFor,
  panelWidthFor,
  swapBeside,
  writeBeside,
} from "../../common/beside/beside-state";
import { getStorage } from "../../common/decorators/storage";
import { LanguageModeController } from "../../common/language-mode/language-mode-controller";
import { navigate } from "../../common/navigate";
import {
  cleanDestinationPath,
  selectTabForLocation,
} from "../../common/tabs/tab-destinations";
import type { HomeAssistant } from "../../types";
import "../ha-svg-icon";
import { computeStripTabs } from "../tabs/destination-tabs";

declare global {
  interface HASSDomEvents {
    /** The room the side workspace takes from the right of the pane, in px. */
    "beside-inset-changed": { inset: number };
  }
}

const BASE = "ui.page_tabs.beside.";

type Drag =
  | { kind: "sash"; startX: number; startWidth: number; pointer: number }
  | {
      kind: "split";
      top: number;
      height: number;
      pointer: number;
    }
  | {
      kind: "float";
      startX: number;
      startY: number;
      x: number;
      y: number;
      pointer: number;
    };

/**
 * @element ha-beside-pages
 *
 * @summary
 * The side workspace of pages beside. On a wide window it sits on the right
 * of the pane with a divider that resizes it (drag it, or focus it and use
 * the arrow keys); the page in use is told about the room it takes through
 * `beside-inset-changed`, so it narrows instead of sliding under it. Two
 * pages beside sit one above the other or as tabs. The workspace can float
 * over the page, and on a narrow window it is a sheet from the bottom.
 *
 * Each page beside is the same frontend at that page's address in a frame,
 * shown without the rail and the tab strip. The pages beside, their layout
 * and where each one went are saved, so they stay while the page in use
 * changes and come back after a reload.
 *
 * It opens a page on the window event `hass-open-beside`.
 *
 * @fires beside-inset-changed - The room the workspace takes from the pane.
 */
@customElement("ha-beside-pages")
export class HaBesidePages extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  /** The pane the pages are in, for the width of the workspace. */
  @property({ attribute: false }) public paneElement?: () =>
    HTMLElement | undefined;

  @state() private _state: BesideState = readBeside();

  @state() private _windowWidth = window.innerWidth;

  @state() private _windowHeight = window.innerHeight;

  @state() private _paneWidth = window.innerWidth;

  @state() private _drag?: Drag;

  /** The sheet on a narrow window is open, not just its handle. */
  @state() private _sheetOpen = false;

  @state() private _announcement = "";

  @query(".workspace.float") private _floatBox?: HTMLElement;

  @queryAll('[role="tab"]') private _tabButtons!: NodeListOf<HTMLElement>;

  /** The address each frame was loaded with; a new address makes a new frame. */
  private _srcs = new Map<string, { src: string; load: number }>();

  private _frameCleanups = new WeakMap<HTMLIFrameElement, () => void>();

  private _inset = -1;

  private _lastMode?: BesideMode;

  private _lang = new LanguageModeController(this);

  private _resizeObserver?: ResizeObserver;

  /** Follows the pane, which changes with the window and the rail. */
  private _paneObserver?: ResizeObserver;

  private _floatSaveTimer?: number;

  private _t = (key: string, values?: Record<string, string | number>) =>
    this._lang.text(this.hass.localize, `${BASE}${key}`, values);

  public connectedCallback() {
    super.connectedCallback();
    window.addEventListener("hass-open-beside", this._onOpen);
    window.addEventListener("resize", this._measure);
    getStorage().subscribeChanges(BESIDE_STORAGE_KEY, this._onStored);
    this._onStored();
    this._measure();
    // The pane is drawn with the shell, after this element connects.
    requestAnimationFrame(() => this._observePane());
  }

  private _observePane() {
    const pane = this.paneElement?.();
    if (!pane || !this.isConnected) {
      return;
    }
    this._paneObserver ??= new ResizeObserver(() => this._measure());
    this._paneObserver.disconnect();
    this._paneObserver.observe(pane);
  }

  public disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("hass-open-beside", this._onOpen);
    window.removeEventListener("resize", this._measure);
    getStorage().unsubscribeChanges(BESIDE_STORAGE_KEY, this._onStored);
    this._resizeObserver?.disconnect();
    this._paneObserver?.disconnect();
    window.clearTimeout(this._floatSaveTimer);
    this._fireInset(0);
  }

  // ---- State ----

  private _onStored = () => {
    const next = readBeside();
    // A page whose address changed from outside (a swap in another window,
    // or a reset) gets a fresh frame.
    next.pages.forEach((page) => {
      if (!this._srcs.has(page.id)) {
        this._srcs.set(page.id, { src: page.path, load: 0 });
      }
    });
    Array.from(this._srcs.keys()).forEach((id) => {
      if (!next.pages.some((page) => page.id === id)) {
        this._srcs.delete(id);
      }
    });
    this._state = next;
  };

  private _save(next: BesideState) {
    if (next === this._state) {
      return;
    }
    this._state = next;
    writeBeside(next);
  }

  private _load(id: string, path: string) {
    const previous = this._srcs.get(id);
    this._srcs.set(id, { src: path, load: (previous?.load ?? -1) + 1 });
  }

  private _onOpen = (ev: Event) => {
    const path = (ev as CustomEvent<{ path: string }>).detail?.path;
    if (!path) {
      return;
    }
    const id = newBesideId();
    const next = openBeside(this._state, path, id);
    if (next === this._state) {
      return;
    }
    if (next.pages.some((page) => page.id === id)) {
      this._load(id, path);
    }
    this._save(next);
    this._sheetOpen = true;
    this._announce(this._t("opened", { name: this._label(path) }));
  };

  private _measure = () => {
    this._windowWidth = window.innerWidth;
    this._windowHeight = window.innerHeight;
    const rect = this.paneElement?.()?.getBoundingClientRect();
    this._paneWidth = rect && rect.width > 0 ? rect.width : window.innerWidth;
  };

  private get _mode(): BesideMode {
    return besideMode(this._windowWidth, this._paneWidth, this._state.floating);
  }

  private get _panelWidth(): number {
    return panelWidthFor(this._state.width, this._paneWidth);
  }

  private _announce(message: string) {
    this._announcement =
      this._announcement === message ? `${message} ` : message;
  }

  // ---- Names ----

  /** The name of the page at an address: its tab's name, or the address. */
  private _label(path: string): string {
    if (!this.hass?.panels) {
      return path;
    }
    const tabs = computeStripTabs(this.hass);
    const segment = cleanDestinationPath(path).split("/")[0];
    const id = selectTabForLocation(
      tabs.map((tab) => tab.urlPath),
      path,
      segment
    );
    return tabs.find((tab) => tab.urlPath === id)?.title || path;
  }

  // ---- Lifecycle ----

  protected willUpdate(changed: PropertyValues<this>) {
    super.willUpdate(changed);
    const mode = this._mode;
    // A narrow window that already had pages beside shows only the handle of
    // the sheet, so the page in use is not covered without being asked.
    if (mode === "sheet" && this._lastMode && this._lastMode !== "sheet") {
      this._sheetOpen = false;
    }
    this._lastMode = mode;
  }

  protected updated(changed: PropertyValues<this>) {
    super.updated(changed);
    const inset =
      this._mode === "split" && this._state.pages.length
        ? this._panelWidth + SASH_WIDTH
        : 0;
    this._fireInset(inset);
    this._watchFloat();
  }

  private _fireInset(inset: number) {
    if (inset === this._inset) {
      return;
    }
    this._inset = inset;
    this.dispatchEvent(
      new CustomEvent("beside-inset-changed", {
        detail: { inset },
        bubbles: true,
        composed: true,
      })
    );
  }

  // ---- Frames ----

  private _frameLoaded(ev: Event) {
    const frame = ev.currentTarget as HTMLIFrameElement;
    const id = frame.dataset.id!;
    this._frameCleanups.get(frame)?.();
    let win: Window | null = null;
    try {
      win = frame.contentWindow;
      // Reading the address throws for a page on another origin.
      void win?.location.pathname;
    } catch (_err) {
      return;
    }
    if (!win) {
      return;
    }
    const record = () => {
      try {
        this._save(
          setBesidePath(
            this._state,
            id,
            besideRecordedPath(win!.location, __DEMO__)
          )
        );
      } catch (_err) {
        // The frame left this instance: nothing to record.
      }
    };
    const focused = () => this._save(setActiveBeside(this._state, id));
    win.addEventListener("location-changed", record);
    win.addEventListener("popstate", record);
    win.addEventListener("focus", focused);
    this._frameCleanups.set(frame, () => {
      win!.removeEventListener("location-changed", record);
      win!.removeEventListener("popstate", record);
      win!.removeEventListener("focus", focused);
    });
    record();
  }

  // ---- Actions ----

  private _activate(ev: Event) {
    const id = (ev.currentTarget as HTMLElement).dataset.id!;
    this._save(setActiveBeside(this._state, id));
  }

  private _tabKeydown(ev: KeyboardEvent) {
    const pages = this._state.pages;
    const index = pages.findIndex(
      (page) => page.id === (ev.currentTarget as HTMLElement).dataset.id
    );
    const rtl = getComputedStyle(this).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    if (ev.key !== forward && ev.key !== back) {
      return;
    }
    ev.preventDefault();
    const next =
      pages[
        (index + (ev.key === forward ? 1 : -1) + pages.length) % pages.length
      ];
    this._save(setActiveBeside(this._state, next.id));
    this.updateComplete.then(() =>
      Array.from(this._tabButtons)
        .find((button) => button.dataset.id === next.id)
        ?.focus()
    );
  }

  private _close(ev: Event) {
    ev.stopPropagation();
    const id = (ev.currentTarget as HTMLElement).dataset.id!;
    const page = this._state.pages.find((entry) => entry.id === id);
    this._save(closeBeside(this._state, id));
    if (page) {
      this._announce(this._t("closed", { name: this._label(page.path) }));
    }
  }

  private _closeActive() {
    const id = this._state.active ?? this._state.pages[0]?.id;
    const page = this._state.pages.find((entry) => entry.id === id);
    if (!page) {
      return;
    }
    this._save(closeBeside(this._state, page.id));
    this._announce(this._t("closed", { name: this._label(page.path) }));
  }

  private _closeAll() {
    this._save(closeAllBeside(this._state));
    this._announce(this._t("closed_all"));
  }

  private _swap() {
    const id = this._state.active ?? this._state.pages[0]?.id;
    if (!id) {
      return;
    }
    const mainPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const { state: next, navigateTo } = swapBeside(this._state, id, mainPath);
    if (!navigateTo) {
      return;
    }
    this._load(id, mainPath);
    this._save(next);
    navigate(navigateTo);
    this._announce(this._t("swapped"));
  }

  private _toggleArrangement() {
    this._save({
      ...this._state,
      arrangement: this._state.arrangement === "stacked" ? "tabs" : "stacked",
    });
  }

  private _toggleFloat() {
    const floating = !this._state.floating;
    this._save({
      ...this._state,
      floating,
      float: clampFloat(this._state.float, this._viewport),
    });
    this._announce(this._t(floating ? "floated" : "docked"));
  }

  private _toggleSheet() {
    this._sheetOpen = !this._sheetOpen;
  }

  private _sheetKeydown(ev: KeyboardEvent) {
    if (ev.key === "Escape" && this._sheetOpen) {
      ev.stopPropagation();
      this._sheetOpen = false;
    }
  }

  private get _viewport() {
    return { width: this._windowWidth, height: this._windowHeight };
  }

  // ---- The divider ----

  private _sashDown(ev: PointerEvent) {
    if (ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this._measure();
    this._drag = {
      kind: "sash",
      startX: ev.clientX,
      startWidth: this._panelWidth,
      pointer: ev.pointerId,
    };
  }

  private _sashMove(ev: PointerEvent) {
    const drag = this._drag;
    if (drag?.kind !== "sash" || drag.pointer !== ev.pointerId) {
      return;
    }
    const width = dragPanelWidth(
      drag.startWidth,
      ev.clientX - drag.startX,
      this._paneWidth
    );
    // Shown at once; saved when the drag ends.
    this._state = {
      ...this._state,
      width: sideFractionFor(width, this._paneWidth),
    };
  }

  private _dragEnd(ev: PointerEvent) {
    const drag = this._drag;
    if (!drag || drag.pointer !== ev.pointerId) {
      return;
    }
    this._drag = undefined;
    writeBeside(this._state);
  }

  private _sashKeydown(ev: KeyboardEvent) {
    const width = keyPanelWidth(
      this._panelWidth,
      ev.key,
      ev.shiftKey,
      this._paneWidth
    );
    if (width === undefined) {
      return;
    }
    ev.preventDefault();
    this._save({
      ...this._state,
      width: sideFractionFor(width, this._paneWidth),
    });
  }

  private _sashReset() {
    this._save({ ...this._state, width: DEFAULT_SIDE_FRACTION });
  }

  // ---- The divider between two stacked pages ----

  private _splitDown(ev: PointerEvent) {
    if (ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    const handle = ev.currentTarget as HTMLElement;
    handle.setPointerCapture(ev.pointerId);
    const box = handle.parentElement!.getBoundingClientRect();
    this._drag = {
      kind: "split",
      top: box.top,
      height: box.height,
      pointer: ev.pointerId,
    };
  }

  private _splitMove(ev: PointerEvent) {
    const drag = this._drag;
    if (drag?.kind !== "split" || drag.pointer !== ev.pointerId) {
      return;
    }
    this._state = {
      ...this._state,
      split: clampSplit((ev.clientY - drag.top) / Math.max(drag.height, 1)),
    };
  }

  private _splitKeydown(ev: KeyboardEvent) {
    const split = keySplit(this._state.split, ev.key, ev.shiftKey);
    if (split === undefined) {
      return;
    }
    ev.preventDefault();
    this._save({ ...this._state, split });
  }

  // ---- Floating ----

  private _floatDown(ev: PointerEvent) {
    if (ev.button !== 0) {
      return;
    }
    const target = ev.target as HTMLElement;
    // Buttons in the header keep their own clicks; the move handle drags.
    if (target.closest("button") && !target.closest(".move")) {
      return;
    }
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    const rect = clampFloat(this._state.float, this._viewport);
    this._drag = {
      kind: "float",
      startX: ev.clientX,
      startY: ev.clientY,
      x: rect.x,
      y: rect.y,
      pointer: ev.pointerId,
    };
  }

  private _floatMove(ev: PointerEvent) {
    const drag = this._drag;
    if (drag?.kind !== "float" || drag.pointer !== ev.pointerId) {
      return;
    }
    this._state = {
      ...this._state,
      float: clampFloat(
        {
          ...this._state.float,
          x: drag.x + ev.clientX - drag.startX,
          y: drag.y + ev.clientY - drag.startY,
        },
        this._viewport
      ),
    };
  }

  private _moveKeydown(ev: KeyboardEvent) {
    const float = keyFloat(
      this._state.float,
      ev.key,
      ev.shiftKey,
      this._viewport
    );
    if (!float) {
      return;
    }
    ev.preventDefault();
    this._save({ ...this._state, float });
  }

  /** A floating page can be resized by its corner; its size is saved. */
  private _watchFloat() {
    const box = this._floatBox;
    if (!box) {
      this._resizeObserver?.disconnect();
      return;
    }
    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver(() => {
        const current = this._floatBox;
        if (!current || this._drag) {
          return;
        }
        const width = Math.round(current.offsetWidth);
        const height = Math.round(current.offsetHeight);
        const float = this._state.float;
        if (
          Math.abs(width - float.width) < 2 &&
          Math.abs(height - float.height) < 2
        ) {
          return;
        }
        window.clearTimeout(this._floatSaveTimer);
        this._floatSaveTimer = window.setTimeout(() => {
          this._save({
            ...this._state,
            float: clampFloat(
              { ...this._state.float, width, height },
              this._viewport
            ),
          });
        }, 300);
      });
    }
    this._resizeObserver.disconnect();
    this._resizeObserver.observe(box);
  }

  // ---- Rendering ----

  protected render() {
    const { pages } = this._state;
    if (!this.hass || !pages.length) {
      return html`<div class="visually-hidden" role="status" aria-live="polite">
        ${this._announcement}
      </div>`;
    }
    const mode = this._mode;
    const active = this._state.active ?? pages[0].id;
    const stacked =
      mode === "split" &&
      pages.length > 1 &&
      this._state.arrangement === "stacked";
    const panelWidth = this._panelWidth;
    const float = clampFloat(this._state.float, this._viewport);
    const style =
      mode === "split"
        ? { width: `${panelWidth + SASH_WIDTH}px` }
        : mode === "float"
          ? {
              left: `${float.x}px`,
              top: `${float.y}px`,
              width: `${float.width}px`,
              height: `${float.height}px`,
            }
          : {};
    const activePage = pages.find((page) => page.id === active) ?? pages[0];
    const activeName = this._label(activePage.path);
    return html`
      <div
        class=${classMap({
          workspace: true,
          [mode]: true,
          open: mode === "sheet" && this._sheetOpen,
          dragging: Boolean(this._drag),
        })}
        style=${styleMap(style)}
        role=${mode === "split" ? nothing : "dialog"}
        aria-label=${
          mode === "float"
            ? this._t("floating_label", { name: activeName })
            : this._t("label")
        }
        @keydown=${mode === "sheet" ? this._sheetKeydown : nothing}
      >
        ${mode === "split" ? this._renderSash(panelWidth) : nothing}
        ${
          mode === "sheet"
            ? html`<button
                class="grab"
                aria-expanded=${this._sheetOpen ? "true" : "false"}
                aria-label=${
                  this._sheetOpen
                    ? this._t("sheet_collapse")
                    : this._t("sheet_expand", { name: activeName })
                }
                @click=${this._toggleSheet}
              >
                <span class="grab-bar" aria-hidden="true"></span>
              </button>`
            : nothing
        }
        <aside class="side" aria-label=${this._t("label")}>
          <div
            class="head"
            @pointerdown=${mode === "float" ? this._floatDown : nothing}
            @pointermove=${mode === "float" ? this._floatMove : nothing}
            @pointerup=${this._dragEnd}
            @pointercancel=${this._dragEnd}
          >
            ${
              mode === "float"
                ? html`<button
                    class="icon move"
                    aria-label=${this._t("move_float")}
                    title=${this._t("move_float")}
                    @keydown=${this._moveKeydown}
                  >
                    <ha-svg-icon .path=${mdiDrag}></ha-svg-icon>
                  </button>`
                : nothing
            }
            <div class="tabs" role="tablist" aria-label=${this._t("label")}>
              ${pages.map((page) => this._renderTab(page.id, page.path, page.id === active, stacked))}
            </div>
            <span class="grow"></span>
            ${this._renderActions(mode, pages.length)}
          </div>
          <div
            class=${classMap({ frames: true, stacked })}
            style=${styleMap(
              stacked
                ? {
                    "grid-template-rows": `${this._state.split}fr ${SASH_WIDTH}px ${1 - this._state.split}fr`,
                  }
                : {}
            )}
          >
            ${repeat(
              pages,
              (page) => `${page.id}:${this._srcs.get(page.id)?.load ?? 0}`,
              (page, index) => html`
                ${stacked && index === 1 ? this._renderSplitSash() : nothing}
                <iframe
                  data-ha-beside
                  data-id=${page.id}
                  id=${`beside-${page.id}`}
                  role="tabpanel"
                  class=${classMap({
                    hidden: !stacked && page.id !== active,
                  })}
                  title=${this._t("frame_title", { name: this._label(page.path) })}
                  src=${besideFrameAddress(
                    this._srcs.get(page.id)?.src ?? page.path,
                    __DEMO__,
                    window.location.pathname
                  )}
                  @load=${this._frameLoaded}
                ></iframe>
              `
            )}
          </div>
        </aside>
      </div>
      <div class="visually-hidden" role="status" aria-live="polite">
        ${this._announcement}
      </div>
    `;
  }

  private _renderSash(panelWidth: number): TemplateResult {
    return html`<div
      class="sash"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-label=${this._t("resize")}
      aria-valuemin=${MIN_SIDE_WIDTH}
      aria-valuemax=${maxPanelWidth(this._paneWidth)}
      aria-valuenow=${panelWidth}
      title=${this._t("resize")}
      @pointerdown=${this._sashDown}
      @pointermove=${this._sashMove}
      @pointerup=${this._dragEnd}
      @pointercancel=${this._dragEnd}
      @keydown=${this._sashKeydown}
      @dblclick=${this._sashReset}
    ></div>`;
  }

  private _renderSplitSash(): TemplateResult {
    const percent = Math.round(this._state.split * 100);
    return html`<div
      class="split-sash"
      role="separator"
      tabindex="0"
      aria-orientation="horizontal"
      aria-label=${this._t("resize_stack")}
      aria-valuemin="20"
      aria-valuemax="80"
      aria-valuenow=${percent}
      @pointerdown=${this._splitDown}
      @pointermove=${this._splitMove}
      @pointerup=${this._dragEnd}
      @pointercancel=${this._dragEnd}
      @keydown=${this._splitKeydown}
    ></div>`;
  }

  private _renderTab(
    id: string,
    path: string,
    selected: boolean,
    stacked: boolean
  ): TemplateResult {
    const name = this._label(path);
    return html`<div class=${classMap({ dt: true, on: selected })}>
      <button
        role="tab"
        class="tab-name"
        data-id=${id}
        aria-selected=${selected ? "true" : "false"}
        aria-controls=${`beside-${id}`}
        tabindex=${selected ? "0" : "-1"}
        title=${stacked ? this._t("focus_page", { name }) : name}
        @click=${this._activate}
        @keydown=${this._tabKeydown}
      >
        <bdi>${name}</bdi>
      </button>
      <button
        class="xl"
        data-id=${id}
        aria-label=${this._t("close_page", { name })}
        @click=${this._close}
      >
        <ha-svg-icon .path=${mdiClose}></ha-svg-icon>
        <span>${this._t("close")}</span>
      </button>
    </div>`;
  }

  private _renderActions(mode: BesideMode, count: number): TemplateResult {
    const swap = html`<button
      class="icon"
      aria-label=${this._t("swap")}
      title=${this._t("swap")}
      @click=${this._swap}
    >
      <ha-svg-icon .path=${mdiSwapHorizontal}></ha-svg-icon>
    </button>`;
    if (mode === "sheet") {
      return html`${swap}
        <button class="text" @click=${this._closeActive}>
          ${this._t("sheet_close")}
        </button>`;
    }
    if (mode === "float") {
      return html`${swap}
        <button class="text" @click=${this._toggleFloat}>
          ${this._t("dock_again")}
        </button>
        <button
          class="icon"
          aria-label=${this._t("close_all")}
          title=${this._t("close_all")}
          @click=${this._closeAll}
        >
          <ha-svg-icon .path=${mdiClose}></ha-svg-icon>
        </button>`;
    }
    const stacked = this._state.arrangement === "stacked";
    return html`${swap}
      ${
        count > 1
          ? html`<button
              class="icon"
              aria-label=${stacked ? this._t("as_tabs") : this._t("stack")}
              title=${stacked ? this._t("as_tabs") : this._t("stack")}
              @click=${this._toggleArrangement}
            >
              <ha-svg-icon
                .path=${stacked ? mdiTab : mdiViewSplitHorizontal}
              ></ha-svg-icon>
            </button>`
          : nothing
      }
      <button
        class="icon"
        aria-label=${this._t("float")}
        title=${this._t("float")}
        @click=${this._toggleFloat}
      >
        <ha-svg-icon .path=${mdiDockWindow}></ha-svg-icon>
      </button>
      <button class="text" @click=${this._closeAll}>
        ${this._t("close_all")}
      </button>`;
  }

  static styles: CSSResultGroup = css`
    :host {
      display: contents;
    }
    button {
      font: inherit;
      color: inherit;
      border: none;
      background: none;
      cursor: pointer;
      padding: 0;
    }
    button:focus-visible,
    [role="separator"]:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
    .workspace {
      position: fixed;
      z-index: 5;
      display: flex;
      box-sizing: border-box;
      color: var(--primary-text-color);
    }
    /* Beside the page, in the pane: the room the page in use gave up. */
    .workspace.split {
      top: var(--safe-area-inset-top, 0px);
      bottom: var(--safe-area-inset-bottom, 0px);
      right: calc(
        var(--safe-area-inset-right, 0px) - var(--ha-beside-inset, 0px)
      );
    }
    .workspace.float {
      z-index: 7;
      min-width: 280px;
      min-height: 200px;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      border-radius: var(--ha-border-radius-3xl);
      overflow: hidden;
      resize: both;
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.28);
      background: var(--ha-color-surface-low, var(--card-background-color));
    }
    /* On a narrow window: a sheet from the bottom, or only its handle. */
    .workspace.sheet {
      z-index: 8;
      left: 0;
      right: 0;
      bottom: var(--safe-area-inset-bottom, 0px);
      flex-direction: column;
      border-radius: var(--ha-border-radius-4xl) var(--ha-border-radius-4xl) 0 0;
      background: var(--ha-color-surface-low, var(--card-background-color));
      box-shadow: 0 -10px 40px rgba(0, 0, 0, 0.25);
    }
    .workspace.sheet.open {
      bottom: 0;
      height: 72%;
    }
    .workspace.sheet:not(.open) .frames {
      display: none;
    }
    .grab {
      display: grid;
      place-items: center;
      width: 100%;
      min-height: 24px;
      padding-top: var(--ha-space-2);
      flex: none;
    }
    .grab-bar {
      width: 36px;
      height: 4px;
      border-radius: 2px;
      background: var(--divider-color);
    }
    .sash {
      position: relative;
      flex: none;
      width: 8px;
      cursor: col-resize;
      display: grid;
      place-items: center;
      touch-action: none;
      background: var(
        --ha-color-surface-lower,
        var(--secondary-background-color)
      );
    }
    /* A 48 px wide target for touch, while the line stays 8 px. */
    .sash::before {
      content: "";
      position: absolute;
      inset: 0 -20px;
    }
    .sash::after {
      content: "";
      width: 3px;
      height: 36px;
      border-radius: 2px;
      background: var(--divider-color);
    }
    .side {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      background: var(--ha-color-surface-low, var(--card-background-color));
    }
    .workspace.split .side {
      border-inline-start: 1px solid var(--divider-color);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--ha-space-1);
      min-height: 56px;
      padding: var(--ha-space-1) var(--ha-space-2) 0;
      background: var(
        --ha-color-surface-lower,
        var(--secondary-background-color)
      );
      flex: none;
    }
    .workspace.sheet .head {
      background: none;
    }
    .workspace.float .head {
      cursor: move;
      touch-action: none;
    }
    .tabs {
      display: flex;
      align-items: flex-end;
      gap: var(--ha-space-1);
      min-width: 0;
      overflow-x: auto;
      scrollbar-width: thin;
      align-self: stretch;
    }
    .grow {
      flex: 1;
    }
    .dt {
      display: flex;
      align-items: center;
      gap: var(--ha-space-1);
      min-height: 48px;
      padding: 0 var(--ha-space-1) 0 var(--ha-space-3);
      border-radius: var(--ha-border-radius-lg) var(--ha-border-radius-lg) 0 0;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      white-space: nowrap;
      flex: none;
    }
    .dt.on {
      background: var(--card-background-color);
      color: var(--primary-text-color);
      font-weight: var(--ha-font-weight-medium);
    }
    .tab-name {
      min-height: 48px;
      max-width: 220px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .xl {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-height: 40px;
      min-width: 48px;
      padding: 0 var(--ha-space-2);
      border-radius: var(--ha-border-radius-md);
      font-size: var(--ha-font-size-xs);
      color: var(--secondary-text-color);
      --mdc-icon-size: 14px;
      justify-content: center;
    }
    .xl:hover,
    .icon:hover,
    .text:hover {
      background: var(--ha-color-fill-neutral-quiet-resting);
    }
    .icon {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: var(--ha-border-radius-circle);
      color: var(--secondary-text-color);
      flex: none;
      --mdc-icon-size: 20px;
    }
    .icon.move {
      cursor: move;
    }
    .text {
      min-height: 48px;
      padding: 0 var(--ha-space-3);
      border-radius: var(--ha-border-radius-pill);
      color: var(--primary-color);
      font-weight: var(--ha-font-weight-medium);
      white-space: nowrap;
      flex: none;
    }
    .frames {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      background: var(--card-background-color);
    }
    .frames.stacked {
      display: grid;
    }
    iframe {
      flex: 1;
      display: block;
      width: 100%;
      height: 100%;
      min-height: 0;
      border: 0;
      background: var(--primary-background-color);
    }
    iframe.hidden {
      display: none;
    }
    /* While a divider or the floating page moves, the frames do not take the
       pointer, so the move keeps going over them. */
    .dragging iframe {
      pointer-events: none;
    }
    .split-sash {
      position: relative;
      cursor: row-resize;
      display: grid;
      place-items: center;
      touch-action: none;
      background: var(
        --ha-color-surface-lower,
        var(--secondary-background-color)
      );
    }
    .split-sash::before {
      content: "";
      position: absolute;
      inset: -20px 0;
    }
    .split-sash::after {
      content: "";
      width: 36px;
      height: 3px;
      border-radius: 2px;
      background: var(--divider-color);
    }
    .visually-hidden {
      position: fixed;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    @media (prefers-reduced-motion: no-preference) {
      .workspace.float,
      .workspace.sheet {
        animation: pop var(--ha-animation-duration-normal, 250ms)
          cubic-bezier(0.2, 0, 0, 1) both;
      }
      .dragging {
        animation: none !important;
      }
    }
    @keyframes pop {
      from {
        opacity: 0;
        transform: scale(0.96);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-beside-pages": HaBesidePages;
  }
}
