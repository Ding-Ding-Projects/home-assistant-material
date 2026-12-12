import type {
  Connection,
  HassEntity,
  UnsubscribeFunc,
} from "home-assistant-js-websocket";
import {
  activityStore,
  finishActivity,
  startActivity,
  updateActivity,
} from "../../common/activity/activity-store";
import { redactDetails } from "../../common/activity/redact-details";
import { isComponentLoaded } from "../../common/config/is_component_loaded";
import { computeStateDomain } from "../../common/entity/compute_state_domain";
import { supportsFeature } from "../../common/entity/supports-feature";
import type { LocalizeFunc } from "../../common/translations/localize";
import { subscribeBackupEvents } from "../../data/backup_manager";
import type { HassioHassOSInfo } from "../../data/hassio/host";
import type { UpdateEntity } from "../../data/update";
import { installUpdates, UpdateEntityFeature } from "../../data/update";
import type { HomeAssistant, HomeAssistantApi } from "../../types";
import {
  currentAutoRetry,
  DEFAULT_AUTO_RETRY,
  retryDelayMs,
} from "./auto-retry-settings";
import { watchEntityState } from "./entity-state-hub";
import type { UpdateStage } from "./update-progress-logic";
import {
  classifyStagedInstall,
  deriveUpdateStage,
  errorText,
  graceCounts,
  isConnectionLostError,
  isFinalStage,
  START_SLOW_MS,
  startIsSlow,
  VERSION_CHECK_GRACE_MS,
} from "./update-progress-logic";

/**
 * Follows one update install from the moment it is started until the new
 * version is read back, and keeps following it while the page is left and
 * while Home Assistant restarts. It lives outside any component, because the
 * page that started the install can be left, and it reports to the shared
 * activity list as well as to the progress card.
 *
 * Signals it uses, and nothing else:
 * - the update entity's `in_progress`, `update_percentage` and
 *   `installed_version`, through the entity's state changes;
 * - the backup manager's state, only when a backup was asked for;
 * - the websocket going down and coming back, which is what a Core restart
 *   looks like from the browser (the page itself does not reload);
 * - the answer of the install call, when it really is an error.
 */

export { VERSION_CHECK_GRACE_MS };

/**
 * A refusal that only means "not now": the Supervisor is starting, busy with
 * another job, or asks to try again later. Such an install is queued and sent
 * again on its own instead of being shown as failed.
 */
const BUSY_REFUSAL =
  /not ready|try again later|is busy|already (?:running|in progress)|another (?:job|update|backup|operation)|wait until/i;

/**
 * The Supervisor refuses a Core update while it knows of a newer version of
 * itself. Right after its own update it says so for a short while: the old
 * Supervisor is still answering, or the new one has not reloaded its version
 * information yet. The page only offers Core once the Supervisor looks
 * current, so this answer means "not yet" and is tried again like the others.
 * When a newer Supervisor really is waiting, the update queue notices and
 * updates it first.
 */
const SUPERVISOR_FIRST_REFUSAL = /supervisor needs to be updated first/i;

export const isSupervisorFirstRefusal = (
  message: string | undefined
): boolean => !!message && SUPERVISOR_FIRST_REFUSAL.test(message);

export const isBusyRefusal = (message: string | undefined): boolean =>
  !!message &&
  (BUSY_REFUSAL.test(message) || SUPERVISOR_FIRST_REFUSAL.test(message));

/** Tries after the first refusal, unless the settings say otherwise. */
export const AUTO_RETRY_MAX = DEFAULT_AUTO_RETRY.tries;

/** The time of the next try, as the 24-hour clock of this browser. */
export const formatQueueTime = (at: number): string =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

/** The wait before try number `attempt`, from the settings in force now. */
export const autoRetryDelay = (attempt: number): number =>
  retryDelayMs(currentAutoRetry(), attempt);

let nextGeneration = 1;

export interface UpdateTrackerDeps {
  connection: Connection;
  localize: LocalizeFunc;
  callService: HomeAssistantApi["callService"];
  instanceVersion: string;
  /** The instance's own state (`RUNNING`, `STARTING`, ...), when known. */
  instanceState?: () => string | undefined;
  /** The backup integration and the Supervisor are both loaded. */
  backupAvailable: boolean;
}

export interface UpdateRun {
  entityId: string;
  title: string;
  fromVersion: string | null;
  targetVersion: string | null;
  backupRequested: boolean;
  stage: UpdateStage;
  percent?: number;
  /** Raw error text of a failed install, redacted before it is shown. */
  error?: string;
  /** The install call was refused, so nothing was installed. */
  notStarted?: boolean;
  startedAt: number;
  /** The install data that can be sent again, absent for an adopted run. */
  canRetry: boolean;
  /** Names this run, so an answer of an older run for the entity is ignored. */
  generation: number;
  /** The install has stayed on "getting ready" for a long time. */
  slow?: boolean;
  /** The entry of this run in the shared activity list. */
  activityId: string;
  /** When the run last reached `done` or `failed`, absent while it runs. */
  finishedAt?: number;
  /** "Later" was chosen while the install waits for a restart. */
  restartDeferred?: boolean;
  /**
   * The install was refused because the Supervisor was not ready, and is
   * queued to be sent again at this time.
   */
  queuedUntil?: number;
  /** The automatic try that `queuedUntil` belongs to, counted from 1. */
  queuedAttempt?: number;
  /** Why the last try was refused, redacted before it is shown. */
  queuedReason?: string;
  /** Automatic tries ran out: the failure is shown, with retry by hand. */
  autoRetryGaveUp?: boolean;
  /** How many automatic tries the settings allowed for this install. */
  autoRetryMax?: number;
}

/** The title the Supervisor gives the operating system's update entity. */
export const OS_UPDATE_TITLE = "Home Assistant Operating System";

const OS_INFO_RETRY_MS = 5000;
const OS_INFO_MAX_ATTEMPTS = 60;

type OsInfoLite = Pick<HassioHassOSInfo, "version" | "version_pending">;

interface RunInternal extends UpdateRun {
  deps: UpdateTrackerDeps;
  entity: UpdateEntity;
  installData?: Record<string, unknown>;
  backupState?: string;
  disconnected: boolean;
  callPending: boolean;
  seenInProgress: boolean;
  callError?: string;
  graceExpired: boolean;
  graceTimer?: ReturnType<typeof setTimeout>;
  slowTimer?: ReturnType<typeof setTimeout>;
  /** The websocket went down during this run. */
  restarted: boolean;
  /** The failure after the grace ran out was already reported. */
  graceFailureReported: boolean;
  closed: boolean;
  unsubs: (() => void)[];
  /** The entity is the operating system's: it installs into a spare slot. */
  isOs: boolean;
  /** The install reached "restart required" at some point. */
  staged: boolean;
  /** The operating system's own info, read after the last (re)connect. */
  osInfo?: OsInfoLite;
  osFetching: boolean;
  osInfoFailures: number;
  osRetryTimer?: ReturnType<typeof setTimeout>;
  /** Automatic tries already sent after busy refusals. */
  autoRetries: number;
  autoRetryTimer?: ReturnType<typeof setTimeout>;
}

type Listener = () => void;

const entityName = (entity: UpdateEntity): string =>
  entity.attributes.title ||
  (entity.attributes.friendly_name as string | undefined) ||
  entity.entity_id;

class UpdateInstallTracker {
  private _runs = new Map<string, RunInternal>();

  private _listeners = new Set<Listener>();

  public subscribe(listener: Listener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  public get(entityId: string): UpdateRun | undefined {
    return this._runs.get(entityId);
  }

  /** Copies of every run being followed or just finished. */
  public list(): UpdateRun[] {
    return [...this._runs.values()].map(
      ({ deps: _deps, entity: _entity, unsubs: _unsubs, ...run }) => ({
        ...run,
      })
    );
  }

  /** Forget a finished run, for example when the card is dismissed. */
  public dismiss(entityId: string): void {
    const run = this._runs.get(entityId);
    if (run && isFinalStage(run.stage)) {
      activityStore.dismiss(run.activityId);
      this._close(run);
      this._runs.delete(entityId);
      this._notify();
    }
  }

  /**
   * Start following an install that the caller is about to send. The caller
   * sends the call itself and reports its answer with `finishCall`.
   */
  public begin(
    deps: UpdateTrackerDeps,
    entity: UpdateEntity,
    installData: Record<string, unknown>
  ): number {
    const run = this._create(deps, entity, {
      installData,
      backupRequested: installData.backup === true,
      callPending: true,
    });
    this._attach(run);
    this._evaluate(run);
    return run.generation;
  }

  /**
   * Report how the install call ended. A dropped socket is not a failure.
   * Pass the number `begin` returned so that the answer of an older call is
   * not applied to a newer run of the same entity.
   */
  public finishCall(
    entityId: string,
    err?: unknown,
    message?: string,
    generation?: number
  ): void {
    const run = this._runs.get(entityId);
    if (!run || (generation !== undefined && run.generation !== generation)) {
      return;
    }
    run.callPending = false;
    if (err !== undefined && !isConnectionLostError(err)) {
      const text = message ?? errorText(err);
      const busy = isBusyRefusal(text) || isBusyRefusal(errorText(err));
      const retry = currentAutoRetry();
      run.autoRetryMax = retry.tries;
      if (
        busy &&
        retry.enabled &&
        run.installData &&
        run.autoRetries < retry.tries
      ) {
        this._queue(run, text);
        return;
      }
      run.callError = text;
      run.notStarted = true;
      if (busy && retry.enabled && run.installData) {
        run.autoRetryGaveUp = true;
      }
    }
    this._evaluate(run);
  }

  /** Is the install of this entity waiting for an automatic try? */
  public isQueued(entityId: string): boolean {
    return this._runs.get(entityId)?.queuedUntil !== undefined;
  }

  /** Send a queued install now instead of waiting for its time. */
  public async retryQueuedNow(entityId: string): Promise<void> {
    const run = this._runs.get(entityId);
    if (run?.queuedUntil === undefined) {
      return;
    }
    this._clearAutoRetry(run);
    await this._send(run);
  }

  /**
   * Drop a queued install without showing it as failed: the update queue
   * takes the step back because something else has to go first.
   */
  public cancelQueued(entityId: string): void {
    const run = this._runs.get(entityId);
    if (run?.queuedUntil === undefined) {
      return;
    }
    this._clearAutoRetry(run);
    finishActivity(run.activityId, "cancelled");
    this._close(run);
    this._runs.delete(entityId);
    this._notify();
  }

  /** Stop the automatic tries; the refusal is then shown as a failure. */
  public stopQueued(entityId: string): void {
    const run = this._runs.get(entityId);
    if (run?.queuedUntil === undefined) {
      return;
    }
    const reason = run.queuedReason;
    this._clearAutoRetry(run);
    run.callPending = false;
    run.callError = reason ?? "";
    run.notStarted = true;
    this._evaluate(run);
  }

  private _queue(run: RunInternal, reason: string): void {
    run.autoRetries += 1;
    const delay = autoRetryDelay(run.autoRetries);
    run.queuedAttempt = run.autoRetries;
    run.queuedUntil = Date.now() + delay;
    run.queuedReason = reason;
    // The run keeps waiting for the call, so it stays on "getting ready".
    run.callPending = true;
    clearTimeout(run.autoRetryTimer);
    run.autoRetryTimer = setTimeout(() => {
      run.autoRetryTimer = undefined;
      if (!run.closed && run.queuedUntil !== undefined) {
        this._clearAutoRetry(run);
        this._send(run);
      }
    }, delay);
    this._evaluate(run);
  }

  private _clearAutoRetry(run: RunInternal): void {
    clearTimeout(run.autoRetryTimer);
    run.autoRetryTimer = undefined;
    run.queuedUntil = undefined;
    run.queuedAttempt = undefined;
  }

  /** Send the install of a queued run again, keeping its count of tries. */
  private async _send(run: RunInternal): Promise<void> {
    if (!run.installData || run.closed) {
      return;
    }
    const generation = run.generation;
    run.callPending = true;
    this._evaluate(run);
    try {
      await run.deps.callService(
        "update",
        "install",
        run.installData,
        undefined,
        false
      );
      this.finishCall(run.entityId, undefined, undefined, generation);
    } catch (err) {
      this.finishCall(run.entityId, err, undefined, generation);
    }
  }

  /**
   * An install that is already running when nothing is following it, for
   * example after the page was reloaded. The backup stage is not known then.
   */
  public adopt(deps: UpdateTrackerDeps, entity: UpdateEntity): void {
    if (this._runs.has(entity.entity_id) || !entity.attributes.in_progress) {
      return;
    }
    const run = this._create(deps, entity, {
      backupRequested: false,
      callPending: false,
    });
    run.seenInProgress = true;
    this._attach(run);
    this._evaluate(run);
  }

  /** Keep the freshest functions of the page that is showing the run. */
  public refreshDeps(entityId: string, deps: UpdateTrackerDeps): void {
    const run = this._runs.get(entityId);
    if (run) {
      run.deps = deps;
    }
  }

  /** Send the same install again after a failure. */
  public async retry(entityId: string): Promise<void> {
    const run = this._runs.get(entityId);
    if (!run?.installData) {
      return;
    }
    const { deps, entity, installData } = run;
    this._close(run);
    this._runs.delete(entityId);
    const generation = this.begin(deps, entity, installData);
    try {
      await deps.callService(
        "update",
        "install",
        installData,
        undefined,
        false
      );
      this.finishCall(entityId, undefined, undefined, generation);
    } catch (err) {
      this.finishCall(entityId, err, undefined, generation);
    }
  }

  private _create(
    deps: UpdateTrackerDeps,
    entity: UpdateEntity,
    options: {
      installData?: Record<string, unknown>;
      backupRequested: boolean;
      callPending: boolean;
    }
  ): RunInternal {
    const existing = this._runs.get(entity.entity_id);
    if (existing) {
      if (!existing.closed) {
        finishActivity(existing.activityId, "cancelled");
      }
      this._close(existing);
    }
    const title = entityName(entity);
    const run: RunInternal = {
      deps,
      entity,
      entityId: entity.entity_id,
      title,
      fromVersion: entity.attributes.installed_version,
      targetVersion: entity.attributes.latest_version,
      backupRequested: options.backupRequested,
      stage: "preparing",
      startedAt: Date.now(),
      canRetry: !!options.installData,
      installData: options.installData,
      disconnected: false,
      callPending: options.callPending,
      seenInProgress: false,
      graceExpired: false,
      restarted: false,
      graceFailureReported: false,
      generation: nextGeneration++,
      closed: false,
      unsubs: [],
      isOs: title === OS_UPDATE_TITLE,
      staged: false,
      osFetching: false,
      osInfoFailures: 0,
      autoRetries: 0,
      activityId: startActivity({
        title: deps.localize("ui.update_progress.activity_title", {
          name: title,
        }),
        kind: "other",
        status: deps.localize("ui.update_progress.stage.preparing"),
        openPath: "/config/updates",
      }),
    };
    run.slowTimer = setTimeout(() => {
      run.slowTimer = undefined;
      if (!run.closed) {
        this._evaluate(run);
      }
    }, START_SLOW_MS);
    this._runs.set(entity.entity_id, run);
    return run;
  }

  private _attach(run: RunInternal): void {
    const { connection } = run.deps;

    const onDisconnected = () => {
      run.disconnected = true;
      run.restarted = true;
      run.osInfo = undefined;
      this._clearGrace(run);
      this._evaluate(run);
    };
    const onReady = () => {
      run.disconnected = false;
      run.osInfo = undefined;
      run.osInfoFailures = 0;
      this._refreshEntity(run);
      this._evaluate(run);
    };
    connection.addEventListener("disconnected", onDisconnected);
    connection.addEventListener("ready", onReady);
    run.unsubs.push(() => {
      connection.removeEventListener("disconnected", onDisconnected);
      connection.removeEventListener("ready", onReady);
    });

    run.unsubs.push(
      watchEntityState(connection, run.entityId, (state) => {
        run.entity = state as UpdateEntity;
        this._evaluate(run);
      })
    );

    if (run.backupRequested && run.deps.backupAvailable) {
      this._keep(
        run,
        subscribeBackupEvents({ connection }, (event) => {
          if (!("agent_id" in event)) {
            run.backupState = event.manager_state;
            this._evaluate(run);
          }
        })
      );
    }
  }

  private _keep(run: RunInternal, pending: Promise<UnsubscribeFunc>): void {
    pending.then(
      (unsub) => {
        if (run.closed) {
          unsub();
        } else {
          run.unsubs.push(unsub);
        }
      },
      () => {
        // A subscription that cannot be made only costs detail, not the run.
      }
    );
  }

  /** After a reconnect the entity may have changed without an event. */
  private async _refreshEntity(run: RunInternal): Promise<void> {
    try {
      const states = await run.deps.connection.sendMessagePromise<HassEntity[]>(
        { type: "get_states" }
      );
      const fresh = states.find((state) => state.entity_id === run.entityId);
      if (fresh && !run.closed) {
        run.entity = fresh as UpdateEntity;
        this._evaluate(run);
      }
    } catch (_err) {
      // The next state change carries the entity anyway.
    }
  }

  private _clearGrace(run: RunInternal): void {
    if (run.graceTimer) {
      clearTimeout(run.graceTimer);
      run.graceTimer = undefined;
    }
  }

  private _evaluate(run: RunInternal): void {
    if (run.closed) {
      return;
    }
    const { attributes } = run.entity;
    if (attributes?.in_progress) {
      run.seenInProgress = true;
      run.graceExpired = false;
      this._clearGrace(run);
    }
    const derived = deriveUpdateStage({
      inProgress: !!attributes?.in_progress,
      supportsProgress: supportsFeature(
        run.entity,
        UpdateEntityFeature.PROGRESS
      ),
      percentage: attributes?.update_percentage,
      backupRequested: run.backupRequested,
      backupState: run.backupState,
      disconnected: run.disconnected,
      callPending: run.callPending,
      seenInProgress: run.seenInProgress,
      callError: run.callError,
      installedVersion: attributes?.installed_version,
      targetVersion: run.targetVersion,
      fromVersion: run.fromVersion,
      graceExpired: run.graceExpired,
      entityState: run.entity.state,
      restarted: run.restarted,
    });
    const result = run.isOs ? this._osStage(run, derived) : derived;
    if (!isFinalStage(result.stage)) {
      run.finishedAt = undefined;
    } else if (run.stage !== result.stage || run.finishedAt === undefined) {
      run.finishedAt = Date.now();
    }
    run.stage = result.stage;
    if (result.stage !== "restart_required") {
      run.restartDeferred = false;
    }
    run.percent = result.percent;
    run.slow =
      run.queuedUntil === undefined &&
      startIsSlow(run.stage, run.startedAt, Date.now());

    // The wait for the new version counts only while the instance is back and
    // the entity reports a real state, so a slow restart is never a failure.
    const counting = graceCounts({
      disconnected: run.disconnected,
      entityState: run.entity.state,
      instanceState: run.deps.instanceState?.(),
    });
    if (result.stage === "checking" && counting) {
      if (!run.graceTimer) {
        run.graceTimer = setTimeout(() => {
          run.graceTimer = undefined;
          run.graceExpired = true;
          this._evaluate(run);
        }, VERSION_CHECK_GRACE_MS);
      }
    } else if (result.stage === "checking") {
      this._clearGrace(run);
    }

    const { localize } = run.deps;
    if (result.stage === "done") {
      run.error = undefined;
      if (run.graceFailureReported) {
        // The failure was reported when the wait ran out, and the new version
        // showed up after all: replace the failed entry with a finished one.
        activityStore.dismiss(run.activityId);
        run.activityId = startActivity({
          title: localize("ui.update_progress.activity_title", {
            name: run.title,
          }),
          kind: "other",
          status: localize("ui.update_progress.stage.checking"),
          openPath: "/config/updates",
        });
        run.graceFailureReported = false;
      }
      this._finish(run, "done", {
        message: localize("ui.update_progress.done", {
          name: run.title,
          version:
            (run.isOs ? run.osInfo?.version : undefined) ??
            attributes?.installed_version ??
            run.targetVersion ??
            "",
        }),
      });
    } else if (result.stage === "rolled_back") {
      run.error = undefined;
      this._finish(run, "failed", {
        message: localize("ui.update_progress.rolled_back", {
          name: run.title,
          version: run.fromVersion ?? "",
        }),
        compact: true,
      });
    } else if (result.stage === "failed") {
      run.error =
        run.callError ??
        localize("ui.update_progress.version_unchanged", {
          version: attributes?.installed_version ?? "",
        });
      const patch = {
        message: run.callError
          ? localize("ui.update_progress.not_started_message", {
              error: redactDetails(run.callError),
            })
          : localize("ui.update_progress.failed_message"),
        // The full recovery card (details, retry) is shown on the updates
        // page only. The tray gets a one-line entry that opens that page.
        compact: true,
      };
      if (run.callError) {
        this._finish(run, "failed", patch);
      } else if (!run.graceFailureReported) {
        // The wait ran out, but the subscriptions stay open: the new version
        // can still appear, and then the run turns to done.
        run.graceFailureReported = true;
        finishActivity(run.activityId, "failed", patch);
      }
    } else {
      updateActivity(run.activityId, {
        status:
          run.queuedUntil !== undefined
            ? localize("ui.update_progress.queued_status", {
                time: formatQueueTime(run.queuedUntil),
                attempt: run.queuedAttempt ?? 1,
                max: run.autoRetryMax ?? AUTO_RETRY_MAX,
              })
            : localize(`ui.update_progress.stage.${result.stage}`),
        progress:
          result.percent === undefined
            ? undefined
            : { completed: result.percent, total: 100 },
      });
    }
    this._notify();
  }

  /**
   * An operating system install only stages the new version into the other
   * boot slot, so the update entity (which then reports the staged version as
   * installed) cannot say whether it took effect. The operating system's own
   * info does: its running version, and a staged version waiting for a
   * restart. A run that reached "restart required" is judged by that info
   * alone, again after every reconnect.
   */
  private _osStage(
    run: RunInternal,
    derived: ReturnType<typeof deriveUpdateStage>
  ): ReturnType<typeof deriveUpdateStage> {
    if (!run.staged) {
      if (derived.stage !== "done") {
        return derived;
      }
    } else if (run.disconnected) {
      return { stage: "waiting" };
    }
    if (!run.osInfo) {
      void this._fetchOsInfo(run);
      return { stage: "checking" };
    }
    const outcome = classifyStagedInstall({
      running: run.osInfo.version,
      pending: run.osInfo.version_pending,
      target: run.targetVersion,
      from: run.fromVersion,
    });
    if (outcome === "restart_required") {
      run.staged = true;
      return { stage: "restart_required" };
    }
    return {
      stage: outcome === "rolled_back" && !run.staged ? "done" : outcome,
    };
  }

  private async _fetchOsInfo(run: RunInternal): Promise<void> {
    if (run.osFetching) {
      return;
    }
    run.osFetching = true;
    try {
      const info = await run.deps.connection.sendMessagePromise<
        Pick<HassioHassOSInfo, "version" | "version_pending">
      >({
        type: "supervisor/api",
        endpoint: "/os/info",
        method: "get",
      });
      run.osInfo = info;
      run.osInfoFailures = 0;
    } catch (_err) {
      run.osInfoFailures += 1;
      if (run.staged && run.osInfoFailures < OS_INFO_MAX_ATTEMPTS) {
        // The Supervisor can take a while to answer after a restart.
        run.osFetching = false;
        run.osRetryTimer = setTimeout(() => {
          run.osRetryTimer = undefined;
          if (!run.closed) {
            this._evaluate(run);
          }
        }, OS_INFO_RETRY_MS);
        return;
      }
      // Without the operating system's info, the entity's own version is all
      // there is to go by.
      run.osInfo = {
        version: run.entity.attributes.installed_version,
        version_pending: null,
      };
    }
    run.osFetching = false;
    if (!run.closed) {
      this._evaluate(run);
    }
  }

  /** Keep a run that waits for a restart as it is: "Later". */
  public deferRestart(entityId: string): void {
    const run = this._runs.get(entityId);
    if (run?.stage === "restart_required") {
      run.restartDeferred = true;
      this._notify();
    }
  }

  private _finish(
    run: RunInternal,
    state: "done" | "failed",
    patch: Parameters<typeof finishActivity>[2]
  ): void {
    finishActivity(run.activityId, state, patch);
    this._close(run);
    // The run stays in the map so the card can show how it ended.
  }

  private _close(run: RunInternal): void {
    run.closed = true;
    this._clearGrace(run);
    this._clearAutoRetry(run);
    if (run.osRetryTimer) {
      clearTimeout(run.osRetryTimer);
      run.osRetryTimer = undefined;
    }
    if (run.slowTimer) {
      clearTimeout(run.slowTimer);
      run.slowTimer = undefined;
    }
    for (const unsub of run.unsubs.splice(0)) {
      unsub();
    }
  }

  private _notify(): void {
    for (const listener of [...this._listeners]) {
      listener();
    }
  }
}

export const updateInstallTracker = new UpdateInstallTracker();

/** How long a finished install stays in the tray, unless it failed. */
export const UPDATE_ROW_LINGER_MS = 60 * 1000;

export interface UpdateTrayRow {
  entityId: string;
  title: string;
  /** The tracker's own activity entry, which the tray row replaces. */
  activityId: string;
  /** "attention": installed but a restart is needed, or it came back rolled back. */
  state: "running" | "done" | "failed" | "attention";
  stage: UpdateStage;
  /** Only when the update entity reported one. */
  percent?: number;
  /** The install stays on "getting ready" for a long time. */
  slow: boolean;
  /** Error text with credentials hidden, only for a failed install. */
  details?: string;
  /** The install call was refused, so nothing was installed. */
  notStarted: boolean;
  canRetry: boolean;
  /** The row can be dismissed: it is not running and not waiting for a restart. */
  dismissible: boolean;
  /** When a finished row leaves the tray, absent while it stays. */
  expiresAt?: number;
  /** The install waits for an automatic try at this time. */
  queuedUntil?: number;
  queuedAttempt?: number;
  /** How many automatic tries were allowed. */
  autoRetryMax?: number;
  /** The automatic tries ran out before the Supervisor was ready. */
  autoRetryGaveUp: boolean;
}

/**
 * The rows the activity tray shows for update installs. A run is "failed"
 * only when the tracker says so, so a slow restart (stages "waiting" and
 * "checking") stays a running row. A finished row leaves a minute after it
 * finished, a failed one stays until it is dismissed or tried again.
 */
export const deriveUpdateTrayRows = (
  runs: readonly UpdateRun[],
  now: number
): UpdateTrayRow[] => {
  const rows: UpdateTrayRow[] = [];
  for (const run of [...runs].sort((a, b) => a.startedAt - b.startedAt)) {
    const state: UpdateTrayRow["state"] =
      run.stage === "done"
        ? "done"
        : run.stage === "failed"
          ? "failed"
          : run.stage === "restart_required" || run.stage === "rolled_back"
            ? "attention"
            : "running";
    let expiresAt: number | undefined;
    if (state === "done") {
      expiresAt = (run.finishedAt ?? now) + UPDATE_ROW_LINGER_MS;
      if (now >= expiresAt) {
        continue;
      }
    }
    rows.push({
      entityId: run.entityId,
      title: run.title,
      activityId: run.activityId,
      state,
      stage: run.stage,
      percent: state === "running" ? run.percent : undefined,
      slow: state === "running" && !!run.slow,
      details:
        state === "failed" && run.error ? redactDetails(run.error) : undefined,
      notStarted: state === "failed" && !!run.notStarted,
      canRetry: state === "failed" && run.canRetry,
      dismissible: state !== "running" && run.stage !== "restart_required",
      expiresAt,
      queuedUntil: state === "running" ? run.queuedUntil : undefined,
      queuedAttempt: state === "running" ? run.queuedAttempt : undefined,
      autoRetryMax: run.autoRetryMax,
      autoRetryGaveUp: state === "failed" && !!run.autoRetryGaveUp,
    });
  }
  return rows;
};

const depsFromHass = (hass: HomeAssistant): UpdateTrackerDeps => ({
  connection: hass.connection,
  localize: hass.localize,
  callService: hass.callService,
  instanceVersion: hass.config.version,
  instanceState: () => hass.config.state,
  backupAvailable:
    isComponentLoaded(hass.config, "backup") &&
    isComponentLoaded(hass.config, "hassio"),
});

/**
 * Starts installs through `installUpdates` and follows each of them, so
 * "Update all" shows progress in the activity tray like a single install.
 * The call's answer is reported to every entity it covered.
 */
export const installUpdatesTracked = async (
  hass: HomeAssistant,
  entityIds: string[],
  notifyOnError = true,
  backup = false
): Promise<void> => {
  const deps = depsFromHass(hass);
  const followed: { id: string; generation: number }[] = [];
  for (const entityId of entityIds) {
    const entity = hass.states[entityId] as UpdateEntity | undefined;
    if (entity && computeStateDomain(entity) === "update") {
      followed.push({
        id: entityId,
        generation: updateInstallTracker.begin(
          deps,
          entity,
          backup
            ? { entity_id: entityId, backup: true }
            : { entity_id: entityId }
        ),
      });
    }
  }
  try {
    if (backup) {
      await hass.callService(
        "update",
        "install",
        { entity_id: entityIds, backup: true },
        undefined,
        notifyOnError
      );
    } else {
      await installUpdates(hass, entityIds, notifyOnError);
    }
    followed.forEach(({ id, generation }) =>
      updateInstallTracker.finishCall(id, undefined, undefined, generation)
    );
  } catch (err) {
    followed.forEach(({ id, generation }) =>
      updateInstallTracker.finishCall(id, err, undefined, generation)
    );
    // A "not ready yet" refusal is queued and tried again on its own, so it
    // is not reported as a failure to the caller.
    if (
      followed.length &&
      followed.every(({ id }) => updateInstallTracker.isQueued(id))
    ) {
      return;
    }
    throw err;
  }
};

/**
 * After a page reload: follows every install that is already running, so the
 * activity tray shows it without an update card having to be on screen.
 */
export const adoptRunningInstalls = (hass: HomeAssistant): void => {
  const deps = depsFromHass(hass);
  for (const entity of Object.values(hass.states)) {
    if (
      computeStateDomain(entity) === "update" &&
      entity.attributes.in_progress
    ) {
      updateInstallTracker.adopt(deps, entity as UpdateEntity);
    }
  }
};
