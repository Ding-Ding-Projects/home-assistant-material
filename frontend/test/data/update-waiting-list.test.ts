import { describe, expect, it } from "vitest";
import type {
  WaitingEntry,
  WaitingListInfo,
} from "../../src/data/update-waiting-list";
import {
  canWaitFor,
  clock,
  waitingEntryOf,
  waitingLine,
} from "../../src/data/update-waiting-list";
import { waitingListTitle } from "../../src/panels/config/core/updates/ha-update-waiting-list";

const at = (h: number, m: number) => new Date(2026, 11, 12, h, m).toISOString();

const entry = (over: Partial<WaitingEntry> = {}): WaitingEntry => ({
  entity_id: "update.os",
  name: "Home Assistant Operating System",
  version: "18.5.591",
  backup: false,
  queued_at: at(5, 47),
  after: "backup",
  after_name: null,
  state: "waiting",
  started_at: null,
  error: null,
  busy_since: null,
  next_try: null,
  ...over,
});

const info = (
  entries: WaitingEntry[],
  blocker: WaitingListInfo["blocker"] = { kind: "backup", name: null }
): WaitingListInfo => ({ entries, blocker, quiet_since: null });

describe("update waiting list", () => {
  it("writes times on the 24-hour clock", () => {
    expect(clock(at(5, 7))).toBe("05:07");
    expect(clock(at(17, 52))).toBe("17:52");
    expect(clock("not a time")).toBe("");
  });

  it("offers waiting only while something holds updates back", () => {
    expect(canWaitFor(info([], null), "update.os")).toBe(false);
    expect(canWaitFor(info([]), "update.os")).toBe(true);
    // Not for the update that is itself installing.
    expect(
      canWaitFor(
        info([], { kind: "update", name: "OS", entity_id: "update.os" }),
        "update.os"
      )
    ).toBe(false);
    // Not twice.
    expect(canWaitFor(info([entry()]), "update.os")).toBe(false);
    expect(canWaitFor(undefined, "update.os")).toBe(false);
  });

  it("finds the entry of an update", () => {
    const one = entry();
    expect(waitingEntryOf(info([one]), "update.os")).toBe(one);
    expect(waitingEntryOf(info([one]), "update.app")).toBeUndefined();
  });

  it("says what each entry waits for", () => {
    const first = entry();
    const second = entry({ entity_id: "update.app", queued_at: at(5, 48) });
    const list = info([first, second]);
    expect(waitingLine(first, list, 1)).toEqual({
      key: "after_backup",
      values: { time: "05:47" },
    });
    expect(waitingLine(second, list, 2)).toEqual({
      key: "after_previous",
      values: { time: "05:48" },
    });
    const updating = info([first], { kind: "update", name: "Studio Code" });
    expect(waitingLine(first, updating, 1)).toEqual({
      key: "after_update",
      values: { time: "05:47", name: "Studio Code" },
    });
    expect(waitingLine(first, info([first], null), 1).key).toBe("soon");
  });

  it("shows a busy Supervisor, a start and a failure", () => {
    const list = info([]);
    expect(waitingLine(entry({ next_try: at(5, 53) }), list, 1)).toEqual({
      key: "busy",
      values: { time: "05:53" },
    });
    expect(
      waitingLine(entry({ state: "starting", started_at: at(5, 52) }), list, 1)
    ).toEqual({ key: "starting", values: { time: "05:52" } });
    expect(waitingLine(entry({ state: "failed" }), list, 1).key).toBe("failed");
  });

  it("titles the card by what the list waits for", () => {
    const two = [entry(), entry({ entity_id: "update.app" })];
    expect(waitingListTitle(info(two))).toEqual({
      key: "title_backup",
      values: { count: 2 },
    });
    expect(
      waitingListTitle(info(two, { kind: "update", name: "Studio Code" }))
    ).toEqual({
      key: "title_update",
      values: { count: 2, name: "Studio Code" },
    });
    expect(waitingListTitle(info(two, null)).key).toBe("title_soon");
    expect(
      waitingListTitle(info([entry({ state: "starting" })], null))
    ).toEqual({
      key: "title_starting",
      values: { name: "Home Assistant Operating System" },
    });
  });
});
