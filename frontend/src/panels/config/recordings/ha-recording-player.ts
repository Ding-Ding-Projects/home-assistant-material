import {
  mdiClose,
  mdiFastForward10,
  mdiFullscreen,
  mdiFullscreenExit,
  mdiPause,
  mdiPictureInPictureBottomRight,
  mdiPlay,
  mdiRewind10,
  mdiSkipNext,
  mdiSkipPrevious,
  mdiStepForward,
  mdiVolumeHigh,
  mdiVolumeOff,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { formatTimeWithSeconds } from "../../../common/datetime/format_time";
import { fireEvent } from "../../../common/dom/fire_event";
import { withLanguageMode } from "../../../common/language-mode/language-mode";
import "../../../components/ha-button";
import "../../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../../components/ha-dropdown";
import "../../../components/ha-dropdown-item";
import "../../../components/ha-icon-button";
import "../../../components/ha-spinner";
import "../../../components/ha-switch";
import type { RecordingLibraryItem } from "../../../data/camera_recording";
import { haMotionKeyframes } from "../../../resources/motion-styles";
import type { HomeAssistant } from "../../../types";
import { PLAYER_SPEEDS } from "./recordings-library";

/** One frame at the rate cameras usually record at. */
const FRAME_SECONDS = 1 / 25;

declare global {
  interface HASSDomEvents {
    "recording-player-step": { direction: 1 | -1 };
    "recording-player-ended": undefined;
    "recording-player-close": undefined;
    "recording-player-play-on": { value: boolean };
  }
}

const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
};

/**
 * Plays one recording with its own controls: scrubbing with the events
 * marked, speed, frame steps, picture in picture, full screen and keys.
 */
@customElement("ha-recording-player")
export class HaRecordingPlayer extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public item?: RecordingLibraryItem;

  /** The signed address of the file, or undefined while it is signed. */
  @property({ attribute: false }) public src?: string;

  /** Events inside the recording, as UNIX seconds. */
  @property({ attribute: false }) public events: number[] = [];

  @property({ type: Boolean, attribute: "has-previous" })
  public hasPrevious = false;

  @property({ type: Boolean, attribute: "has-next" }) public hasNext = false;

  @property({ type: Boolean, attribute: "play-on" }) public playOn = true;

  @state() private _playing = false;

  @state() private _time = 0;

  @state() private _duration = 0;

  @state() private _speed = 1;

  @state() private _muted = true;

  @state() private _failed = false;

  @state() private _waiting = true;

  @state() private _hover?: { x: number; seconds: number };

  @state() private _fullscreen = false;

  @query("video") private _video?: HTMLVideoElement;

  @query(".stage") private _stage?: HTMLElement;

  private _l(key: string, values?: Record<string, string | number>) {
    return withLanguageMode(this.hass.localize)(
      `ui.panel.config.recordings.player.${key}` as "ui.panel.config.recordings.player.play",
      values
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasAttribute("tabindex")) {
      this.tabIndex = 0;
    }
    this.addEventListener("keydown", this._keyDown);
    document.addEventListener("fullscreenchange", this._fullscreenChanged);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("keydown", this._keyDown);
    document.removeEventListener("fullscreenchange", this._fullscreenChanged);
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("src") || changed.has("item")) {
      this._failed = false;
      this._waiting = true;
      this._time = 0;
      this._duration = this.item ? this.item.end - this.item.start : 0;
    }
  }

  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("src") && this._video) {
      this._video.playbackRate = this._speed;
      this._video.muted = this._muted;
    }
  }

  protected render(): TemplateResult | typeof nothing {
    const item = this.item;
    if (!item) {
      return nothing;
    }
    const picture = item.kind === "event_image";
    return html`
      <div class="stage">
        ${
          !this.src
            ? html`<div class="wait"><ha-spinner></ha-spinner></div>`
            : picture
              ? html`<img
                  src=${this.src}
                  alt=${this._l("picture")}
                  @load=${this._loaded}
                  @error=${this._error}
                />`
              : html`<video
                  src=${this.src}
                  autoplay
                  playsinline
                  .muted=${this._muted}
                  @play=${this._playState}
                  @pause=${this._playState}
                  @timeupdate=${this._timeUpdate}
                  @durationchange=${this._durationChange}
                  @loadeddata=${this._loaded}
                  @waiting=${this._waitingStarted}
                  @playing=${this._loaded}
                  @ended=${this._ended}
                  @error=${this._error}
                  @click=${this._toggle}
                ></video>`
        }
        ${
          this._failed
            ? html`<div class="failed" role="alert">
                <p>${this._l("failed")}</p>
                <ha-button appearance="plain" @click=${this._retry}
                  >${this._l("retry")}</ha-button
                >
              </div>`
            : this.src && this._waiting && !picture
              ? html`<div class="wait"><ha-spinner></ha-spinner></div>`
              : nothing
        }
        <ha-icon-button
          class="close"
          .path=${mdiClose}
          .label=${this._l("close")}
          @click=${this._close}
        ></ha-icon-button>
        ${picture ? nothing : this._renderControls(item)}
      </div>
      ${
        picture
          ? nothing
          : html`<label class="play-on">
              <ha-switch
                .checked=${this.playOn}
                @change=${this._playOnChanged}
              ></ha-switch>
              ${this._l("play_on")}
            </label>`
      }
    `;
  }

  private _renderControls(item: RecordingLibraryItem): TemplateResult {
    const duration = this._duration || item.end - item.start || 1;
    const percent = Math.min(100, (this._time / duration) * 100);
    return html`
      <div class="controls">
        <div
          class="scrub"
          role="slider"
          tabindex="0"
          aria-label=${this._l("position")}
          aria-valuemin="0"
          aria-valuemax=${Math.round(duration)}
          aria-valuenow=${Math.round(this._time)}
          aria-valuetext=${this._wallClock(item.start + this._time)}
          @pointerdown=${this._scrubStart}
          @pointermove=${this._scrubHover}
          @pointerleave=${this._scrubLeave}
        >
          <div class="track"></div>
          <div class="done" style="width:${percent}%"></div>
          ${this.events.map(
            (at) =>
              html`<span
                class="mark"
                style="left:${Math.min(
                  100,
                  Math.max(0, ((at - item.start) / duration) * 100)
                )}%"
                title=${this._l("event_at", { time: this._wallClock(at) })}
              ></span>`
          )}
          <div class="thumb" style="left:${percent}%"></div>
          ${
            this._hover
              ? html`<div class="hover" style="left:${this._hover.x}px">
                  ${this._wallClock(item.start + this._hover.seconds)}
                </div>`
              : nothing
          }
        </div>
        <div class="buttons">
          <ha-icon-button
            .path=${mdiSkipPrevious}
            .label=${this._l("previous")}
            .disabled=${!this.hasPrevious}
            @click=${this._previous}
          ></ha-icon-button>
          <ha-icon-button
            .path=${mdiRewind10}
            .label=${this._l("back_10")}
            @click=${this._back}
          ></ha-icon-button>
          <ha-icon-button
            class="main"
            .path=${this._playing ? mdiPause : mdiPlay}
            .label=${this._l(this._playing ? "pause" : "play")}
            @click=${this._toggle}
          ></ha-icon-button>
          <ha-icon-button
            .path=${mdiFastForward10}
            .label=${this._l("forward_10")}
            @click=${this._forward}
          ></ha-icon-button>
          <ha-icon-button
            .path=${mdiSkipNext}
            .label=${this._l("next")}
            .disabled=${!this.hasNext}
            @click=${this._next}
          ></ha-icon-button>
          <span class="time"
            >${clock(this._time)} / ${clock(duration)}<span class="wall"
              >${this._wallClock(item.start + this._time)}</span
            ></span
          >
          <span class="spacer"></span>
          <ha-icon-button
            .path=${mdiStepForward}
            .label=${this._l("next_frame")}
            @click=${this._frameForward}
          ></ha-icon-button>
          <ha-dropdown @wa-select=${this._speedPicked}>
            <ha-button
              slot="trigger"
              appearance="plain"
              size="small"
              class="speed"
              aria-label=${this._l("speed", { speed: this._speed })}
              >${this._speed}x</ha-button
            >
            ${PLAYER_SPEEDS.map(
              (speed) =>
                html`<ha-dropdown-item
                  .value=${String(speed)}
                  .selected=${speed === this._speed}
                  >${speed}x</ha-dropdown-item
                >`
            )}
          </ha-dropdown>
          <ha-icon-button
            .path=${this._muted ? mdiVolumeOff : mdiVolumeHigh}
            .label=${this._l(this._muted ? "unmute" : "mute")}
            @click=${this._toggleMute}
          ></ha-icon-button>
          ${
            document.pictureInPictureEnabled
              ? html`<ha-icon-button
                  .path=${mdiPictureInPictureBottomRight}
                  .label=${this._l("picture_in_picture")}
                  @click=${this._pictureInPicture}
                ></ha-icon-button>`
              : nothing
          }
          <ha-icon-button
            .path=${this._fullscreen ? mdiFullscreenExit : mdiFullscreen}
            .label=${this._l(this._fullscreen ? "exit_full_screen" : "full_screen")}
            @click=${this._toggleFullscreen}
          ></ha-icon-button>
        </div>
      </div>
    `;
  }

  private _wallClock(seconds: number): string {
    return formatTimeWithSeconds(
      new Date(seconds * 1000),
      this.hass.locale,
      this.hass.config
    );
  }

  private _playState() {
    this._playing = !!this._video && !this._video.paused;
  }

  private _timeUpdate() {
    if (this._video) {
      this._time = this._video.currentTime;
    }
  }

  private _durationChange() {
    const value = this._video?.duration;
    if (value && Number.isFinite(value)) {
      this._duration = value;
    }
  }

  private _loaded() {
    this._waiting = false;
    this._failed = false;
  }

  private _waitingStarted() {
    this._waiting = true;
  }

  private _error() {
    this._failed = true;
    this._waiting = false;
  }

  private _retry() {
    this._failed = false;
    this._waiting = true;
    this._video?.load();
  }

  private _ended() {
    this._playing = false;
    fireEvent(this, "recording-player-ended");
  }

  private _toggle() {
    const video = this._video;
    if (!video) {
      return;
    }
    if (video.paused) {
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  private _seekTo(seconds: number) {
    const video = this._video;
    if (!video) {
      return;
    }
    const end = this._duration || video.duration || 0;
    video.currentTime = Math.max(0, Math.min(end, seconds));
    this._time = video.currentTime;
  }

  private _back() {
    this._seekTo(this._time - 10);
  }

  private _forward() {
    this._seekTo(this._time + 10);
  }

  private _frameForward() {
    this._video?.pause();
    this._seekTo(this._time + FRAME_SECONDS);
  }

  private _frameBack() {
    this._video?.pause();
    this._seekTo(this._time - FRAME_SECONDS);
  }

  private _previous() {
    fireEvent(this, "recording-player-step", { direction: -1 });
  }

  private _next() {
    fireEvent(this, "recording-player-step", { direction: 1 });
  }

  private _close() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
    fireEvent(this, "recording-player-close");
  }

  private _speedPicked(ev: HaDropdownSelectEvent) {
    const speed = Number(ev.detail?.item?.value);
    if (PLAYER_SPEEDS.includes(speed)) {
      this._setSpeed(speed);
    }
  }

  private _setSpeed(speed: number) {
    this._speed = speed;
    if (this._video) {
      this._video.playbackRate = speed;
    }
  }

  private _stepSpeed(direction: 1 | -1) {
    const index = PLAYER_SPEEDS.indexOf(this._speed);
    const next =
      PLAYER_SPEEDS[
        Math.max(0, Math.min(PLAYER_SPEEDS.length - 1, index + direction))
      ];
    this._setSpeed(next);
  }

  private _toggleMute() {
    this._muted = !this._muted;
    if (this._video) {
      this._video.muted = this._muted;
    }
  }

  private async _pictureInPicture() {
    const video = this._video;
    if (!video) {
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch (_err) {
      // The browser said no, for example before the video has data.
    }
  }

  private async _toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await this._stage?.requestFullscreen();
      }
    } catch (_err) {
      // Full screen is not allowed here, such as in some app views.
    }
  }

  private _fullscreenChanged = () => {
    this._fullscreen = !!document.fullscreenElement;
  };

  private _playOnChanged(ev: Event) {
    fireEvent(this, "recording-player-play-on", {
      value: (ev.currentTarget as HTMLInputElement).checked,
    });
  }

  private _secondsAt(ev: PointerEvent): { x: number; seconds: number } {
    const bar = ev.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
    const duration =
      this._duration || (this.item ? this.item.end - this.item.start : 0);
    return { x, seconds: rect.width ? (x / rect.width) * duration : 0 };
  }

  private _scrubStart(ev: PointerEvent) {
    const bar = ev.currentTarget as HTMLElement;
    bar.setPointerCapture(ev.pointerId);
    this._seekTo(this._secondsAt(ev).seconds);
    const move = (moveEv: PointerEvent) => {
      const at = this._secondsAt(
        Object.assign(moveEv, { currentTarget: bar }) as PointerEvent
      );
      this._hover = at;
      this._seekTo(at.seconds);
    };
    const up = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  }

  private _scrubHover(ev: PointerEvent) {
    if (ev.pointerType === "mouse") {
      this._hover = this._secondsAt(ev);
    }
  }

  private _scrubLeave() {
    this._hover = undefined;
  }

  private _keyDown = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) {
      return;
    }
    const target = ev.composedPath()[0] as HTMLElement | undefined;
    if (
      target &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) &&
      !target.closest?.(".scrub")
    ) {
      return;
    }
    const actions: Record<string, () => void> = {
      " ": () => this._toggle(),
      k: () => this._toggle(),
      j: () => this._back(),
      l: () => this._forward(),
      ArrowLeft: () => this._seekTo(this._time - 5),
      ArrowRight: () => this._seekTo(this._time + 5),
      ArrowUp: () => this._stepSpeed(1),
      ArrowDown: () => this._stepSpeed(-1),
      ",": () => this._frameBack(),
      ".": () => this._frameForward(),
      f: () => this._toggleFullscreen(),
      m: () => this._toggleMute(),
      Escape: () => this._close(),
    };
    const action = actions[ev.key.length === 1 ? ev.key.toLowerCase() : ev.key];
    if (action && this.item?.kind !== "event_image") {
      ev.preventDefault();
      action();
    } else if (ev.key === "Escape") {
      this._close();
    }
  };

  static get styles(): CSSResultGroup {
    return [
      haMotionKeyframes,
      css`
        :host {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
          outline: none;
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
        }
        .stage {
          position: relative;
          background: #000;
          border-radius: var(--ha-border-radius-xl, 16px);
          overflow: hidden;
          aspect-ratio: 16 / 9;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .stage:fullscreen {
          border-radius: 0;
          aspect-ratio: auto;
        }
        video,
        img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
        }
        .wait,
        .failed {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #fff;
          gap: var(--ha-space-2);
          pointer-events: none;
        }
        .failed {
          pointer-events: auto;
          background: rgba(0, 0, 0, 0.6);
          text-align: center;
          padding: var(--ha-space-4);
        }
        .failed ha-button {
          --ha-button-label-color: #fff;
        }
        .close {
          position: absolute;
          top: var(--ha-space-1);
          right: var(--ha-space-1);
          color: #fff;
          background: rgba(0, 0, 0, 0.4);
          border-radius: 50%;
        }
        .controls {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          padding: var(--ha-space-6) var(--ha-space-3) var(--ha-space-1);
          background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));
          color: #fff;
          --mdc-icon-button-size: 40px;
          --ha-icon-button-color: #fff;
        }
        .scrub {
          position: relative;
          height: 20px;
          cursor: pointer;
          touch-action: none;
          outline: none;
        }
        .scrub:focus-visible .track {
          outline: 2px solid var(--primary-color);
          outline-offset: 4px;
        }
        .track,
        .done {
          position: absolute;
          top: 8px;
          height: 4px;
          border-radius: 2px;
        }
        .track {
          left: 0;
          right: 0;
          background: rgba(255, 255, 255, 0.3);
        }
        .done {
          left: 0;
          background: var(--primary-color);
        }
        .mark {
          position: absolute;
          top: 4px;
          width: 4px;
          height: 12px;
          margin-left: -2px;
          border-radius: 2px;
          background: var(--warning-color, #ffb300);
        }
        .thumb {
          position: absolute;
          top: 3px;
          width: 14px;
          height: 14px;
          margin-left: -7px;
          border-radius: 50%;
          background: var(--primary-color);
          box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.3);
        }
        .hover {
          position: absolute;
          bottom: 22px;
          transform: translateX(-50%);
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(0, 0, 0, 0.85);
          font-size: var(--ha-font-size-s, 12px);
          white-space: nowrap;
          pointer-events: none;
        }
        .buttons {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0;
        }
        .main {
          --mdc-icon-button-size: 48px;
        }
        .time {
          margin-left: var(--ha-space-2);
          font-variant-numeric: tabular-nums;
          font-size: var(--ha-font-size-s, 13px);
          display: flex;
          flex-direction: column;
          line-height: 1.2;
        }
        .wall {
          opacity: 0.75;
        }
        .spacer {
          flex: 1;
        }
        .speed {
          --ha-button-label-color: #fff;
          min-width: 52px;
        }
        .play-on {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-m, 14px);
        }
        @media (max-width: 600px) {
          .stage {
            border-radius: 0;
          }
          .time .wall {
            display: none;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-recording-player": HaRecordingPlayer;
  }
}
