import { describe, expect, it } from "vitest";
import type { RecordingLibraryItem } from "../../../../src/data/camera_recording";
import {
  canBackUpAlone,
  customWindow,
  dayKey,
  eventsByCamera,
  eventsInside,
  filterCount,
  filterLibrary,
  groupByDay,
  libraryTotals,
  NO_LIBRARY_FILTERS,
  nextOfCamera,
  presetWindow,
  recordingKey,
  stepZoom,
  timelineRange,
} from "../../../../src/panels/config/recordings/recordings-library";

const TZ = "America/Toronto";
// 12 December 2026, 10:00 in Toronto
const AT_TEN = Date.UTC(2026, 11, 12, 15, 0) / 1000;

const item = (
  extra: Partial<RecordingLibraryItem> = {}
): RecordingLibraryItem => ({
  entry_id: "nas",
  entity_id: "camera.garden_gate",
  name: "a.mp4",
  start: AT_TEN,
  end: AT_TEN + 60,
  size: 5 * 1024 * 1024,
  here: true,
  away: true,
  kind: "recording",
  path: "/media/camera_recording/garden_gate/a.mp4",
  ...extra,
});

const context = (events: { entity_id: string; start: number }[] = []) => ({
  cameraName: (id: string) =>
    id === "camera.garden_gate" ? "Garden gate" : "Workshop",
  kindLabel: (kind: string) => (kind === "recording" ? "Recording" : kind),
  placeLabel: (entry: string) => (entry === "nas" ? "Network share" : "USB"),
  timeLabel: () => "10:00",
  timeZone: TZ,
  events: eventsByCamera(events.map((event) => ({ ...event, name: null }))),
});

describe("recordings library", () => {
  it("builds windows for the date chips in the home time zone", () => {
    const now = new Date(AT_TEN * 1000);
    const today = presetWindow("today", now, TZ);
    expect(today.start.toISOString()).toBe("2026-12-12T05:00:00.000Z");
    expect(today.end.toISOString()).toBe("2026-12-13T05:00:00.000Z");
    const yesterday = presetWindow("yesterday", now, TZ);
    expect(yesterday.start.toISOString()).toBe("2026-12-11T05:00:00.000Z");
    expect(yesterday.end.toISOString()).toBe("2026-12-12T05:00:00.000Z");
    expect(presetWindow("week", now, TZ).start.toISOString()).toBe(
      "2026-12-06T05:00:00.000Z"
    );
    expect(presetWindow("month", now, TZ).start.toISOString()).toBe(
      "2026-11-13T05:00:00.000Z"
    );
  });

  it("takes picked days in either order and refuses windows over 92 days", () => {
    const picked = customWindow("2026-12-10", "2026-12-01", TZ)!;
    expect(picked.start.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(picked.end.toISOString()).toBe("2026-12-11T05:00:00.000Z");
    expect(customWindow("2026-12-10", "", TZ)?.end.toISOString()).toBe(
      "2026-12-11T05:00:00.000Z"
    );
    expect(customWindow("2026-01-01", "2026-12-01", TZ)).toBeUndefined();
    expect(customWindow("", "", TZ)).toBeUndefined();
  });

  it("finds the events inside a recording", () => {
    const events = eventsByCamera([
      { entity_id: "camera.garden_gate", start: AT_TEN + 70, name: null },
      { entity_id: "camera.garden_gate", start: AT_TEN + 30, name: null },
      { entity_id: "camera.workshop", start: AT_TEN + 10, name: null },
    ]);
    expect(eventsInside(item(), events)).toEqual([AT_TEN + 30]);
    expect(eventsInside(item({ entity_id: "camera.nowhere" }), events)).toEqual(
      []
    );
  });

  it("filters by camera, kind, place kept, hours, length, size and events", () => {
    const items = [
      item({ name: "gate.mp4" }),
      item({
        name: "workshop.mp4",
        entity_id: "camera.workshop",
        here: false,
        path: null,
        start: AT_TEN + 12 * 3600,
        end: AT_TEN + 12 * 3600 + 600,
        size: 50 * 1024 * 1024,
      }),
      item({ name: "clip.mp4", kind: "event_clip" }),
    ];
    const run = (extra: Partial<typeof NO_LIBRARY_FILTERS>, query = "") =>
      filterLibrary(
        items,
        { ...NO_LIBRARY_FILTERS, ...extra },
        query,
        context([{ entity_id: "camera.garden_gate", start: AT_TEN + 5 }])
      ).map((entry) => entry.name);

    expect(run({})).toEqual(["gate.mp4", "workshop.mp4", "clip.mp4"]);
    expect(run({ cameras: ["camera.workshop"] })).toEqual(["workshop.mp4"]);
    expect(run({ kinds: ["event_clip"] })).toEqual(["clip.mp4"]);
    expect(run({ where: ["away_only"] })).toEqual(["workshop.mp4"]);
    // 22:00 in Toronto, so only the workshop recording is in 20 to 23.
    expect(run({ fromHour: "20", toHour: "23" })).toEqual(["workshop.mp4"]);
    // A window that runs over midnight.
    expect(run({ fromHour: "21", toHour: "11" })).toEqual([
      "gate.mp4",
      "workshop.mp4",
      "clip.mp4",
    ]);
    expect(run({ minMinutes: "5" })).toEqual(["workshop.mp4"]);
    expect(run({ maxMb: "10" })).toEqual(["gate.mp4", "clip.mp4"]);
    expect(run({ withEvents: true })).toEqual(["gate.mp4", "clip.mp4"]);
  });

  it("searches with plain text and with a pattern", () => {
    const items = [
      item({ name: "gate.mp4" }),
      item({ name: "work.mp4", entity_id: "camera.workshop", entry_id: "usb" }),
    ];
    const run = (query: string) =>
      filterLibrary(items, NO_LIBRARY_FILTERS, query, context()).map(
        (entry) => entry.name
      );
    expect(run("garden")).toEqual(["gate.mp4"]);
    expect(run("usb")).toEqual(["work.mp4"]);
    expect(run("/^Work/")).toEqual(["work.mp4"]);
    expect(run("/(/")).toEqual([]);
  });

  it("groups by day and counts what is shown", () => {
    const items = [
      item({ name: "late.mp4", start: AT_TEN + 3600 }),
      item({ name: "early.mp4" }),
      item({ name: "before.mp4", start: AT_TEN - 86400, here: false }),
    ];
    expect(
      groupByDay(items, TZ).map((day) => [
        day.day,
        day.items.map((entry) => entry.name),
      ])
    ).toEqual([
      ["2026-12-12", ["late.mp4", "early.mp4"]],
      ["2026-12-11", ["before.mp4"]],
    ]);
    expect(dayKey(AT_TEN, TZ)).toBe("2026-12-12");
    expect(libraryTotals(items)).toEqual({
      count: 3,
      size: 15 * 1024 * 1024,
      here: 2,
      awayOnly: 1,
    });
  });

  it("knows what a backup can take and what plays next", () => {
    expect(canBackUpAlone(item())).toBe(true);
    expect(
      canBackUpAlone(item({ path: "/config/camera_recording/a.mp4" }))
    ).toBe(false);
    expect(canBackUpAlone(item({ path: null }))).toBe(false);

    const first = item({ name: "1.mp4" });
    const second = item({ name: "2.mp4", start: AT_TEN + 60 });
    const other = item({
      name: "x.mp4",
      entity_id: "camera.workshop",
      start: AT_TEN + 30,
    });
    const picture = item({
      name: "p.jpg",
      kind: "event_image",
      start: AT_TEN + 20,
    });
    const shown = [second, other, picture, first];
    expect(nextOfCamera(shown, first, 1)).toBe(second);
    expect(nextOfCamera(shown, second, -1)).toBe(first);
    expect(nextOfCamera(shown, second, 1)).toBeUndefined();
    expect(recordingKey(first)).toBe("nas/camera.garden_gate/1.mp4");
  });

  it("counts the filters that are set", () => {
    expect(filterCount(NO_LIBRARY_FILTERS)).toBe(0);
    expect(
      filterCount({
        ...NO_LIBRARY_FILTERS,
        cameras: ["camera.a"],
        fromHour: "3",
        withEvents: true,
      })
    ).toBe(3);
  });
});

describe("timelineRange", () => {
  it("has a column for every day, also the empty ones", () => {
    const range = timelineRange(
      [item({ start: AT_TEN }), item({ start: AT_TEN - 3 * 86400 })],
      TZ
    )!;
    expect(range.days.map((entry) => entry.day)).toEqual([
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(range.start).toBe(range.days[0].start);
    expect(range.end).toBe(range.days[3].end);
    expect(range.days[1].start).toBe(range.days[0].end);
  });

  it("spans the whole loaded window", () => {
    const loaded = presetWindow("week", new Date(AT_TEN * 1000), TZ);
    const range = timelineRange([item()], TZ, loaded)!;
    expect(range.days).toHaveLength(7);
    expect(range.days[0].day).toBe("2026-12-06");
    expect(range.start).toBe(loaded.start.getTime() / 1000);
    expect(range.end).toBe(loaded.end.getTime() / 1000);
  });

  it("keeps a day with a clock change as one day", () => {
    // Clocks in Toronto went back an hour on 1 November 2026.
    const loaded = customWindow("2026-10-31", "2026-11-02", TZ)!;
    const range = timelineRange([], TZ, loaded)!;
    expect(range.days.map((entry) => entry.day)).toEqual([
      "2026-10-31",
      "2026-11-01",
      "2026-11-02",
    ]);
    expect(range.days[1].end - range.days[1].start).toBe(25 * 3600);
  });

  it("is empty with nothing to show", () => {
    expect(timelineRange([], TZ)).toBeUndefined();
  });
});

describe("stepZoom", () => {
  it("steps in and out and stays at the ends", () => {
    expect(stepZoom("fit", 1)).toBe("day");
    expect(stepZoom("day", 1)).toBe("6h");
    expect(stepZoom("6h", 1)).toBe("6h");
    expect(stepZoom("day", -1)).toBe("fit");
    expect(stepZoom("fit", -1)).toBe("fit");
  });
});
