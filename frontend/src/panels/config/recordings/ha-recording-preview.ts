import { mdiCloudOutline, mdiImageOutline, mdiVideoOutline } from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import { withLanguageMode } from "../../../common/language-mode/language-mode";
import "../../../components/ha-button";
import "../../../components/ha-svg-icon";
import { getSignedPath } from "../../../data/auth";
import type { RecordingLibraryItem } from "../../../data/camera_recording";
import { libraryItemPath } from "../../../data/camera_recording";
import type { HomeAssistant } from "../../../types";

/**
 * The still at the top of a recording card. It loads only once the card is
 * on screen, and only for a file kept on this machine: a file kept only at
 * the destination waits for Show preview, because a preview fetches it back.
 */
@customElement("ha-recording-preview")
export class HaRecordingPreview extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public item!: RecordingLibraryItem;

  @state() private _src?: string;

  @state() private _shown = false;

  @state() private _asked = false;

  @state() private _failed = false;

  private _observer?: IntersectionObserver;

  private _l(key: string) {
    return withLanguageMode(this.hass.localize)(
      `ui.panel.config.recordings.preview.${key}` as "ui.panel.config.recordings.preview.show"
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
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("item") && changed.get("item")) {
      this._src = undefined;
      this._asked = false;
      this._failed = false;
    }
  }

  protected updated(): void {
    if (
      this._shown &&
      !this._src &&
      !this._failed &&
      (this.item.here || this._asked)
    ) {
      this._sign();
    }
  }

  private _signing?: string;

  private async _sign() {
    const path = libraryItemPath(this.item);
    if (this._signing === path) {
      return;
    }
    this._signing = path;
    try {
      const signed = await getSignedPath(this.hass, path);
      if (libraryItemPath(this.item) === path) {
        this._src = signed.path;
      }
    } catch (_err) {
      this._failed = true;
    } finally {
      this._signing = undefined;
    }
  }

  protected render(): TemplateResult {
    const picture = this.item.kind === "event_image";
    if (this._src && !this._failed) {
      return picture
        ? html`<img src=${this._src} alt="" @error=${this._error} />`
        : html`<video
            src=${`${this._src}#t=0.5`}
            muted
            playsinline
            preload="metadata"
            @error=${this._error}
          ></video>`;
    }
    return html`<div class="placeholder">
      <ha-svg-icon
        .path=${
          this.item.here
            ? picture
              ? mdiImageOutline
              : mdiVideoOutline
            : mdiCloudOutline
        }
      ></ha-svg-icon>
      ${
        !this.item.here && !this._asked
          ? html`<ha-button size="small" appearance="plain" @click=${this._ask}
              >${this._l("show")}</ha-button
            >`
          : nothing
      }
    </div>`;
  }

  private _ask(ev: Event) {
    ev.stopPropagation();
    this._asked = true;
  }

  private _error() {
    this._failed = true;
  }

  static readonly styles: CSSResultGroup = css`
    :host {
      display: block;
      aspect-ratio: 16 / 9;
      background: var(--secondary-background-color);
      overflow: hidden;
    }
    video,
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      pointer-events: none;
    }
    .placeholder {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--ha-space-1);
      color: var(--secondary-text-color);
      --mdc-icon-size: 32px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-recording-preview": HaRecordingPreview;
  }
}
