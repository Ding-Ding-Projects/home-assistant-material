import type { ContextType } from "@lit/context";
import {
  mdiArrowDown,
  mdiArrowUp,
  mdiClose,
  mdiContrastCircle,
  mdiDelete,
  mdiEye,
  mdiEyeOff,
  mdiGradientHorizontal,
  mdiImage,
  mdiLock,
  mdiLockOpenVariantOutline,
  mdiPalette,
  mdiPlus,
  mdiRestore,
  mdiUndo,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { classMap } from "lit/directives/class-map";
import { styleMap } from "lit/directives/style-map";
import {
  appearanceChoiceCount,
  choiceFor,
  resetAllAppearance,
  updateChoice,
} from "../../common/appearance/appearance-session";
import type {
  AppearanceScope,
  BlendMode,
  ElementAppearance,
  FillLayer,
} from "../../common/appearance/element-appearance";
import {
  APPEARANCE_LIMITS,
  BLEND_MODES,
  composedParent,
  contrastRatio,
  cssColorToHex,
  elementPath,
  hasDroppedOutsideImages,
  isAKind,
  isEmptyAppearance,
  isSafeImageUrl,
  kindLabel,
  normalizeAppearance,
} from "../../common/appearance/element-appearance";
import { appearanceSync } from "../../common/appearance/appearance-sync";
import { consume } from "../../common/decorators/consume";
import {
  isUnlocked,
  setLockLocalize,
  subscribeUnlocks,
} from "../../common/locks/element-lock-session";
import {
  isLocked,
  readLocks,
  subscribeLocks,
} from "../../common/locks/element-locks";
import { valueLockKey } from "../../common/locks/value-locks";
import type { LocalizeKeys } from "../../common/translations/localize";
import { internationalizationContext } from "../../data/context";
import "../instance-sync/ha-instance-sync-status";
import "../ha-select";
import type { HaSelect, HaSelectSelectEvent } from "../ha-select";
import "../ha-slider";
import type { HaSlider } from "../ha-slider";
import "../ha-svg-icon";
import "../ha-switch";
import type { HaSwitch } from "../ha-switch";
import "../input/ha-input";
import type { HaInput } from "../input/ha-input";
import {
  CHARACTER_SWITCHES,
  FONT_WEIGHTS,
  isTextTooSmall,
  MIN_READABLE_FONT_SIZE,
  TEXT_ALIGNMENTS,
  TEXT_TRANSFORMS,
  TYPE_RANGES,
  typefaceChoices,
} from "./appearance-type-fields";
import "./ha-appearance-color-picker";

/** The value of the "from the theme" choice in a select. */
const UNSET = "__unset";

const APPEARANCE_TABS = ["type", "fills", "colour", "shape"] as const;

type AppearanceTab = (typeof APPEARANCE_TABS)[number];

type ScalarKey = Exclude<keyof ElementAppearance, "layers">;

type RangeKey =
  | "radius"
  | "borderWidth"
  | "zoom"
  | "opacity"
  | "lineHeight"
  | "letterSpacing"
  | "maxLines";

type SelectKey =
  "fontFamily" | "fontWeight" | "shadow" | "textTransform" | "textAlign";

// A drag is applied and stored at most this often (milliseconds), and once
// more when it ends.
const APPLY_INTERVAL = 250;

/**
 * The appearance editor for one element.
 *
 * It opens beside the element that was picked. The row of names at the top
 * is the element and what contains it, so the choice can be moved outward
 * to the card, the section or the page. A choice applies to this one element
 * or to every element of the same kind, and is saved in this browser as it
 * is made. Undo steps back; Reset returns the element to the theme.
 */
@customElement("ha-appearance-editor")
export class HaAppearanceEditor extends LitElement {
  /** The picked element first, then what contains it. */
  @property({ attribute: false }) public chain: HTMLElement[] = [];

  @state()
  @consume({ context: internationalizationContext, subscribe: true })
  private _i18n?: ContextType<typeof internationalizationContext>;

  @state() private _index = 0;

  @state() private _scope: AppearanceScope = "element";

  @state() private _appearance: ElementAppearance = {};

  @state() private _selectedLayer = 0;

  @state() private _undo: ElementAppearance[] = [];

  @state() private _outline: Record<string, string> = {};

  @state() private _side: "left" | "right" = "right";

  @state() private _urlError = false;

  @state() private _tab: AppearanceTab = "type";

  @query("#panel") private _panel?: HTMLElement;

  @query("#outline") private _outlineBox?: HTMLElement;

  private _lastUndoKey = "";

  private _lastUndoTime = 0;

  private _timer?: number;

  private _applyTimer?: number;

  private _applyPending = false;

  private _applyTarget?: {
    element: HTMLElement;
    scope: AppearanceScope;
    appearance: ElementAppearance;
  };

  private get _element(): HTMLElement | undefined {
    return this.chain[this._index];
  }

  /** Opens the editor for a chain of elements, starting at `index`. */
  public show(
    chain: HTMLElement[],
    index = 0,
    scope: AppearanceScope = "element"
  ) {
    this.chain = chain;
    this._index = Math.min(index, Math.max(0, chain.length - 1));
    this._scope = scope;
    this._load();
    this.updateComplete.then(() => {
      [this._outlineBox, this._panel].forEach((box) => {
        if (box && !box.matches(":popover-open")) {
          box.showPopover();
        }
      });
      this._follow();
      this._panel?.querySelector<HTMLElement>("button.close")?.focus();
    });
    window.clearInterval(this._timer);
    this._timer = window.setInterval(this._follow, 250);
  }

  public close() {
    this._flushPersist();
    window.clearInterval(this._timer);
    this._timer = undefined;
    [this._panel, this._outlineBox].forEach((box) => {
      if (box?.matches(":popover-open")) {
        box.hidePopover();
      }
    });
  }

  public get open(): boolean {
    return !!this._panel?.matches(":popover-open");
  }

  public connectedCallback() {
    super.connectedCallback();
    // A lock made or opened somewhere else changes what can be edited here.
    this._stopLocks = subscribeLocks(() => this.requestUpdate());
    this._stopUnlocks = subscribeUnlocks(() => this.requestUpdate());
  }

  private _stopLocks?: () => void;

  private _stopUnlocks?: () => void;

  public disconnectedCallback() {
    super.disconnectedCallback();
    this._stopLocks?.();
    this._stopUnlocks?.();
    this._flushPersist();
    window.clearInterval(this._timer);
  }

  // ---- Locks on single values ----

  /** The key of the lock on one value of what is being edited. */
  private _valueKey(field: string): string | undefined {
    const element = this._element;
    if (!element) {
      return undefined;
    }
    return valueLockKey({
      page: window.location.pathname,
      subject:
        this._scope === "kind"
          ? `kind:${element.localName}`
          : elementPath(element),
      field,
    });
  }

  /** Whether a value is locked and not opened: it cannot be changed now. */
  private _valueLocked(field: string): boolean {
    const key = this._valueKey(field);
    return !!key && isLocked(readLocks(), key) && !isUnlocked(key);
  }

  private _valueLockPressed(ev: Event) {
    const button = ev.currentTarget as HTMLElement & { key: ScalarKey };
    const key = this._valueKey(button.key);
    if (!key) {
      return;
    }
    if (this._i18n) {
      setLockLocalize(this._i18n.localize);
    }
    const name = this._l(`field_${button.key}`);
    if (isLocked(readLocks(), key)) {
      void import("../locks/ha-lock-prompt").then(({ openLockPrompt }) =>
        openLockPrompt(key, button, {
          returnTo: button,
          title: this._l("unlock_value", { name }),
        })
      );
      return;
    }
    void import("../locks/ha-lock-wizard").then(({ openLockWizard }) =>
      openLockWizard({
        key,
        label: this._l("lock_value_label", { name }),
        anchor: button,
        page: document.title,
        onStartDefault: false,
      })
    );
  }

  protected willUpdate(changed: PropertyValues) {
    if (changed.has("_index") || changed.has("_scope")) {
      if (this._scope === "kind" && this._element && !isAKind(this._element)) {
        this._scope = "element";
      }
      this._load();
    }
  }

  private _syncLocalize = (key: string): string =>
    this._i18n?.localize(key as LocalizeKeys) || key;

  private _l(key: string, values?: Record<string, string | number>): string {
    return (
      this._i18n?.localize(
        `ui.appearance_editor.${key}` as LocalizeKeys,
        values
      ) || key
    );
  }

  private _load() {
    this._flushPersist();
    const element = this._element;
    this._appearance = element ? choiceFor(element, this._scope) : {};
    this._selectedLayer = 0;
    this._undo = [];
    this._urlError = false;
  }

  // Keeps the outline on the element while the page scrolls or changes, and
  // keeps the panel off the element where there is room.
  private _follow = () => {
    const element = this._element;
    if (!element?.isConnected) {
      this._outline = { display: "none" };
      return;
    }
    const rect = element.getBoundingClientRect();
    this._outline = {
      left: `${rect.left - 3}px`,
      top: `${rect.top - 3}px`,
      width: `${rect.width + 6}px`,
      height: `${rect.height + 6}px`,
    };
    this._side =
      rect.left + rect.width / 2 > window.innerWidth / 2 ? "left" : "right";
  };

  private _commit(next: ElementAppearance, undoKey: string) {
    const element = this._element;
    if (!element) {
      return;
    }
    const now = Date.now();
    // Dragging a slider or a colour sends many changes; they are one step.
    if (undoKey !== this._lastUndoKey || now - this._lastUndoTime > 800) {
      this._undo = [...this._undo.slice(-49), this._appearance];
    }
    this._lastUndoKey = undoKey;
    this._lastUndoTime = now;
    this._appearance = normalizeAppearance(next);
    this._applyTarget = {
      element,
      scope: this._scope,
      appearance: this._appearance,
    };
    this._schedulePersist();
  }

  // Applying a choice also stores it, so a drag that sends many changes is
  // applied at most every APPLY_INTERVAL ms, and the last value is applied at
  // once when the drag ends (the picker's committed event), the panel closes or
  // an undo happens.
  private _schedulePersist() {
    if (this._applyTimer === undefined) {
      this._persistNow();
      this._applyTimer = window.setTimeout(() => {
        this._applyTimer = undefined;
        if (this._applyPending) {
          this._persistNow();
        }
      }, APPLY_INTERVAL);
    } else {
      this._applyPending = true;
    }
  }

  private _persistNow() {
    this._applyPending = false;
    const target = this._applyTarget;
    if (target) {
      updateChoice(target.element, target.scope, target.appearance);
    }
  }

  private _flushPersist = () => {
    window.clearTimeout(this._applyTimer);
    this._applyTimer = undefined;
    if (this._applyPending) {
      this._persistNow();
    }
  };

  private _dropPending() {
    window.clearTimeout(this._applyTimer);
    this._applyTimer = undefined;
    this._applyPending = false;
  }

  private _set<K extends ScalarKey>(key: K, value: ElementAppearance[K]) {
    if (this._valueLocked(key)) {
      // A locked value stays as it is until the lock is opened.
      this.requestUpdate();
      return;
    }
    const next = { ...this._appearance };
    if (value === undefined) {
      delete next[key];
    } else {
      next[key] = value;
    }
    this._commit(next, key);
  }

  private _setLayers(layers: FillLayer[], undoKey: string) {
    const next = { ...this._appearance };
    if (layers.length) {
      next.layers = layers;
    } else {
      delete next.layers;
    }
    this._commit(next, undoKey);
  }

  protected render(): TemplateResult {
    const element = this._element;
    return html`
      <div
        id="outline"
        popover="manual"
        aria-hidden="true"
        style=${styleMap(this._outline)}
      ></div>
      <div
        id="panel"
        popover="manual"
        role="dialog"
        aria-label=${this._l("title")}
        class=${this._side}
        @keydown=${this._keydown}
      >
        <header>
          <div class="heading">
            <span class="title">${this._l("title")}</span>
            <span class="subtitle"
              >${element ? this._describe(element) : ""}</span
            >
          </div>
          <button
            class="icon"
            ?disabled=${!this._undo.length}
            aria-label=${this._l("undo")}
            title=${this._l("undo")}
            @click=${this._undoStep}
          >
            <ha-svg-icon .path=${mdiUndo}></ha-svg-icon>
          </button>
          <button
            class="icon close"
            aria-label=${this._l("close")}
            title=${this._l("close")}
            @click=${this.close}
          >
            <ha-svg-icon .path=${mdiClose}></ha-svg-icon>
          </button>
        </header>
        <div class="body">
          ${this._renderChain()} ${this._renderScope()} ${this._renderTabs()}
          <div
            class="tabpanel"
            id="appearance-tabpanel"
            role="tabpanel"
            aria-labelledby="appearance-tab-${this._tab}"
          >
            ${
              this._tab === "type"
                ? this._renderText()
                : this._tab === "fills"
                  ? this._renderFill()
                  : this._tab === "colour"
                    ? html`${this._renderAccent()} ${this._renderContrast()}`
                    : html`${this._renderShape()} ${this._renderSize()}`
            }
          </div>
        </div>
        <footer>
          <span class="note"
            >${this._l("saved_note", { count: appearanceChoiceCount() })}</span
          >
          <ha-instance-sync-status
            .sync=${appearanceSync}
            .localize=${this._syncLocalize}
          ></ha-instance-sync-status>
          <button
            class="text"
            ?disabled=${isEmptyAppearance(this._appearance)}
            @click=${this._reset}
          >
            <ha-svg-icon .path=${mdiRestore}></ha-svg-icon>
            ${this._l("reset")}
          </button>
          <button
            class="text danger"
            ?disabled=${!appearanceChoiceCount()}
            @click=${this._resetEverything}
          >
            ${this._l("reset_all")}
          </button>
        </footer>
      </div>
    `;
  }

  private _describe(element: HTMLElement): string {
    const label =
      element.getAttribute("aria-label") ||
      (element as HTMLElement & { label?: unknown }).label;
    const kind = kindLabel(element.localName);
    return typeof label === "string" && label.trim()
      ? `${kind}, ${label.trim().slice(0, 60)}`
      : kind;
  }

  private _renderChain() {
    if (this.chain.length < 2) {
      return nothing;
    }
    return html`
      <section>
        <span class="label" id="chain-label">${this._l("chain_label")}</span>
        <div class="chips" role="radiogroup" aria-labelledby="chain-label">
          ${this.chain.map(
            (element, index) => html`
              <button
                class=${classMap({ chip: true, on: index === this._index })}
                role="radio"
                aria-checked=${index === this._index ? "true" : "false"}
                .index=${index}
                @click=${this._pickIndex}
              >
                ${kindLabel(element.localName)}
              </button>
            `
          )}
        </div>
      </section>
    `;
  }

  // Type, Fills, Colour and Shape are tabs; the edited element stays the
  // live sample, since every change is applied to it as it is made.
  private _renderTabs() {
    return html`
      <div
        class="tabs"
        role="tablist"
        aria-label=${this._l("tabs_label")}
        @keydown=${this._tabKeydown}
      >
        ${APPEARANCE_TABS.map(
          (tab) => html`
            <button
              class=${classMap({ tab: true, on: tab === this._tab })}
              id="appearance-tab-${tab}"
              role="tab"
              aria-selected=${tab === this._tab ? "true" : "false"}
              aria-controls="appearance-tabpanel"
              tabindex=${tab === this._tab ? "0" : "-1"}
              .tab=${tab}
              @click=${this._pickTab}
            >
              ${this._l(`tab_${tab}`)}
            </button>
          `
        )}
      </div>
    `;
  }

  private _pickTab(ev: Event) {
    this._tab = (ev.currentTarget as HTMLElement & { tab: AppearanceTab }).tab;
  }

  private _tabKeydown(ev: KeyboardEvent) {
    const step =
      ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : undefined;
    const home = ev.key === "Home";
    const end = ev.key === "End";
    if (step === undefined && !home && !end) {
      return;
    }
    ev.preventDefault();
    const last = APPEARANCE_TABS.length - 1;
    const rtl = getComputedStyle(this).direction === "rtl";
    const index = APPEARANCE_TABS.indexOf(this._tab);
    const next = home
      ? 0
      : end
        ? last
        : Math.min(last, Math.max(0, index + (rtl ? -step! : step!)));
    this._tab = APPEARANCE_TABS[next];
    const target = (ev.currentTarget as HTMLElement).children[next];
    this.updateComplete.then(() =>
      (target as HTMLElement | undefined)?.focus()
    );
  }

  private _renderScope() {
    const kind = this._element ? kindLabel(this._element.localName) : "";
    return html`
      <section>
        <span class="label" id="scope-label">${this._l("scope_label")}</span>
        <div class="chips" role="radiogroup" aria-labelledby="scope-label">
          ${(["element", "kind"] as const).map(
            (scope) => html`
              <button
                class=${classMap({ chip: true, on: scope === this._scope })}
                role="radio"
                aria-checked=${scope === this._scope ? "true" : "false"}
                .scope=${scope}
                ?disabled=${
                  scope === "kind" &&
                  (!this._element || !isAKind(this._element))
                }
                @click=${this._pickScope}
              >
                ${this._l(`scope_${scope}`, { kind })}
              </button>
            `
          )}
        </div>
      </section>
    `;
  }

  // ---- Fill ----

  private _layerSummary(layer: FillLayer): string {
    if (layer.type === "color") {
      return layer.color;
    }
    if (layer.type === "gradient") {
      return this._l("gradient_summary", {
        angle: layer.angle,
        from: layer.from,
        to: layer.to,
      });
    }
    return layer.url.startsWith("data:")
      ? this._l("picture_embedded")
      : layer.url.slice(0, 40);
  }

  private _layerSwatch(layer: FillLayer): Record<string, string> {
    if (layer.type === "color") {
      return { background: layer.color };
    }
    if (layer.type === "gradient") {
      return {
        background: `linear-gradient(${layer.angle}deg, ${layer.from}, ${layer.to})`,
      };
    }
    return {};
  }

  private _renderFill() {
    const layers = this._appearance.layers ?? [];
    const selected = layers[this._selectedLayer];
    return html`
      <section>
        <div class="section-head">
          <span class="label">${this._l("fill")}</span>
          <span class="hint">${this._l("fill_hint")}</span>
        </div>
        ${
          hasDroppedOutsideImages()
            ? html`<p class="hint" role="note">
                ${this._l("picture_outside_removed")}
              </p>`
            : nothing
        }
        ${
          layers.length
            ? html`<ul class="layers">
                ${layers.map(
                  (layer, index) => html`
                    <li
                      class=${classMap({
                        layer: true,
                        on: index === this._selectedLayer,
                        hidden: !layer.visible,
                      })}
                    >
                      <button
                        class="icon"
                        .index=${index}
                        aria-pressed=${layer.visible ? "true" : "false"}
                        aria-label=${this._l(
                          layer.visible ? "layer_hide" : "layer_show"
                        )}
                        title=${this._l(
                          layer.visible ? "layer_hide" : "layer_show"
                        )}
                        @click=${this._toggleLayer}
                      >
                        <ha-svg-icon
                          .path=${layer.visible ? mdiEye : mdiEyeOff}
                        ></ha-svg-icon>
                      </button>
                      <button
                        class="layer-main"
                        .index=${index}
                        aria-pressed=${
                          index === this._selectedLayer ? "true" : "false"
                        }
                        @click=${this._selectLayer}
                      >
                        <span
                          class="swatch"
                          style=${styleMap(this._layerSwatch(layer))}
                        >
                          ${
                            layer.type === "image"
                              ? html`<ha-svg-icon
                                  .path=${mdiImage}
                                ></ha-svg-icon>`
                              : nothing
                          }
                        </span>
                        <span class="layer-text">
                          <span>${this._l(`layer_${layer.type}`)}</span>
                          <span class="hint">${this._layerSummary(layer)}</span>
                        </span>
                        <span class="hint"
                          >${Math.round(layer.opacity * 100)}%</span
                        >
                      </button>
                      <button
                        class="icon"
                        .index=${index}
                        .delta=${-1}
                        ?disabled=${index === 0}
                        aria-label=${this._l("layer_up")}
                        title=${this._l("layer_up")}
                        @click=${this._moveLayer}
                      >
                        <ha-svg-icon .path=${mdiArrowUp}></ha-svg-icon>
                      </button>
                      <button
                        class="icon"
                        .index=${index}
                        .delta=${1}
                        ?disabled=${index === layers.length - 1}
                        aria-label=${this._l("layer_down")}
                        title=${this._l("layer_down")}
                        @click=${this._moveLayer}
                      >
                        <ha-svg-icon .path=${mdiArrowDown}></ha-svg-icon>
                      </button>
                      <button
                        class="icon"
                        .index=${index}
                        aria-label=${this._l("layer_remove")}
                        title=${this._l("layer_remove")}
                        @click=${this._removeLayer}
                      >
                        <ha-svg-icon .path=${mdiDelete}></ha-svg-icon>
                      </button>
                    </li>
                  `
                )}
              </ul>`
            : html`<p class="hint">${this._l("fill_empty")}</p>`
        }
        ${selected ? this._renderLayerDetail(selected) : nothing}
        <div class="chips">
          ${(
            [
              ["color", mdiPalette],
              ["gradient", mdiGradientHorizontal],
              ["image", mdiImage],
            ] as const
          ).map(
            ([type, icon]) => html`
              <button
                class="chip"
                .layerType=${type}
                ?disabled=${layers.length >= APPEARANCE_LIMITS.layers}
                @click=${this._addLayer}
              >
                <ha-svg-icon .path=${mdiPlus}></ha-svg-icon>
                <ha-svg-icon .path=${icon}></ha-svg-icon>
                ${this._l(`layer_${type}`)}
              </button>
            `
          )}
        </div>
      </section>
    `;
  }

  private _renderLayerDetail(layer: FillLayer) {
    return html`
      <div class="detail">
        ${
          layer.type === "color"
            ? this._colorField(this._l("colour"), layer.color, "color")
            : nothing
        }
        ${
          layer.type === "gradient"
            ? html`
                ${this._colorField(this._l("gradient_from"), layer.from, "from")}
                ${this._colorField(this._l("gradient_to"), layer.to, "to")}
                <div class="row">
                  <span>${this._l("gradient_angle")}</span>
                  <ha-slider
                    .min=${0}
                    .max=${360}
                    .step=${5}
                    .value=${layer.angle}
                    .field=${"angle"}
                    aria-label=${this._l("gradient_angle")}
                    @change=${this._layerNumber}
                  ></ha-slider>
                  <output>${layer.angle}°</output>
                </div>
              `
            : nothing
        }
        ${
          layer.type === "image"
            ? html`
                <div class="row stacked">
                  <ha-input
                    appearance="outlined"
                    type="url"
                    .label=${this._l("picture_url")}
                    .invalid=${this._urlError}
                    .maxlength=${APPEARANCE_LIMITS.url}
                    .value=${layer.url}
                    @change=${this._layerUrl}
                  ></ha-input>
                </div>
                ${
                  this._urlError
                    ? html`<p class="error" role="alert">
                        ${this._l("picture_url_error")}
                      </p>`
                    : nothing
                }
                <div class="row">
                  <span>${this._l("picture_size")}</span>
                  <ha-select
                    .field=${"size"}
                    aria-label=${this._l("picture_size")}
                    .value=${layer.size}
                    .options=${(["cover", "contain", "auto"] as const).map(
                      (size) => ({
                        value: size,
                        label: this._l(`picture_size_${size}`),
                      })
                    )}
                    @selected=${this._layerText}
                  ></ha-select>
                </div>
                <div class="row">
                  <span>${this._l("picture_position")}</span>
                  <ha-select
                    .field=${"position"}
                    aria-label=${this._l("picture_position")}
                    .value=${layer.position}
                    .options=${(
                      ["center", "top", "bottom", "left", "right"] as const
                    ).map((position) => ({
                      value: position,
                      label: this._l(`position_${position}`),
                    }))}
                    @selected=${this._layerText}
                  ></ha-select>
                </div>
                <div class="row">
                  <span>${this._l("picture_repeat")}</span>
                  <ha-switch
                    .checked=${layer.repeat}
                    aria-label=${this._l("picture_repeat")}
                    @change=${this._layerRepeat}
                  ></ha-switch>
                </div>
              `
            : nothing
        }
        ${
          layer.type !== "image"
            ? html`<div class="row">
                <span>${this._l("opacity")}</span>
                <ha-slider
                  .min=${0}
                  .max=${100}
                  .step=${5}
                  .value=${Math.round(layer.opacity * 100)}
                  .field=${"opacity"}
                  aria-label=${this._l("opacity")}
                  @change=${this._layerNumber}
                ></ha-slider>
                <output>${Math.round(layer.opacity * 100)}%</output>
              </div>`
            : nothing
        }
        <div class="row">
          <span>${this._l("blend")}</span>
          <ha-select
            aria-label=${this._l("blend")}
            .value=${layer.blend}
            .options=${BLEND_MODES.map((blend) => ({
              value: blend,
              label: this._l(`blend_${blend.replace("-", "_")}`),
            }))}
            @selected=${this._layerBlend}
          ></ha-select>
        </div>
      </div>
    `;
  }

  // A fill colour sits behind the text, so it is read against the text.
  private _colorField(label: string, value: string, field: string) {
    return html`<div class="row colour">
      <span>${label}</span>
      <ha-appearance-color-picker
        .label=${label}
        .value=${value}
        .field=${field}
        .contrastWith=${this._textHex()}
        .contrastName=${this._l("picker_the_text")}
        @appearance-color-changed=${this._layerColor}
        @appearance-color-committed=${this._flushPersist}
      ></ha-appearance-color-picker>
    </div>`;
  }

  private _textHex(): string | undefined {
    return (
      this._appearance.textColor ??
      (this._element
        ? cssColorToHex(getComputedStyle(this._element).color)
        : undefined)
    );
  }

  // ---- Text, shape, accent, size ----

  private _scalarColor(key: "textColor" | "accentColor" | "borderColor") {
    const value = this._appearance[key];
    return html`<div class="row colour">
      <span>${this._l(`field_${key}`)}</span>
      <ha-appearance-color-picker
        .label=${this._l(`field_${key}`)}
        .value=${value}
        .key=${key}
        .contrastWith=${this._backgroundColor()}
        .contrastName=${this._l("picker_the_background")}
        ?inert=${this._valueLocked(key)}
        @appearance-color-changed=${this._scalarColorChanged}
        @appearance-color-committed=${this._flushPersist}
      ></ha-appearance-color-picker>
      ${this._clearButton(key)}
    </div>`;
  }

  private _clearButton(key: ScalarKey) {
    const stored = this._valueKey(key);
    const locked = !!stored && isLocked(readLocks(), stored);
    const name = this._l(`field_${key}`);
    const label = locked
      ? this._l("unlock_value", { name })
      : this._l("lock_value", { name });
    return html`${
      this._appearance[key] === undefined || this._valueLocked(key)
        ? nothing
        : html`<button
            class="icon small"
            .key=${key}
            aria-label=${this._l("use_theme")}
            title=${this._l("use_theme")}
            @click=${this._clearScalar}
          >
            <ha-svg-icon .path=${mdiRestore}></ha-svg-icon>
          </button>`
    }${
      stored
        ? html`<button
            class=${classMap({ icon: true, small: true, "value-lock": true, on: locked })}
            .key=${key}
            aria-label=${label}
            aria-pressed=${locked ? "true" : "false"}
            title=${label}
            @click=${this._valueLockPressed}
          >
            <ha-svg-icon
              .path=${locked ? mdiLock : mdiLockOpenVariantOutline}
            ></ha-svg-icon>
          </button>`
        : nothing
    }`;
  }

  private _scalarRange(
    key: RangeKey,
    min: number,
    max: number,
    step: number,
    fallback: number,
    format: (value: number) => string,
    scale = 1
  ) {
    const value = this._appearance[key];
    return html`<div class="row">
      <span>${this._l(`field_${key}`)}</span>
      <ha-slider
        aria-label=${this._l(`field_${key}`)}
        .min=${min}
        .max=${max}
        .step=${step}
        .value=${(value ?? fallback) * scale}
        .key=${key}
        .scale=${scale}
        ?inert=${this._valueLocked(key)}
        @change=${this._scalarRangeChanged}
      ></ha-slider>
      <output
        >${value === undefined ? this._l("from_theme") : format(value)}</output
      >
      ${this._clearButton(key)}
    </div>`;
  }

  private _typefaceOptions() {
    const options = [
      { value: UNSET, label: this._l("from_theme") },
      ...typefaceChoices().map((choice) => ({
        value: choice.key,
        label: choice.name,
      })),
    ];
    const current = this._appearance.fontFamily;
    // A typeface stored by an earlier version stays selectable.
    if (current && !options.some((option) => option.value === current)) {
      options.push({ value: current, label: current });
    }
    return options;
  }

  private _selectRow(
    key: SelectKey,
    value: string,
    options: { value: string; label: string }[]
  ) {
    return html`<div class="row">
      <span>${this._l(`field_${key}`)}</span>
      <ha-select
        .key=${key}
        aria-label=${this._l(`field_${key}`)}
        .value=${value}
        .options=${options}
        ?inert=${this._valueLocked(key)}
        @selected=${this._scalarSelect}
      ></ha-select>
      ${this._clearButton(key)}
    </div>`;
  }

  // The size text is drawn at is the element's own size times the size choice.
  private _renderSmallTextWarning() {
    const element = this._element;
    if (!element) {
      return nothing;
    }
    const base = parseFloat(getComputedStyle(element).fontSize);
    if (!isTextTooSmall(base, this._appearance.zoom ?? 1)) {
      return nothing;
    }
    return html`<p class="contrast low" role="status">
      <ha-svg-icon .path=${mdiContrastCircle}></ha-svg-icon>
      ${this._l("small_text_warning", { size: MIN_READABLE_FONT_SIZE })}
    </p>`;
  }

  private _renderText() {
    const { lineHeight, letterSpacing, maxLines } = TYPE_RANGES;
    return html`
      <section class="type-fields">
        <span class="label">${this._l("text")}</span>
        ${this._scalarColor("textColor")}
        ${this._selectRow(
          "fontFamily",
          this._appearance.fontFamily ?? UNSET,
          this._typefaceOptions()
        )}
        ${this._selectRow(
          "fontWeight",
          String(this._appearance.fontWeight ?? UNSET),
          [
            { value: UNSET, label: this._l("from_theme") },
            ...FONT_WEIGHTS.map((weight) => ({
              value: String(weight),
              label: this._l(`weight_${weight}`),
            })),
          ]
        )}
        ${CHARACTER_SWITCHES.map(
          (key) =>
            html`<div class="row">
              <span>${this._l(`field_${key}`)}</span>
              <ha-switch
                .checked=${this._appearance[key] === true}
                aria-label=${this._l(`field_${key}`)}
                ?inert=${this._valueLocked(key)}
                @change=${(ev: Event) =>
                  this._set(key, (ev.currentTarget as HaSwitch).checked)}
              ></ha-switch>
              ${this._clearButton(key)}
            </div>`
        )}
        ${this._scalarRange(
          "lineHeight",
          lineHeight.min,
          lineHeight.max,
          lineHeight.step,
          lineHeight.fallback,
          (value) => value.toFixed(2)
        )}
        ${this._scalarRange(
          "letterSpacing",
          letterSpacing.min,
          letterSpacing.max,
          letterSpacing.step,
          letterSpacing.fallback,
          (value) => `${value.toFixed(2)} em`
        )}
        ${this._selectRow(
          "textTransform",
          this._appearance.textTransform ?? UNSET,
          [
            { value: UNSET, label: this._l("from_theme") },
            ...TEXT_TRANSFORMS.map((transform) => ({
              value: transform,
              label: this._l(`transform_${transform}`),
            })),
          ]
        )}
        ${this._selectRow("textAlign", this._appearance.textAlign ?? UNSET, [
          { value: UNSET, label: this._l("from_theme") },
          ...TEXT_ALIGNMENTS.map((align) => ({
            value: align,
            label: this._l(`align_${align}`),
          })),
        ])}
        ${this._scalarRange(
          "maxLines",
          maxLines.min,
          maxLines.max,
          maxLines.step,
          maxLines.fallback,
          (value) => this._l("lines_value", { count: value })
        )}
        ${this._renderSmallTextWarning()}
      </section>
    `;
  }

  private _renderShape() {
    return html`
      <section>
        <span class="label">${this._l("shape")}</span>
        ${this._scalarRange(
          "radius",
          0,
          APPEARANCE_LIMITS.radius,
          2,
          24,
          (value) => `${value} px`
        )}
        ${this._scalarRange(
          "borderWidth",
          0,
          APPEARANCE_LIMITS.borderWidth,
          1,
          0,
          (value) => `${value} px`
        )}
        ${this._scalarColor("borderColor")}
        <div class="row">
          <span>${this._l("field_shadow")}</span>
          <ha-select
            .key=${"shadow"}
            aria-label=${this._l("field_shadow")}
            .value=${String(this._appearance.shadow ?? UNSET)}
            .options=${[
              { value: UNSET, label: this._l("from_theme") },
              ...[0, 1, 2, 3].map((level) => ({
                value: String(level),
                label: this._l(`shadow_${level}`),
              })),
            ]}
            ?inert=${this._valueLocked("shadow")}
            @selected=${this._scalarSelect}
          ></ha-select>
          ${this._clearButton("shadow")}
        </div>
      </section>
    `;
  }

  private _renderAccent() {
    return html`
      <section>
        <span class="label">${this._l("accent")}</span>
        ${this._scalarColor("accentColor")}
      </section>
    `;
  }

  private _renderSize() {
    return html`
      <section>
        <span class="label">${this._l("size")}</span>
        ${this._scalarRange(
          "zoom",
          APPEARANCE_LIMITS.zoomMin * 100,
          APPEARANCE_LIMITS.zoomMax * 100,
          5,
          1,
          (value) => `${Math.round(value * 100)}%`,
          100
        )}
        ${this._scalarRange(
          "opacity",
          APPEARANCE_LIMITS.opacityMin * 100,
          100,
          5,
          1,
          (value) => `${Math.round(value * 100)}%`,
          100
        )}
      </section>
    `;
  }

  // The colour behind the text: the top opaque colour layer, or the first
  // solid background found walking outward from the element.
  private _backgroundColor(): string | undefined {
    const top = (this._appearance.layers ?? []).find(
      (layer) => layer.visible && layer.type === "color" && layer.opacity >= 0.5
    );
    if (top?.type === "color") {
      return top.color;
    }
    let node: Node | null | undefined = this._element;
    while (node) {
      if (node instanceof HTMLElement) {
        const value = cssColorToHex(getComputedStyle(node).backgroundColor);
        if (value) {
          return value;
        }
      }
      node = composedParent(node);
    }
    return undefined;
  }

  private _renderContrast() {
    const element = this._element;
    if (!element) {
      return nothing;
    }
    const text =
      this._appearance.textColor ??
      cssColorToHex(getComputedStyle(element).color);
    const background = this._backgroundColor();
    if (!text || !background) {
      return nothing;
    }
    const ratio = contrastRatio(text, background);
    const passes = ratio >= 4.5;
    return html`
      <p class=${classMap({ contrast: true, low: !passes })} role="status">
        <ha-svg-icon .path=${mdiContrastCircle}></ha-svg-icon>
        ${this._l(passes ? "contrast_pass" : "contrast_low", {
          ratio: ratio.toFixed(1),
        })}
      </p>
    `;
  }

  // ---- Handlers ----

  private _keydown(ev: KeyboardEvent) {
    ev.stopPropagation();
    if (ev.key === "Escape") {
      ev.preventDefault();
      this.close();
    } else if (
      ev.key.toLowerCase() === "z" &&
      (ev.ctrlKey || ev.metaKey) &&
      !ev.shiftKey
    ) {
      ev.preventDefault();
      this._undoStep();
    }
  }

  private _pickIndex(ev: Event) {
    this._index = (ev.currentTarget as HTMLElement & { index: number }).index;
    this.updateComplete.then(this._follow);
  }

  private _pickScope(ev: Event) {
    this._scope = (
      ev.currentTarget as HTMLElement & { scope: AppearanceScope }
    ).scope;
  }

  private _undoStep() {
    const previous = this._undo[this._undo.length - 1];
    const element = this._element;
    if (!previous || !element) {
      return;
    }
    this._dropPending();
    this._undo = this._undo.slice(0, -1);
    this._appearance = previous;
    this._lastUndoKey = "";
    updateChoice(element, this._scope, previous);
  }

  private _reset() {
    this._commit({}, "reset");
  }

  private _resetEverything() {
    this._dropPending();
    resetAllAppearance();
    this._appearance = {};
    this._undo = [];
  }

  private _clearScalar(ev: Event) {
    this._set(
      (ev.currentTarget as HTMLElement & { key: ScalarKey }).key,
      undefined
    );
  }

  private _scalarColorChanged(ev: Event) {
    const picker = ev.currentTarget as HTMLElement & {
      key: "textColor" | "accentColor" | "borderColor";
    };
    this._set(picker.key, (ev as CustomEvent<{ value: string }>).detail.value);
  }

  private _scalarRangeChanged(ev: Event) {
    const input = ev.currentTarget as HaSlider & {
      key: RangeKey;
      scale: number;
    };
    this._set(input.key, Number(input.value) / input.scale);
  }

  private _scalarSelect(ev: HaSelectSelectEvent<string>) {
    ev.stopPropagation();
    const select = ev.currentTarget as HaSelect & { key: SelectKey };
    const chosen = String(ev.detail.value);
    if (chosen === UNSET) {
      this._set(select.key, undefined);
    } else if (select.key === "fontFamily") {
      this._set("fontFamily", chosen);
    } else if (select.key === "textTransform") {
      this._set("textTransform", chosen as ElementAppearance["textTransform"]);
    } else if (select.key === "textAlign") {
      this._set("textAlign", chosen as ElementAppearance["textAlign"]);
    } else {
      this._set(select.key, Number(chosen));
    }
  }

  private _layers(): FillLayer[] {
    return [...(this._appearance.layers ?? [])];
  }

  private _replaceLayer(patch: Partial<FillLayer>, undoKey: string) {
    const layers = this._layers();
    const layer = layers[this._selectedLayer];
    if (!layer) {
      return;
    }
    layers[this._selectedLayer] = { ...layer, ...patch } as FillLayer;
    this._setLayers(layers, `layer-${this._selectedLayer}-${undoKey}`);
  }

  private _addLayer(ev: Event) {
    const type = (
      ev.currentTarget as HTMLElement & { layerType: FillLayer["type"] }
    ).layerType;
    const base = { opacity: 1, blend: "normal" as BlendMode, visible: true };
    const layer: FillLayer =
      type === "color"
        ? { ...base, type, color: "#cfe3ff" }
        : type === "gradient"
          ? { ...base, type, angle: 160, from: "#cfe3ff", to: "#ead7ff" }
          : {
              ...base,
              type,
              // A picture layer needs an address before it is valid; until
              // one is typed it holds a one-pixel clear picture.
              url: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
              size: "cover",
              position: "center",
              repeat: false,
            };
    this._selectedLayer = 0;
    this._setLayers([layer, ...this._layers()], "add");
  }

  private _selectLayer(ev: Event) {
    this._selectedLayer = (
      ev.currentTarget as HTMLElement & { index: number }
    ).index;
    this._urlError = false;
  }

  private _toggleLayer(ev: Event) {
    const index = (ev.currentTarget as HTMLElement & { index: number }).index;
    const layers = this._layers();
    layers[index] = { ...layers[index], visible: !layers[index].visible };
    this._setLayers(layers, `toggle-${index}`);
  }

  private _moveLayer(ev: Event) {
    const { index, delta } = ev.currentTarget as HTMLElement & {
      index: number;
      delta: number;
    };
    const layers = this._layers();
    const target = index + delta;
    if (target < 0 || target >= layers.length) {
      return;
    }
    [layers[index], layers[target]] = [layers[target], layers[index]];
    this._selectedLayer = target;
    this._setLayers(layers, "move");
  }

  private _removeLayer(ev: Event) {
    const index = (ev.currentTarget as HTMLElement & { index: number }).index;
    const layers = this._layers();
    layers.splice(index, 1);
    this._selectedLayer = Math.max(0, Math.min(index, layers.length - 1));
    this._setLayers(layers, "remove");
  }

  private _layerColor(ev: Event) {
    const picker = ev.currentTarget as HTMLElement & { field: string };
    this._replaceLayer(
      { [picker.field]: (ev as CustomEvent<{ value: string }>).detail.value },
      picker.field
    );
  }

  private _layerNumber(ev: Event) {
    const input = ev.currentTarget as HaSlider & { field: string };
    const value = Number(input.value);
    this._replaceLayer(
      { [input.field]: input.field === "opacity" ? value / 100 : value },
      input.field
    );
  }

  private _layerText(ev: HaSelectSelectEvent<string>) {
    ev.stopPropagation();
    const select = ev.currentTarget as HaSelect & { field: string };
    this._replaceLayer(
      { [select.field]: String(ev.detail.value) },
      select.field
    );
  }

  private _layerBlend(ev: HaSelectSelectEvent<string>) {
    ev.stopPropagation();
    this._replaceLayer(
      { blend: String(ev.detail.value) as BlendMode },
      "blend"
    );
  }

  private _layerRepeat(ev: Event) {
    this._replaceLayer(
      { repeat: (ev.currentTarget as HaSwitch).checked },
      "repeat"
    );
  }

  private _layerUrl(ev: Event) {
    const url = ((ev.currentTarget as HaInput).value ?? "").trim();
    if (!isSafeImageUrl(url)) {
      this._urlError = true;
      return;
    }
    this._urlError = false;
    this._replaceLayer({ url }, "url");
  }

  static styles: CSSResultGroup = css`
    :host {
      font-family: var(--ha-font-family-body);
    }
    [popover] {
      border: none;
      margin: 0;
      padding: 0;
      inset: auto;
    }
    #outline {
      position: fixed;
      box-sizing: border-box;
      border: 3px solid var(--primary-color);
      border-radius: var(--ha-border-radius-lg);
      background: none;
      pointer-events: none;
      overflow: visible;
    }
    #panel {
      position: fixed;
      top: var(--ha-space-4);
      bottom: var(--ha-space-4);
      width: min(400px, calc(100vw - var(--ha-space-8)));
      height: auto;
      max-height: calc(100dvh - var(--ha-space-8));
      border-radius: var(--ha-border-radius-3xl);
      background: var(--card-background-color);
      color: var(--primary-text-color);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
      overflow: hidden;
    }
    #panel:popover-open {
      display: flex;
      flex-direction: column;
    }
    #panel.right {
      right: var(--ha-space-4);
    }
    #panel.left {
      left: var(--ha-space-4);
    }
    header,
    footer {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      padding: var(--ha-space-4) var(--ha-space-4) var(--ha-space-3)
        var(--ha-space-6);
    }
    footer {
      flex-wrap: wrap;
      padding: var(--ha-space-3) var(--ha-space-6) var(--ha-space-4);
      border-top: 1px solid var(--divider-color);
    }
    .heading {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .title {
      font-size: var(--ha-font-size-xl);
      font-weight: var(--ha-font-weight-medium);
    }
    .subtitle,
    .hint,
    .note {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .note {
      flex: 1 1 100%;
      white-space: normal;
    }
    ha-instance-sync-status {
      flex: 1 1 100%;
      font-size: var(--ha-font-size-s);
    }
    .body {
      flex: 1;
      overflow-y: auto;
      padding: 0 var(--ha-space-6) var(--ha-space-4);
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-5);
    }
    /* Rows of a scrolling column keep their height instead of being squeezed. */
    .body > * {
      flex-shrink: 0;
    }
    section {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-1);
      padding: var(--ha-space-1);
      border-radius: var(--ha-border-radius-pill);
      background: var(--secondary-background-color);
      align-self: flex-start;
    }
    .tab {
      min-height: 44px;
      padding: 0 var(--ha-space-4);
      border: none;
      border-radius: var(--ha-border-radius-pill);
      background: none;
      color: var(--secondary-text-color);
      font: inherit;
      font-weight: var(--ha-font-weight-medium);
      cursor: pointer;
    }
    .tab.on {
      background: var(--card-background-color);
      color: var(--primary-text-color);
      box-shadow: var(--ha-shadow-card, none);
    }
    .tab:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .tabpanel {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-5);
    }
    .section-head {
      display: flex;
      align-items: baseline;
      gap: var(--ha-space-2);
    }
    .label {
      font-weight: var(--ha-font-weight-medium);
    }
    button {
      font: inherit;
      color: inherit;
      border: none;
      background: none;
      cursor: pointer;
      padding: 0;
    }
    button:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    button[disabled] {
      opacity: 0.4;
      cursor: default;
    }
    .icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--ha-space-10);
      height: var(--ha-space-10);
      border-radius: var(--ha-border-radius-pill);
      flex: none;
      --mdc-icon-size: 20px;
    }
    .icon.small {
      width: var(--ha-space-8);
      height: var(--ha-space-8);
      --mdc-icon-size: 18px;
    }
    .icon.value-lock.on {
      background: var(--ha-color-primary-container);
      color: var(--ha-color-on-primary-container);
    }
    .icon:hover:not([disabled]) {
      background: var(--ha-color-fill-neutral-quiet-hover);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-2);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: var(--ha-space-1);
      min-height: var(--ha-space-9);
      padding: 0 var(--ha-space-3);
      border-radius: var(--ha-border-radius-pill);
      border: 1px solid var(--outline-color);
      font-size: var(--ha-font-size-s);
      --mdc-icon-size: 16px;
    }
    .chip.on {
      border-color: transparent;
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
    }
    .text {
      display: inline-flex;
      align-items: center;
      gap: var(--ha-space-1);
      min-height: var(--ha-space-10);
      padding: 0 var(--ha-space-3);
      border-radius: var(--ha-border-radius-pill);
      color: var(--primary-color);
      font-weight: var(--ha-font-weight-medium);
      --mdc-icon-size: 18px;
    }
    .text.danger {
      color: var(--error-color);
      margin-inline-start: auto;
    }
    .layers {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-1);
    }
    .layer {
      display: flex;
      align-items: center;
      border-radius: var(--ha-border-radius-xl);
      background: var(--ha-color-fill-neutral-quiet-resting);
    }
    .layer.on {
      background: var(--ha-color-fill-primary-normal-resting);
    }
    .layer.hidden .layer-main {
      opacity: 0.55;
    }
    .layer-main {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      flex: 1;
      min-width: 0;
      min-height: var(--ha-space-12);
      text-align: start;
    }
    .layer-text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .swatch {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--ha-space-8);
      height: var(--ha-space-8);
      border-radius: var(--ha-border-radius-md);
      border: 1px solid var(--divider-color);
      flex: none;
      --mdc-icon-size: 18px;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2);
      padding: var(--ha-space-3);
      border-radius: var(--ha-border-radius-xl);
      border: 1px solid var(--divider-color);
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3);
      min-height: var(--ha-space-10);
    }
    .row > span:first-child {
      flex: 0 0 104px;
      font-size: var(--ha-font-size-s);
    }
    .row.stacked {
      flex-direction: column;
      align-items: stretch;
      gap: var(--ha-space-1);
    }
    .row.stacked > span:first-child {
      flex: none;
    }
    .row ha-slider,
    .row ha-select,
    .row ha-input {
      flex: 1;
      min-width: 0;
    }
    .row ha-slider {
      min-width: 100px;
    }
    .type-fields {
      container: appearance-type / inline-size;
    }
    @container appearance-type (max-width: 20rem) {
      .row:has(> ha-select) {
        flex-wrap: wrap;
      }
      .row:has(> ha-select) > span:first-child,
      .row > ha-select {
        flex: 0 0 100%;
        overflow-wrap: anywhere;
      }
    }
    .row.colour {
      flex-wrap: wrap;
    }
    .row.colour > span {
      flex: 1;
    }
    .row.colour ha-appearance-color-picker {
      order: 3;
      flex: 1 1 100%;
    }
    output {
      flex: 0 0 76px;
      font-size: var(--ha-font-size-s);
      color: var(--secondary-text-color);
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    .error {
      margin: 0;
      color: var(--error-color);
      font-size: var(--ha-font-size-s);
    }
    .contrast {
      display: flex;
      align-items: center;
      gap: var(--ha-space-2);
      margin: 0;
      padding: var(--ha-space-3);
      border-radius: var(--ha-border-radius-xl);
      background: var(--ha-color-fill-success-quiet-resting);
      font-size: var(--ha-font-size-s);
      --mdc-icon-size: 20px;
    }
    .contrast.low {
      background: var(--ha-color-fill-warning-quiet-resting);
    }
    /* On a phone a slider takes the full row, under its label and value. */
    @media (max-width: 600px) {
      .row:has(ha-slider) {
        flex-wrap: wrap;
      }
      .row:has(ha-slider) > span:first-child {
        flex: 1 1 0;
        min-width: 0;
      }
      .row ha-slider {
        order: 3;
        flex: 1 1 100%;
      }
    }
    /* Touch targets: every control is at least 44 px on a touch screen. */
    @media (pointer: coarse) {
      .icon,
      .icon.small {
        width: 44px;
        height: 44px;
      }
      .chip,
      .text {
        min-height: 44px;
      }
      .row ha-slider {
        min-height: 44px;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-appearance-editor": HaAppearanceEditor;
  }
}
