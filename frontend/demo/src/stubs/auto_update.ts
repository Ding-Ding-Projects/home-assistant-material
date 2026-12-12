import type { MockHomeAssistant } from "../../../src/fake_data/provide_hass";
import type {
  WaitingEntry,
  WaitingListInfo,
} from "../../../src/data/update-waiting-list";
import { getDemoBackupState, onDemoBackupChange } from "./backup";

// How long nothing may run before the next waiting update starts, and how
// long a demo update "installs".
const SETTLE_MS = 30 * 1000;
const INSTALL_MS = 20 * 1000;

/**
 * The automatic updates settings, the shared run record and the waiting list
 * of the Updates page. The waiting list behaves like the server's: updates
 * added while the demo makes a backup start one at a time after it.
 */
export const mockAutoUpdate = (hass: MockHomeAssistant) => {
  const info = {
    all: false,
    backup: false,
    entities: [],
  };
  hass.mockWS("auto_update/info", () => info);
  hass.mockWS("auto_update/subscribe", (_msg, _hass, onChange) => {
    onChange?.(info);
    return () => undefined;
  });
  hass.mockWS("auto_update/run/get", () => null);
  hass.mockWS("auto_update/run/set", () => null);
  hass.mockWS("auto_update/run/clear", () => null);
  hass.mockWS("auto_update/run/subscribe", (_msg, _hass, onChange) => {
    onChange?.({ run: null });
    return () => undefined;
  });

  const entries: WaitingEntry[] = [];
  const listeners = new Set<(value: WaitingListInfo) => void>();
  let quietSince: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let installing: string | undefined;

  const blocker = (): WaitingListInfo["blocker"] => {
    const backupState = getDemoBackupState();
    if (backupState !== "idle") {
      return { kind: "backup", name: null, state: backupState };
    }
    if (installing) {
      const entry = entries.find((item) => item.entity_id === installing);
      return {
        kind: "update",
        name: entry?.name ?? installing,
        entity_id: installing,
      };
    }
    return null;
  };

  const snapshot = (): WaitingListInfo => ({
    entries: entries.map((entry) => ({ ...entry })),
    blocker: blocker(),
    quiet_since: quietSince ? new Date(quietSince).toISOString() : null,
  });

  const check = () => {
    clearTimeout(timer);
    timer = undefined;
    listeners.forEach((listener) => listener(snapshot()));
    if (!entries.length || blocker()) {
      quietSince = undefined;
      return;
    }
    quietSince ??= Date.now();
    const wait = quietSince + SETTLE_MS - Date.now();
    if (wait > 0) {
      timer = setTimeout(check, wait);
      return;
    }
    const next = entries[0];
    next.state = "starting";
    next.started_at = new Date().toISOString();
    installing = next.entity_id;
    quietSince = undefined;
    hass.callService("update", "install", {
      entity_id: next.entity_id,
    });
    listeners.forEach((listener) => listener(snapshot()));
    // Its own timer: a check while it installs must not cancel the end.
    setTimeout(() => {
      entries.splice(entries.indexOf(next), 1);
      installing = undefined;
      check();
    }, INSTALL_MS);
  };

  onDemoBackupChange(check);

  hass.mockWS("auto_update/waiting/subscribe", (_msg, _hass, onChange) => {
    if (!onChange) {
      return () => undefined;
    }
    listeners.add(onChange);
    onChange(snapshot());
    return () => listeners.delete(onChange);
  });
  hass.mockWS("auto_update/waiting/add", (msg, currentHass) => {
    const stateObj = currentHass.states[msg.entity_id];
    const current = blocker();
    const entry: WaitingEntry = {
      entity_id: msg.entity_id,
      name:
        (stateObj?.attributes.title as string | undefined) ||
        (stateObj?.attributes.friendly_name as string | undefined) ||
        msg.entity_id,
      version: (stateObj?.attributes.latest_version as string) ?? null,
      backup: !!msg.backup,
      queued_at: new Date().toISOString(),
      after: current?.kind ?? "nothing",
      after_name: current?.name ?? null,
      state: "waiting",
      started_at: null,
      error: null,
      busy_since: null,
      next_try: null,
    };
    const existing = entries.findIndex(
      (item) => item.entity_id === msg.entity_id
    );
    if (existing >= 0) {
      entries[existing] = entry;
    } else {
      entries.push(entry);
    }
    check();
    return entry;
  });
  hass.mockWS("auto_update/waiting/remove", (msg) => {
    const index = entries.findIndex(
      (item) => item.entity_id === msg.entity_id && item.state !== "starting"
    );
    if (index >= 0) {
      entries.splice(index, 1);
    }
    check();
    return { removed: index >= 0 };
  });
  hass.mockWS("auto_update/waiting/clear", () => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].state !== "starting") {
        entries.splice(i, 1);
      }
    }
    check();
    return null;
  });
};
