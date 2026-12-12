import {
  mdiChartBox,
  mdiCog,
  mdiFolder,
  mdiInformationOutline,
  mdiPlayBoxMultiple,
  mdiPuzzle,
  mdiVideo,
} from "@mdi/js";
import type { PropertyValues } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import type { HASSDomCurrentTargetEvent } from "../../../../../common/dom/fire_event";
import { isComponentLoaded } from "../../../../../common/config/is_component_loaded";
import { fireEvent } from "../../../../../common/dom/fire_event";
import "../../../../../components/ha-alert";
import "../../../../../components/ha-checkbox";
import "../../../../../components/input/ha-input-search";
import { searchMatcher } from "../../../../../common/regex/filter";
import "../../../../../components/ha-button";
import "../../../../../components/ha-expansion-panel";
import "../../../../../components/ha-select";
import "../../../../../components/ha-spinner";
import "../../../../../components/ha-tooltip";
import "../../../../../components/item/ha-list-item-base";
import "../../../../../components/item/ha-list-item-switch";
import type { HaListItemSwitch } from "../../../../../components/item/ha-list-item-switch";
import "../../../../../components/list/ha-list-base";
import { fetchHassioAddonsInfo } from "../../../../../data/hassio/addon";
import type { HostDisksUsage } from "../../../../../data/hassio/host";
import { fetchHostDisksUsage } from "../../../../../data/hassio/host";
import { getRecorderInfo } from "../../../../../data/recorder";
import type { VideoRecordingsList } from "../../../../../data/backup_video_recordings";
import {
  fetchVideoRecordings,
  OTHER_VIDEO_SOURCE,
  shortFolder,
  VIDEO_EXTENSIONS,
  videoSizeByPlace,
} from "../../../../../data/backup_video_recordings";
import type { HomeAssistant, ValueChangedEvent } from "../../../../../types";
import { bytesToString } from "../../../../../util/bytes-to-string";
import "../ha-backup-addons-picker";
import type { BackupAddonItem } from "../ha-backup-addons-picker";

export interface FormData {
  homeassistant: boolean;
  database: boolean;
  media: boolean;
  share: boolean;
  local_addons: boolean;
  addons_mode: "all" | "custom" | "none";
  addons: string[];
  video_recordings: boolean;
  video_mode: "all" | "custom";
  video_sources: string[];
}

const INITIAL_FORM_DATA: FormData = {
  homeassistant: false,
  database: false,
  media: false,
  share: false,
  local_addons: false,
  addons_mode: "all",
  addons: [],
  video_recordings: false,
  video_mode: "all",
  video_sources: [],
};

export interface BackupConfigData {
  include_homeassistant?: boolean;
  include_database: boolean;
  include_folders?: string[];
  include_all_addons: boolean;
  include_addons?: string[];
  /** Video recordings without the rest of Media and Share. */
  include_video_recordings?: boolean;
  /** Cameras whose recordings go in; null or missing means all. */
  video_recording_sources?: string[] | null;
}

declare global {
  interface HASSDomEvents {
    "backup-addons-fetched": undefined;
  }
  interface WindowEventMap {
    "backup-camera-recordings-changed": Event;
  }
}

@customElement("ha-backup-config-data")
class HaBackupConfigData extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean, attribute: "force-home-assistant" })
  public forceHomeAssistant = false;

  @property({ attribute: "hide-addon-version", type: Boolean })
  public hideAddonVersion = false;

  @state() private value?: BackupConfigData;

  @state() private _addons: BackupAddonItem[] = [];

  @state() private _showAddons = false;

  @state() private _showDbOption = true;

  @state() private _storageInfo?: HostDisksUsage | null;

  @state() private _videoList?: VideoRecordingsList | null;

  @state() private _videoSearch = "";

  public connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(
      "backup-camera-recordings-changed",
      this._fetchVideoRecordings
    );
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(
      "backup-camera-recordings-changed",
      this._fetchVideoRecordings
    );
  }

  private _fetchVideoRecordings = async () => {
    try {
      this._videoList = await fetchVideoRecordings(this.hass, true);
    } catch (_err: any) {
      // An older backend has no video recordings to offer.
      this._videoList = null;
    }
  };

  protected firstUpdated(changedProperties: PropertyValues<this>): void {
    super.firstUpdated(changedProperties);
    this._checkDbOption();
    if (isComponentLoaded(this.hass.config, "hassio")) {
      this._fetchAddons();
      this._fetchStorageInfo();
      this._fetchVideoRecordings();
    }
  }

  protected updated(changedProperties: PropertyValues): void {
    if (changedProperties.has("value")) {
      if (isComponentLoaded(this.hass.config, "hassio")) {
        if (this.value?.include_addons?.length) {
          this._showAddons = true;
        }
      }
    }
  }

  private async _fetchAddons() {
    const { addons } = await fetchHassioAddonsInfo(this.hass);
    this._addons = addons;
    fireEvent(this, "backup-addons-fetched");
  }

  private async _checkDbOption() {
    if (isComponentLoaded(this.hass.config, "recorder")) {
      const info = await getRecorderInfo(this.hass.connection);
      this._showDbOption = info.db_in_default_location;
      if (!this._showDbOption && this.value?.include_database) {
        this.value.include_database = false;
      }
    } else {
      this._showDbOption = false;
    }
  }

  private async _fetchStorageInfo() {
    try {
      this._storageInfo = await fetchHostDisksUsage(this.hass, "default", 3);
    } catch (_err: any) {
      this._storageInfo = null;
    }
  }

  private _hasLocalAddons(addons: BackupAddonItem[]): boolean {
    return addons.some((addon) => addon.slug.startsWith("local_"));
  }

  private _estimateBackupSize = memoizeOne(
    (
      data: FormData,
      storageInfo: HostDisksUsage | null | undefined,
      addonsLength: number,
      videoList: VideoRecordingsList | null | undefined
    ): {
      compressedBytes: number;
      addonsNotAccurate: boolean;
    } | null => {
      if (!storageInfo?.children) {
        return null;
      }

      let totalBytes = 0;

      const segments: Record<string, number> = {};
      storageInfo.children.forEach((child) => {
        segments[child.id] = child.used_bytes;
      });

      if (data.homeassistant) {
        totalBytes += segments.homeassistant ?? 0;
      }
      if (data.media) {
        totalBytes += segments.media ?? 0;
      }
      if (data.share) {
        totalBytes += segments.share ?? 0;
      }

      if (videoList) {
        // Recordings left out of every backup do not count.
        if (!videoList.include_camera_recordings) {
          const cameras = videoList.sources
            .filter((source) => source.id !== OTHER_VIDEO_SOURCE)
            .map((source) => source.id);
          const left = videoSizeByPlace(videoList, cameras);
          if (data.homeassistant) {
            totalBytes -= Math.min(left.config, segments.homeassistant ?? 0);
          }
          if (data.media) {
            totalBytes -= Math.min(left.media, segments.media ?? 0);
          }
          if (data.share) {
            totalBytes -= Math.min(left.share, segments.share ?? 0);
          }
        } else {
          const cameras = videoList.sources
            .filter((source) => source.id !== OTHER_VIDEO_SOURCE)
            .map((source) => source.id);
          // All takes every camera, but not the other video files in Media.
          const chosen = data.video_recordings
            ? data.video_mode === "custom"
              ? data.video_sources
              : cameras
            : [];
          // Recordings in the settings folder follow the Video recordings
          // choice: the cameras it does not take stay out of the backup.
          if (data.homeassistant) {
            const notTaken = videoSizeByPlace(
              videoList,
              cameras.filter((id) => !chosen.includes(id))
            );
            totalBytes -= Math.min(
              notTaken.config,
              segments.homeassistant ?? 0
            );
          }
          if (data.video_recordings) {
            // Only the parts of Media and Share that are not in whole.
            const video = videoSizeByPlace(videoList, chosen);
            if (!data.media) {
              totalBytes += video.media;
            }
            if (!data.share) {
              totalBytes += video.share;
            }
          }
        }
      }

      if (
        data.addons_mode === "all" ||
        (data.addons_mode === "custom" && data.addons.length > 0)
      ) {
        // It would be better if we could receive individual app sizes in the WS request instead
        totalBytes +=
          (segments.addons_data ?? 0) + (segments.addons_config ?? 0);
      }

      return {
        // Estimate compressed size (40% reduction typical for gzip)
        compressedBytes: Math.round(Math.max(totalBytes, 0) * 0.6),
        addonsNotAccurate:
          data.addons_mode === "custom" &&
          data.addons.length > 0 &&
          data.addons.length !== addonsLength,
      };
    }
  );

  private _getData = memoizeOne(
    (value: BackupConfigData | undefined, showAddon: boolean): FormData => {
      if (!value) {
        return INITIAL_FORM_DATA;
      }

      const config = value;

      const addons = config.include_addons?.slice() ?? [];

      return {
        homeassistant: config.include_homeassistant || this.forceHomeAssistant,
        database: config.include_database,
        media: config.include_folders?.includes("media") || false,
        share: config.include_folders?.includes("share") || false,
        local_addons: config.include_folders?.includes("addons/local") || false,
        addons_mode: config.include_all_addons
          ? "all"
          : addons.length > 0 || showAddon
            ? "custom"
            : "none",
        addons: addons,
        video_recordings: config.include_video_recordings ?? false,
        video_mode: config.video_recording_sources ? "custom" : "all",
        video_sources: config.video_recording_sources?.slice() ?? [],
      };
    }
  );

  private _setData(data: FormData) {
    const include_folders = [
      ...(data.media ? ["media"] : []),
      ...(data.share ? ["share"] : []),
      ...(data.local_addons ? ["addons/local"] : []),
    ];

    const include_addons = data.addons_mode === "custom" ? data.addons : [];

    this.value = {
      include_homeassistant:
        data.homeassistant || data.database || this.forceHomeAssistant,
      include_addons: include_addons.length ? include_addons : undefined,
      include_all_addons: data.addons_mode === "all",
      include_database: data.database,
      include_folders: include_folders.length ? include_folders : undefined,
      include_video_recordings: data.video_recordings,
      video_recording_sources:
        data.video_recordings && data.video_mode === "custom"
          ? data.video_sources
          : null,
    };

    fireEvent(this, "value-changed", { value: this.value });
  }

  protected render() {
    const data = this._getData(this.value, this._showAddons);

    const isHassio = isComponentLoaded(this.hass.config, "hassio");

    return html`
      ${this._renderSizeEstimate()}
      <ha-list-base>
        <ha-list-item-switch
          wrap-headline
          wrap-supporting-text
          id="homeassistant"
          @change=${this._switchChanged}
          .checked=${data.homeassistant}
          .disabled=${this.forceHomeAssistant || data.database}
        >
          <ha-svg-icon slot="start" .path=${mdiCog}></ha-svg-icon>
          <span slot="headline">
            ${this.hass.localize("ui.panel.config.backup.data.ha_settings")}
          </span>
          <span slot="supporting-text">
            ${
              this.forceHomeAssistant
                ? this.hass.localize(
                    "ui.panel.config.backup.data.ha_settings_included_description"
                  )
                : this.hass.localize(
                    "ui.panel.config.backup.data.ha_settings_description"
                  )
            }
          </span>
        </ha-list-item-switch>

        ${
          this._showDbOption
            ? html`<ha-list-item-switch
                wrap-headline
                wrap-supporting-text
                id="database"
                @change=${this._switchChanged}
                .checked=${data.database}
              >
                <ha-svg-icon slot="start" .path=${mdiChartBox}></ha-svg-icon>
                <span slot="headline">
                  ${this.hass.localize("ui.panel.config.backup.data.history")}
                </span>
                <span slot="supporting-text">
                  ${this.hass.localize(
                    "ui.panel.config.backup.data.history_description"
                  )}
                </span>
              </ha-list-item-switch>`
            : nothing
        }
        ${
          isHassio
            ? html`
                <ha-list-item-switch
                  wrap-headline
                  wrap-supporting-text
                  id="media"
                  @change=${this._switchChanged}
                  .checked=${data.media}
                >
                  <ha-svg-icon
                    slot="start"
                    .path=${mdiPlayBoxMultiple}
                  ></ha-svg-icon>
                  <span slot="headline">
                    ${this.hass.localize("ui.panel.config.backup.data.media")}
                  </span>
                  <span slot="supporting-text">
                    ${this.hass.localize(
                      "ui.panel.config.backup.data.media_description"
                    )}
                  </span>
                </ha-list-item-switch>

                ${this._renderVideoRecordings(data)}

                <ha-list-item-switch
                  wrap-headline
                  wrap-supporting-text
                  id="share"
                  @change=${this._switchChanged}
                  .checked=${data.share}
                >
                  <ha-svg-icon slot="start" .path=${mdiFolder}></ha-svg-icon>
                  <span slot="headline">
                    ${this.hass.localize(
                      "ui.panel.config.backup.data.share_folder"
                    )}
                  </span>
                  <span slot="supporting-text">
                    ${this.hass.localize(
                      "ui.panel.config.backup.data.share_folder_desc"
                    )}
                  </span>
                </ha-list-item-switch>

                ${
                  this._hasLocalAddons(this._addons)
                    ? html`
                        <ha-list-item-switch
                          wrap-headline
                          wrap-supporting-text
                          id="local_addons"
                          @change=${this._switchChanged}
                          .checked=${data.local_addons}
                        >
                          <ha-svg-icon
                            slot="start"
                            .path=${mdiFolder}
                          ></ha-svg-icon>
                          <span slot="headline">
                            ${this.hass.localize(
                              "ui.panel.config.backup.data.local_apps"
                            )}
                          </span>
                          <span slot="supporting-text">
                            ${this.hass.localize(
                              "ui.panel.config.backup.data.local_apps_description"
                            )}
                          </span>
                        </ha-list-item-switch>
                      `
                    : nothing
                }
                ${
                  this._addons.length
                    ? html`
                        <ha-list-item-base wrap-headline wrap-supporting-text>
                          <ha-svg-icon
                            slot="start"
                            .path=${mdiPuzzle}
                          ></ha-svg-icon>
                          <span slot="headline">
                            ${this.hass.localize(
                              "ui.panel.config.backup.data.apps"
                            )}
                          </span>
                          <span slot="supporting-text">
                            ${this.hass.localize(
                              "ui.panel.config.backup.data.apps_description"
                            )}
                          </span>
                          <ha-select
                            slot="end"
                            @selected=${this._selectChanged}
                            .value=${data.addons_mode}
                            .options=${[
                              {
                                value: "all",
                                label: this.hass.localize(
                                  "ui.panel.config.backup.data.apps_all"
                                ),
                              },
                              {
                                value: "none",
                                label: this.hass.localize(
                                  "ui.panel.config.backup.data.apps_none"
                                ),
                              },
                              {
                                value: "custom",
                                label: this.hass.localize(
                                  "ui.panel.config.backup.data.apps_custom"
                                ),
                              },
                            ]}
                          ></ha-select>
                        </ha-list-item-base>
                      `
                    : nothing
                }
              `
            : nothing
        }
      </ha-list-base>
      ${isHassio ? this._renderVideoSourcePicker(data) : nothing}
      ${
        isHassio && this._showAddons && this._addons.length
          ? html`
              <ha-expansion-panel
                .header=${this.hass.localize("ui.panel.config.backup.data.apps")}
                outlined
                expanded
              >
                <ha-backup-addons-picker
                  .hass=${this.hass}
                  .value=${data.addons}
                  @value-changed=${this._addonsChanged}
                  .addons=${this._addons}
                  .hideVersion=${this.hideAddonVersion}
                ></ha-backup-addons-picker>
              </ha-expansion-panel>
            `
          : nothing
      }
    `;
  }

  private _videoLabel(key: string, values?: Record<string, string | number>) {
    return this.hass.localize(
      `ui.panel.config.backup.data.video_recordings.${key}` as any,
      values
    );
  }

  private _renderVideoRecordings(data: FormData) {
    const list = this._videoList;
    if (!list) {
      return nothing;
    }
    const leftOut = !list.include_camera_recordings;
    const cameras = list.sources.filter(
      (source) => source.id !== OTHER_VIDEO_SOURCE
    );
    const folders = Array.from(
      new Set(
        cameras.flatMap((source) =>
          source.folders
            .filter((folder) => !folder.includes("/.buffer/"))
            .map(shortFolder)
        )
      )
    );
    const on = data.video_recordings && !leftOut;
    return html`
      <ha-list-item-switch
        wrap-headline
        wrap-supporting-text
        id="video_recordings"
        @change=${this._switchChanged}
        .checked=${on}
        .disabled=${leftOut}
      >
        <ha-svg-icon slot="start" .path=${mdiVideo}></ha-svg-icon>
        <span slot="headline">
          ${this._videoLabel("title")}
          <span class="new">${this._videoLabel("new")}</span>
        </span>
        <span slot="supporting-text">
          ${
            leftOut
              ? this._videoLabel("left_out")
              : this._videoLabel("description")
          }
        </span>
      </ha-list-item-switch>
      ${
        on
          ? html`
              <div class="video-folders">
                ${folders.map((folder) => html`<code>${folder}</code>`)}
                ${
                  data.video_mode === "custom" &&
                  data.video_sources.includes(OTHER_VIDEO_SOURCE)
                    ? html`<code
                        >${this._videoLabel("other_files", {
                          first: VIDEO_EXTENSIONS.slice(0, 3).join(", "),
                          count: VIDEO_EXTENSIONS.length - 3,
                        })}</code
                      >`
                    : nothing
                }
              </div>
              ${
                cameras.length
                  ? html`
                      <ha-list-item-base
                        wrap-headline
                        wrap-supporting-text
                        class="video-cameras"
                      >
                        <span slot="headline"
                          >${this._videoLabel("cameras")}</span
                        >
                        <span slot="supporting-text">
                          ${this._videoLabel("cameras_description")}
                        </span>
                        <ha-select
                          slot="end"
                          @selected=${this._videoModeChanged}
                          .value=${data.video_mode}
                          .options=${[
                            { value: "all", label: this._videoLabel("all") },
                            {
                              value: "custom",
                              label: this._videoLabel("custom"),
                            },
                          ]}
                        ></ha-select>
                      </ha-list-item-base>
                    `
                  : nothing
              }
            `
          : nothing
      }
    `;
  }

  private _renderVideoSourcePicker(data: FormData) {
    const list = this._videoList;
    if (
      !list ||
      !list.include_camera_recordings ||
      !data.video_recordings ||
      data.video_mode !== "custom"
    ) {
      return nothing;
    }
    const matches = searchMatcher(this._videoSearch);
    const sources = list.sources.filter((source) =>
      matches(source.name, source.id, ...source.folders.map(shortFolder))
    );
    return html`
      <ha-expansion-panel
        .header=${this._videoLabel("cameras")}
        outlined
        expanded
      >
        <ha-input-search
          appearance="outlined"
          .label=${this._videoLabel("search_cameras")}
          .value=${this._videoSearch}
          .patternSamples=${list.sources.map((source) => source.name)}
          @input=${this._videoSearchChanged}
        ></ha-input-search>
        ${
          sources.length
            ? html`<div class="video-sources">
                ${sources.map((source) => {
                  const total = list.totals[source.id];
                  return html`
                    <ha-checkbox
                      class="video-source"
                      .checked=${data.video_sources.includes(source.id)}
                      .value=${source.id}
                      @change=${this._videoSourceChanged}
                    >
                      <span class="name">
                        ${
                          source.id === OTHER_VIDEO_SOURCE
                            ? this._videoLabel("other_source")
                            : source.name
                        }
                        <span class="detail">
                          ${this._videoLabel("source_total", {
                            count: total?.count ?? 0,
                            size: bytesToString(total?.size ?? 0),
                          })}
                          ${
                            source.in_settings
                              ? html`· ${this._videoLabel("source_in_settings")}`
                              : nothing
                          }
                        </span>
                      </span>
                    </ha-checkbox>
                  `;
                })}
              </div>`
            : html`<p class="empty">${this._videoLabel("no_cameras_match")}</p>`
        }
      </ha-expansion-panel>
    `;
  }

  private _videoSearchChanged(ev: Event) {
    this._videoSearch = (ev.target as HTMLInputElement).value ?? "";
  }

  private _videoModeChanged(
    ev: ValueChangedEvent<"all" | "custom" | undefined>
  ) {
    const value = ev.detail.value;
    if (!value) {
      return;
    }
    const data = this._getData(this.value, this._showAddons);
    if (data.video_mode === value) {
      return;
    }
    this._setData({
      ...data,
      video_mode: value,
      video_sources:
        value === "custom" && !data.video_sources.length
          ? (this._videoList?.sources ?? []).map((source) => source.id)
          : data.video_sources,
    });
  }

  private _videoSourceChanged(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement;
    const data = this._getData(this.value, this._showAddons);
    const sources = data.video_sources.filter((id) => id !== target.value);
    if (target.checked) {
      sources.push(target.value);
    }
    this._setData({ ...data, video_sources: sources });
  }

  private _switchChanged(ev: HASSDomCurrentTargetEvent<HaListItemSwitch>) {
    const target = ev.currentTarget;
    const data = this._getData(this.value, this._showAddons);
    this._setData({
      ...data,
      [target.id]: target.checked,
    });
  }

  private _selectChanged(
    ev: ValueChangedEvent<"all" | "none" | "custom" | undefined>
  ) {
    const value = ev.detail.value;

    if (!value) {
      return;
    }
    const data = this._getData(this.value, this._showAddons);

    this._setData({
      ...data,
      addons_mode: value,
    });
    this._showAddons = value === "custom";
  }

  private _addonsChanged(ev: CustomEvent) {
    ev.stopPropagation();
    const addons = ev.detail.value;
    const data = this._getData(this.value, this._showAddons);
    this._setData({
      ...data,
      addons,
    });
  }

  private _renderSizeEstimate() {
    if (!isComponentLoaded(this.hass.config, "hassio")) {
      return nothing;
    }

    const data = this._getData(this.value, this._showAddons);

    if (!(
      data.homeassistant ||
      data.database ||
      data.media ||
      data.share ||
      data.local_addons ||
      data.video_recordings ||
      data.addons_mode === "all" ||
      (data.addons_mode === "custom" && data.addons.length > 0)
    )) {
      return nothing;
    }

    if (this._storageInfo === undefined) {
      return html`
        <ha-alert alert-type="info">
          <ha-spinner slot="icon"></ha-spinner>
          ${this.hass.localize(
            "ui.panel.config.backup.data.estimated_size_loading"
          )}
        </ha-alert>
      `;
    }

    if (!this._storageInfo || !this._storageInfo.children) {
      return nothing;
    }

    const result = this._estimateBackupSize(
      data,
      this._storageInfo,
      this._addons.length,
      this._videoList
    );
    if (result === null) {
      return nothing;
    }

    const { compressedBytes, addonsNotAccurate } = result;

    return html`
      <span class="estimated-size">
        <span class="estimated-size-heading">
          ${this.hass.localize("ui.panel.config.backup.data.estimated_size")}
          <ha-svg-icon
            id="estimated-size-info"
            .path=${mdiInformationOutline}
          ></ha-svg-icon>
          <ha-tooltip for="estimated-size-info" placement="right">
            ${this.hass.localize(
              "ui.panel.config.backup.data.estimated_size_disclaimer"
            )}
            ${
              addonsNotAccurate
                ? html`<br /><br />${this.hass.localize(
                      "ui.panel.config.backup.data.estimated_size_disclaimer_apps_custom"
                    )}`
                : nothing
            }
          </ha-tooltip>
        </span>
        <span class="estimated-size-value">
          ${bytesToString(compressedBytes)}
        </span>
      </span>
    `;
  }

  static styles = css`
    .estimated-size {
      display: block;
      margin-top: var(--ha-space-2);
      font-size: var(--ha-font-size-m);
    }
    .estimated-size-heading {
      font-size: var(--ha-font-size-m);
      line-height: var(--ha-line-height-expanded);
    }
    .estimated-size-heading ha-svg-icon {
      --mdc-icon-size: 16px;
      color: var(--secondary-text-color);
      margin-inline-start: var(--ha-space-1);
      vertical-align: middle;
    }
    .estimated-size-value {
      display: block;
      font-size: var(--ha-font-size-s);
      color: var(--secondary-text-color);
    }
    ha-spinner {
      --ha-spinner-size: 24px;
    }
    ha-list-base {
      --ha-row-item-padding-inline: 0;
    }
    ha-list-item-base::part(start),
    ha-list-item-switch::part(start) {
      color: var(--ha-color-text-secondary);
    }
    ha-select {
      min-width: 210px;
    }
    @media all and (max-width: 450px) {
      ha-select {
        min-width: 140px;
        width: 140px;
      }
    }
    ha-expansion-panel {
      margin-bottom: var(--ha-space-4);
    }
    .new {
      display: inline-block;
      margin-inline-start: var(--ha-space-2);
      padding: 0 var(--ha-space-2);
      border-radius: var(--ha-border-radius-pill, 999px);
      background: var(
        --ha-color-fill-primary-quiet-resting,
        rgba(0, 0, 0, 0.08)
      );
      color: var(--ha-color-on-primary-quiet, var(--primary-color));
      font-size: var(--ha-font-size-s);
      font-weight: var(--ha-font-weight-medium, 500);
      line-height: 20px;
      vertical-align: middle;
    }
    .video-folders {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-2);
      padding-inline-start: 40px;
      margin-bottom: var(--ha-space-2);
    }
    .video-folders code {
      padding: 2px var(--ha-space-2);
      border-radius: var(--ha-border-radius-sm, 6px);
      background: var(
        --ha-color-fill-neutral-quiet-resting,
        rgba(0, 0, 0, 0.06)
      );
      font-family: var(--ha-font-family-code, monospace);
      font-size: var(--ha-font-size-s);
      overflow-wrap: anywhere;
    }
    .video-cameras {
      padding-inline-start: 40px;
    }
    ha-input-search {
      display: block;
      margin-bottom: var(--ha-space-2);
    }
    .video-sources {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
    }
    .video-source {
      display: block;
      padding: var(--ha-space-2) 0;
    }
    .video-source .name {
      display: flex;
      flex-direction: column;
    }
    .video-source .detail,
    .empty {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-backup-config-data": HaBackupConfigData;
  }
}
