import {
  mdiAlertCircleOutline,
  mdiBackupRestore,
  mdiCheckboxMarkedOutline,
  mdiClose,
  mdiCloudOutline,
  mdiDelete,
  mdiDownload,
  mdiFilterVariant,
  mdiFilterVariantRemove,
  mdiFormatListBulleted,
  mdiMagnifyMinusOutline,
  mdiMagnifyPlusOutline,
  mdiMovieOpenOutline,
  mdiRefresh,
  mdiTimelineClockOutline,
  mdiViewGridOutline,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues, TemplateResult } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators";
import { repeat } from "lit/directives/repeat";
import memoizeOne from "memoize-one";
import { formatTime } from "../../../common/datetime/format_time";
import { resolveTimeZone } from "../../../common/datetime/resolve-time-zone";
import { storage } from "../../../common/decorators/storage";
import { fireEvent } from "../../../common/dom/fire_event";
import { computeStateName } from "../../../common/entity/compute_state_name";
import { withLanguageMode } from "../../../common/language-mode/language-mode";
import { navigate } from "../../../common/navigate";
import { regexQuery, regexRanges } from "../../../common/regex/filter";
import "../../../components/chips/ha-chip-set";
import "../../../components/chips/ha-filter-chip";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-button-toggle-group";
import "../../../components/ha-card";
import "../../../components/ha-checkbox";
import "../../../components/ha-filter-states";
import "../../../components/ha-icon-button";
import "../../../components/ha-select";
import type { HaSelectOption } from "../../../components/ha-select";
import "../../../components/ha-svg-icon";
import "../../../components/ha-switch";
import "../../../components/input/ha-input";
import "../../../components/input/ha-input-search";
import "../../../components/skeleton/ha-skeleton-text";
import { getSignedPath } from "../../../data/auth";
import type { BackupConfig, GenerateBackupParams } from "../../../data/backup";
import {
  CLOUD_AGENT,
  fetchBackupConfig,
  generateBackup,
} from "../../../data/backup";
import type {
  RecordingLibrary,
  RecordingLibraryItem,
} from "../../../data/camera_recording";
import {
  deleteRecordings,
  fetchRecordingLibrary,
  LIBRARY_MAX_DAYS,
  libraryItemPath,
} from "../../../data/camera_recording";
import { showConfirmationDialog } from "../../../dialogs/generic/show-dialog-box";
import "../../../layouts/hass-subpage";
import { haMotionKeyframes } from "../../../resources/motion-styles";
import type { HomeAssistant, Route, ToggleButton } from "../../../types";
import { bytesToString } from "../../../util/bytes-to-string";
import { fileDownload } from "../../../util/file_download";
import { showToast } from "../../../util/toast";
import { dropAgentsRequiringEncryption } from "../backup/helper/backup-encryption";
import "./ha-recording-player";
import "./ha-recording-preview";
import type {
  DatePreset,
  LibraryFilters,
  LibraryKind,
  LibraryView,
  LibraryWhere,
  TimelineRange,
  TimelineSpan,
  TimelineZoom,
} from "./recordings-library";
import {
  canBackUpAlone,
  customWindow,
  DATE_PRESETS,
  dayKey,
  eventsByCamera,
  eventsInside,
  filterCount,
  filterLibrary,
  groupByDay,
  libraryTotals,
  NO_LIBRARY_FILTERS,
  nextOfCamera,
  presetWindow,
  recordingKey,
  stepZoom,
  TIMELINE_DAY_WIDTH,
  TIMELINE_ZOOMS,
  timelineRange,
} from "./recordings-library";

/** Cards shown before Show more. */
const PAGE_SIZE = 120;

/** Files downloaded at once, so the browser does not block them. */
const MAX_DOWNLOADS = 25;

const KINDS: LibraryKind[] = ["recording", "event_clip", "event_image"];

const WHERE: LibraryWhere[] = ["here", "away_only"];

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const length = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
};

/**
 * Every recording, event clip and event picture of every camera, from every
 * recording place: browsed by day in a grid, a list or a timeline, searched
 * with the pattern builder, narrowed with filters, played with full
 * controls, and downloaded, backed up or deleted in bulk.
 */
@customElement("ha-config-recordings")
class HaConfigRecordings extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route?: Route;

  @state() private _library?: RecordingLibrary;

  @state() private _error?: string;

  @state() private _notSetUp = false;

  @state() private _loading = false;

  @state() private _preset: DatePreset = "today";

  @state() private _from = "";

  @state() private _to = "";

  @state() private _query = "";

  @state() private _filters: LibraryFilters = NO_LIBRARY_FILTERS;

  @state() private _filtersOpen = false;

  @state() private _selected = new Set<string>();

  @state() private _limit = PAGE_SIZE;

  @state() private _playing?: RecordingLibraryItem;

  @state() private _playSrc?: string;

  @state() private _timelineDay?: string;

  @state() private _busy?: "delete" | "backup" | "download";

  @query("ha-recording-player") private _player?: HTMLElement;

  @query(".side.sheet") private _sheet?: HTMLElement;

  @query(".main") private _main?: HTMLElement;

  @query(".timeline.range") private _rangeTimeline?: HTMLElement;

  private _mainObserver?: ResizeObserver;

  @storage({ key: "recordings-browser-view", state: true, subscribe: false })
  private _view: LibraryView = "grid";

  @storage({ key: "recordings-browser-play-on", state: true, subscribe: false })
  private _playOn = true;

  @storage({
    key: "recordings-browser-timeline-span",
    state: true,
    subscribe: false,
  })
  private _timelineSpan: TimelineSpan = "range";

  @storage({
    key: "recordings-browser-timeline-zoom",
    state: true,
    subscribe: false,
  })
  private _timelineZoom: TimelineZoom = "fit";

  /** Set when the every-day timeline should show its newest day next. */
  private _timelineToEnd = false;

  private _request = 0;

  private _playRequest = 0;

  private _l(key: string, values?: Record<string, string | number>) {
    return withLanguageMode(this.hass.localize)(
      `ui.panel.config.recordings.${key}` as "ui.panel.config.recordings.caption",
      values
    );
  }

  private get _timeZone(): string {
    return resolveTimeZone(
      this.hass.locale.time_zone,
      this.hass.config.time_zone
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._watchMain();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._mainObserver?.disconnect();
    this._mainObserver = undefined;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._watchMain();
    if (changed.has("_selected")) {
      this._placeSelection();
    }
    if (this._timelineToEnd) {
      const scroller = this._rangeTimeline;
      if (scroller) {
        this._timelineToEnd = false;
        scroller.scrollLeft = scroller.scrollWidth;
      }
    }
  }

  /** The selection bar floats over the page, so it follows the list column. */
  private _watchMain(): void {
    if (this._mainObserver || !this._main) {
      return;
    }
    this._mainObserver = new ResizeObserver(() => this._placeSelection());
    this._mainObserver.observe(this._main);
  }

  private _placeSelection(): void {
    const main = this._main;
    if (!main) {
      return;
    }
    const rect = main.getBoundingClientRect();
    this.style.setProperty("--recordings-main-left", `${rect.left}px`);
    this.style.setProperty("--recordings-main-width", `${rect.width}px`);
  }

  protected firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const preset = new URLSearchParams(window.location.search).get("range");
    if (
      preset &&
      (DATE_PRESETS as string[]).includes(preset) &&
      preset !== "custom"
    ) {
      this._preset = preset as DatePreset;
    }
    const camera = new URLSearchParams(window.location.search).get("camera");
    if (camera) {
      this._filters = { ...NO_LIBRARY_FILTERS, cameras: [camera] };
    }
    this._load();
  }

  private _window(): { start: Date; end: Date } | undefined {
    if (this._preset === "custom") {
      return customWindow(this._from, this._to, this._timeZone);
    }
    return presetWindow(this._preset, new Date(), this._timeZone);
  }

  private async _load() {
    const range = this._window();
    if (!range) {
      return;
    }
    const request = ++this._request;
    this._loading = true;
    try {
      const library = await fetchRecordingLibrary(
        this.hass,
        range.start,
        range.end
      );
      if (request !== this._request) {
        return;
      }
      this._library = library;
      this._error = undefined;
      this._notSetUp = false;
      // New dates: open a zoomed timeline on the latest day, not the oldest.
      this._timelineToEnd = true;
      const keys = new Set(library.recordings.map(recordingKey));
      this._selected = new Set(
        [...this._selected].filter((key) => keys.has(key))
      );
      if (
        this._timelineDay &&
        !library.recordings.some(
          (item) => dayKey(item.start, this._timeZone) === this._timelineDay
        )
      ) {
        this._timelineDay = undefined;
      }
    } catch (err: any) {
      if (request !== this._request) {
        return;
      }
      if (err?.code === "unknown_command") {
        this._notSetUp = true;
        this._library = undefined;
        this._error = undefined;
      } else {
        this._error = err?.message ?? String(err);
      }
    } finally {
      if (request === this._request) {
        this._loading = false;
      }
    }
  }

  private _events = memoizeOne((library?: RecordingLibrary) =>
    eventsByCamera(library?.events ?? [])
  );

  private _cameraName = (entityId: string): string => {
    const stateObj = this.hass.states[entityId];
    return stateObj ? computeStateName(stateObj) : entityId;
  };

  private _placeLabel = (entryId: string): string => {
    const place = this._library?.places.find(
      (entry) => entry.entry_id === entryId
    );
    return place ? place.title || place.label : entryId;
  };

  private _kindLabel = (kind: LibraryKind): string => this._l(`kind.${kind}`);

  private _timeLabel = (seconds: number): string =>
    formatTime(new Date(seconds * 1000), this.hass.locale, this.hass.config);

  private _shown = memoizeOne(
    (
      library: RecordingLibrary | undefined,
      filters: LibraryFilters,
      search: string,
      _language: string
    ): RecordingLibraryItem[] =>
      library
        ? filterLibrary(library.recordings, filters, search, {
            cameraName: this._cameraName,
            kindLabel: this._kindLabel,
            placeLabel: this._placeLabel,
            timeLabel: this._timeLabel,
            timeZone: this._timeZone,
            events: this._events(library),
          })
        : []
  );

  private get _shownItems(): RecordingLibraryItem[] {
    return this._shown(
      this._library,
      this._filters,
      this._query,
      this.hass.language
    );
  }

  protected render(): TemplateResult {
    const shown = this._shownItems;
    const player = this._playing
      ? html`<div class="side ${this.narrow ? "sheet" : ""}">
          ${this._renderPlayer(this._playing, shown)}
        </div>`
      : nothing;
    return html`
      <hass-subpage
        .hass=${this.hass}
        .narrow=${this.narrow}
        back-path="/config/system"
        .header=${this._l("caption")}
      >
        <ha-icon-button
          slot="toolbar-icon"
          .path=${mdiRefresh}
          .label=${this._l("refresh")}
          .disabled=${this._loading}
          @click=${this._load}
        ></ha-icon-button>
        <div
          class="layout ${this._playing && !this.narrow ? "with-player" : ""}"
        >
          <div class="main" aria-busy=${this._loading ? "true" : "false"}>
            <p class="intro">${this._l("description")}</p>
            ${
              this._error
                ? html`<ha-alert alert-type="error">${this._error}</ha-alert>`
                : nothing
            }
            ${this.narrow ? player : nothing}
            ${this._notSetUp ? this._renderNotSetUp() : this._renderBrowser(shown)}
            ${this._renderSelectionBar()}
          </div>
          ${this.narrow ? nothing : player}
        </div>
      </hass-subpage>
    `;
  }

  private _renderNotSetUp(): TemplateResult {
    return html`<ha-card>
      <div class="card-content empty">
        <ha-svg-icon .path=${mdiMovieOpenOutline}></ha-svg-icon>
        <p>${this._l("not_set_up")}</p>
        <ha-button @click=${this._openCameraRecording}
          >${this._l("set_up")}</ha-button
        >
      </div>
    </ha-card>`;
  }

  private _renderBrowser(shown: RecordingLibraryItem[]): TemplateResult {
    const library = this._library;
    const totals = libraryTotals(shown);
    const filters = filterCount(this._filters);
    const patternError = regexQuery(this._query)?.error;
    const viewButtons: ToggleButton[] = [
      {
        label: this._l("view.grid"),
        iconPath: mdiViewGridOutline,
        value: "grid",
      },
      {
        label: this._l("view.list"),
        iconPath: mdiFormatListBulleted,
        value: "list",
      },
      {
        label: this._l("view.timeline"),
        iconPath: mdiTimelineClockOutline,
        value: "timeline",
      },
    ];
    return html`
      <div class="bar dates" role="group" aria-label=${this._l("dates.label")}>
        <ha-chip-set>
          ${DATE_PRESETS.map(
            (preset) =>
              html`<ha-filter-chip
                .label=${this._l(`dates.${preset}`)}
                .selected=${this._preset === preset}
                data-preset=${preset}
                @click=${this._presetPicked}
              ></ha-filter-chip>`
          )}
        </ha-chip-set>
        ${
          this._preset === "custom"
            ? html`<div class="custom">
                <ha-input
                  type="date"
                  appearance="outlined"
                  .label=${this._l("dates.from")}
                  .value=${this._from}
                  data-field="from"
                  @change=${this._dayPicked}
                ></ha-input>
                <ha-input
                  type="date"
                  appearance="outlined"
                  .label=${this._l("dates.to")}
                  .value=${this._to}
                  data-field="to"
                  @change=${this._dayPicked}
                ></ha-input>
                ${
                  this._from && !this._window()
                    ? html`<p class="hint" role="alert">
                        ${this._l("dates.too_long", { days: LIBRARY_MAX_DAYS })}
                      </p>`
                    : nothing
                }
              </div>`
            : nothing
        }
      </div>
      <div class="bar tools">
        <ha-input-search
          appearance="outlined"
          .label=${this._l("search")}
          .value=${this._query}
          .patternSamples=${this._samples(library)}
          @input=${this._queryChanged}
        ></ha-input-search>
        <ha-button-toggle-group
          size="s"
          .buttons=${viewButtons}
          .active=${this._view}
          @value-changed=${this._viewChanged}
        ></ha-button-toggle-group>
        <ha-button
          appearance=${this._filtersOpen || filters ? "filled" : "outlined"}
          size="small"
          @click=${this._toggleFilters}
          aria-expanded=${this._filtersOpen ? "true" : "false"}
        >
          <ha-svg-icon slot="start" .path=${mdiFilterVariant}></ha-svg-icon>
          ${filters ? this._l("filters_count", { count: filters }) : this._l("filters")}
        </ha-button>
      </div>
      ${
        patternError
          ? html`<p class="pattern-error" role="alert">
              <ha-svg-icon .path=${mdiAlertCircleOutline}></ha-svg-icon>
              ${this._l("pattern_error", {
                reason: withLanguageMode(this.hass.localize)(
                  `ui.regex.filter_error.${patternError}` as any
                ),
              })}
            </p>`
          : nothing
      }
      ${
        library && library.cameras.length > 1
          ? html`<ha-chip-set
              class="cameras"
              role="group"
              aria-label=${this._l("cameras")}
            >
              ${this._cameraIds(library).map(
                (entityId) =>
                  html`<ha-filter-chip
                    .label=${this._cameraName(entityId)}
                    .selected=${this._filters.cameras.length === 1 && this._filters.cameras[0] === entityId}
                    data-camera=${entityId}
                    @click=${this._cameraChip}
                  ></ha-filter-chip>`
              )}
            </ha-chip-set>`
          : nothing
      }
      ${this._filtersOpen && library ? this._renderFilters(library) : nothing}
      ${
        library
          ? html`<div class="tiles">
              <div class="tile">
                <b>${totals.count}</b><span>${this._l("tile.recordings")}</span>
              </div>
              <div class="tile">
                <b>${bytesToString(totals.size)}</b
                ><span>${this._l("tile.size")}</span>
              </div>
              <div class="tile">
                <b>${totals.here}</b><span>${this._l("tile.here")}</span>
              </div>
              <div class="tile">
                <b>${totals.awayOnly}</b
                ><span>${this._l("tile.away_only")}</span>
              </div>
            </div>`
          : nothing
      }
      ${
        library?.truncated
          ? html`<ha-alert alert-type="info"
              >${this._l("truncated", { count: library.recordings.length })}</ha-alert
            >`
          : nothing
      }
      ${!library && !this._error ? this._renderLoading() : nothing}
      ${library && !shown.length ? this._renderEmpty(library) : nothing}
      ${
        library && shown.length
          ? this._view === "timeline"
            ? this._renderTimeline(shown)
            : this._view === "list"
              ? this._renderList(shown)
              : this._renderGrid(shown)
          : nothing
      }
    `;
  }

  private _samples = memoizeOne((library?: RecordingLibrary) =>
    library
      ? [
          ...this._cameraIds(library).flatMap((id) => [
            this._cameraName(id),
            id,
          ]),
          ...library.recordings.slice(0, 5).map((item) => item.name),
        ]
      : []
  );

  private _cameraIds(library: RecordingLibrary): string[] {
    return [...new Set(library.cameras.map((cam) => cam.entity_id))].sort(
      (a, b) =>
        this._cameraName(a).localeCompare(
          this._cameraName(b),
          this.hass.language
        )
    );
  }

  private _renderLoading(): TemplateResult {
    return html`<div
      class="grid"
      role="status"
      aria-label=${this._l("loading")}
    >
      ${[0, 1, 2, 3, 4, 5].map(
        () =>
          html`<div class="card skeleton">
            <div class="still"></div>
            <ha-skeleton-text></ha-skeleton-text>
            <ha-skeleton-text></ha-skeleton-text>
          </div>`
      )}
    </div>`;
  }

  private _renderEmpty(library: RecordingLibrary): TemplateResult {
    const narrowed =
      filterCount(this._filters) > 0 || this._query.trim() !== "";
    return html`<div class="empty-state">
      <ha-svg-icon .path=${mdiMovieOpenOutline}></ha-svg-icon>
      <p>
        ${
          narrowed
            ? this._l("empty.no_match")
            : library.recordings.length
              ? this._l("empty.no_match")
              : this._l("empty.none", {
                  range: this._l(`dates.${this._preset}`),
                })
        }
      </p>
      ${
        narrowed
          ? html`<ha-button appearance="plain" @click=${this._clearAll}>
              <ha-svg-icon
                slot="start"
                .path=${mdiFilterVariantRemove}
              ></ha-svg-icon>
              ${this._l("clear_filters")}
            </ha-button>`
          : this._preset !== "month"
            ? html`<ha-button
                appearance="plain"
                data-preset="month"
                @click=${this._presetPicked}
              >
                ${this._l("empty.look_further")}
              </ha-button>`
            : nothing
      }
    </div>`;
  }

  private _renderFilters(library: RecordingLibrary): TemplateResult {
    const cameraIds = this._cameraIds(library);
    return html`<ha-card class="filters" outlined>
      <div class="filter-grid">
        <ha-filter-states
          searchable
          expanded
          .narrow=${this.narrow}
          .label=${this._l("filter.cameras")}
          .value=${this._filters.cameras}
          .states=${cameraIds.map((id) => ({ value: id, label: this._cameraName(id) }))}
          data-field="cameras"
          @data-table-filter-changed=${this._listFilterChanged}
        ></ha-filter-states>
        <ha-filter-states
          expanded
          .narrow=${this.narrow}
          .label=${this._l("filter.kind")}
          .value=${this._filters.kinds}
          .states=${KINDS.map((kind) => ({ value: kind, label: this._kindLabel(kind) }))}
          data-field="kinds"
          @data-table-filter-changed=${this._listFilterChanged}
        ></ha-filter-states>
        <ha-filter-states
          expanded
          .narrow=${this.narrow}
          .label=${this._l("filter.where")}
          .value=${this._filters.where}
          .states=${WHERE.map((where) => ({ value: where, label: this._l(`where.${where}`) }))}
          data-field="where"
          @data-table-filter-changed=${this._listFilterChanged}
        ></ha-filter-states>
        <div class="fields">
          <fieldset>
            <legend>${this._l("filter.time_of_day")}</legend>
            <ha-select
              .label=${this._l("filter.from_hour")}
              .value=${this._filters.fromHour}
              .options=${this._hourOptions(false)}
              data-field="fromHour"
              @selected=${this._hourPicked}
            ></ha-select>
            <ha-select
              .label=${this._l("filter.to_hour")}
              .value=${this._filters.toHour}
              .options=${this._hourOptions(true)}
              data-field="toHour"
              @selected=${this._hourPicked}
            ></ha-select>
          </fieldset>
          <fieldset>
            <legend>${this._l("filter.length")}</legend>
            <ha-input
              type="number"
              appearance="outlined"
              min="0"
              .label=${this._l("filter.at_least_min")}
              .value=${this._filters.minMinutes}
              data-field="minMinutes"
              @input=${this._fieldChanged}
            ></ha-input>
            <ha-input
              type="number"
              appearance="outlined"
              min="0"
              .label=${this._l("filter.at_most_min")}
              .value=${this._filters.maxMinutes}
              data-field="maxMinutes"
              @input=${this._fieldChanged}
            ></ha-input>
          </fieldset>
          <fieldset>
            <legend>${this._l("filter.size")}</legend>
            <ha-input
              type="number"
              appearance="outlined"
              min="0"
              .label=${this._l("filter.at_least_mb")}
              .value=${this._filters.minMb}
              data-field="minMb"
              @input=${this._fieldChanged}
            ></ha-input>
            <ha-input
              type="number"
              appearance="outlined"
              min="0"
              .label=${this._l("filter.at_most_mb")}
              .value=${this._filters.maxMb}
              data-field="maxMb"
              @input=${this._fieldChanged}
            ></ha-input>
          </fieldset>
          <label class="switch">
            <ha-switch
              .checked=${this._filters.withEvents}
              @change=${this._withEventsChanged}
            ></ha-switch>
            ${this._l("filter.with_events")}
          </label>
          <ha-button
            appearance="plain"
            .disabled=${!filterCount(this._filters)}
            @click=${this._clearFilters}
          >
            <ha-svg-icon
              slot="start"
              .path=${mdiFilterVariantRemove}
            ></ha-svg-icon>
            ${this._l("clear_filters")}
          </ha-button>
        </div>
      </div>
    </ha-card>`;
  }

  private _hourOptions(end: boolean): HaSelectOption[] {
    return [
      { value: "", label: this._l("filter.any") },
      ...HOURS.map((hour) => ({
        value: String(hour),
        label: this._hourLabel(hour, end),
      })),
    ];
  }

  private _hourPicked(ev: CustomEvent<{ value?: string | number }>) {
    const field = (ev.currentTarget as HTMLElement).dataset.field as
      "fromHour" | "toHour";
    const value = ev.detail.value === undefined ? "" : String(ev.detail.value);
    if (this._filters[field] !== value) {
      this._filters = { ...this._filters, [field]: value };
      this._limit = PAGE_SIZE;
    }
  }

  private _hourLabel(hour: number, end = false): string {
    const date = new Date(2000, 0, 1, hour, end ? 59 : 0);
    return new Intl.DateTimeFormat(this.hass.locale.language, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }

  private _highlight(text: string): TemplateResult | string {
    const needle = this._query.trim();
    if (!needle) {
      return text;
    }
    let ranges = regexRanges(needle, text);
    if (!ranges) {
      const at = text.toLowerCase().indexOf(needle.toLowerCase());
      ranges = at >= 0 ? [[at, at + needle.length]] : [];
    }
    if (!ranges.length) {
      return text;
    }
    const parts: (TemplateResult | string)[] = [];
    let last = 0;
    for (const [start, end] of ranges) {
      parts.push(
        text.slice(last, start),
        html`<mark>${text.slice(start, end)}</mark>`
      );
      last = end;
    }
    parts.push(text.slice(last));
    return html`${parts}`;
  }

  /** A short day name, such as Sun, Dec 6, for the timeline. */
  private _dayShort(day: string): string {
    const [year, month, date] = day.split("-").map(Number);
    return new Intl.DateTimeFormat(this.hass.locale.language, {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, date, 12)));
  }

  /** A day's name over its column, shorter when many days share the width. */
  private _dayLabel(day: string, count: number, zoomed: boolean): string {
    if (zoomed || count <= 10) {
      return this._dayShort(day);
    }
    const [year, month, date] = day.split("-").map(Number);
    return new Intl.DateTimeFormat(this.hass.locale.language, {
      ...(count <= 21 ? { weekday: "narrow" } : {}),
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, date, 12)));
  }

  private _dayTitle(day: string): string {
    const [year, month, date] = day.split("-").map(Number);
    // The day is already in the home time zone, so it is read back in UTC.
    return new Intl.DateTimeFormat(this.hass.locale.language, {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, date, 12)));
  }

  private _renderGrid(shown: RecordingLibraryItem[]): TemplateResult {
    const days = groupByDay(shown.slice(0, this._limit), this._timeZone);
    return html`
      ${days.map(
        (day) =>
          html`<section class="day">
            ${this._renderDayHeader(day.day, shown)}
            <div class="grid">
              ${repeat(day.items, recordingKey, (item, index) => this._renderCard(item, index))}
            </div>
          </section>`
      )}
      ${this._renderMore(shown)}
    `;
  }

  private _renderDayHeader(
    day: string,
    shown: RecordingLibraryItem[]
  ): TemplateResult {
    const items = shown.filter(
      (item) => dayKey(item.start, this._timeZone) === day
    );
    const size = items.reduce((sum, item) => sum + item.size, 0);
    const all = items.every((item) => this._selected.has(recordingKey(item)));
    return html`<div class="day-header">
      <h2>${this._dayTitle(day)}</h2>
      <span class="day-meta"
        >${this._l("day_meta", { count: items.length, size: bytesToString(size) })}</span
      >
      <ha-button
        size="small"
        appearance="plain"
        data-day=${day}
        @click=${this._selectDay}
      >
        <ha-svg-icon
          slot="start"
          .path=${mdiCheckboxMarkedOutline}
        ></ha-svg-icon>
        ${this._l(all ? "unselect_day" : "select_day")}
      </ha-button>
    </div>`;
  }

  private _renderMore(
    shown: RecordingLibraryItem[]
  ): TemplateResult | typeof nothing {
    if (shown.length <= this._limit) {
      return nothing;
    }
    return html`<div class="more">
      <ha-button appearance="outlined" @click=${this._showMore}>
        ${this._l("show_more", { shown: this._limit, total: shown.length })}
      </ha-button>
    </div>`;
  }

  private _renderCard(
    item: RecordingLibraryItem,
    index: number
  ): TemplateResult {
    const key = recordingKey(item);
    const selected = this._selected.has(key);
    const events = eventsInside(item, this._events(this._library)).length;
    const playing = this._playing && recordingKey(this._playing) === key;
    return html`<div
      class="card ${selected ? "selected" : ""} ${playing ? "playing" : ""}"
      style="--index:${Math.min(index, 12)}"
      role="button"
      tabindex="0"
      aria-label=${this._l("play_named", {
        camera: this._cameraName(item.entity_id),
        time: this._timeLabel(item.start),
      })}
      .item=${item}
      @click=${this._cardClicked}
      @keydown=${this._cardKey}
    >
      <ha-recording-preview
        .hass=${this.hass}
        .item=${item}
        .place=${this._placeLabel(item.entry_id)}
      ></ha-recording-preview>
      <ha-checkbox
        class="pick"
        .checked=${selected}
        .item=${item}
        aria-label=${this._l("choose")}
        @click=${this._stop}
        @change=${this._checkChanged}
      ></ha-checkbox>
      <span class="length">${length(item.end - item.start)}</span>
      ${
        !item.here
          ? html`<span class="away-badge" title=${this._l("where.away_only")}
              ><ha-svg-icon .path=${mdiCloudOutline}></ha-svg-icon
            ></span>`
          : nothing
      }
      <div class="card-text">
        <div class="name">
          ${this._highlight(this._cameraName(item.entity_id))}
        </div>
        <div class="meta">
          ${this._highlight(this._timeLabel(item.start))} ·
          ${bytesToString(item.size)}
          ${
            item.kind !== "recording"
              ? html` ·
                  <span class="kind"
                    >${this._highlight(this._kindLabel(item.kind))}</span
                  >`
              : nothing
          }
          ${
            events
              ? html` ·
                  <span class="events"
                    >${this._l("events", { count: events })}</span
                  >`
              : nothing
          }
        </div>
      </div>
    </div>`;
  }

  private _renderList(shown: RecordingLibraryItem[]): TemplateResult {
    const days = groupByDay(shown.slice(0, this._limit), this._timeZone);
    const events = this._events(this._library);
    return html`
      ${days.map(
        (day) =>
          html`<section class="day">
            ${this._renderDayHeader(day.day, shown)}
            <div class="rows" role="list">
              ${repeat(day.items, recordingKey, (item) => {
                const key = recordingKey(item);
                const count = eventsInside(item, events).length;
                return html`<div
                  class="row ${this._selected.has(key) ? "selected" : ""} ${this._playing && recordingKey(this._playing) === key ? "playing" : ""}"
                  role="listitem"
                  tabindex="0"
                  .item=${item}
                  @click=${this._cardClicked}
                  @keydown=${this._cardKey}
                >
                  <ha-checkbox
                    .checked=${this._selected.has(key)}
                    .item=${item}
                    aria-label=${this._l("choose")}
                    @click=${this._stop}
                    @change=${this._checkChanged}
                  ></ha-checkbox>
                  <ha-recording-preview
                    class="row-still"
                    compact
                    .hass=${this.hass}
                    .item=${item}
                    .place=${this._placeLabel(item.entry_id)}
                  ></ha-recording-preview>
                  <span class="row-main">
                    <span class="name"
                      >${this._highlight(this._cameraName(item.entity_id))}</span
                    >
                    <span class="meta">
                      ${this._highlight(this._timeLabel(item.start))} ·
                      ${this._highlight(this._kindLabel(item.kind))} ·
                      ${this._highlight(this._placeLabel(item.entry_id))}
                    </span>
                  </span>
                  ${
                    count
                      ? html`<span class="events"
                          >${this._l("events", { count })}</span
                        >`
                      : nothing
                  }
                  <span class="num">${length(item.end - item.start)}</span>
                  <span class="num">${bytesToString(item.size)}</span>
                  <ha-svg-icon
                    class="where"
                    .path=${item.here ? mdiMovieOpenOutline : mdiCloudOutline}
                    title=${this._l(item.here ? "where.here" : "where.away_only")}
                  ></ha-svg-icon>
                </div>`;
              })}
            </div>
          </section>`
      )}
      ${this._renderMore(shown)}
    `;
  }

  private _renderTimeline(shown: RecordingLibraryItem[]): TemplateResult {
    const range =
      this._timelineSpan === "range"
        ? timelineRange(shown, this._timeZone, this._window())
        : undefined;
    const spanButtons: ToggleButton[] = [
      { label: this._l("timeline.one_day"), value: "day" },
      { label: this._l("timeline.every_day"), value: "range" },
    ];
    const span = html`<ha-button-toggle-group
      class="span-toggle"
      size="s"
      .buttons=${spanButtons}
      .active=${range ? "range" : "day"}
      aria-label=${this._l("timeline.span")}
      @value-changed=${this._spanChanged}
    ></ha-button-toggle-group>`;
    return range
      ? this._renderTimelineRange(shown, range, span)
      : this._renderTimelineDay(shown, span);
  }

  private _renderTimelineRange(
    shown: RecordingLibraryItem[],
    range: TimelineRange,
    span: TemplateResult
  ): TemplateResult {
    const zoom = this._timelineZoom;
    const count = range.days.length;
    const dayWidth = TIMELINE_DAY_WIDTH[zoom];
    const total = range.end - range.start;
    const pos = (seconds: number) =>
      Math.min(100, Math.max(0, ((seconds - range.start) / total) * 100));
    const cameras = [...new Set(shown.map((item) => item.entity_id))].sort(
      (a, b) =>
        this._cameraName(a).localeCompare(
          this._cameraName(b),
          this.hass.language
        )
    );
    const events = this._events(this._library);
    const zoomButtons: ToggleButton[] = TIMELINE_ZOOMS.map((value) => ({
      label: this._l(`timeline.zoom_${value}`),
      value,
    }));
    // A short zoomed span still fills the box; a long one scrolls.
    const style = dayWidth
      ? `--track-width:minmax(${dayWidth * count}px, 1fr)`
      : "";
    return html`
      <div class="timeline-bar">
        ${span}
        <span class="range-summary">
          ${
            count === 1
              ? // One day needs no "Tue to Tue" range.
                this._l("timeline.range_one", {
                  day: this._dayShort(range.days[0].day),
                })
              : this._l("timeline.range", {
                  from: this._dayShort(range.days[0].day),
                  to: this._dayShort(range.days[count - 1].day),
                  count,
                })
          }
        </span>
        <span class="zoom-tools">
          <ha-icon-button
            .path=${mdiMagnifyMinusOutline}
            .label=${this._l("timeline.zoom_out")}
            .disabled=${zoom === TIMELINE_ZOOMS[0]}
            data-step="-1"
            @click=${this._zoomStepped}
          ></ha-icon-button>
          <ha-button-toggle-group
            size="s"
            .buttons=${zoomButtons}
            .active=${zoom}
            aria-label=${this._l("timeline.zoom")}
            @value-changed=${this._zoomChanged}
          ></ha-button-toggle-group>
          <ha-icon-button
            .path=${mdiMagnifyPlusOutline}
            .label=${this._l("timeline.zoom_in")}
            .disabled=${zoom === TIMELINE_ZOOMS[TIMELINE_ZOOMS.length - 1]}
            data-step="1"
            @click=${this._zoomStepped}
          ></ha-icon-button>
        </span>
      </div>
      <div class="timeline range ${dayWidth ? "zoomed" : ""}" style=${style}>
        <div class="axis">
          <span class="lane-name"></span>
          <div class="day-heads">
            ${range.days.map(
              (day, index) =>
                html`<button
                  class="day-head ${index % 2 ? "odd" : ""}"
                  style="left:${pos(day.start)}%;width:${pos(day.end) - pos(day.start)}%"
                  title=${this._l("timeline.open_day", {
                    day: this._dayTitle(day.day),
                  })}
                  aria-label=${this._l("timeline.open_day", {
                    day: this._dayTitle(day.day),
                  })}
                  data-day=${day.day}
                  @click=${this._rangeDayPicked}
                >
                  <span class="day-name"
                    >${this._dayLabel(day.day, count, !!dayWidth)}</span
                  >
                  ${
                    dayWidth
                      ? html`<span class="day-hours">
                          ${[6, 12, 18].map(
                            (hour) =>
                              html`<i style="left:${(hour / 24) * 100}%"
                                >${this._hourLabel(hour)}</i
                              >`
                          )}
                        </span>`
                      : nothing
                  }
                </button>`
            )}
          </div>
        </div>
        ${cameras.map((entityId) => {
          const lane = shown.filter((item) => item.entity_id === entityId);
          const marks = (events.get(entityId) ?? []).filter(
            (at) => at >= range.start && at < range.end
          );
          return html`<div class="lane">
            <span class="lane-name"
              >${this._highlight(this._cameraName(entityId))}</span
            >
            <div class="track range-track">
              ${range.days
                .slice(1)
                .map(
                  (day) =>
                    html`<span
                      class="day-line"
                      style="left:${pos(day.start)}%"
                    ></span>`
                )}
              ${lane.map(
                (item) =>
                  html`<button
                    class="lane-item ${item.here ? "" : "away"} ${item.kind} ${this._selected.has(recordingKey(item)) ? "selected" : ""}"
                    style="left:${pos(item.start)}%;width:max(3px, ${pos(item.end) - pos(item.start)}%)"
                    title=${`${this._dayShort(dayKey(item.start, this._timeZone))} ${this._timeLabel(item.start)} · ${length(item.end - item.start)} · ${this._kindLabel(item.kind)}`}
                    aria-label=${this._l("play_named", {
                      camera: this._cameraName(entityId),
                      time: `${this._dayShort(dayKey(item.start, this._timeZone))} ${this._timeLabel(item.start)}`,
                    })}
                    .item=${item}
                    @click=${this._cardClicked}
                  ></button>`
              )}
              ${marks.map((at) => html`<span class="lane-tick" style="left:${pos(at)}%"></span>`)}
            </div>
          </div>`;
        })}
      </div>
      <div class="legend range-legend">
        <span><i class="swatch here"></i>${this._l("where.here")}</span>
        <span><i class="swatch away"></i>${this._l("where.away_only")}</span>
        <span><i class="swatch event"></i>${this._l("timeline.event")}</span>
        <span class="legend-hint">${this._l("timeline.range_hint")}</span>
      </div>
    `;
  }

  private _renderTimelineDay(
    shown: RecordingLibraryItem[],
    spanToggle: TemplateResult
  ): TemplateResult {
    const tz = this._timeZone;
    const dayList = [...new Set(shown.map((item) => dayKey(item.start, tz)))];
    const day =
      this._timelineDay && dayList.includes(this._timelineDay)
        ? this._timelineDay
        : dayList[0];
    const items = shown.filter((item) => dayKey(item.start, tz) === day);
    const range = customWindow(day, day, tz)!;
    const begin = range.start.getTime() / 1000;
    const span = range.end.getTime() / 1000 - begin;
    const cameras = [...new Set(items.map((item) => item.entity_id))].sort(
      (a, b) =>
        this._cameraName(a).localeCompare(
          this._cameraName(b),
          this.hass.language
        )
    );
    const events = this._events(this._library);
    const pos = (seconds: number) =>
      Math.min(100, Math.max(0, ((seconds - begin) / span) * 100));
    return html`
      <div class="timeline-bar">
        ${spanToggle}
        <ha-chip-set
          class="timeline-days"
          role="group"
          aria-label=${this._l("timeline.day")}
        >
          ${dayList.map(
            (entry) =>
              html`<ha-filter-chip
                .label=${this._dayTitle(entry)}
                .selected=${entry === day}
                data-day=${entry}
                @click=${this._timelineDayPicked}
              ></ha-filter-chip>`
          )}
        </ha-chip-set>
      </div>
      <div class="timeline">
        <div class="axis">
          <span class="lane-name"></span>
          <div class="hours">
            ${[0, 3, 6, 9, 12, 15, 18, 21].map(
              (hour) =>
                html`<span style="left:${(hour / 24) * 100}%"
                  >${this._hourLabel(hour)}</span
                >`
            )}
          </div>
        </div>
        ${cameras.map((entityId) => {
          const lane = items.filter((item) => item.entity_id === entityId);
          const marks = (events.get(entityId) ?? []).filter(
            (at) => at >= begin && at < begin + span
          );
          return html`<div class="lane">
            <span class="lane-name"
              >${this._highlight(this._cameraName(entityId))}</span
            >
            <div class="track">
              ${lane.map(
                (item) =>
                  html`<button
                    class="lane-item ${item.here ? "" : "away"} ${item.kind} ${this._selected.has(recordingKey(item)) ? "selected" : ""}"
                    style="left:${pos(item.start)}%;width:max(3px, ${pos(item.end) - pos(item.start)}%)"
                    title=${`${this._timeLabel(item.start)} · ${length(item.end - item.start)} · ${this._kindLabel(item.kind)}`}
                    aria-label=${this._l("play_named", {
                      camera: this._cameraName(entityId),
                      time: this._timeLabel(item.start),
                    })}
                    .item=${item}
                    @click=${this._cardClicked}
                  ></button>`
              )}
              ${marks.map((at) => html`<span class="lane-tick" style="left:${pos(at)}%"></span>`)}
            </div>
          </div>`;
        })}
        <div class="legend">
          <span><i class="swatch here"></i>${this._l("where.here")}</span>
          <span><i class="swatch away"></i>${this._l("where.away_only")}</span>
          <span><i class="swatch event"></i>${this._l("timeline.event")}</span>
        </div>
      </div>
    `;
  }

  private _renderPlayer(
    item: RecordingLibraryItem,
    shown: RecordingLibraryItem[]
  ): TemplateResult {
    const events = eventsInside(item, this._events(this._library));
    const place = this._library?.places.find(
      (entry) => entry.entry_id === item.entry_id
    );
    return html`
      <ha-recording-player
        .hass=${this.hass}
        .item=${item}
        .src=${this._playSrc}
        .events=${events}
        .playOn=${this._playOn}
        ?has-previous=${!!nextOfCamera(shown, item, -1)}
        ?has-next=${!!nextOfCamera(shown, item, 1)}
        @recording-player-step=${this._step}
        @recording-player-ended=${this._ended}
        @recording-player-close=${this._closePlayer}
        @recording-player-play-on=${this._playOnChanged}
      ></ha-recording-player>
      <div class="details">
        <h3>${this._cameraName(item.entity_id)}</h3>
        <dl>
          <dt>${this._l("details.start")}</dt>
          <dd>
            ${this._dayTitle(dayKey(item.start, this._timeZone))},
            ${this._timeLabel(item.start)}
          </dd>
          <dt>${this._l("details.length")}</dt>
          <dd>${length(item.end - item.start)}</dd>
          <dt>${this._l("details.size")}</dt>
          <dd>${bytesToString(item.size)}</dd>
          <dt>${this._l("details.kind")}</dt>
          <dd>${this._kindLabel(item.kind)}</dd>
          <dt>${this._l("details.kept")}</dt>
          <dd>
            ${[
              item.here ? this._l("details.kept_here") : undefined,
              item.away && place
                ? this._l("details.kept_at", {
                    place: place.title || place.label,
                  })
                : undefined,
            ]
              .filter(Boolean)
              .join(" · ")}
          </dd>
          <dt>${this._l("details.events")}</dt>
          <dd>
            ${
              events.length
                ? events.map((at) => this._timeLabel(at)).join(", ")
                : this._l("details.no_events")
            }
          </dd>
          <dt>${this._l("details.file")}</dt>
          <dd class="file">${item.name}</dd>
        </dl>
        <div class="detail-actions">
          <ha-button
            appearance="outlined"
            size="small"
            .item=${item}
            @click=${this._downloadOne}
          >
            <ha-svg-icon slot="start" .path=${mdiDownload}></ha-svg-icon>
            ${this._l("actions.download")}
          </ha-button>
          <ha-button
            appearance="outlined"
            size="small"
            .disabled=${!canBackUpAlone(item)}
            .item=${item}
            @click=${this._backUpOne}
          >
            <ha-svg-icon slot="start" .path=${mdiBackupRestore}></ha-svg-icon>
            ${this._l("actions.back_up")}
          </ha-button>
          <ha-button
            appearance="outlined"
            size="small"
            variant="danger"
            .item=${item}
            @click=${this._deleteOne}
          >
            <ha-svg-icon slot="start" .path=${mdiDelete}></ha-svg-icon>
            ${this._l("actions.delete")}
          </ha-button>
        </div>
        ${
          item.path && !canBackUpAlone(item)
            ? html`<p class="hint">${this._l("backup_config_folder")}</p>`
            : nothing
        }
      </div>
    `;
  }

  private _renderSelectionBar(): TemplateResult | typeof nothing {
    if (!this._selected.size || !this._library) {
      return nothing;
    }
    const chosen = this._chosen();
    const size = chosen.reduce((sum, item) => sum + item.size, 0);
    const awayOnly = chosen.filter((item) => !item.here).length;
    const backable = chosen.filter(canBackUpAlone).length;
    return html`<div
      class="selection"
      role="region"
      aria-label=${this._l("selection.label")}
    >
      <ha-icon-button
        .path=${mdiClose}
        .label=${this._l("selection.clear")}
        @click=${this._clearSelection}
      ></ha-icon-button>
      <span class="count">
        <b
          >${this._l("selection.count", { count: chosen.length, size: bytesToString(size) })}</b
        >
        ${
          awayOnly
            ? html`<span
                >${this._l("selection.away_only", { count: awayOnly })}</span
              >`
            : nothing
        }
      </span>
      <span class="spacer"></span>
      <ha-button
        appearance="plain"
        size="small"
        .disabled=${!!this._busy}
        @click=${this._downloadSelected}
      >
        <ha-svg-icon slot="start" .path=${mdiDownload}></ha-svg-icon>
        ${this._l("actions.download")}
      </ha-button>
      <ha-button
        appearance="plain"
        size="small"
        .disabled=${!!this._busy || !backable}
        title=${backable < chosen.length ? this._l("selection.backup_some", { count: backable }) : ""}
        @click=${this._backUpSelected}
      >
        <ha-svg-icon slot="start" .path=${mdiBackupRestore}></ha-svg-icon>
        ${this._l("actions.back_up")}
      </ha-button>
      <ha-button
        appearance="filled"
        size="small"
        variant="danger"
        .disabled=${!!this._busy}
        @click=${this._deleteSelected}
      >
        <ha-svg-icon slot="start" .path=${mdiDelete}></ha-svg-icon>
        ${this._busy === "delete" ? this._l("selection.deleting") : this._l("actions.delete")}
      </ha-button>
    </div>`;
  }

  private _chosen(): RecordingLibraryItem[] {
    return (this._library?.recordings ?? []).filter((item) =>
      this._selected.has(recordingKey(item))
    );
  }

  // Events

  private _presetPicked(ev: Event) {
    const preset = (ev.currentTarget as HTMLElement).dataset
      .preset as DatePreset;
    if (preset === this._preset && preset !== "custom") {
      return;
    }
    this._preset = preset;
    this._limit = PAGE_SIZE;
    if (preset === "custom") {
      if (!this._from) {
        const today = dayKey(Date.now() / 1000, this._timeZone);
        this._from = today;
        this._to = today;
      }
    }
    this._load();
  }

  private _dayPicked(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement;
    const value = target.value ?? "";
    if (target.dataset.field === "from") {
      this._from = value;
    } else {
      this._to = value;
    }
    if (this._window()) {
      this._load();
    }
  }

  private _queryChanged(ev: Event) {
    this._query = (ev.target as HTMLInputElement).value ?? "";
    this._limit = PAGE_SIZE;
  }

  private _viewChanged(ev: CustomEvent<{ value?: string }>) {
    const value = ev.detail.value as LibraryView | undefined;
    if (value) {
      this._view = value;
    }
  }

  private _toggleFilters() {
    this._filtersOpen = !this._filtersOpen;
  }

  private _cameraChip(ev: Event) {
    const entityId = (ev.currentTarget as HTMLElement).dataset.camera!;
    const only =
      this._filters.cameras.length === 1 &&
      this._filters.cameras[0] === entityId;
    this._filters = { ...this._filters, cameras: only ? [] : [entityId] };
    this._limit = PAGE_SIZE;
  }

  private _listFilterChanged(ev: CustomEvent<{ value?: string[] }>) {
    const field = (ev.currentTarget as HTMLElement).dataset.field as
      "cameras" | "kinds" | "where";
    this._filters = { ...this._filters, [field]: ev.detail.value ?? [] };
    this._limit = PAGE_SIZE;
  }

  private _fieldChanged(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement;
    const field = target.dataset.field as
      "fromHour" | "toHour" | "minMinutes" | "maxMinutes" | "minMb" | "maxMb";
    this._filters = { ...this._filters, [field]: target.value ?? "" };
    this._limit = PAGE_SIZE;
  }

  private _withEventsChanged(ev: Event) {
    this._filters = {
      ...this._filters,
      withEvents: (ev.currentTarget as HTMLInputElement).checked,
    };
  }

  private _clearFilters() {
    this._filters = NO_LIBRARY_FILTERS;
  }

  private _clearAll() {
    this._filters = NO_LIBRARY_FILTERS;
    this._query = "";
  }

  private _showMore() {
    this._limit += PAGE_SIZE * 2;
  }

  private _stop(ev: Event) {
    ev.stopPropagation();
  }

  private _checkChanged(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement & {
      item: RecordingLibraryItem;
    };
    const key = recordingKey(target.item);
    const next = new Set(this._selected);
    if (target.checked) {
      next.add(key);
    } else {
      next.delete(key);
    }
    this._selected = next;
  }

  private _selectDay(ev: Event) {
    const day = (ev.currentTarget as HTMLElement).dataset.day!;
    const items = this._shownItems.filter(
      (item) => dayKey(item.start, this._timeZone) === day
    );
    const next = new Set(this._selected);
    const all = items.every((item) => next.has(recordingKey(item)));
    for (const item of items) {
      if (all) {
        next.delete(recordingKey(item));
      } else {
        next.add(recordingKey(item));
      }
    }
    this._selected = next;
  }

  private _clearSelection() {
    this._selected = new Set();
  }

  private _timelineDayPicked(ev: Event) {
    this._timelineDay = (ev.currentTarget as HTMLElement).dataset.day;
  }

  private _rangeDayPicked(ev: Event) {
    this._timelineDay = (ev.currentTarget as HTMLElement).dataset.day;
    this._timelineSpan = "day";
  }

  private _spanChanged(ev: CustomEvent<{ value?: string }>) {
    const value = ev.detail.value as TimelineSpan | undefined;
    if (value && value !== this._timelineSpan) {
      this._timelineSpan = value;
      this._timelineToEnd = value === "range";
    }
  }

  private _zoomChanged(ev: CustomEvent<{ value?: string }>) {
    const value = ev.detail.value as TimelineZoom | undefined;
    if (value && TIMELINE_ZOOMS.includes(value)) {
      this._timelineZoom = value;
      this._timelineToEnd = true;
    }
  }

  private _zoomStepped(ev: Event) {
    const step = Number((ev.currentTarget as HTMLElement).dataset.step) as
      1 | -1;
    this._timelineZoom = stepZoom(this._timelineZoom, step);
    this._timelineToEnd = true;
  }

  private _cardClicked(ev: Event) {
    const item = (
      ev.currentTarget as HTMLElement & { item: RecordingLibraryItem }
    ).item;
    if (this._selected.size && (ev as MouseEvent).shiftKey) {
      const next = new Set(this._selected);
      next.add(recordingKey(item));
      this._selected = next;
      return;
    }
    this._play(item);
  }

  private _cardKey(ev: KeyboardEvent) {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      this._cardClicked(ev);
    }
  }

  private async _play(item: RecordingLibraryItem) {
    const request = ++this._playRequest;
    this._playing = item;
    this._playSrc = undefined;
    try {
      const signed = await getSignedPath(this.hass, libraryItemPath(item));
      if (request === this._playRequest) {
        this._playSrc = signed.path;
      }
    } catch (err: any) {
      if (request === this._playRequest) {
        showToast(this, {
          message: this._l("play_failed", {
            error: err?.message ?? String(err),
          }),
        });
      }
    }
    await this.updateComplete;
    if (this.narrow) {
      this._sheet?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    this._player?.focus({ preventScroll: this.narrow });
  }

  private _step(ev: CustomEvent<{ direction: 1 | -1 }>) {
    if (!this._playing) {
      return;
    }
    const next = nextOfCamera(
      this._shownItems,
      this._playing,
      ev.detail.direction
    );
    if (next) {
      this._play(next);
    }
  }

  private _ended() {
    if (!this._playing || !this._playOn) {
      return;
    }
    const next = nextOfCamera(this._shownItems, this._playing, 1);
    if (next) {
      this._play(next);
    }
  }

  private _closePlayer() {
    this._playRequest++;
    this._playing = undefined;
    this._playSrc = undefined;
  }

  private _playOnChanged(ev: CustomEvent<{ value: boolean }>) {
    this._playOn = ev.detail.value;
  }

  private _openCameraRecording() {
    navigate("/config/camera_recording");
  }

  // Actions

  private _downloadOne(ev: Event) {
    this._download([
      (ev.currentTarget as HTMLElement & { item: RecordingLibraryItem }).item,
    ]);
  }

  private _downloadSelected() {
    this._download(this._chosen());
  }

  private async _download(items: RecordingLibraryItem[]) {
    if (!items.length) {
      return;
    }
    const batch = items.slice(0, MAX_DOWNLOADS);
    if (items.length > MAX_DOWNLOADS) {
      showToast(this, {
        message: this._l("download_limit", { count: MAX_DOWNLOADS }),
      });
    }
    this._busy = "download";
    try {
      for (const item of batch) {
        // eslint-disable-next-line no-await-in-loop
        const signed = await getSignedPath(this.hass, libraryItemPath(item));
        fileDownload(
          signed.path,
          `${item.entity_id.replace("camera.", "")}-${item.name}`
        );
        if (batch.length > 1) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => {
            setTimeout(resolve, 400);
          });
        }
      }
    } catch (err: any) {
      showToast(this, {
        message: this._l("download_failed", {
          error: err?.message ?? String(err),
        }),
      });
    } finally {
      this._busy = undefined;
    }
  }

  private _backUpOne(ev: Event) {
    this._backUp([
      (ev.currentTarget as HTMLElement & { item: RecordingLibraryItem }).item,
    ]);
  }

  private _backUpSelected() {
    this._backUp(this._chosen());
  }

  private async _backUp(items: RecordingLibraryItem[]) {
    const files = items.filter(canBackUpAlone);
    if (!files.length) {
      showToast(this, { message: this._l("backup.only_media") });
      return;
    }
    let config: BackupConfig;
    try {
      config = (await fetchBackupConfig(this.hass)).config;
    } catch (err: any) {
      showToast(this, {
        message: this._l("backup.failed", {
          error: err?.message ?? String(err),
        }),
      });
      return;
    }
    const password = config.create_backup.password || undefined;
    const agentIds = dropAgentsRequiringEncryption(
      // A backup without the Home Assistant settings cannot go to the cloud.
      config.create_backup.agent_ids.filter(
        (agentId) => agentId !== CLOUD_AGENT
      ),
      !!password
    );
    if (!agentIds.length) {
      showToast(this, { message: this._l("backup.no_locations") });
      return;
    }
    const size = files.reduce((sum, item) => sum + item.size, 0);
    const skipped = items.length - files.length;
    const confirmed = await showConfirmationDialog(this, {
      title: this._l("backup.title", { count: files.length }),
      text: [
        this._l("backup.text", {
          count: files.length,
          size: bytesToString(size),
        }),
        skipped ? this._l("backup.skipped", { count: skipped }) : "",
      ]
        .filter(Boolean)
        .join(" "),
      confirmText: this._l("actions.back_up"),
    });
    if (!confirmed) {
      return;
    }
    const params: GenerateBackupParams = {
      agent_ids: agentIds,
      include_homeassistant: false,
      include_database: false,
      include_all_addons: false,
      video_recording_files: files.map((item) => item.path!),
      name: this._l("backup.name", { count: files.length }),
      password,
    };
    this._busy = "backup";
    try {
      await generateBackup(this.hass, params);
      fireEvent(this, "ha-refresh-backup-info");
      showToast(this, {
        message: this._l("backup.started"),
        action: {
          text: this._l("backup.open"),
          action: () => navigate("/config/backup/backups"),
        },
      });
    } catch (err: any) {
      showToast(this, {
        message: this._l("backup.failed", {
          error: err?.message ?? String(err),
        }),
      });
    } finally {
      this._busy = undefined;
    }
  }

  private _deleteOne(ev: Event) {
    this._delete([
      (ev.currentTarget as HTMLElement & { item: RecordingLibraryItem }).item,
    ]);
  }

  private _deleteSelected() {
    this._delete(this._chosen());
  }

  private async _delete(items: RecordingLibraryItem[]) {
    if (!items.length) {
      return;
    }
    const size = items.reduce((sum, item) => sum + item.size, 0);
    const away = items.filter((item) => item.away).length;
    const confirmed = await showConfirmationDialog(this, {
      title: this._l("delete.title", { count: items.length }),
      text: [
        this._l("delete.text", {
          count: items.length,
          size: bytesToString(size),
        }),
        away ? this._l("delete.away", { count: away }) : "",
        this._l("delete.backups"),
      ]
        .filter(Boolean)
        .join(" "),
      confirmText: this._l("delete.confirm", { count: items.length }),
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    this._busy = "delete";
    try {
      const result = await deleteRecordings(this.hass, items);
      const gone = new Set(result.deleted.map(recordingKey));
      if (this._library) {
        this._library = {
          ...this._library,
          recordings: this._library.recordings.filter(
            (item) => !gone.has(recordingKey(item))
          ),
        };
      }
      this._selected = new Set(
        [...this._selected].filter((key) => !gone.has(key))
      );
      if (this._playing && gone.has(recordingKey(this._playing))) {
        this._closePlayer();
      }
      showToast(this, {
        message: result.failed.length
          ? this._l("delete.partly", {
              deleted: result.deleted.length,
              failed: result.failed.length,
            })
          : this._l("delete.done", {
              count: result.deleted.length,
              size: bytesToString(result.freed),
            }),
      });
    } catch (err: any) {
      showToast(this, {
        message: this._l("delete.failed", {
          error: err?.message ?? String(err),
        }),
      });
    } finally {
      this._busy = undefined;
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haMotionKeyframes,
      css`
        :host {
          display: block;
        }
        .layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: var(--ha-space-4);
          padding: var(--ha-space-4);
          padding-bottom: 96px;
          max-width: 1600px;
          margin: 0 auto;
          box-sizing: border-box;
        }
        .layout.with-player {
          grid-template-columns: minmax(0, 1fr) minmax(360px, 44%);
        }
        .main {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
          min-width: 0;
        }
        .intro {
          margin: 0;
          color: var(--secondary-text-color);
        }
        .bar {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
          align-items: center;
        }
        .custom {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
          align-items: center;
        }
        .custom ha-input {
          width: 170px;
        }
        .hint {
          margin: 0;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .tools ha-input-search {
          flex: 1 1 260px;
          min-width: 0;
        }
        .pattern-error {
          display: flex;
          align-items: center;
          gap: var(--ha-space-1);
          margin: 0;
          color: var(--error-color);
          --mdc-icon-size: 18px;
        }
        .tiles {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: var(--ha-space-2);
        }
        .tile {
          background: var(--ha-card-background, var(--card-background-color));
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-lg, 12px);
          padding: var(--ha-space-2) var(--ha-space-3);
          display: flex;
          flex-direction: column;
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
        }
        .tile b {
          font-size: var(--ha-font-size-xl, 20px);
          font-variant-numeric: tabular-nums;
        }
        .tile span {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .filters {
          padding: var(--ha-space-3);
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
        }
        .filter-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: var(--ha-space-3);
        }
        .filter-grid ha-filter-states {
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-lg, 12px);
          overflow: hidden;
          max-height: 320px;
        }
        .fields {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        fieldset {
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-lg, 12px);
          margin: 0;
          padding: var(--ha-space-2) var(--ha-space-3);
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
        }
        legend {
          padding: 0 var(--ha-space-1);
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        fieldset ha-select {
          flex: 1 1 120px;
        }
        fieldset ha-input {
          flex: 1 1 100px;
        }
        .switch {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
        }
        .day {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
        }
        .day-header {
          display: flex;
          align-items: baseline;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
          margin-top: var(--ha-space-2);
        }
        .day-header h2 {
          margin: 0;
          font-size: var(--ha-font-size-l, 16px);
          font-weight: var(--ha-font-weight-medium, 500);
        }
        .day-meta {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
          flex: 1;
        }
        .grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: var(--ha-space-3);
        }
        .with-player .grid {
          grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
        }
        .card {
          position: relative;
          border-radius: var(--ha-border-radius-lg, 12px);
          overflow: hidden;
          background: var(--ha-card-background, var(--card-background-color));
          border: 1px solid var(--divider-color);
          cursor: pointer;
          outline: none;
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
          animation-delay: calc(var(--index, 0) * 25ms);
          transition:
            box-shadow var(--ha-animation-duration-normal, 200ms) ease,
            transform var(--ha-animation-duration-normal, 200ms) ease;
        }
        .card:hover {
          box-shadow: var(--ha-box-shadow-m, 0 2px 8px rgba(0, 0, 0, 0.2));
        }
        .card:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: 2px;
        }
        .card.selected {
          border-color: var(--primary-color);
          box-shadow: 0 0 0 2px var(--primary-color);
        }
        .card.playing {
          border-color: var(--primary-color);
        }
        .card.skeleton {
          cursor: default;
          padding-bottom: var(--ha-space-2);
        }
        .card.skeleton .still {
          aspect-ratio: 16 / 9;
          background: var(--secondary-background-color);
        }
        .pick {
          position: absolute;
          top: 4px;
          left: 4px;
          background: rgba(0, 0, 0, 0.35);
          border-radius: 8px;
          --mdc-checkbox-unchecked-color: #fff;
        }
        .length,
        .away-badge {
          position: absolute;
          right: 6px;
          padding: 1px 6px;
          border-radius: 6px;
          background: rgba(0, 0, 0, 0.65);
          color: #fff;
          font-size: var(--ha-font-size-xs, 12px);
          font-variant-numeric: tabular-nums;
        }
        .length {
          top: calc(56.25% - 26px);
        }
        .away-badge {
          top: 6px;
          --mdc-icon-size: 16px;
          display: flex;
        }
        .card-text {
          padding: var(--ha-space-2) var(--ha-space-3);
        }
        .name {
          font-weight: var(--ha-font-weight-medium, 500);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .meta {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .events {
          color: var(--warning-color, #e65100);
        }
        mark {
          background: var(
            --ha-color-fill-primary-normal-resting,
            rgba(3, 169, 244, 0.2)
          );
          color: inherit;
          border-radius: 3px;
        }
        .rows {
          display: flex;
          flex-direction: column;
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-lg, 12px);
          overflow: hidden;
          background: var(--ha-card-background, var(--card-background-color));
        }
        .row {
          display: flex;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-1) var(--ha-space-3) var(--ha-space-1)
            var(--ha-space-1);
          border-bottom: 1px solid var(--divider-color);
          cursor: pointer;
          outline: none;
        }
        .row:last-child {
          border-bottom: none;
        }
        .row:hover,
        .row:focus-visible {
          background: var(--secondary-background-color);
        }
        .row.selected,
        .row.playing {
          background: var(
            --ha-color-fill-primary-quiet-resting,
            rgba(3, 169, 244, 0.08)
          );
        }
        .row-still {
          width: 80px;
          flex: none;
        }
        .where {
          color: var(--secondary-text-color);
          --mdc-icon-size: 20px;
          flex: none;
        }
        .row-main {
          display: flex;
          flex-direction: column;
          flex: 1;
          min-width: 0;
        }
        .num {
          font-variant-numeric: tabular-nums;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
          min-width: 56px;
          text-align: right;
        }
        .more {
          display: flex;
          justify-content: center;
          padding: var(--ha-space-3);
        }
        .empty-state,
        .empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: var(--ha-space-2);
          padding: var(--ha-space-8) var(--ha-space-4);
          color: var(--secondary-text-color);
          text-align: center;
          --mdc-icon-size: 48px;
        }
        .timeline {
          border: 1px solid var(--divider-color);
          border-radius: var(--ha-border-radius-lg, 12px);
          padding: var(--ha-space-3);
          background: var(--ha-card-background, var(--card-background-color));
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
          overflow-x: auto;
        }
        .axis,
        .lane {
          display: grid;
          grid-template-columns: 140px minmax(480px, 1fr);
          gap: var(--ha-space-2);
          align-items: center;
        }
        .lane-name {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: var(--ha-font-size-s, 13px);
        }
        .hours {
          position: relative;
          height: 18px;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-xs, 12px);
        }
        .hours span {
          position: absolute;
          transform: translateX(-2px);
        }
        .lane .track {
          position: relative;
          height: 28px;
          background: repeating-linear-gradient(
            to right,
            var(--secondary-background-color) 0,
            var(--secondary-background-color) calc(12.5% - 1px),
            var(--divider-color) calc(12.5% - 1px),
            var(--divider-color) 12.5%
          );
          border-radius: 6px;
        }
        .lane-item {
          position: absolute;
          top: 4px;
          height: 20px;
          border: none;
          padding: 0;
          border-radius: 4px;
          background: var(--primary-color);
          cursor: pointer;
          opacity: 0.85;
        }
        .lane-item.away {
          background: var(--secondary-text-color);
        }
        .lane-item.event_clip,
        .lane-item.event_image {
          background: var(--warning-color, #ffb300);
        }
        .lane-item.selected {
          outline: 2px solid var(--primary-text-color);
        }
        .lane-item:hover,
        .lane-item:focus-visible {
          opacity: 1;
          outline: 2px solid var(--primary-text-color);
        }
        .lane-tick {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 2px;
          margin-left: -1px;
          background: var(--warning-color, #ffb300);
          pointer-events: none;
        }
        .timeline-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: var(--ha-space-2);
          margin-bottom: var(--ha-space-2);
        }
        .timeline-days {
          flex: 1;
          min-width: 0;
        }
        .range-summary {
          flex: 1;
          min-width: 160px;
          text-align: center;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .zoom-tools {
          display: inline-flex;
          align-items: center;
          gap: 2px;
        }
        .timeline.range {
          --lane-name-width: 140px;
        }
        .timeline.range .axis,
        .timeline.range .lane {
          grid-template-columns: var(--lane-name-width) var(
              --track-width,
              minmax(480px, 1fr)
            );
        }
        /* Zoomed rows are wider than the box, so let each row run its full
           width; otherwise the sticky camera names scroll away with it. */
        .timeline.range.zoomed .axis,
        .timeline.range.zoomed .lane {
          width: max-content;
          min-width: 100%;
        }
        .timeline.range .lane-name {
          position: sticky;
          left: 0;
          z-index: 3;
          align-self: stretch;
          line-height: 28px;
          background: var(--ha-card-background, var(--card-background-color));
          box-shadow: calc(-1 * var(--ha-space-3)) 0 0
            var(--ha-card-background, var(--card-background-color));
        }
        .day-heads {
          position: relative;
          height: 22px;
        }
        .timeline.range.zoomed .day-heads {
          height: 38px;
        }
        .day-head {
          position: absolute;
          top: 0;
          bottom: 0;
          margin: 0;
          padding: 0 4px;
          border: none;
          border-left: 1px solid var(--divider-color);
          border-radius: 0;
          background: none;
          color: var(--primary-text-color);
          font: inherit;
          font-size: var(--ha-font-size-xs, 12px);
          text-align: left;
          white-space: nowrap;
          overflow: clip;
          cursor: pointer;
          box-sizing: border-box;
        }
        .day-head:first-child {
          border-left: none;
        }
        .day-head.odd {
          background: var(
            --ha-color-fill-neutral-quiet-resting,
            rgba(127, 127, 127, 0.06)
          );
        }
        .day-head:hover,
        .day-head:focus-visible {
          background: var(--secondary-background-color);
          color: var(--primary-color);
          outline: none;
        }
        .day-name {
          display: block;
          font-weight: 500;
          line-height: 20px;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        /* When zoomed, keep the day's name in sight while scrolling through
           it, just right of the camera names. */
        .timeline.range.zoomed .day-name {
          position: sticky;
          left: calc(var(--lane-name-width) + var(--ha-space-2));
          width: max-content;
        }
        .day-hours {
          position: relative;
          display: block;
          height: 16px;
          color: var(--secondary-text-color);
        }
        .day-hours i {
          position: absolute;
          font-style: normal;
          font-size: 11px;
          transform: translateX(-50%);
        }
        .lane .range-track {
          background: var(--secondary-background-color);
        }
        /* Across many days, events sit in a thin strip under the recordings
           so they never hide which recordings are kept where. */
        .range-track .lane-tick {
          top: auto;
          bottom: 0;
          height: 4px;
          width: 1px;
          margin-left: 0;
        }
        .day-line {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 1px;
          background: var(--divider-color);
          pointer-events: none;
        }
        .range-legend {
          margin-top: var(--ha-space-2);
        }
        .legend {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-3);
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .legend span {
          display: flex;
          align-items: center;
          gap: var(--ha-space-1);
        }
        .swatch {
          width: 14px;
          height: 10px;
          border-radius: 3px;
          display: inline-block;
          background: var(--primary-color);
        }
        .swatch.away {
          background: var(--secondary-text-color);
        }
        .swatch.event {
          width: 3px;
          background: var(--warning-color, #ffb300);
        }
        .side {
          position: sticky;
          top: calc(var(--header-height, 56px) + var(--ha-space-4));
          align-self: start;
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-3);
          max-height: calc(100vh - var(--header-height, 56px) - 32px);
          overflow-y: auto;
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
        }
        .side.sheet {
          position: static;
          max-height: none;
          overflow: visible;
          margin-bottom: var(--ha-space-4);
          scroll-margin-top: calc(var(--header-height, 56px) + 8px);
        }
        .details {
          padding: 0 var(--ha-space-3);
        }
        .details h3 {
          margin: 0 0 var(--ha-space-2);
          font-size: var(--ha-font-size-l, 16px);
        }
        dl {
          display: grid;
          grid-template-columns: max-content 1fr;
          gap: var(--ha-space-1) var(--ha-space-3);
          margin: 0 0 var(--ha-space-3);
          font-size: var(--ha-font-size-m, 14px);
        }
        dt {
          color: var(--secondary-text-color);
        }
        dd {
          margin: 0;
        }
        .file {
          font-family: var(--ha-font-family-code, monospace);
          word-break: break-all;
        }
        .detail-actions {
          display: flex;
          flex-wrap: wrap;
          gap: var(--ha-space-2);
        }
        .selection {
          --selection-width: min(
            900px,
            var(--recordings-main-width, calc(100vw - 32px))
          );
          position: fixed;
          bottom: calc(
            var(--ha-space-4) + var(--safe-area-inset-bottom, 0px) +
              var(--ha-toast-reserved-height, 0px)
          );
          left: calc(
            var(--recordings-main-left, 16px) +
              (
                var(--recordings-main-width, calc(100vw - 32px)) - var(
                    --selection-width
                  )
              ) /
              2
          );
          width: var(--selection-width);
          z-index: 7;
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: var(--ha-space-1) var(--ha-space-2);
          padding: var(--ha-space-2) var(--ha-space-3);
          border-radius: var(--ha-border-radius-xl, 16px);
          background: var(--ha-card-background, var(--card-background-color));
          box-shadow: var(--ha-box-shadow-l, 0 6px 24px rgba(0, 0, 0, 0.3));
          box-sizing: border-box;
          animation: ha-rise var(--ha-animation-duration-normal, 200ms) ease
            both;
        }
        .selection .count {
          display: flex;
          flex-direction: column;
          line-height: 1.3;
        }
        .selection .count span {
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s, 13px);
        }
        .spacer {
          flex: 1;
        }
        @media (max-width: 600px) {
          .layout {
            padding: var(--ha-space-3);
            padding-bottom: 120px;
          }
          .tiles {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: var(--ha-space-2);
          }
          .num:last-of-type {
            display: none;
          }
          .row-still {
            width: 64px;
          }
          .axis,
          .lane {
            grid-template-columns: 88px minmax(480px, 1fr);
          }
          .timeline.range {
            --lane-name-width: 88px;
          }
          .range-summary {
            flex-basis: 100%;
            order: 3;
            text-align: left;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-recordings": HaConfigRecordings;
  }
}
