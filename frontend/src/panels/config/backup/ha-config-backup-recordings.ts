import {
  mdiBackupRestore,
  mdiFilterVariantRemove,
  mdiMovieOpenPlayOutline,
  mdiRefresh,
} from "@mdi/js";
import type { CSSResultGroup, PropertyValues } from "lit";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import memoizeOne from "memoize-one";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import { formatDateTime } from "../../../common/datetime/format_date_time";
import { fireEvent } from "../../../common/dom/fire_event";
import { navigate } from "../../../common/navigate";
import { modeText } from "../../../common/language-mode/language-mode";
import "../../../components/chips/ha-chip-set";
import "../../../components/chips/ha-filter-chip";
import type {
  DataTableColumnContainer,
  DataTableRowData,
  SelectionChangedEvent,
} from "../../../components/data-table/ha-data-table";
import "../../../components/ha-alert";
import "../../../components/ha-button";
import "../../../components/ha-expansion-panel";
import "../../../components/ha-filter-states";
import "../../../components/ha-icon-button";
import "../../../components/ha-spinner";
import "../../../components/ha-svg-icon";
import "../../../components/input/ha-input";
import "../../../components/ha-switch";
import type {
  BackupConfig,
  BackupContent,
  GenerateBackupParams,
} from "../../../data/backup";
import type { ManagerStateEvent } from "../../../data/backup_manager";
import { CLOUD_AGENT, generateBackup } from "../../../data/backup";
import { isActionQueueLoaded } from "../../../data/action_queue";
import {
  backupOfferTexts,
  backupQueueRequest,
  runOrQueue,
} from "../../../common/action-queue/queue-backup";
import type {
  VideoRecording,
  VideoRecordingKind,
  VideoRecordingPlace,
  VideoRecordingsList,
} from "../../../data/backup_video_recordings";
import {
  fetchVideoRecordings,
  OTHER_VIDEO_SOURCE,
  shortFolder,
} from "../../../data/backup_video_recordings";
import { showConfirmationDialog } from "../../../dialogs/generic/show-dialog-box";
import "../../../layouts/hass-tabs-subpage-data-table";
import { haStyle } from "../../../resources/styles";
import type { HomeAssistant, Route } from "../../../types";
import { bytesToString } from "../../../util/bytes-to-string";
import { showToast } from "../../../util/toast";
import { dropAgentsRequiringEncryption } from "./helper/backup-encryption";
import { backupListTabs } from "./helper/backup-tabs";

/** The key a video recordings backup keeps its plan under. */
const VIDEO_PLAN_KEY = "backup.video_recordings";

const MB = 1_000_000;

const NEWEST_FIRST = { column: "start", direction: "desc" as const };

interface RecordingRow extends DataTableRowData, VideoRecording {
  id: string;
  source_name: string;
  folder: string;
  kind_label: string;
  place_label: string;
  selectable: boolean;
}

interface RecordingFilters {
  sources: string[];
  kinds: VideoRecordingKind[];
  places: VideoRecordingPlace[];
  from: string;
  to: string;
  minMb: string;
  maxMb: string;
  newOnly: boolean;
}

const NO_FILTERS: RecordingFilters = {
  sources: [],
  kinds: [],
  places: [],
  from: "",
  to: "",
  minMb: "",
  maxMb: "",
  newOnly: false,
};

/**
 * Every camera recording and video file a backup can take, filtered by
 * camera, searched with the pattern builder and narrowed with advanced
 * filters. Chosen files can be backed up on their own.
 */
@customElement("ha-config-backup-recordings")
class HaConfigBackupRecordings extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ type: Boolean }) public narrow = false;

  @property({ attribute: false }) public route!: Route;

  @property({ attribute: false }) public manager?: ManagerStateEvent;

  @property({ attribute: false }) public backups: BackupContent[] = [];

  @property({ attribute: false }) public config?: BackupConfig;

  @state() private _list?: VideoRecordingsList;

  @state() private _error?: string;

  @state() private _loading = false;

  @state() private _filters: RecordingFilters = NO_FILTERS;

  @state() private _search = "";

  @state() private _selected: string[] = [];

  @state() private _backingUp = false;

  protected firstUpdated(changedProps: PropertyValues): void {
    super.firstUpdated(changedProps);
    this._load();
  }

  private async _load() {
    this._loading = true;
    try {
      this._list = await fetchVideoRecordings(this.hass);
      this._error = undefined;
    } catch (err: any) {
      this._error = err?.message ?? String(err);
    } finally {
      this._loading = false;
    }
  }

  private _t(key: string, values?: Record<string, string | number>) {
    return modeText(
      this.hass.localize,
      `ui.panel.config.backup.recordings.${key}`,
      values
    );
  }

  private _sourceName(list: VideoRecordingsList, id: string): string {
    if (id === OTHER_VIDEO_SOURCE) {
      return this._t("other_source");
    }
    return list.sources.find((source) => source.id === id)?.name ?? id;
  }

  private _lastVideoBackup = memoizeOne(
    (backups: BackupContent[]): number | undefined => {
      const dates = backups
        .filter((backup) => backup.extra_metadata?.[VIDEO_PLAN_KEY])
        .map((backup) => new Date(backup.date).getTime());
      return dates.length ? Math.max(...dates) : undefined;
    }
  );

  private _rows = memoizeOne(
    (
      list: VideoRecordingsList | undefined,
      filters: RecordingFilters,
      lastVideoBackup: number | undefined,
      _language: string
    ): RecordingRow[] => {
      if (!list) {
        return [];
      }
      const from = filters.from ? new Date(filters.from).getTime() : undefined;
      const to = filters.to
        ? new Date(filters.to).getTime() + 24 * 3600 * 1000
        : undefined;
      const min = filters.minMb ? Number(filters.minMb) * MB : undefined;
      const max = filters.maxMb ? Number(filters.maxMb) * MB : undefined;
      return list.recordings
        .filter((item) => {
          const start = new Date(item.start).getTime();
          return (
            (!filters.sources.length ||
              filters.sources.includes(item.source)) &&
            (!filters.kinds.length || filters.kinds.includes(item.kind)) &&
            (!filters.places.length || filters.places.includes(item.place)) &&
            (from === undefined || start >= from) &&
            (to === undefined || start < to) &&
            (min === undefined || Number.isNaN(min) || item.size >= min) &&
            (max === undefined || Number.isNaN(max) || item.size <= max) &&
            (!filters.newOnly ||
              lastVideoBackup === undefined ||
              start > lastVideoBackup)
          );
        })
        .map((item) => ({
          ...item,
          id: item.path,
          folder: shortFolder(item.path.slice(0, item.path.lastIndexOf("/"))),
          source_name: this._sourceName(list, item.source),
          kind_label: this._t(`kind.${item.kind}`),
          place_label: this._t(`place.${item.place}`),
          selectable: item.place === "media" || item.place === "share",
        }));
    }
  );

  private _columns = memoizeOne(
    (_language: string): DataTableColumnContainer<RecordingRow> => ({
      name: {
        title: this._t("name"),
        main: true,
        sortable: true,
        filterable: true,
        flex: 2,
      },
      folder: {
        title: this._t("folder"),
        sortable: true,
        filterable: true,
        flex: 2,
        defaultHidden: this.narrow,
      },
      source_name: {
        title: this._t("camera"),
        sortable: true,
        filterable: true,
        groupable: true,
        urlName: "camera",
      },
      kind_label: {
        title: this._t("kind_title"),
        sortable: true,
        filterable: true,
        groupable: true,
      },
      start: {
        title: this._t("start"),
        sortable: true,
        direction: "desc",
        template: (row) =>
          formatDateTime(
            new Date(row.start),
            this.hass.locale,
            this.hass.config
          ),
      },
      size: {
        title: this._t("size"),
        sortable: true,
        template: (row) => bytesToString(row.size),
      },
      place_label: {
        title: this._t("where"),
        sortable: true,
        filterable: true,
        groupable: true,
        defaultHidden: this.narrow,
      },
      path: {
        title: this._t("path"),
        filterable: true,
        hidden: true,
      },
    })
  );

  private get _filterCount(): number {
    const f = this._filters;
    return (
      (f.sources.length ? 1 : 0) +
      (f.kinds.length ? 1 : 0) +
      (f.places.length ? 1 : 0) +
      (f.from || f.to ? 1 : 0) +
      (f.minMb || f.maxMb ? 1 : 0) +
      (f.newOnly ? 1 : 0)
    );
  }

  protected render() {
    const list = this._list;
    const lastVideoBackup = this._lastVideoBackup(this.backups);
    const rows = this._rows(
      list,
      this._filters,
      lastVideoBackup,
      this.hass.language
    );
    const totalSize = list
      ? Object.values(list.totals).reduce((sum, total) => sum + total.size, 0)
      : 0;
    const totalCount = list
      ? Object.values(list.totals).reduce((sum, total) => sum + total.count, 0)
      : 0;
    const cameras = list
      ? list.sources.filter((source) => source.id !== OTHER_VIDEO_SOURCE)
      : [];
    const byPath = new Map(rows.map((row) => [row.path, row]));
    const chosen = this._selected
      .map((path) => byPath.get(path))
      .filter((row): row is RecordingRow => !!row && row.selectable);
    const chosenSize = chosen.reduce((sum, row) => sum + row.size, 0);
    const canBackUp = isComponentLoaded(this.hass.config, "hassio");
    const backupBusy =
      this._backingUp ||
      (!isActionQueueLoaded(this.hass) &&
        this.manager !== undefined &&
        this.manager.manager_state !== "idle");

    return html`
      <hass-tabs-subpage-data-table
        .tabs=${backupListTabs(this.hass.localize)}
        .hass=${this.hass}
        .narrow=${this.narrow}
        .route=${this.route}
        back-path="/config/backup/overview"
        id="path"
        has-filters
        .filters=${this._filterCount}
        .selectable=${canBackUp}
        .selected=${this._selected.length}
        ?bulk-bar=${this._selected.length > 0}
        @selection-changed=${this._selectionChanged}
        @clear-filter=${this._clearFilters}
        .loading=${this._loading && !list}
        .loadError=${this._error}
        .filter=${this._search}
        @search-changed=${this._searchChanged}
        .searchLabel=${this._t("search")}
        .initialGroupColumn=${"source_name"}
        .initialSorting=${NEWEST_FIRST}
        .statistics=${
          list
            ? [
                { label: this._t("tile_recordings"), value: totalCount },
                {
                  label: this._t("tile_size"),
                  value: bytesToString(totalSize),
                },
                { label: this._t("tile_cameras"), value: cameras.length },
              ]
            : undefined
        }
        .columns=${this._columns(this.hass.language)}
        .data=${rows}
        .noDataText=${
          this._filterCount || this._search
            ? this._t("no_match")
            : this._t("no_recordings")
        }
      >
        <div slot="toolbar-icon">
          <ha-icon-button
            .path=${mdiRefresh}
            .label=${this._t("refresh")}
            @click=${this._load}
          ></ha-icon-button>
        </div>
        <div slot="top-header" class="top">
          <a class="browse" href="/config/recordings" @click=${this._browse}
            ><ha-svg-icon .path=${mdiMovieOpenPlayOutline}></ha-svg-icon>
            ${this._t("browse")}</a
          >
          ${
            list && !list.include_camera_recordings
              ? html`<ha-alert alert-type="warning"
                  >${this._t("left_out")}</ha-alert
                >`
              : nothing
          }
          ${
            list && !canBackUp
              ? html`<ha-alert alert-type="info"
                  >${this._t("needs_supervisor")}</ha-alert
                >`
              : nothing
          }
          ${
            list?.truncated
              ? html`<ha-alert alert-type="info"
                  >${this._t("truncated", {
                    count: list.recordings.length,
                  })}</ha-alert
                >`
              : nothing
          }
          ${
            list && list.sources.length > 1
              ? html`<ha-chip-set class="cameras">
                  ${list.sources.map(
                    (source) => html`
                      <ha-filter-chip
                        .label=${this._sourceName(list, source.id)}
                        .selected=${this._filters.sources.includes(source.id)}
                        data-source=${source.id}
                        @click=${this._toggleSourceChip}
                      ></ha-filter-chip>
                    `
                  )}
                </ha-chip-set>`
              : nothing
          }
        </div>

        ${
          list
            ? html`
                <ha-filter-states
                  slot="filter-pane"
                  searchable
                  expanded
                  .narrow=${this.narrow}
                  .label=${this._t("filter_cameras")}
                  .value=${this._filters.sources}
                  .states=${list.sources.map((source) => ({
                    value: source.id,
                    label: `${this._sourceName(list, source.id)} (${list.totals[source.id]?.count ?? 0})`,
                  }))}
                  @data-table-filter-changed=${this._sourcesFilterChanged}
                ></ha-filter-states>
              `
            : nothing
        }
        <ha-filter-states
          slot="filter-pane"
          .narrow=${this.narrow}
          .label=${this._t("kind_title")}
          .value=${this._filters.kinds}
          .states=${(
            [
              "recording",
              "event_clip",
              "event_image",
              "video_file",
            ] as VideoRecordingKind[]
          ).map((kind) => ({ value: kind, label: this._t(`kind.${kind}`) }))}
          @data-table-filter-changed=${this._kindsFilterChanged}
        ></ha-filter-states>
        <ha-filter-states
          slot="filter-pane"
          .narrow=${this.narrow}
          .label=${this._t("where")}
          .value=${this._filters.places}
          .states=${(["media", "share", "config"] as VideoRecordingPlace[]).map(
            (place) => ({ value: place, label: this._t(`place.${place}`) })
          )}
          @data-table-filter-changed=${this._placesFilterChanged}
        ></ha-filter-states>
        <ha-expansion-panel
          slot="filter-pane"
          left-chevron
          class="filter-panel"
          .header=${this._t("filter_more")}
        >
          <div class="more">
            <span class="label">${this._t("date")}</span>
            <div class="pair">
              <ha-input
                type="date"
                .label=${this._t("date_from")}
                .value=${this._filters.from}
                data-field="from"
                @change=${this._fieldChanged}
              ></ha-input>
              <ha-input
                type="date"
                .label=${this._t("date_to")}
                .value=${this._filters.to}
                data-field="to"
                @change=${this._fieldChanged}
              ></ha-input>
            </div>
            <span class="label">${this._t("size_mb")}</span>
            <div class="pair">
              <ha-input
                type="number"
                min="0"
                .label=${this._t("size_min")}
                .value=${this._filters.minMb}
                data-field="minMb"
                @change=${this._fieldChanged}
              ></ha-input>
              <ha-input
                type="number"
                min="0"
                .label=${this._t("size_max")}
                .value=${this._filters.maxMb}
                data-field="maxMb"
                @change=${this._fieldChanged}
              ></ha-input>
            </div>
            <label class="switch">
              <ha-switch
                .checked=${this._filters.newOnly}
                .disabled=${lastVideoBackup === undefined}
                @change=${this._newOnlyChanged}
              ></ha-switch>
              <span>
                ${this._t("new_only")}
                <span class="hint">
                  ${
                    lastVideoBackup === undefined
                      ? this._t("new_only_none")
                      : this._t("new_only_since", {
                          date: formatDateTime(
                            new Date(lastVideoBackup),
                            this.hass.locale,
                            this.hass.config
                          ),
                        })
                  }
                </span>
              </span>
            </label>
            ${
              this._filterCount
                ? html`<ha-button
                    appearance="plain"
                    size="s"
                    @click=${this._clearFilters}
                  >
                    <ha-svg-icon
                      slot="start"
                      .path=${mdiFilterVariantRemove}
                    ></ha-svg-icon>
                    ${this._t("clear_filters")}
                  </ha-button>`
                : nothing
            }
          </div>
        </ha-expansion-panel>
      </hass-tabs-subpage-data-table>
      ${
        this._selected.length && canBackUp
          ? html`<div class=${this.narrow ? "selection narrow" : "selection"}>
              <span class="count">
                ${this._t("selected", {
                  count: chosen.length,
                  size: bytesToString(chosenSize),
                })}
                <span class="hint">
                  ${
                    chosen.length < this._selected.length
                      ? this._t("selected_settings", {
                          count: this._selected.length - chosen.length,
                        })
                      : this._t("selected_hint")
                  }
                </span>
              </span>
              <ha-button
                class="shiny"
                appearance="filled"
                .disabled=${!chosen.length || backupBusy}
                .loading=${this._backingUp}
                @click=${this._backUpSelected}
              >
                <ha-svg-icon
                  slot="start"
                  .path=${mdiBackupRestore}
                ></ha-svg-icon>
                ${this._t("back_up_selected")}
              </ha-button>
            </div>`
          : nothing
      }
    `;
  }

  private _selectionChanged(ev: CustomEvent<SelectionChangedEvent>) {
    this._selected = ev.detail.value;
  }

  private _searchChanged(ev: CustomEvent<{ value: string }>) {
    this._search = ev.detail.value;
  }

  private _toggleSourceChip(ev: Event) {
    const id = (ev.currentTarget as HTMLElement).dataset.source!;
    const sources = this._filters.sources.includes(id)
      ? this._filters.sources.filter((source) => source !== id)
      : [...this._filters.sources, id];
    this._filters = { ...this._filters, sources };
  }

  private _sourcesFilterChanged(ev: CustomEvent<{ value?: string[] }>) {
    this._filters = { ...this._filters, sources: ev.detail.value ?? [] };
  }

  private _kindsFilterChanged(ev: CustomEvent<{ value?: string[] }>) {
    this._filters = {
      ...this._filters,
      kinds: (ev.detail.value ?? []) as VideoRecordingKind[],
    };
  }

  private _placesFilterChanged(ev: CustomEvent<{ value?: string[] }>) {
    this._filters = {
      ...this._filters,
      places: (ev.detail.value ?? []) as VideoRecordingPlace[],
    };
  }

  private _fieldChanged(ev: Event) {
    const target = ev.currentTarget as HTMLInputElement;
    const field = target.dataset.field as "from" | "to" | "minMb" | "maxMb";
    this._filters = { ...this._filters, [field]: target.value ?? "" };
  }

  private _newOnlyChanged(ev: Event) {
    this._filters = {
      ...this._filters,
      newOnly: (ev.currentTarget as HTMLInputElement).checked,
    };
  }

  private _clearFilters() {
    this._filters = NO_FILTERS;
  }

  private _browse(ev: MouseEvent) {
    if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) {
      return;
    }
    ev.preventDefault();
    navigate("/config/recordings");
  }

  private async _backUpSelected() {
    const list = this._list;
    if (!list || !this.config) {
      return;
    }
    const rows = new Map(list.recordings.map((item) => [item.path, item]));
    const files = this._selected.filter((path) => {
      const item = rows.get(path);
      return item && (item.place === "media" || item.place === "share");
    });
    if (!files.length) {
      return;
    }
    const size = files.reduce(
      (sum, path) => sum + (rows.get(path)?.size ?? 0),
      0
    );
    const password = this.config.create_backup.password || undefined;
    const agentIds = dropAgentsRequiringEncryption(
      // A backup without the Home Assistant settings cannot go to the cloud.
      this.config.create_backup.agent_ids.filter(
        (agentId) => agentId !== CLOUD_AGENT
      ),
      !!password
    );
    if (!agentIds.length) {
      showToast(this, { message: this._t("no_locations") });
      return;
    }
    const confirmed = await showConfirmationDialog(this, {
      title: this._t("confirm_title", { count: files.length }),
      text: this._t("confirm_text", {
        count: files.length,
        size: bytesToString(size),
      }),
      confirmText: this._t("back_up_selected"),
    });
    if (!confirmed) {
      return;
    }
    const params: GenerateBackupParams = {
      agent_ids: agentIds,
      include_homeassistant: false,
      include_database: false,
      include_all_addons: false,
      video_recording_files: files,
      name: this._t("backup_name", { count: files.length }),
      password,
    };
    const busy =
      this.manager !== undefined && this.manager.manager_state !== "idle";
    this._backingUp = true;
    try {
      // While another backup runs, this one is queued instead of refused.
      const result = await runOrQueue(this, this.hass, {
        busy,
        blocker: { kind: "backup", state: this.manager?.manager_state },
        run: () => generateBackup(this.hass, params),
        request: () => backupQueueRequest(this.hass, params),
        ...backupOfferTexts(this.hass),
      });
      if (result === "not_now") {
        return;
      }
      if (result === "started") {
        fireEvent(this, "ha-refresh-backup-info");
        showToast(this, { message: this._t("started") });
      }
      this._selected = [];
    } catch (err: any) {
      showToast(this, {
        message: this._t("failed", { error: err?.message ?? String(err) }),
      });
    } finally {
      this._backingUp = false;
    }
  }

  static get styles(): CSSResultGroup {
    return [
      haStyle,
      css`
        .top {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
          padding: 0 var(--ha-space-4) var(--ha-space-2);
        }
        .top:empty {
          display: none;
        }
        .browse {
          display: inline-flex;
          align-items: center;
          gap: var(--ha-space-1);
          align-self: flex-start;
          color: var(--primary-color);
          text-decoration: none;
          font-weight: var(--ha-font-weight-medium, 500);
          --mdc-icon-size: 20px;
        }
        .browse:hover {
          text-decoration: underline;
        }
        .filter-panel {
          --expansion-panel-summary-padding: 0 var(--ha-space-4);
          border-bottom: 1px solid var(--divider-color);
        }
        .more {
          display: flex;
          flex-direction: column;
          gap: var(--ha-space-2);
          padding: var(--ha-space-2) var(--ha-space-4) var(--ha-space-4);
        }
        .more .label {
          font-weight: var(--ha-font-weight-medium);
          font-size: var(--ha-font-size-s);
          color: var(--secondary-text-color);
        }
        .pair {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: var(--ha-space-2);
        }
        .switch {
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          margin-top: var(--ha-space-2);
        }
        .hint {
          display: block;
          color: var(--secondary-text-color);
          font-size: var(--ha-font-size-s);
        }
        .selection {
          position: fixed;
          z-index: 5;
          inset-inline: 0;
          bottom: var(--ha-space-4);
          margin: 0 auto;
          max-width: 720px;
          width: calc(100% - 2 * var(--ha-space-4));
          box-sizing: border-box;
          display: flex;
          align-items: center;
          gap: var(--ha-space-3);
          padding: var(--ha-space-3) var(--ha-space-4);
          border-radius: var(--ha-border-radius-xl, 16px);
          background: var(--ha-card-background, var(--card-background-color));
          box-shadow: var(--ha-box-shadow-l, 0 8px 24px rgba(0, 0, 0, 0.25));
        }
        .selection .count {
          flex: 1;
          min-width: 0;
          font-weight: var(--ha-font-weight-medium);
        }
        .selection.narrow {
          flex-direction: column;
          align-items: stretch;
        }
        ha-button.shiny::part(base) {
          background-image: linear-gradient(
            110deg,
            transparent 30%,
            rgba(255, 255, 255, 0.35) 50%,
            transparent 70%
          );
          background-size: 250% 100%;
          background-position: 120% 0;
          animation: sheen 3.2s ease-in-out infinite;
        }
        @keyframes sheen {
          0%,
          55% {
            background-position: 120% 0;
          }
          100% {
            background-position: -120% 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          ha-button.shiny::part(base) {
            animation: none;
          }
        }
      `,
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-backup-recordings": HaConfigBackupRecordings;
  }
}
