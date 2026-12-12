import {
  mdiCloudOutline,
  mdiImageOutline,
  mdiRefresh,
  mdiVideoOutline,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { withLanguageMode } from "../../../common/language-mode/language-mode";
import "../../../components/ha-button";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import { getSignedPath } from "../../../data/auth";
import type { RecordingLibraryItem } from "../../../data/camera_recording";
import {
  libraryItemPath,
  libraryPreviewPath,
} from "../../../data/camera_recording";
import type { HomeAssistant } from "../../../types";

/**
 * Stills load a few at a time. A still of a recording kept only at the
 * destination may first have to be fetched from there, and the browser has
 * only a few connections to this system, which the player needs too.
 */
class StillQueue {
  private _running = 0;

  private _waiting: (() => void)[] = [];

  constructor(private readonly _limit: number) {}

  public take(): Promise<() => void> {
    return new Promise((resolve) => {
      const start = () => {
        this._running++;
        let done = false;
        resolve(() => {
          if (done) {
            return;
          }
          done = true;
          this._running--;
          this._waiting.shift()?.();
        });
      };
      if (this._running < this._limit) {
        start();
      } else {
        this._waiting.push(start);
      }
    });
  }
}

const nearQueue = new StillQueue(4);
const awayQueue = new StillQueue(1);

/**
 * The still at the top of a recording card or at the start of a list row. It
 * loads once it is on screen. Every recording has one, also a recording kept
 * only at the destination: the system keeps a small still of it, and makes one
 * from the destination the first time it is asked for, so browsing never
 * downloads the whole file.
 */
@customElement("ha-recording-preview")
export class HaRecordingPreview extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public item!: RecordingLibraryItem;

  /** The name of the place the recording is kept, such as NAS */
  @property() public place?: string;

  /** A small still for a list row, with no words on it */
  @property({ type: Boolean, reflect: true }) public compact = false;

  @state() private _src?: string;

  @state() private _loaded = false;

  /** A video to show the first frame of, when the still of a file here fails */
  @state() private _video?: string;

  @state() private _shown = false;

  @state() private _failed = false;

  private _observer?: IntersectionObserver;

  private _release?: () => void;

  private _loading?: string;

  private _l(key: string, values?: Record<string, string>) {
    return withLanguageMode(this.hass.localize)(
      `ui.panel.config.recordings.preview.${key}` as "ui.panel.config.recordings.preview.making",
      values
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof IntersectionObserver === "undefined") {
      this._shown = true;
      return;
    }
    this._observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this._shown = true;
          this._observer?.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    this._observer.observe(this);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._observer?.disconnect();
    this._done();
    this._loading = undefined;
    if (!this._loaded) {
      // Ask again when the card comes back, rather than wait on a load that
      // went away with it.
      this._src = undefined;
    }
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("item") && changed.get("item")) {
      this._done();
      this._loading = undefined;
      this._src = undefined;
      this._video = undefined;
      this._loaded = false;
      this._failed = false;
    }
  }

  protected updated(): void {
    if (this._shown && !this._src && !this._failed && this.isConnected) {
      this._load();
    }
  }

  private async _load() {
    const path = libraryPreviewPath(this.item);
    if (this._loading === path) {
      return;
    }
    this._loading = path;
    const release = await (this.item.here ? nearQueue : awayQueue).take();
    if (this._loading !== path || libraryPreviewPath(this.item) !== path) {
      release();
      return;
    }
    this._release = release;
    try {
      const signed = await getSignedPath(this.hass, path);
      if (libraryPreviewPath(this.item) === path && this._loading === path) {
        this._src = signed.path;
      } else {
        this._done();
      }
    } catch (_err) {
      this._done();
      this._failed = true;
    } finally {
      if (this._loading === path) {
        this._loading = undefined;
      }
    }
  }

  private _done() {
    this._release?.();
    this._release = undefined;
  }

  protected render(): TemplateResult {
    if (this._video) {
      return html`<video
        src=${`${this._video}#t=0.5`}
        muted
        playsinline
        preload="metadata"
        @error=${this._videoFailed}
      ></video>`;
    }
    return html`${
      this._src && !this._failed
        ? html`<img
            class=${this._loaded ? "ready" : ""}
            src=${this._src}
            alt=""
            @load=${this._stillLoaded}
            @error=${this._stillFailed}
          />`
        : nothing
    }${this._renderOver()}`;
  }

  private _renderOver() {
    const away = !this.item.here;
    const kindIcon =
      this.item.kind === "event_image" ? mdiImageOutline : mdiVideoOutline;
    if (this._loaded) {
      return away && !this.compact
        ? html`<span class="kept">${this._l("kept_here")}</span>`
        : nothing;
    }
    if (this._failed) {
      if (!away) {
        return html`<div class="placeholder">
          <ha-svg-icon .path=${kindIcon}></ha-svg-icon>
        </div>`;
      }
      return html`<div class="placeholder">
        <ha-svg-icon .path=${mdiCloudOutline}></ha-svg-icon>
        ${
          this.compact
            ? html`<button
                class="again-icon"
                title=${this._l("failed")}
                aria-label=${this._l("failed")}
                @click=${this._again}
              >
                <ha-svg-icon .path=${mdiRefresh}></ha-svg-icon>
              </button>`
            : html`<ha-button
                size="small"
                appearance="plain"
                @click=${this._again}
                >${this._l("failed")}</ha-button
              >`
        }
      </div>`;
    }
    if (away && this._shown) {
      return html`<div class="placeholder">
        <span class="making">
          <ha-spinner size="tiny"></ha-spinner>
          ${
            this.compact
              ? nothing
              : this.place
                ? this._l("making", { place: this.place })
                : this._l("making_away")
          }
        </span>
      </div>`;
    }
    return html`<div class="placeholder">
      <ha-svg-icon .path=${away ? mdiCloudOutline : kindIcon}></ha-svg-icon>
    </div>`;
  }

  private _stillLoaded() {
    this._loaded = true;
    this._done();
  }

  private async _stillFailed() {
    this._done();
    if (!this.item.here) {
      this._failed = true;
      return;
    }
    // A file here can still show its own first frame.
    const path = libraryItemPath(this.item);
    try {
      const signed = await getSignedPath(this.hass, path);
      if (libraryItemPath(this.item) !== path) {
        return;
      }
      if (this.item.kind === "event_image") {
        this._src = signed.path;
      } else {
        this._video = signed.path;
      }
    } catch (_err) {
      this._failed = true;
    }
  }

  private _videoFailed() {
    this._video = undefined;
    this._failed = true;
  }

  private _again(ev: Event) {
    ev.stopPropagation();
    this._failed = false;
    this._loaded = false;
    this._src = undefined;
  }

  static readonly styles: CSSResultGroup = css`
    :host {
      display: block;
      position: relative;
      aspect-ratio: 16 / 9;
      background: var(--secondary-background-color);
      overflow: hidden;
    }
    video,
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      pointer-events: none;
    }
    img {
      opacity: 0;
      transition: opacity var(--ha-animation-duration-normal, 200ms) ease;
    }
    img.ready {
      opacity: 1;
    }
    .placeholder {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--ha-space-1);
      color: var(--secondary-text-color);
      --mdc-icon-size: 32px;
      text-align: center;
      padding: 0 var(--ha-space-2);
    }
    .making {
      display: inline-flex;
      align-items: center;
      gap: var(--ha-space-2);
      font-size: var(--ha-font-size-s, 13px);
    }
    .kept {
      position: absolute;
      left: var(--ha-space-2);
      bottom: var(--ha-space-2);
      padding: 1px var(--ha-space-2);
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.55);
      color: #fff;
      font-size: var(--ha-font-size-xs, 11px);
      line-height: 18px;
      max-width: calc(100% - 72px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      pointer-events: none;
    }
    :host([compact]) {
      border-radius: 6px;
    }
    :host([compact]) .placeholder {
      --mdc-icon-size: 18px;
      flex-direction: row;
      padding: 0;
    }
    .again-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      background: none;
      color: inherit;
      padding: 2px;
      cursor: pointer;
      border-radius: 50%;
    }
    .again-icon:focus-visible {
      outline: 2px solid var(--primary-color);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-recording-preview": HaRecordingPreview;
  }
}
