import {
  mdiChevronDown,
  mdiDotsVertical,
  mdiMonitor,
  mdiMusicNote,
  mdiVolumeHigh,
} from "@mdi/js";
import type { PropertyValues } from "lit";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { until } from "lit/directives/until";
import { fireEvent } from "../../common/dom/fire_event";
import type {
  HASSDomEvent,
  HASSDomTargetEvent,
} from "../../common/dom/fire_event";
import { computeDomain } from "../../common/entity/compute_domain";
import { computeEntityPickerDisplay } from "../../common/entity/compute_entity_name_display";
import { supportsFeature } from "../../common/entity/supports-feature";
import { debounce } from "../../common/util/debounce";
import { MediaProgressController } from "../../common/controllers/media-progress-controller";
import { VolumeSliderController } from "../../common/util/volume-slider";
import "../../components/ha-button";
import "../../components/ha-domain-icon";
import "../../components/ha-dropdown";
import type { HaDropdownSelectEvent } from "../../components/ha-dropdown";
import "../../components/ha-dropdown-item";
import "../../components/ha-icon-button";
import "../../components/ha-slider";
import type { HaSlider } from "../../components/ha-slider";
import "../../components/ha-spinner";
import "../../components/ha-state-icon";
import "../../components/ha-svg-icon";
import "../../components/media-player/ha-media-player-picker";
import type {
  MediaPlayerEntity,
  MediaPlayerItem,
} from "../../data/media-player";
import {
  BROWSER_PLAYER,
  MediaPlayerEntityFeature,
  cleanupMediaTitle,
  computeMediaControls,
  computeMediaDescription,
  formatMediaTime,
  handleMediaControlClick,
  setMediaPlayerVolume,
} from "../../data/media-player";
import type { ResolvedMediaSource } from "../../data/media_source";
import { showAlertDialog } from "../../dialogs/generic/show-dialog-box";
import { SubscribeMixin } from "../../mixins/subscribe-mixin";
import type { HomeAssistant } from "../../types";
import { BrowserMediaPlayer } from "./browser-media-player";

declare global {
  interface HASSDomEvents {
    "player-picked": { entityId: string };
  }
}

@customElement("ha-bar-media-player")
export class BarMediaPlayer extends SubscribeMixin(LitElement) {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public entityId!: string;

  @property({ type: Boolean, reflect: true }) public narrow = false;

  @query(".progress-slider") private _progressBar?: HaSlider;

  @query(".volume-slider") private _volumeSlider?: HaSlider;

  @state() private _newMediaExpected = false;

  @state() private _browserPlayer?: BrowserMediaPlayer;

  private _volumeValue = 0;

  private _progressController = new MediaProgressController(this, {
    getStateObj: () => this._stateObj,
    getSlider: () => this._progressBar,
  });

  private _browserPlayerVolume = 0.8;

  private _volumeStep = 2;

  private _debouncedVolumeSet = debounce((value: number) => {
    this._setVolume(value);
  }, 100);

  private _volumeController = new VolumeSliderController({
    getSlider: () => this._volumeSlider,
    step: this._volumeStep,
    onSetVolume: (value) => this._setVolume(value),
    onSetVolumeDebounced: (value) => this._debouncedVolumeSet(value),
    onValueUpdated: (value) => {
      this._volumeValue = value;
    },
  });

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._tearDownBrowserPlayer();
  }

  public showResolvingNewMediaPicked() {
    this._tearDownBrowserPlayer();
    this._newMediaExpected = true;
    // Sometimes the state does not update when playing media, like with TTS, so we wait max 2 secs and then stop waiting
    this._debouncedResetMediaExpected();
  }

  private _debouncedResetMediaExpected = debounce(() => {
    this._newMediaExpected = false;
  }, 2000);

  public hideResolvingNewMediaPicked() {
    this._newMediaExpected = false;
  }

  public playItem(item: MediaPlayerItem, resolved: ResolvedMediaSource) {
    if (this.entityId !== BROWSER_PLAYER) {
      throw Error("Only browser supported");
    }
    this._tearDownBrowserPlayer();
    this._browserPlayer = new BrowserMediaPlayer(
      this.hass,
      item,
      resolved,
      this._browserPlayerVolume,
      () => this.requestUpdate("_browserPlayer"),
      () => {
        this._tearDownBrowserPlayer();
        showAlertDialog(this, {
          text: this.hass.localize(
            "ui.components.media-browser.media_not_supported"
          ),
        });
      }
    );
    this._newMediaExpected = false;
  }

  protected render() {
    if (this._newMediaExpected) {
      return html`
        <div class="controls-progress buffering">
          ${until(
            // Only show spinner after 500ms
            new Promise((resolve) => {
              setTimeout(resolve, 500);
            }).then(() => html`<ha-spinner></ha-spinner>`)
          )}
        </div>
      `;
    }

    const isBrowser = this.entityId === BROWSER_PLAYER;
    const stateObj = this._stateObj;

    if (!stateObj) {
      return this._renderChoosePlayer(stateObj, this._volumeValue);
    }

    const availableControls = computeMediaControls(stateObj, true) || [];
    const primaryAction = availableControls.find(({ action }) =>
      ["media_play", "media_pause", "media_stop", "turn_on"].includes(action)
    );
    const controls = this.narrow
      ? availableControls.filter((control) => control === primaryAction ||
          control.action === "media_next_track")
      : availableControls;
    const overflow = this.narrow
      ? availableControls.filter((control) => !controls.includes(control))
      : [];
    const mediaDescription = computeMediaDescription(stateObj);
    const mediaDuration = formatMediaTime(stateObj.attributes.media_duration);
    const mediaTitleClean = cleanupMediaTitle(
      stateObj.attributes.media_title || stateObj.attributes.media_content_id
    );
    const mediaArt =
      stateObj.attributes.entity_picture_local ||
      stateObj.attributes.entity_picture;
    const title = mediaTitleClean || mediaDescription ||
      this.hass.localize("ui.card.media_player.nothing_playing");
    const subtitle = stateObj.attributes.media_artist || (mediaTitleClean ? mediaDescription : "");
    return html`
      <button class="info" ?disabled=${isBrowser} @click=${this._openMoreInfo}>
        ${mediaArt
          ? html`<img class="art" alt="" src=${this.hass.hassUrl(mediaArt)} />`
          : html`<span class="art fallback"><ha-svg-icon .path=${mdiMusicNote}></ha-svg-icon></span>`}
        <span class="media-info">
          <span class="title" title=${title}>${title}</span>
          <span class="secondary" title=${subtitle}>${subtitle}</span>
        </span>
      </button>
      <div
        class="controls-progress ${
          stateObj.state === "buffering" ? "buffering" : ""
        }"
      >
        ${
          stateObj.state === "buffering"
            ? html`<ha-spinner></ha-spinner> `
            : html`
                <div class="controls">
                  ${controls.map((control) => html`
                    <ha-icon-button
                      .label=${this.hass.localize(`ui.card.media_player.${control.action}`)}
                      .path=${control.icon}
                      @click=${() => this._handleControl(control.action)}
                    ></ha-icon-button>
                  `)}
                  ${overflow.length ? html`
                    <ha-dropdown placement="top-end" @wa-select=${this._selectOverflowAction}>
                      <ha-icon-button slot="trigger" .path=${mdiDotsVertical}
                        .label=${this.hass.localize("ui.dialogs.restart.more_options")}
                      ></ha-icon-button>
                      ${overflow.map((control) => html`
                        <ha-dropdown-item .value=${control.action}>
                          <ha-svg-icon slot="icon" .path=${control.icon}></ha-svg-icon>
                          ${this.hass.localize(`ui.card.media_player.${control.action}`)}
                        </ha-dropdown-item>
                      `)}
                    </ha-dropdown>
                  ` : nothing}
                </div>
                ${
                  !Number.isFinite(stateObj.attributes.media_duration) || !stateObj.attributes.media_duration || stateObj.state === "unavailable"
                    ? nothing
                    : this.narrow
                      ? html`<ha-slider
                          class="progress-slider"
                          min="0"
                          max=${stateObj.attributes.media_duration || 0}
                          step="1"
                          .withTooltip=${false}
                          size="s"
                          .accessibleLabel=${this.hass.localize(
                            "ui.card.media_player.track_position"
                          )}
                          ?disabled=${!supportsFeature(
                            stateObj,
                            MediaPlayerEntityFeature.SEEK
                          )}
                          @change=${this._handleMediaSeekChanged}
                        ></ha-slider>`
                      : html`
                          <div class="progress">
                            <div id="CurrentProgress">
                              ${formatMediaTime(
                                this._progressController.progress
                              )}
                            </div>
                            <ha-slider
                              class="progress-slider"
                              min="0"
                              max=${stateObj.attributes.media_duration || 0}
                              step="1"
                              .withTooltip=${false}
                              size="s"
                              .accessibleLabel=${this.hass.localize(
                                "ui.card.media_player.track_position"
                              )}
                              ?disabled=${!supportsFeature(
                                stateObj,
                                MediaPlayerEntityFeature.SEEK
                              )}
                              @change=${this._handleMediaSeekChanged}
                            ></ha-slider>
                            <div>${mediaDuration}</div>
                          </div>
                        `
                }
              `
        }
      </div>
      ${this._renderChoosePlayer(stateObj, this._volumeValue)}
    `;
  }

  private _renderChoosePlayer(
    stateObj: MediaPlayerEntity | undefined,
    volumeValue: number
  ) {
    const isBrowser = this.entityId === BROWSER_PLAYER;
    return html`
    <div class="choose-player ${isBrowser ? "browser" : ""}">
      ${
        stateObj && stateObj.state !== "unavailable" &&
        supportsFeature(stateObj, MediaPlayerEntityFeature.VOLUME_SET)
          ? html`
              <ha-dropdown class="volume-menu" placement="top" .distance=${8}>
                <ha-icon-button
                  slot="trigger"
                  .label=${this.hass.localize("ui.components.siren.volume")}
                  .path=${mdiVolumeHigh}
                ></ha-icon-button>
                <div
                  class="volume-slider-container"
                  @touchstart=${this._volumeController.handleTouchStart}
                  @touchmove=${this._volumeController.handleTouchMove}
                  @touchend=${this._volumeController.handleTouchEnd}
                  @touchcancel=${this._volumeController.handleTouchCancel}
                  @wheel=${this._volumeController.handleWheel}
                >
                  <ha-slider
                    class="volume-slider"
                    labeled
                    min="0"
                    max="100"
                    .step=${this._volumeStep}
                    .value=${volumeValue}
                    @input=${this._volumeController.handleInput}
                    @change=${this._volumeController.handleChange}
                  >
                  </ha-slider>
                </div>
              </ha-dropdown>
            `
          : ""
      }

          <ha-media-player-picker
            class="player-menu"
            .value=${this.entityId}
            @value-changed=${this._handlePlayerSelect}
          >
            <ha-button slot="field" .accessibleLabel=${isBrowser
              ? this.hass.localize("ui.components.media-browser.web-browser")
              : stateObj?.attributes.friendly_name || this.entityId}>
              ${this.narrow ? this._renderIcon(isBrowser, stateObj)
                : html`<span slot="start">${this._renderIcon(isBrowser, stateObj)}</span>`}
              ${
                this.narrow ? nothing : isBrowser
                  ? this.hass.localize(
                      "ui.components.media-browser.web-browser"
                    )
                  : stateObj
                    ? (() => {
                        const { primary, secondary } =
                          computeEntityPickerDisplay(
                            {
                              entities: this.hass.entities,
                              devices: this.hass.devices,
                              areas: this.hass.areas,
                              floors: this.hass.floors,
                              language: this.hass.language,
                              translationMetadata:
                                this.hass.translationMetadata,
                            },
                            stateObj
                          );
                        return html`<div class="player-label">
                          <div>${primary}</div>
                          ${
                            secondary
                              ? html`<div class="player-secondary">
                                  ${secondary}
                                </div>`
                              : nothing
                          }
                        </div>`;
                      })()
                    : this.entityId
              }
              ${this.narrow ? nothing : html`<ha-svg-icon slot="end" .path=${mdiChevronDown}></ha-svg-icon>`}
            </ha-button>
          </ha-media-player-picker>
        </div>
      </div>

    `;
  }

  private _renderIcon(isBrowser: boolean, stateObj?: MediaPlayerEntity) {
    if (isBrowser) {
      return html`<ha-svg-icon .path=${mdiMonitor}></ha-svg-icon>`;
    }
    if (stateObj) {
      return html` <ha-state-icon .stateObj=${stateObj}></ha-state-icon> `;
    }
    return html`
      <ha-domain-icon .domain=${computeDomain(this.entityId)}></ha-domain-icon>
    `;
  }

  public willUpdate(changedProps: PropertyValues<this>) {
    super.willUpdate(changedProps);
    if (changedProps.has("entityId")) {
      this._tearDownBrowserPlayer();
    }
    if (!changedProps.has("hass") || this.entityId === BROWSER_PLAYER) {
      return;
    }
    // Reset new media expected if media player state changes
    const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
    if (
      !oldHass ||
      oldHass.states[this.entityId] !== this.hass.states[this.entityId]
    ) {
      this._newMediaExpected = false;
    }
    if (changedProps.has("hass")) {
      this._updateVolumeValueFromState(this._stateObj);
    }
  }

  protected updated(changedProps: PropertyValues) {
    super.updated(changedProps);

    if (this.entityId === BROWSER_PLAYER) {
      if (!changedProps.has("_browserPlayer")) {
        return;
      }
    } else {
      const oldHass = changedProps.get("hass") as HomeAssistant | undefined;
      if (oldHass && oldHass.states[this.entityId] === this._stateObj) {
        return;
      }
    }

    const stateObj = this._stateObj;

    if (this.entityId === BROWSER_PLAYER) {
      this._updateVolumeValueFromState(stateObj);
    }

    this._syncVolumeSlider();
  }

  private get _stateObj(): MediaPlayerEntity | undefined {
    if (this.entityId === BROWSER_PLAYER) {
      return this._browserPlayer
        ? this._browserPlayer.toStateObj()
        : BrowserMediaPlayer.idleStateObj();
    }
    return this.hass!.states[this.entityId] as MediaPlayerEntity | undefined;
  }

  private _tearDownBrowserPlayer() {
    if (this._browserPlayer) {
      this._browserPlayer.remove();
      this._browserPlayer = undefined;
    }
  }

  private _openMoreInfo() {
    if (this.entityId === BROWSER_PLAYER) {
      return;
    }
    fireEvent(this, "hass-more-info", { entityId: this.entityId });
  }

  private _updateVolumeValueFromState(stateObj?: MediaPlayerEntity): void {
    if (!stateObj) {
      return;
    }
    const volumeLevel = stateObj.attributes.volume_level;
    if (typeof volumeLevel !== "number" || !Number.isFinite(volumeLevel)) {
      return;
    }
    this._volumeValue = Math.round(volumeLevel * 100);
  }

  private _syncVolumeSlider(): void {
    if (!this._volumeSlider || this._volumeController.isInteracting) {
      return;
    }
    this._volumeSlider.value = this._volumeValue;
  }

  private _selectOverflowAction(ev: HaDropdownSelectEvent): void {
    this._handleControl(ev.detail.item.value);
  }

  private _handleControl(action: string): void {
    const player = this._stateObj;
    if (!player || !computeMediaControls(player, true)?.some((control) => control.action === action)) {
      return;
    }
    if (!this._browserPlayer) {
      handleMediaControlClick(this.hass, player, action);
      return;
    }
    if (action === "media_pause") {
      this._browserPlayer.pause();
    } else if (action === "media_play") {
      this._browserPlayer.play();
    }
  }

  private _handleMediaSeekChanged(e: HASSDomTargetEvent<HaSlider>): void {
    if (!this._stateObj) {
      return;
    }

    const newValue = e.target.value;
    this._progressController.seek(newValue);

    if (this.entityId === BROWSER_PLAYER) {
      this._browserPlayer?.seek(newValue);
      return;
    }

    this.hass.callService("media_player", "media_seek", {
      entity_id: this._stateObj.entity_id,
      seek_position: newValue,
    });
  }

  private _handlePlayerSelect(ev: HASSDomEvent<{ value: string }>): void {
    ev.stopPropagation();
    const { value: entityId } = ev.detail;
    if (!entityId) {
      return;
    }
    fireEvent(this, "player-picked", { entityId });
  }

  private _setVolume(value: number) {
    const volume = value / 100;
    if (this._browserPlayer) {
      this._browserPlayerVolume = volume;
      this._browserPlayer.setVolume(volume);
      return;
    }
    setMediaPlayerVolume(this.hass, this.entityId, volume);
  }

  static styles = css`
    :host {
      display: flex;
      height: var(--dock-height);
      box-sizing: border-box;
      align-items: center;
      gap: 12px;
      padding: 8px 12px;
      border-radius: 28px;
      background: var(--md-sys-color-surface-container, var(--card-background-color));
      box-shadow: var(--ha-box-shadow-l);
    }

    .info {
      border: 0;
      padding: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
    }
    .info:enabled { cursor: pointer; }
    .info:focus-visible { outline: 2px solid var(--primary-color); }
    .art {
      width: 56px;
      height: 56px;
      flex: none;
      border-radius: 14px;
      object-fit: cover;
    }
    .fallback {
      display: grid;
      place-items: center;
      background: var(--secondary-background-color);
    }
    .media-info { min-width: 0; }
    .title, .secondary {
      display: block;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .secondary,
    .progress {
      color: var(--secondary-text-color);
    }

    .player-label {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ha-space-1);
      max-width: 120px;
    }

    .player-label > div {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .player-secondary {
      font-size: var(--ha-font-size-s);
      color: color-mix(in srgb, currentColor 70%, transparent);
    }

    .choose-player {
      flex: 1;
      display: flex;
      justify-content: flex-end;
      align-items: center;
      min-width: 0;
      gap: var(--ha-space-2);
    }

    .controls {
      height: 48px;
      padding-bottom: 4px;
    }

    .controls-progress {
      flex: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      min-width: 0;
    }

    .progress {
      display: flex;
      width: 100%;
      align-items: center;
    }

    .progress > div:first-child {
      margin-inline-end: var(--ha-space-2);
    }

    .progress > div:last-child {
      margin-inline-start: var(--ha-space-2);
    }

    .progress ha-slider {
      flex: 1;
      min-width: 0;
      margin: 0 4px;
    }

    ha-dropdown.volume-menu::part(menu) {
      width: 220px;
      max-width: 220px;
      overflow: visible;
      padding: 15px 15px;
    }

    .volume-slider-container {
      width: 100%;
    }

    @media (pointer: coarse) {
      .volume-slider {
        pointer-events: none;
      }
    }

    .controls {
      display: flex;
      max-width: 100%;
      flex-shrink: 0;
      overflow-x: auto;
    }
    :host([narrow]) {
      padding: 4px 8px 8px;
      gap: 4px;
    }
    :host([narrow]) .art { width: 44px; height: 44px; }
    :host([narrow]) .controls-progress,
    :host([narrow]) .choose-player { flex: 0 1 auto; }
    :host([narrow]) .controls { padding: 0; }
    :host([narrow]) .choose-player { gap: 0; }
    :host([narrow]) ha-button[slot=field] { --wa-form-control-padding-inline: 8px; }
    :host([narrow]) .controls-progress:only-child { flex: 1; }
    :host([narrow]) .progress-slider {
      position: absolute;
      inset-inline: 24px;
      bottom: 0;
      height: 12px;
      width: auto;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-bar-media-player": BarMediaPlayer;
  }
}
