import type { UnsubscribeFunc } from "home-assistant-js-websocket";
import type { PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators";
import { debounce } from "../../../common/util/debounce";
import type {
  BackupAgent,
  BackupConfig,
  BackupInfo,
} from "../../../data/backup";
import {
  compareAgents,
  fetchBackupAgentsInfo,
  fetchBackupConfig,
  fetchBackupInfo,
} from "../../../data/backup";
import type {
  BackupSubscriptionEvent,
  ManagerStateEvent,
} from "../../../data/backup_manager";
import {
  DEFAULT_MANAGER_STATE,
  subscribeBackupEvents,
} from "../../../data/backup_manager";
import { isComponentLoaded } from "../../../common/config/is_component_loaded";
import type { CloudStatus } from "../../../data/cloud";
import { subscribeConfigEntries } from "../../../data/config_entries";
import type { RouterOptions } from "../../../layouts/hass-router-page";
import { HassRouterPage } from "../../../layouts/hass-router-page";
import {
  releaseBackupActivity,
  reportBackupManagerEvent,
} from "../../../common/activity/activity-backup-bridge";
import { SubscribeMixin } from "../../../mixins/subscribe-mixin";
import type { HomeAssistant } from "../../../types";
import { showToast } from "../../../util/toast";
import "./ha-config-backup-backups";
import "./ha-config-backup-overview";
import type { RunSnapshot } from "./helper/backup-progress";
import {
  adoptStoredRun,
  applyBackupEvent,
  BACKUP_RUN_STORAGE_KEY,
  restoreRun,
  serializeRun,
} from "./helper/backup-progress";
import { getVisibleBackupAgents } from "./helper/visible-agents";

declare global {
  interface HASSDomEvents {
    "ha-refresh-backup-info": undefined;
    "ha-refresh-backup-config": undefined;
    "ha-refresh-backup-agents": undefined;
  }
}

@customElement("ha-config-backup")
class HaConfigBackup extends SubscribeMixin(HassRouterPage) {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @property({ attribute: false }) public cloudStatus?: CloudStatus;

  @property({ type: Boolean }) public narrow = false;

  @state() private _manager: ManagerStateEvent = DEFAULT_MANAGER_STATE;

  @state() private _info?: BackupInfo;

  @state() private _agents: BackupAgent[] = [];

  @state() private _fetching = false;

  @state() private _config?: BackupConfig;

  @state() private _uploadProgress: Record<
    string,
    { uploaded_bytes: number; total_bytes: number }
  > = {};

  @state() private _run?: RunSnapshot;

  private _runRestoreChecked = false;

  private _debouncedFetchBackupAgents = debounce(
    () => this._fetchBackupAgents(),
    500,
    false
  );

  protected firstUpdated(changedProps: PropertyValues<this>) {
    super.firstUpdated(changedProps);
    this._fetchAll();
    this.addEventListener("ha-dismiss-backup-run", this._dismissRun);
    this.addEventListener("ha-refresh-backup-info", () => {
      this._fetchBackupInfo();
    });
    this.addEventListener("ha-refresh-backup-config", () => {
      this._fetchBackupConfig();
    });
    this.addEventListener("ha-refresh-backup-agents", () => {
      this._fetchBackupAgents();
    });
  }

  // Follows the running operation (or the one that just ended) for the
  // progress card. The server replays its latest events on subscribe, which
  // restores the stage and byte counts after a reload; the times this page
  // recorded are kept in session storage.
  private _trackRun(event: BackupSubscriptionEvent) {
    const isHassio = isComponentLoaded(this.hass.config, "hassio");
    if (!("agent_id" in event) && !this._runRestoreChecked) {
      this._runRestoreChecked = true;
      let stored: RunSnapshot | undefined;
      try {
        stored = restoreRun(sessionStorage.getItem(BACKUP_RUN_STORAGE_KEY));
      } catch (_err) {
        stored = undefined;
      }
      const adopted = adoptStoredRun(stored, event);
      if (adopted) {
        this._run = adopted;
      }
    }
    this._run = applyBackupEvent(this._run, event, Date.now(), isHassio);
    try {
      if (this._run && this._run.state === "in_progress") {
        sessionStorage.setItem(BACKUP_RUN_STORAGE_KEY, serializeRun(this._run));
      } else {
        sessionStorage.removeItem(BACKUP_RUN_STORAGE_KEY);
      }
    } catch (_err) {
      // Storage can be unavailable; the card then restarts its timers
    }
  }

  private _dismissRun = () => {
    this._run = undefined;
  };

  private _fetchAll() {
    this._fetching = true;
    Promise.all([
      this._fetchBackupInfo(),
      this._fetchBackupConfig(),
      this._fetchBackupAgents(),
    ]).finally(() => {
      this._fetching = false;
    });
  }

  public connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._fetchBackupInfo();
      this._fetchBackupConfig();
      this._fetchBackupAgents();
    }
  }

  public disconnectedCallback() {
    releaseBackupActivity();
    this._debouncedFetchBackupAgents.cancel();
    super.disconnectedCallback();
  }

  private async _fetchBackupInfo() {
    this._info = await fetchBackupInfo(this.hass);
  }

  private async _fetchBackupConfig() {
    const { config } = await fetchBackupConfig(this.hass);
    this._config = config;
  }

  private async _fetchBackupAgents() {
    const { agents } = await fetchBackupAgentsInfo(this.hass);
    this._agents = agents.sort((a, b) => compareAgents(a.agent_id, b.agent_id));
  }

  protected routerOptions: RouterOptions = {
    defaultPage: "overview",
    routes: {
      overview: {
        tag: "ha-config-backup-overview",
        cache: true,
      },
      backups: {
        tag: "ha-config-backup-backups",
        cache: true,
      },
      recordings: {
        tag: "ha-config-backup-recordings",
        load: () => import("./ha-config-backup-recordings"),
        cache: true,
      },
      details: {
        tag: "ha-config-backup-details",
        load: () => import("./ha-config-backup-details"),
      },
      settings: {
        tag: "ha-config-backup-settings",
        load: () => import("./ha-config-backup-settings"),
        cache: true,
      },
      "app-update-backups": {
        tag: "ha-config-backup-app-update-backups",
        load: () => import("./ha-config-backup-app-update-backups"),
        cache: true,
      },
      location: {
        tag: "ha-config-backup-location",
        load: () => import("./ha-config-backup-location"),
      },
      pointers: {
        tag: "ha-config-backup-pointers",
        load: () => import("./ha-config-backup-pointers"),
      },
    },
  };

  protected updatePageEl(pageEl, changedProps: PropertyValues) {
    pageEl.hass = this.hass;
    pageEl.route = this.routeTail;
    pageEl.narrow = this.narrow;
    pageEl.manager = this._manager;
    pageEl.info = this._info;
    pageEl.backups = this._info?.backups || [];
    pageEl.config = this._config;
    // The hosted cloud location is never offered; a stored choice is kept
    pageEl.agents = getVisibleBackupAgents(this._agents);
    pageEl.fetching = this._fetching;
    pageEl.uploadProgress = this._uploadProgress;
    pageEl.run = this._run;

    if (!changedProps || changedProps.has("route")) {
      switch (this._currentPage) {
        case "details":
          pageEl.backupId = this.routeTail.path.substr(1);
          break;
        case "location":
          pageEl.agentId = this.routeTail.path.substr(1);
          break;
      }
    }
  }

  public hassSubscribe(): Promise<UnsubscribeFunc>[] {
    return [
      subscribeConfigEntries(
        this.hass,
        (messages) => {
          if (messages.some((message) => message.type !== null)) {
            this._debouncedFetchBackupAgents();
          }
        },
        { type: ["service"] }
      ),
      subscribeBackupEvents(this.hass!, (event) => {
        this._trackRun(event);
        if ("agent_id" in event) {
          this._uploadProgress = {
            ...this._uploadProgress,
            [event.agent_id]: {
              uploaded_bytes: event.uploaded_bytes,
              total_bytes: event.total_bytes,
            },
          };
          return;
        }

        const curState = this._manager.manager_state;

        this._manager = event;
        reportBackupManagerEvent(this.hass, event);
        if (
          event.manager_state === "idle" &&
          event.manager_state !== curState
        ) {
          this._uploadProgress = {};
          this._fetchAll();
        }
        if ("state" in event) {
          if (event.state === "failed") {
            let message = "";
            switch (this._manager.manager_state) {
              case "create_backup":
                message = "Failed to create backup";
                break;
              case "restore_backup":
                message = "Failed to restore backup";
                break;
              case "receive_backup":
                message = "Failed to upload backup";
                break;
            }
            if (message) {
              showToast(this, { message });
            }
          }
        }
      }),
    ];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ha-config-backup": HaConfigBackup;
  }
}
