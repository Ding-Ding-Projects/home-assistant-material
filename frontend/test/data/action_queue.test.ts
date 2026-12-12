import { describe, expect, it } from "vitest";
import type { QueuedAction } from "../../src/data/action_queue";
import {
  blockerKey,
  isBusyRefusal,
  laneLine,
  placeInLine,
} from "../../src/data/action_queue";

const item = (
  id: string,
  lane: QueuedAction["lane"],
  state: QueuedAction["state"]
): QueuedAction =>
  ({
    id,
    kind: "backup_create",
    lane,
    title: id,
    params: {},
    queued_at: "2026-12-12T12:00:00+00:00",
    queued_by: null,
    state,
    waiting_for: null,
    paused_because: null,
    started_at: null,
    ended_at: null,
    error: null,
    attempts: 0,
    has_secret: false,
  }) as QueuedAction;

describe("action queue", () => {
  it("numbers the open items of each lane in order", () => {
    const items = [
      item("done", "system", "done"),
      item("a", "system", "waiting"),
      item("z", "zwave", "waiting"),
      item("b", "system", "paused"),
      item("c", "system", "waiting"),
    ];
    expect(laneLine(items, "system").map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(placeInLine(items, items[1])).toBe(1);
    expect(placeInLine(items, items[4])).toBe(3);
    expect(placeInLine(items, items[2])).toBe(1);
    expect(placeInLine(items, items[0])).toBe(0);
  });

  it("knows a busy refusal from a real failure", () => {
    expect(isBusyRefusal(new Error("Backup manager busy: create_backup"))).toBe(
      true
    );
    expect(
      isBusyRefusal({ message: "Another job is running for job group app" })
    ).toBe(true);
    expect(isBusyRefusal({ status_code: 503 })).toBe(true);
    expect(isBusyRefusal("The system is busy")).toBe(true);
    expect(isBusyRefusal(new Error("Invalid password"))).toBe(false);
    expect(isBusyRefusal(undefined)).toBe(false);
  });

  it("says what an item waits for", () => {
    expect(blockerKey(null).key).toBe("nothing");
    expect(blockerKey({ kind: "backup", state: "create_backup" }).key).toBe(
      "backup"
    );
    expect(blockerKey({ kind: "backup", state: "restore_backup" }).key).toBe(
      "restore"
    );
    expect(
      blockerKey({ kind: "supervisor_job", name: "home_assistant_core_update" })
        .key
    ).toBe("core_update");
    expect(
      blockerKey({ kind: "supervisor_job", name: "mount_manager_reload" })
    ).toEqual({ key: "job", values: { job: "mount manager reload" } });
    expect(blockerKey({ kind: "item", id: "1", title: "Restart A" })).toEqual({
      key: "item",
      values: { title: "Restart A" },
    });
  });
});
