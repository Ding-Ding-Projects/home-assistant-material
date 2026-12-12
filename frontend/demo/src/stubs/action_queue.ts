import type {
  ActionQueueSnapshot,
  QueuedAction,
  QueuedActionKind,
} from "../../../src/data/action_queue";
import type { MockHomeAssistant } from "../../../src/fake_data/provide_hass";

// The queue as Home Assistant keeps it, in memory for the demo. It starts with
// a running app update, two actions that wait in line behind it, a Z-Wave
// route rebuild that waits for the network rebuild, a restore that needs its
// password again after a restart, and a backup that finished this morning.

const KINDS: QueuedActionKind[] = [
  "backup_create",
  "backup_create_automatic",
  "backup_restore",
  "app_start",
  "app_stop",
  "app_restart",
  "app_rebuild",
  "app_install",
  "app_update",
  "app_uninstall",
  "data_disk_move",
  "host_reboot",
  "host_shutdown",
  "zwave_rebuild_node_routes",
];

const LANE: Partial<Record<QueuedActionKind, QueuedAction["lane"]>> = {
  zwave_rebuild_node_routes: "zwave",
};

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60000).toISOString();

const base = (
  id: string,
  kind: QueuedActionKind,
  title: string,
  params: Record<string, unknown>,
  queuedMinutesAgo: number
): QueuedAction => ({
  id,
  kind,
  lane: LANE[kind] ?? "system",
  title,
  params,
  queued_at: minutesAgo(queuedMinutesAgo),
  queued_by: "demo-user",
  state: "waiting",
  waiting_for: null,
  paused_because: null,
  started_at: null,
  ended_at: null,
  error: null,
  attempts: 0,
  has_secret: false,
});

let nextId = 100;

const items: QueuedAction[] = [
  {
    ...base(
      "demo-1",
      "app_update",
      "Update Mosquitto broker",
      { app: "core_mosquitto", backup: true },
      6
    ),
    state: "running",
    started_at: minutesAgo(2),
    attempts: 1,
  },
  {
    ...base(
      "demo-2",
      "app_restart",
      "Restart Node-RED",
      { app: "a0d7b954_nodered" },
      5
    ),
    waiting_for: {
      kind: "item",
      id: "demo-1",
      title: "Update Mosquitto broker",
    },
  },
  {
    ...base(
      "demo-3",
      "backup_create_automatic",
      "Backup with automatic settings",
      {},
      3
    ),
    waiting_for: { kind: "item", id: "demo-2", title: "Restart Node-RED" },
  },
  {
    ...base(
      "demo-4",
      "zwave_rebuild_node_routes",
      "Rebuild routes for Hallway motion sensor",
      { device_id: "demo-zwave-hallway" },
      4
    ),
    waiting_for: { kind: "zwave_rebuild" },
  },
  {
    ...base(
      "demo-5",
      "backup_restore",
      "Restore Automatic backup DEMO",
      { backup_id: "demo-backup-1", agent_id: "hassio.local" },
      90
    ),
    state: "paused",
    paused_because: { kind: "needs_secret" },
    has_secret: true,
  },
  {
    ...base("demo-6", "backup_create", "Backup before the move", {}, 300),
    state: "done",
    started_at: minutesAgo(290),
    ended_at: minutesAgo(284),
    attempts: 1,
  },
];

const listeners = new Set<(snapshot: ActionQueueSnapshot) => void>();

const snapshot = (): ActionQueueSnapshot => ({
  items: items.map((item) => ({ ...item })),
  kinds: KINDS,
});

/** Who waits for whom, as the server works it out after every change. */
const relink = () => {
  for (const lane of ["system", "zwave"] as const) {
    const line = items.filter(
      (item) =>
        item.lane === lane &&
        (item.state === "waiting" ||
          item.state === "running" ||
          item.state === "paused")
    );
    line.forEach((item, index) => {
      if (item.state !== "waiting") {
        return;
      }
      const before = line[index - 1];
      if (before) {
        item.waiting_for = { kind: "item", id: before.id, title: before.title };
      } else if (lane === "zwave") {
        item.waiting_for = { kind: "zwave_rebuild" };
      } else {
        item.waiting_for = { kind: "backup", state: "create_backup" };
      }
    });
  }
};

const changed = () => {
  relink();
  const current = snapshot();
  listeners.forEach((listener) => listener(current));
};

const find = (itemId: string) => {
  const item = items.find((entry) => entry.id === itemId);
  if (!item) {
    throw { code: "not_found", message: "That action is not in the queue." };
  }
  return item;
};

export const mockActionQueue = (hass: MockHomeAssistant) => {
  hass.mockWS("action_queue/list", () => snapshot());
  hass.mockWS(
    "action_queue/subscribe",
    (_msg, _hass, onChange?: (snapshot: ActionQueueSnapshot) => void) => {
      if (onChange) {
        listeners.add(onChange);
        onChange(snapshot());
      }
      return () => {
        if (onChange) {
          listeners.delete(onChange);
        }
      };
    }
  );
  hass.mockWS("action_queue/add", (msg) => {
    const kind = msg.kind as QueuedActionKind;
    const item: QueuedAction = {
      ...base(`demo-${nextId++}`, kind, msg.title, msg.params ?? {}, 0),
      has_secret: Boolean(msg.secret),
    };
    items.push(item);
    changed();
    return { ...item };
  });
  hass.mockWS("action_queue/cancel", (msg) => {
    const item = find(msg.item_id);
    item.state = "cancelled";
    item.ended_at = new Date().toISOString();
    item.waiting_for = null;
    item.paused_because = null;
    changed();
    return null;
  });
  hass.mockWS("action_queue/cancel_all", () => {
    let cancelled = 0;
    for (const item of items) {
      if (item.state === "waiting" || item.state === "paused") {
        item.state = "cancelled";
        item.ended_at = new Date().toISOString();
        item.waiting_for = null;
        item.paused_because = null;
        cancelled++;
      }
    }
    changed();
    return { cancelled };
  });
  hass.mockWS("action_queue/move", (msg) => {
    const item = find(msg.item_id);
    const line = items.filter(
      (entry) =>
        entry.lane === item.lane &&
        (entry.state === "waiting" || entry.state === "paused")
    );
    const index = line.indexOf(item);
    const other = line[msg.direction === "up" ? index - 1 : index + 1];
    if (other) {
      const a = items.indexOf(item);
      const b = items.indexOf(other);
      [items[a], items[b]] = [items[b], items[a]];
      changed();
    }
    return null;
  });
  const runNow = (msg) => {
    const item = find(msg.item_id);
    item.state = "waiting";
    item.paused_because = null;
    changed();
    return null;
  };
  hass.mockWS("action_queue/retry", runNow);
  hass.mockWS("action_queue/run_now", runNow);
  hass.mockWS("action_queue/remove", (msg) => {
    const index = items.indexOf(find(msg.item_id));
    items.splice(index, 1);
    changed();
    return null;
  });
};
