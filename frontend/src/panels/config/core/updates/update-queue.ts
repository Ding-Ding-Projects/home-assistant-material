import type { UpdateEntity } from "../../../../data/update";
import { latestVersionIsSkipped } from "../../../../data/update";

/**
 * The rules behind "Update everything": which updates go in which order, what
 * happens to a step while it runs, and which buttons must wait. Everything in
 * here is a plain function so that it can be tested without a page.
 */

export type UpdateRole = "supervisor" | "core" | "os" | "other";

export type QueueStepState =
  "waiting" | "updating" | "done" | "failed" | "skipped";

export interface QueueStep {
  entityId: string;
  /** The version the step has to reach. */
  targetVersion: string | null;
  /** The version that was installed when the queue was made. */
  fromVersion?: string | null;
  state: QueueStepState;
  role: UpdateRole;
  /** The step was seen running, so a return to "available" is a failure. */
  seenInProgress: boolean;
  /** When the step was started, in milliseconds. */
  startedAt: number | null;
  /**
   * When the step ended, done or failed, in milliseconds. Null means it ended
   * at a time this browser cannot know; undefined, that no time was set yet.
   */
  endedAt?: number | null;
  /** The end time is an estimate (shown as "about"). */
  endedApprox?: boolean;
  /**
   * When this page saw the connection drop while the step ran: the step
   * restarted the system, so the page itself may be reloaded before it ends.
   */
  connectionLostAt?: number;
  /**
   * Since when the update has been sitting at "available, not running" after
   * it was seen running. A real update reports "not running" for a while
   * during its download and around a restart, so this has to last before it
   * counts as a failure.
   */
  idleSince: number | null;
  /** The name shown for the step, kept for when its entity is gone. */
  title?: string;
  /**
   * The Supervisor step was put back in line because a newer Supervisor
   * arrived after it finished and Core was refused for it.
   */
  again?: boolean;
}

export interface QueueFailure {
  entityId: string;
  reason: "failed" | "timeout" | "not_started" | "error" | "stopped";
  /** Error text of a rejected call, shown in plain words. */
  message?: string;
}

export interface QueueState {
  version: 1;
  steps: QueueStep[];
  stopRequested: boolean;
  failure?: QueueFailure;
  /** The backup choice made when the queue was started. */
  backup: boolean;
  /**
   * The steps that ask for a backup first, decided when the queue was started.
   * Missing in a queue stored by an older build.
   */
  backupSteps?: string[];
  /** When the queue finished; a finished queue is kept for an hour. */
  finishedAt?: number;
  /** How often the Supervisor was put back in line before Core in this run. */
  supervisorAgain?: number;
  /**
   * When the queue was started, in milliseconds. Missing in a queue stored by
   * an older build.
   */
  startedAt?: number;
}

/** How long a finished queue is remembered across a reload. */
export const FINISHED_KEEP_MS = 60 * 60 * 1000;

// The hassio integration fixes these entity ids and titles; neither is
// translated, so both are safe to compare.
const SYSTEM_ENTITY_IDS: Record<string, UpdateRole> = {
  "update.home_assistant_supervisor_update": "supervisor",
  "update.home_assistant_core_update": "core",
  "update.home_assistant_operating_system_update": "os",
};

const SYSTEM_TITLES: Record<string, UpdateRole> = {
  "Home Assistant Supervisor": "supervisor",
  "Home Assistant Core": "core",
  "Home Assistant Operating System": "os",
};

/** What kind of update an identity describes: one of the three system ones, or other. */
export const updateRoleForIdentity = (
  entityId: string,
  title?: string | null
): UpdateRole => {
  const systemId = Object.prototype.hasOwnProperty.call(
    SYSTEM_ENTITY_IDS,
    entityId
  )
    ? SYSTEM_ENTITY_IDS[entityId]
    : undefined;
  const normalizedTitle = title || "";
  const systemTitle = Object.prototype.hasOwnProperty.call(
    SYSTEM_TITLES,
    normalizedTitle
  )
    ? SYSTEM_TITLES[normalizedTitle]
    : undefined;
  return systemId ?? systemTitle ?? "other";
};

/** What kind of update an entity is: one of the three system ones, or other. */
export const updateRole = (
  entity: Pick<UpdateEntity, "entity_id" | "attributes">
): UpdateRole =>
  updateRoleForIdentity(entity.entity_id, entity.attributes?.title);

/** The time one step may take before the queue stops. */
export const STEP_TIMEOUT_MS = 30 * 60 * 1000;

/** The time a started install may stay unseen before it counts as not started. */
export const STEP_START_GRACE_MS = 3 * 60 * 1000;

/**
 * How long an update that was seen running may sit at "available, not
 * running" before the step counts as failed. Supervisor, Core and operating
 * system updates report "not running" while an image downloads and while the
 * system restarts, so they get longer.
 */
export const STEP_SETTLE_MS = 90 * 1000;
export const SYSTEM_STEP_SETTLE_MS = 8 * 60 * 1000;

const ROLE_RANK: Record<UpdateRole, number> = {
  supervisor: 0,
  other: 1,
  core: 2,
  os: 3,
};

const isInProgress = (entity: UpdateEntity): boolean =>
  !!entity.attributes.in_progress;

/**
 * The order in which updates run. Updates that are already running come
 * first, because they cannot be held back. After them: the Supervisor, then
 * apps and everything else in the order given, then Core, and the operating
 * system last because it restarts the device. Skipped versions and updates
 * with nothing waiting are left out.
 */
export const orderUpdateQueue = (entities: UpdateEntity[]): UpdateEntity[] =>
  entities
    .map((entity, index) => ({ entity, index }))
    .filter(
      ({ entity }) =>
        isInProgress(entity) ||
        (entity.state === "on" && !latestVersionIsSkipped(entity))
    )
    .sort((a, b) => {
      const aRunning = isInProgress(a.entity) ? 0 : 1;
      const bRunning = isInProgress(b.entity) ? 0 : 1;
      if (aRunning !== bRunning) {
        return aRunning - bRunning;
      }
      const rank =
        ROLE_RANK[updateRole(a.entity)] - ROLE_RANK[updateRole(b.entity)];
      return rank || a.index - b.index;
    })
    .map(({ entity }) => entity);

export const createQueue = (
  entities: UpdateEntity[],
  backup: boolean,
  backupSteps?: string[],
  now: number = Date.now()
): QueueState => ({
  version: 1,
  startedAt: now,
  backup,
  ...(backupSteps ? { backupSteps } : {}),
  stopRequested: false,
  steps: orderUpdateQueue(entities).map((entity) => ({
    entityId: entity.entity_id,
    targetVersion: entity.attributes.latest_version,
    fromVersion: entity.attributes.installed_version,
    state: "waiting",
    role: updateRole(entity),
    seenInProgress: false,
    startedAt: null,
    idleSince: null,
    title: entity.attributes.title || entity.attributes.friendly_name,
  })),
});

export type StepOutcome =
  | { kind: "running" }
  | { kind: "waiting" }
  | { kind: "done" }
  | { kind: "failed"; reason: "failed" | "timeout" | "not_started" };

/**
 * When a step ended, as far as this browser can tell. While the page watched
 * the step, the end is the moment it was seen (`now`). When the step ended
 * while the page was away (the tab came back, or the page was reloaded),
 * `now` would count the time away, so the update's own last change is used
 * when it falls between the start and now; otherwise the end is unknown
 * (null) and no duration is shown.
 */
export const stepEndedAt = (
  step: Pick<QueueStep, "startedAt">,
  entity: Pick<UpdateEntity, "last_updated" | "last_changed"> | undefined,
  now: number,
  watched: boolean
): number | null => {
  if (watched) {
    return now;
  }
  const start = step.startedAt;
  if (typeof start !== "number" || !entity) {
    return null;
  }
  // The state turns from "on" to "off" when the install finishes; any later
  // attribute change only moves `last_updated`.
  for (const value of [entity.last_changed, entity.last_updated]) {
    const at = typeof value === "string" ? Date.parse(value) : NaN;
    if (Number.isFinite(at) && at >= start && at <= now) {
      return at;
    }
  }
  return null;
};

/**
 * How far the server's clock may run ahead of this browser's before one of
 * its times is no longer trusted. A time a little ahead is taken as "now",
 * marked as approximate.
 */
export const CLOCK_SKEW_MS = 60_000;

export interface StepEnd {
  /** The end in milliseconds, or null when it cannot be known. */
  at: number | null;
  /** The end is an estimate. */
  approximate: boolean;
}

/**
 * The best true end time this browser has for a step that finished.
 *
 * 1. While the page watched the step, the moment it was seen.
 * 2. Otherwise the update's own last change, when it lies between the start
 *    and now (a little past now counts as now, approximately, because the
 *    server's clock may run ahead).
 * 3. Otherwise, when the page saw the connection drop during the step (the
 *    update restarted the system and the page reloaded when it came back),
 *    the moment the connection was back with the new version, as an
 *    approximation.
 * 4. Otherwise unknown. The time the person happened to look is never used.
 */
export const resolveStepEnd = (
  step: Pick<QueueStep, "startedAt" | "connectionLostAt">,
  entity: Pick<UpdateEntity, "last_updated" | "last_changed"> | undefined,
  now: number,
  watched: boolean,
  /** When this page first had a working connection with real data. */
  backAt?: number
): StepEnd => {
  const exact = stepEndedAt(step, entity, now, watched);
  if (exact !== null) {
    return { at: exact, approximate: false };
  }
  const start = step.startedAt;
  if (typeof start !== "number") {
    return { at: null, approximate: false };
  }
  if (entity) {
    for (const value of [entity.last_changed, entity.last_updated]) {
      const at = typeof value === "string" ? Date.parse(value) : NaN;
      if (Number.isFinite(at) && at > now && at - now <= CLOCK_SKEW_MS) {
        return { at: now, approximate: true };
      }
    }
  }
  if (
    typeof step.connectionLostAt === "number" &&
    typeof backAt === "number" &&
    backAt >= start &&
    backAt >= step.connectionLostAt &&
    backAt - step.connectionLostAt <= STEP_TIMEOUT_MS &&
    backAt <= now
  ) {
    return { at: backAt, approximate: true };
  }
  return { at: null, approximate: false };
};

export interface RunTime {
  /** From the first step's start to the last known end. */
  ms: number;
  /** The last end is an estimate. */
  approximate: boolean;
  /**
   * A step ended at an unknown time, so the run took at least this long.
   */
  atLeast: boolean;
}

/**
 * How long a finished run took, from its first start to its last end. A step
 * whose end is still being worked out (undefined) holds the answer back. A
 * step whose end is unknown (null) is never dropped silently: the result
 * then says "at least". Undefined when there is nothing honest to say.
 */
export const queueRunTime = (
  steps: Pick<QueueStep, "state" | "startedAt" | "endedAt" | "endedApprox">[]
): RunTime | undefined => {
  const started = steps.filter(
    (step) =>
      typeof step.startedAt === "number" && Number.isFinite(step.startedAt)
  );
  if (!started.length) {
    return undefined;
  }
  const ended = started.filter(
    (step) => step.state === "done" || step.state === "failed"
  );
  if (ended.some((step) => step.endedAt === undefined)) {
    return undefined;
  }
  const start = Math.min(...started.map((step) => step.startedAt as number));
  const known = ended.filter(
    (step): step is typeof step & { endedAt: number } =>
      typeof step.endedAt === "number"
  );
  const unknown = ended.filter((step) => step.endedAt === null);
  if (!known.length) {
    return undefined;
  }
  let end = Math.max(...known.map((step) => step.endedAt));
  // A step with no known end still ran after it started.
  for (const step of unknown) {
    end = Math.max(end, step.startedAt as number);
  }
  if (end <= start) {
    return undefined;
  }
  const last = known.filter((step) => step.endedAt === end);
  return {
    ms: end - start,
    approximate: last.length > 0 && last.every((step) => !!step.endedApprox),
    atLeast: unknown.length > 0,
  };
};

/**
 * What a started step is doing. `connected` is false while the connection is
 * down, which is what a Supervisor, Core or operating system update looks
 * like from the browser; nothing is concluded then.
 */
export const evaluateStep = (
  entity: UpdateEntity | undefined,
  step: Pick<QueueStep, "targetVersion" | "seenInProgress" | "startedAt"> &
    Partial<Pick<QueueStep, "idleSince" | "role">>,
  now: number,
  connected: boolean,
  /** The install call for this step has not answered yet. */
  callPending = false,
  /** The Supervisor was not ready; the install waits for an automatic try. */
  queued = false
): StepOutcome => {
  const elapsed = step.startedAt === null ? 0 : now - step.startedAt;
  if (connected && !entity && elapsed > STEP_TIMEOUT_MS) {
    // The update is gone and has stayed gone: waiting longer cannot end.
    return { kind: "failed", reason: "timeout" };
  }
  if (!connected || !entity || (queued && !isInProgress(entity))) {
    return { kind: "waiting" };
  }
  if (isInProgress(entity)) {
    return elapsed > STEP_TIMEOUT_MS
      ? { kind: "failed", reason: "timeout" }
      : { kind: "running" };
  }
  if (entity.state === "unavailable" || entity.state === "unknown") {
    return elapsed > STEP_TIMEOUT_MS
      ? { kind: "failed", reason: "timeout" }
      : { kind: "waiting" };
  }
  const reached =
    (step.targetVersion !== null &&
      entity.attributes.installed_version === step.targetVersion) ||
    entity.state === "off";
  if (reached) {
    return { kind: "done" };
  }
  // Still offered, not running.
  if (callPending) {
    // The install call itself is still open: the update is being worked on.
    return elapsed > STEP_TIMEOUT_MS
      ? { kind: "failed", reason: "timeout" }
      : { kind: "running" };
  }
  if (step.seenInProgress) {
    // "Not running" flickers during a real update. It only counts as a
    // failure once it has lasted.
    const settle =
      step.role && step.role !== "other"
        ? SYSTEM_STEP_SETTLE_MS
        : STEP_SETTLE_MS;
    const idleSince = step.idleSince ?? null;
    if (idleSince === null || now - idleSince <= settle) {
      return elapsed > STEP_TIMEOUT_MS
        ? { kind: "failed", reason: "timeout" }
        : { kind: "waiting" };
    }
    return { kind: "failed", reason: "failed" };
  }
  return elapsed > STEP_START_GRACE_MS
    ? { kind: "failed", reason: "not_started" }
    : { kind: "waiting" };
};

export interface BlockReason {
  /** The update everything else is waiting for, when it is a single one. */
  entityId?: string;
  kind: "update_running" | "queue_running";
}

/**
 * Why an update button has to wait, or undefined when it may be pressed.
 * Only one update runs at a time, wherever it was started. The extra rules
 * keep the three system updates in their order: the operating system waits
 * for Core and the Supervisor, and Core waits for the Supervisor.
 */
export const updateBlockReason = (
  entity: UpdateEntity,
  allUpdates: UpdateEntity[],
  queueActive: boolean
): BlockReason | undefined => {
  const others = allUpdates.filter(
    (other) => other.entity_id !== entity.entity_id && isInProgress(other)
  );
  const role = updateRole(entity);
  const supervisor = others.find((o) => updateRole(o) === "supervisor");
  const core = others.find((o) => updateRole(o) === "core");
  if ((role === "core" || role === "os") && supervisor) {
    return { kind: "update_running", entityId: supervisor.entity_id };
  }
  if (role === "os" && core) {
    return { kind: "update_running", entityId: core.entity_id };
  }
  if (others.length) {
    return { kind: "update_running", entityId: others[0].entity_id };
  }
  return queueActive ? { kind: "queue_running" } : undefined;
};

/** How long a running step may show nothing running before the card says so. */
export const STEP_QUIET_MS = 2 * 60 * 1000;

/**
 * Since when nothing has run for a step that is meant to be updating, or
 * undefined while something runs or the step waits for a planned retry.
 */
export const stepQuietSince = (
  step: Pick<QueueStep, "state" | "idleSince" | "seenInProgress" | "startedAt">,
  callPending: boolean,
  queued: boolean
): number | undefined => {
  if (step.state !== "updating" || callPending || queued) {
    return undefined;
  }
  if (step.idleSince !== null) {
    return step.idleSince;
  }
  return !step.seenInProgress && typeof step.startedAt === "number"
    ? step.startedAt
    : undefined;
};

/** How often one run puts the Supervisor back in line before Core. */
export const SUPERVISOR_AGAIN_MAX = 2;

/**
 * Puts the Supervisor back in line before a Core step that the Supervisor
 * refused because a newer Supervisor is waiting. The Core step goes back to
 * waiting; the Supervisor step is reused when the run has one, otherwise it
 * is added right before Core. Returns undefined when nothing should change:
 * no newer Supervisor is offered, it is already running or skipped, or the
 * run has already done this as often as it may (a channel that publishes a
 * new Supervisor every few minutes must not loop for ever).
 */
export const requeueSupervisorFirst = (
  queue: QueueState,
  coreEntityId: string,
  supervisor: UpdateEntity | undefined
): QueueState | undefined => {
  const coreIndex = queue.steps.findIndex(
    (step) => step.entityId === coreEntityId
  );
  const core = queue.steps[coreIndex];
  if (
    !core ||
    core.role !== "core" ||
    core.state !== "updating" ||
    !supervisor ||
    updateRole(supervisor) !== "supervisor" ||
    supervisor.state !== "on" ||
    isInProgress(supervisor) ||
    latestVersionIsSkipped(supervisor) ||
    !supervisor.attributes.latest_version ||
    supervisor.attributes.latest_version ===
      supervisor.attributes.installed_version ||
    (queue.supervisorAgain ?? 0) >= SUPERVISOR_AGAIN_MAX
  ) {
    return undefined;
  }
  const fresh = {
    targetVersion: supervisor.attributes.latest_version,
    fromVersion: supervisor.attributes.installed_version,
    state: "waiting" as const,
    seenInProgress: false,
    startedAt: null,
    endedAt: undefined,
    endedApprox: undefined,
    connectionLostAt: undefined,
    idleSince: null,
    again: true,
  };
  const coreBack: QueueStep = {
    ...core,
    state: "waiting",
    seenInProgress: false,
    startedAt: null,
    endedAt: undefined,
    endedApprox: undefined,
    connectionLostAt: undefined,
    idleSince: null,
  };
  const existing = queue.steps.findIndex(
    (step) => step.entityId === supervisor.entity_id
  );
  let steps: QueueStep[];
  if (existing >= 0) {
    steps = queue.steps.map((step, index) =>
      index === existing
        ? { ...step, ...fresh }
        : index === coreIndex
          ? coreBack
          : step
    );
    if (existing > coreIndex) {
      // Keep the Supervisor ahead of Core.
      const [sup] = steps.splice(existing, 1);
      steps.splice(coreIndex, 0, sup);
    }
  } else {
    steps = [...queue.steps];
    steps[coreIndex] = coreBack;
    steps.splice(coreIndex, 0, {
      entityId: supervisor.entity_id,
      role: "supervisor",
      title:
        supervisor.attributes.title ||
        (supervisor.attributes.friendly_name as string | undefined),
      ...fresh,
    });
  }
  return {
    ...queue,
    steps,
    supervisorAgain: (queue.supervisorAgain ?? 0) + 1,
  };
};

/**
 * The Supervisor update that has to go before this one, or undefined. Core
 * is refused by the Supervisor while a newer Supervisor is on offer, so the
 * page says so beforehand instead of letting the press fail.
 */
export const supervisorUpdateFirst = (
  entity: UpdateEntity,
  allUpdates: UpdateEntity[]
): UpdateEntity | undefined =>
  updateRole(entity) === "core"
    ? allUpdates.find(
        (other) =>
          updateRole(other) === "supervisor" &&
          other.state === "on" &&
          !isInProgress(other) &&
          !latestVersionIsSkipped(other)
      )
    : undefined;

/** A queue is active while it has a step that is waiting or running. */
export const queueIsActive = (queue: QueueState | undefined): boolean =>
  !!queue &&
  !queue.failure &&
  queue.steps.some((s) => s.state === "waiting" || s.state === "updating");

export const queueProgress = (queue: QueueState) => {
  const total = queue.steps.length;
  const finished = queue.steps.filter(
    (s) => s.state === "done" || s.state === "skipped"
  ).length;
  const current = queue.steps.findIndex(
    (s) => s.state === "updating" || s.state === "failed"
  );
  return {
    total,
    finished,
    /** The 1-based position of the step being worked on. */
    position: current >= 0 ? current + 1 : Math.min(total, finished + 1),
    percent: total ? Math.round((finished / total) * 100) : 0,
  };
};

const STORAGE_KEY = "ha-update-queue";

const VALID_STATES: QueueStepState[] = [
  "waiting",
  "updating",
  "done",
  "failed",
  "skipped",
];

/** Reads a stored queue; anything unexpected is dropped. */
export const parseStoredQueue = (
  raw: string | null
): QueueState | undefined => {
  if (!raw) {
    return undefined;
  }
  try {
    const data = JSON.parse(raw);
    if (
      !data ||
      data.version !== 1 ||
      !Array.isArray(data.steps) ||
      !data.steps.length
    ) {
      return undefined;
    }
    const steps: QueueStep[] = [];
    for (const step of data.steps) {
      if (
        typeof step?.entityId !== "string" ||
        !step.entityId.startsWith("update.") ||
        !VALID_STATES.includes(step.state)
      ) {
        return undefined;
      }
      steps.push({
        entityId: step.entityId,
        targetVersion:
          typeof step.targetVersion === "string" ? step.targetVersion : null,
        fromVersion:
          typeof step.fromVersion === "string" ? step.fromVersion : undefined,
        state: step.state,
        role: ["supervisor", "core", "os"].includes(step.role)
          ? step.role
          : "other",
        seenInProgress: step.seenInProgress === true,
        startedAt: typeof step.startedAt === "number" ? step.startedAt : null,
        // null keeps "ended, time unknown" apart from "not ended yet".
        endedAt:
          typeof step.endedAt === "number"
            ? step.endedAt
            : step.endedAt === null
              ? null
              : undefined,
        ...(step.endedApprox === true ? { endedApprox: true } : {}),
        ...(typeof step.connectionLostAt === "number" &&
        Number.isFinite(step.connectionLostAt)
          ? { connectionLostAt: step.connectionLostAt }
          : {}),
        idleSince: typeof step.idleSince === "number" ? step.idleSince : null,
        title:
          typeof step.title === "string" ? step.title.slice(0, 200) : undefined,
        ...(step.again === true ? { again: true } : {}),
      });
    }
    const failure = data.failure;
    const open = steps.some(
      (step) => step.state === "waiting" || step.state === "updating"
    );
    const finishedAt =
      typeof data.finishedAt === "number" ? data.finishedAt : undefined;
    if (
      !open &&
      !failure &&
      (finishedAt === undefined || Date.now() - finishedAt > FINISHED_KEEP_MS)
    ) {
      return undefined;
    }
    return {
      finishedAt,
      startedAt:
        typeof data.startedAt === "number" && Number.isFinite(data.startedAt)
          ? data.startedAt
          : undefined,
      version: 1,
      steps,
      backup: data.backup === true,
      backupSteps: Array.isArray(data.backupSteps)
        ? data.backupSteps.filter(
            (item: unknown): item is string => typeof item === "string"
          )
        : undefined,
      stopRequested: data.stopRequested === true,
      ...(typeof data.supervisorAgain === "number" &&
      Number.isInteger(data.supervisorAgain) &&
      data.supervisorAgain > 0
        ? { supervisorAgain: Math.min(data.supervisorAgain, 10) }
        : {}),
      failure:
        failure && typeof failure.entityId === "string"
          ? {
              entityId: failure.entityId,
              reason: [
                "failed",
                "timeout",
                "not_started",
                "error",
                "stopped",
              ].includes(failure.reason)
                ? failure.reason
                : "failed",
            }
          : undefined,
    };
  } catch (_err) {
    return undefined;
  }
};

export const loadStoredQueue = (): QueueState | undefined => {
  try {
    return parseStoredQueue(window.sessionStorage.getItem(STORAGE_KEY));
  } catch (_err) {
    return undefined;
  }
};

/** Keeps only ids, versions and states; error text is not stored. */
export const storeQueue = (queue: QueueState | undefined): void => {
  try {
    if (!queue) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    const open =
      !!queue.failure ||
      queue.steps.some((s) => s.state === "waiting" || s.state === "updating");
    // A queue that has just finished is kept, so a reload onto the new build
    // still shows "finished" until the person closes the card.
    const keepFinished = !open && queue.steps.some((s) => s.state === "done");
    if (!open && !keepFinished) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...queue,
        finishedAt: open ? undefined : (queue.finishedAt ?? Date.now()),
        failure: queue.failure
          ? { entityId: queue.failure.entityId, reason: queue.failure.reason }
          : undefined,
      })
    );
  } catch (_err) {
    // The queue then simply does not survive a reload.
  }
};

/** Whether a step's role restarts the system the page itself runs on. */
export const roleRestartsSystem = (role: UpdateRole | undefined): boolean =>
  role === "core" || role === "supervisor" || role === "os";

/**
 * The step has reached its target as far as anyone can tell. For Core the
 * version the running instance reports counts too: after the page reloads
 * onto the new build the update entity may not have caught up yet.
 */
export const stepDone = (
  entity: UpdateEntity | undefined,
  step: Pick<QueueStep, "targetVersion" | "role">,
  configVersion?: string | null
): boolean =>
  stepReached(entity, step) ||
  (step.role === "core" &&
    step.targetVersion !== null &&
    !!configVersion &&
    configVersion === step.targetVersion);

/** The step's entity has reached what the step set out to do. */
export const stepReached = (
  entity: UpdateEntity | undefined,
  step: Pick<QueueStep, "targetVersion">
): boolean =>
  !!entity &&
  !entity.attributes.in_progress &&
  (entity.state === "off" ||
    (step.targetVersion !== null &&
      entity.attributes.installed_version === step.targetVersion));
