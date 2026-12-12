import type { Connection, UnsubscribeFunc } from "home-assistant-js-websocket";
import { getCollection } from "home-assistant-js-websocket";
import { isComponentLoaded } from "../common/config/is_component_loaded";
import type { HomeAssistant } from "../types";

/**
 * The action queue: actions that would have to wait for a backup, an update
 * or another job are queued instead, and Home Assistant runs them itself.
 * See docs/features/action-queue/README.md.
 */

export type QueuedActionKind =
  | "backup_create"
  | "backup_create_automatic"
  | "backup_restore"
  | "app_start"
  | "app_stop"
  | "app_restart"
  | "app_rebuild"
  | "app_install"
  | "app_update"
  | "app_uninstall"
  | "data_disk_move"
  | "host_reboot"
  | "host_shutdown"
  | "zwave_rebuild_node_routes";

export type QueuedActionState =
  "waiting" | "running" | "paused" | "done" | "failed" | "cancelled";

/** What an item waits for, as the server reports it. */
export type QueueBlocker =
  | { kind: "backup"; state?: string }
  | {
      kind: "supervisor_job";
      name?: string | null;
      reference?: string | null;
      uuid?: string;
    }
  | { kind: "supervisor"; message?: string }
  | { kind: "item"; id: string; title: string }
  | { kind: "zwave_rebuild" }
  | { kind: "zwave_starting" }
  | { kind: "starting" }
  | { kind: "unknown" };

export type QueuePauseReason =
  | { kind: "blocker_failed"; blocker: QueueBlocker }
  | { kind: "item_failed"; id: string; title: string }
  | { kind: "needs_secret" };

export interface QueuedAction {
  id: string;
  kind: QueuedActionKind;
  lane: "system" | "zwave";
  title: string;
  params: Record<string, unknown>;
  queued_at: string;
  queued_by: string | null;
  state: QueuedActionState;
  waiting_for: QueueBlocker | null;
  paused_because: QueuePauseReason | null;
  started_at: string | null;
  ended_at: string | null;
  error: string | null;
  attempts: number;
  has_secret: boolean;
}

export interface ActionQueueSnapshot {
  items: QueuedAction[];
  kinds: QueuedActionKind[];
}

export const OPEN_QUEUE_STATES: QueuedActionState[] = [
  "waiting",
  "running",
  "paused",
];

export const isActionQueueLoaded = (hass: HomeAssistant): boolean =>
  isComponentLoaded(hass.config, "action_queue");

const fetchQueue = (conn: Connection) =>
  conn.sendMessagePromise<ActionQueueSnapshot>({ type: "action_queue/list" });

const subscribeQueueUpdates = (
  conn: Connection,
  store: { setState(state: ActionQueueSnapshot, overwrite: boolean): void }
): Promise<UnsubscribeFunc> =>
  conn.subscribeMessage<ActionQueueSnapshot>(
    (snapshot) => store.setState(snapshot, true),
    { type: "action_queue/subscribe" }
  );

/** One shared subscription per connection, however many places listen. */
export const subscribeActionQueue = (
  conn: Connection,
  onChange: (snapshot: ActionQueueSnapshot) => void
): UnsubscribeFunc =>
  getCollection<ActionQueueSnapshot>(
    conn,
    "_actionQueue",
    fetchQueue,
    subscribeQueueUpdates
  ).subscribe(onChange);

export interface QueueActionRequest {
  kind: QueuedActionKind;
  /** Already localized, shown in every list, for example "Restart Mosquitto broker". */
  title: string;
  params?: Record<string, unknown>;
  /** A password the action needs. Kept in memory on the server, never stored. */
  secret?: string;
}

export const queueAction = (
  hass: HomeAssistant,
  request: QueueActionRequest
): Promise<QueuedAction> =>
  hass.callWS({
    type: "action_queue/add",
    kind: request.kind,
    title: request.title,
    params: request.params ?? {},
    ...(request.secret ? { secret: request.secret } : {}),
  });

export const cancelQueuedAction = (hass: HomeAssistant, itemId: string) =>
  hass.callWS<null>({ type: "action_queue/cancel", item_id: itemId });

export const cancelAllQueuedActions = (hass: HomeAssistant) =>
  hass.callWS<{ cancelled: number }>({ type: "action_queue/cancel_all" });

export const moveQueuedAction = (
  hass: HomeAssistant,
  itemId: string,
  direction: "up" | "down"
) =>
  hass.callWS<null>({
    type: "action_queue/move",
    item_id: itemId,
    direction,
  });

export const retryQueuedAction = (
  hass: HomeAssistant,
  itemId: string,
  secret?: string
) =>
  hass.callWS<null>({
    type: "action_queue/retry",
    item_id: itemId,
    ...(secret ? { secret } : {}),
  });

export const runQueuedActionNow = (
  hass: HomeAssistant,
  itemId: string,
  secret?: string
) =>
  hass.callWS<null>({
    type: "action_queue/run_now",
    item_id: itemId,
    ...(secret ? { secret } : {}),
  });

export const removeQueuedAction = (hass: HomeAssistant, itemId: string) =>
  hass.callWS<null>({ type: "action_queue/remove", item_id: itemId });

/** The open items of one lane, in the order they run. */
export const laneLine = (
  items: QueuedAction[],
  lane: QueuedAction["lane"]
): QueuedAction[] =>
  items.filter(
    (item) => item.lane === lane && OPEN_QUEUE_STATES.includes(item.state)
  );

/** 1 for the item that runs next in its lane, 2 for the one after it, … */
export const placeInLine = (
  items: QueuedAction[],
  item: QueuedAction
): number => laneLine(items, item.lane).indexOf(item) + 1;

/**
 * The text a busy refusal from the backup manager or the Supervisor carries.
 * A refusal with one of these can be queued instead of shown as a failure.
 */
const BUSY_WORDS = [
  "backup manager busy",
  "another job is running",
  "not ready to perform this operation",
  "try again later",
  "is busy",
];

export const isBusyRefusal = (err: unknown): boolean => {
  const text = (
    typeof err === "string"
      ? err
      : ((err as { message?: string; body?: { message?: string } })?.body
          ?.message ??
        (err as { message?: string })?.message ??
        "")
  ).toLowerCase();
  const status = (err as { status_code?: number; status?: number })
    ?.status_code;
  return status === 503 || BUSY_WORDS.some((word) => text.includes(word));
};

/** Known Supervisor job names, mapped to a translation key. */
const JOB_KEYS: Record<string, string> = {
  backup_manager_full_backup: "backup",
  backup_manager_partial_backup: "backup",
  backup_manager_full_restore: "restore",
  backup_manager_partial_restore: "restore",
  home_assistant_core_update: "core_update",
  os_manager_update: "os_update",
  supervisor_update: "supervisor_update",
  os_manager_update_from_file: "os_update",
  os_manager_update_from_pack: "os_update",
  app_update: "app_update",
  app_install: "app_install",
  app_uninstall: "app_uninstall",
  app_rebuild: "app_rebuild",
  app_restore: "restore",
  data_disk_migrate: "data_disk",
};

/**
 * The translation key and values that say what an item waits for, under
 * `ui.panel.config.action_queue.waiting_for`.
 */
export const blockerKey = (
  blocker: QueueBlocker | null
): { key: string; values?: Record<string, string> } => {
  if (!blocker) {
    return { key: "nothing" };
  }
  switch (blocker.kind) {
    case "backup":
      return {
        key:
          blocker.state === "restore_backup"
            ? "restore"
            : blocker.state === "receive_backup"
              ? "upload"
              : blocker.state === "blocked"
                ? "starting"
                : "backup",
      };
    case "supervisor_job": {
      const name = blocker.name ?? "";
      const known =
        JOB_KEYS[name] ??
        (name.includes("restore")
          ? "restore"
          : name.includes("backup")
            ? "backup"
            : undefined);
      if (known) {
        return { key: known };
      }
      return {
        key: "job",
        values: { job: name.replace(/_/g, " ") || "?" },
      };
    }
    case "item":
      return { key: "item", values: { title: blocker.title } };
    case "zwave_rebuild":
      return { key: "zwave_rebuild" };
    case "zwave_starting":
    case "starting":
      return { key: "starting" };
    case "supervisor":
      return { key: "supervisor" };
    default:
      return { key: "unknown" };
  }
};
