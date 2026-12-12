import type { Connection, UnsubscribeFunc } from "home-assistant-js-websocket";

/**
 * Updates that wait for a backup or another update and then start by
 * themselves. The list is kept by Home Assistant itself (the auto_update
 * integration), so it keeps going when the page is closed.
 */

export type WaitingEntryState = "waiting" | "starting" | "failed";

/** What the update waited for when it was added. */
export type WaitingAfter = "backup" | "update" | "nothing";

export interface WaitingEntry {
  entity_id: string;
  name: string;
  version: string | null;
  backup: boolean;
  queued_at: string;
  after: WaitingAfter;
  after_name: string | null;
  state: WaitingEntryState;
  started_at: string | null;
  error: string | null;
  busy_since: string | null;
  next_try: string | null;
}

export interface WaitingBlocker {
  kind: "backup" | "update";
  name: string | null;
  /** The backup manager state, for a backup. */
  state?: string;
  entity_id?: string;
}

export interface WaitingListInfo {
  entries: WaitingEntry[];
  /** What holds updates back right now, if anything. */
  blocker: WaitingBlocker | null;
  /** Since when nothing has run, while entries wait for a quiet moment. */
  quiet_since: string | null;
}

export const subscribeWaitingList = (
  connection: Connection,
  callback: (info: WaitingListInfo) => void
): Promise<UnsubscribeFunc> =>
  connection.subscribeMessage<WaitingListInfo>(callback, {
    type: "auto_update/waiting/subscribe",
  });

export const addToWaitingList = (
  connection: Connection,
  entityId: string,
  backup: boolean
): Promise<WaitingEntry> =>
  connection.sendMessagePromise({
    type: "auto_update/waiting/add",
    entity_id: entityId,
    backup,
  });

export const removeFromWaitingList = (
  connection: Connection,
  entityId: string
): Promise<{ removed: boolean }> =>
  connection.sendMessagePromise({
    type: "auto_update/waiting/remove",
    entity_id: entityId,
  });

export const clearWaitingList = (connection: Connection): Promise<void> =>
  connection.sendMessagePromise({ type: "auto_update/waiting/clear" });

export const waitingEntryOf = (
  info: WaitingListInfo | undefined,
  entityId: string
): WaitingEntry | undefined =>
  info?.entries.find((entry) => entry.entity_id === entityId);

/**
 * Whether an update may go on the waiting list now: something holds updates
 * back, and it is not this update's own install.
 */
export const canWaitFor = (
  info: WaitingListInfo | undefined,
  entityId: string
): boolean =>
  !!info?.blocker &&
  info.blocker.entity_id !== entityId &&
  !waitingEntryOf(info, entityId);

/** The translation key and values of the line that says what an entry waits for. */
export const waitingLine = (
  entry: WaitingEntry,
  info: WaitingListInfo,
  position: number
): { key: string; values: Record<string, string | number> } => {
  const queued = { time: clock(entry.queued_at) };
  if (entry.state === "failed") {
    return { key: "failed", values: {} };
  }
  if (entry.state === "starting") {
    return {
      key: "starting",
      values: { time: clock(entry.started_at ?? entry.queued_at) },
    };
  }
  if (entry.next_try) {
    return { key: "busy", values: { time: clock(entry.next_try) } };
  }
  const blocker = info.blocker;
  if (position > 1) {
    return { key: "after_previous", values: queued };
  }
  if (blocker?.kind === "backup") {
    return { key: "after_backup", values: queued };
  }
  if (blocker?.kind === "update") {
    return {
      key: "after_update",
      values: { ...queued, name: blocker.name ?? "" },
    };
  }
  return { key: "soon", values: queued };
};

/** A time on the 24-hour clock. */
export const clock = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
