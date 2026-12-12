import { TZDate } from "@date-fns/tz";
import { addDays, startOfDay } from "date-fns";
import { searchMatcher } from "../../../common/regex/filter";
import type {
  RecordingLibraryEvent,
  RecordingLibraryItem,
} from "../../../data/camera_recording";
import { LIBRARY_MAX_DAYS } from "../../../data/camera_recording";

export type LibraryKind = RecordingLibraryItem["kind"];

/** Where a recording is kept: on this machine, or only at the destination. */
export type LibraryWhere = "here" | "away_only";

export type LibraryView = "grid" | "list" | "timeline";

export type DatePreset = "today" | "yesterday" | "week" | "month" | "custom";

export const DATE_PRESETS: DatePreset[] = [
  "today",
  "yesterday",
  "week",
  "month",
  "custom",
];

export interface LibraryFilters {
  cameras: string[];
  kinds: LibraryKind[];
  where: LibraryWhere[];
  /** First hour of the day to show, 0 to 23, or empty for any */
  fromHour: string;
  /** Last hour of the day to show, 0 to 23, or empty for any */
  toHour: string;
  /** Length in minutes */
  minMinutes: string;
  maxMinutes: string;
  /** Size in MB */
  minMb: string;
  maxMb: string;
  withEvents: boolean;
}

export const NO_LIBRARY_FILTERS: LibraryFilters = {
  cameras: [],
  kinds: [],
  where: [],
  fromHour: "",
  toHour: "",
  minMinutes: "",
  maxMinutes: "",
  minMb: "",
  maxMb: "",
  withEvents: false,
};

/** How many filters are set, for the badge on the Filters button. */
export const filterCount = (filters: LibraryFilters): number =>
  [
    filters.cameras.length > 0,
    filters.kinds.length > 0,
    filters.where.length > 0,
    filters.fromHour !== "" || filters.toHour !== "",
    filters.minMinutes !== "" || filters.maxMinutes !== "",
    filters.minMb !== "" || filters.maxMb !== "",
    filters.withEvents,
  ].filter(Boolean).length;

/** A key that names one recording across every place. */
export const recordingKey = (
  item: Pick<RecordingLibraryItem, "entry_id" | "entity_id" | "name">
): string => `${item.entry_id}/${item.entity_id}/${item.name}`;

/** The window a date chip asks for, in the given time zone. */
export const presetWindow = (
  preset: Exclude<DatePreset, "custom">,
  now: Date,
  timeZone: string
): { start: Date; end: Date } => {
  const today = startOfDay(new TZDate(now, timeZone));
  const tomorrow = addDays(today, 1);
  switch (preset) {
    case "yesterday":
      return { start: new Date(addDays(today, -1)), end: new Date(today) };
    case "week":
      return { start: new Date(addDays(today, -6)), end: new Date(tomorrow) };
    case "month":
      return { start: new Date(addDays(today, -29)), end: new Date(tomorrow) };
    default:
      return { start: new Date(today), end: new Date(tomorrow) };
  }
};

/**
 * The window for two picked days, written as YYYY-MM-DD, both included.
 * Returns `undefined` when a day is missing or the window is longer than the
 * server answers for at once. Days given backwards are put in order.
 */
export const customWindow = (
  from: string,
  to: string,
  timeZone: string
): { start: Date; end: Date } | undefined => {
  const parse = (day: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    return match
      ? new TZDate(+match[1], +match[2] - 1, +match[3], timeZone)
      : undefined;
  };
  const first = parse(from);
  const last = parse(to || from);
  if (!first || !last) {
    return undefined;
  }
  const [low, high] = first <= last ? [first, last] : [last, first];
  const end = addDays(high, 1);
  if (end.getTime() - low.getTime() > LIBRARY_MAX_DAYS * 86400_000) {
    return undefined;
  }
  return { start: new Date(low), end: new Date(end) };
};

/** The day a recording starts on, as YYYY-MM-DD in the given time zone. */
export const dayKey = (seconds: number, timeZone: string): string => {
  const date = new TZDate(seconds * 1000, timeZone);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

/** The hour a recording starts in, 0 to 23, in the given time zone. */
export const hourOf = (seconds: number, timeZone: string): number =>
  new TZDate(seconds * 1000, timeZone).getHours();

/** Events grouped by camera, oldest first, for counting and marking. */
export const eventsByCamera = (
  events: readonly RecordingLibraryEvent[]
): Map<string, number[]> => {
  const result = new Map<string, number[]>();
  for (const event of events) {
    const list = result.get(event.entity_id);
    if (list) {
      list.push(event.start);
    } else {
      result.set(event.entity_id, [event.start]);
    }
  }
  for (const list of result.values()) {
    list.sort((a, b) => a - b);
  }
  return result;
};

/** The events that fall inside a recording, as UNIX seconds. */
export const eventsInside = (
  item: Pick<RecordingLibraryItem, "entity_id" | "start" | "end">,
  byCamera: Map<string, number[]>
): number[] => {
  const list = byCamera.get(item.entity_id);
  if (!list?.length) {
    return [];
  }
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (list[mid] < item.start) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const result: number[] = [];
  for (let i = low; i < list.length && list[i] <= item.end; i++) {
    result.push(list[i]);
  }
  return result;
};

const number = (raw: string): number | undefined => {
  if (raw.trim() === "") {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

export interface LibraryMatchContext {
  /** The name people know a camera by */
  cameraName: (entityId: string) => string;
  /** Words for the kind and the place, as they read on screen */
  kindLabel: (kind: LibraryKind) => string;
  placeLabel: (entryId: string) => string;
  /** The start time as it reads on screen */
  timeLabel: (seconds: number) => string;
  timeZone: string;
  events: Map<string, number[]>;
}

/**
 * The recordings that match the search text and every filter, in the order
 * they came in. The search text may be a pattern written as /pattern/flags.
 */
export const filterLibrary = (
  items: readonly RecordingLibraryItem[],
  filters: LibraryFilters,
  query: string,
  context: LibraryMatchContext
): RecordingLibraryItem[] => {
  const matches = searchMatcher(query);
  const fromHour = number(filters.fromHour);
  const toHour = number(filters.toHour);
  const minSeconds = number(filters.minMinutes);
  const maxSeconds = number(filters.maxMinutes);
  const minBytes = number(filters.minMb);
  const maxBytes = number(filters.maxMb);
  return items.filter((item) => {
    if (filters.cameras.length && !filters.cameras.includes(item.entity_id)) {
      return false;
    }
    if (filters.kinds.length && !filters.kinds.includes(item.kind)) {
      return false;
    }
    if (filters.where.length) {
      const where: LibraryWhere = item.here ? "here" : "away_only";
      if (!filters.where.includes(where)) {
        return false;
      }
    }
    if (fromHour !== undefined || toHour !== undefined) {
      const hour = hourOf(item.start, context.timeZone);
      const low = fromHour ?? 0;
      const high = toHour ?? 23;
      // A window like 22 to 6 runs over midnight.
      const inside =
        low <= high ? hour >= low && hour <= high : hour >= low || hour <= high;
      if (!inside) {
        return false;
      }
    }
    const length = item.end - item.start;
    if (minSeconds !== undefined && length < minSeconds * 60) {
      return false;
    }
    if (maxSeconds !== undefined && length > maxSeconds * 60) {
      return false;
    }
    if (minBytes !== undefined && item.size < minBytes * 1024 * 1024) {
      return false;
    }
    if (maxBytes !== undefined && item.size > maxBytes * 1024 * 1024) {
      return false;
    }
    if (
      filters.withEvents &&
      item.kind === "recording" &&
      !eventsInside(item, context.events).length
    ) {
      return false;
    }
    return matches(
      context.cameraName(item.entity_id),
      item.entity_id,
      context.timeLabel(item.start),
      context.kindLabel(item.kind),
      context.placeLabel(item.entry_id),
      item.name
    );
  });
};

export interface LibraryDay {
  day: string;
  items: RecordingLibraryItem[];
}

/** Recordings grouped by the day they start on, keeping their order. */
export const groupByDay = (
  items: readonly RecordingLibraryItem[],
  timeZone: string
): LibraryDay[] => {
  const days: LibraryDay[] = [];
  let current: LibraryDay | undefined;
  for (const item of items) {
    const day = dayKey(item.start, timeZone);
    if (current?.day !== day) {
      current = days.find((entry) => entry.day === day);
      if (!current) {
        current = { day, items: [] };
        days.push(current);
      }
    }
    current.items.push(item);
  }
  return days;
};

/** Totals for the tiles above the list. */
export const libraryTotals = (items: readonly RecordingLibraryItem[]) => {
  let size = 0;
  let here = 0;
  let awayOnly = 0;
  for (const item of items) {
    size += item.size;
    if (item.here) {
      here++;
    } else {
      awayOnly++;
    }
  }
  return { count: items.length, size, here, awayOnly };
};

/**
 * True when a backup can take the file on its own: backups take single files
 * only from Media and Share. Recordings in the configuration folder are in
 * every backup with the Home Assistant settings.
 */
export const canBackUpAlone = (item: RecordingLibraryItem): boolean =>
  !!item.path && /^\/(media|share)\//.test(item.path);

/**
 * The recording to play after this one: the next one of the same camera, in
 * time, among those shown.
 */
export const nextOfCamera = (
  items: readonly RecordingLibraryItem[],
  current: RecordingLibraryItem,
  direction: 1 | -1
): RecordingLibraryItem | undefined => {
  let best: RecordingLibraryItem | undefined;
  for (const item of items) {
    if (
      item.entity_id !== current.entity_id ||
      item.kind === "event_image" ||
      recordingKey(item) === recordingKey(current)
    ) {
      continue;
    }
    const ahead =
      direction === 1 ? item.start > current.start : item.start < current.start;
    if (!ahead) {
      continue;
    }
    if (
      !best ||
      (direction === 1 ? item.start < best.start : item.start > best.start)
    ) {
      best = item;
    }
  }
  return best;
};

/** Speeds the player offers, slowest first. */
export const PLAYER_SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4, 8, 16];

/** How much of the timeline is shown: one day, or every loaded day side by side. */
export type TimelineSpan = "day" | "range";

/** How close the every-day timeline is: all days fit, a day per screen, 6 hours. */
export type TimelineZoom = "fit" | "day" | "6h";

export const TIMELINE_ZOOMS: TimelineZoom[] = ["fit", "day", "6h"];

/** Pixels for one day at each zoom; Fit leaves the days to share the width. */
export const TIMELINE_DAY_WIDTH: Record<TimelineZoom, number> = {
  fit: 0,
  day: 360,
  "6h": 1440,
};

/** The next zoom in (1) or out (-1), staying at the ends. */
export const stepZoom = (zoom: TimelineZoom, step: 1 | -1): TimelineZoom =>
  TIMELINE_ZOOMS[
    Math.min(
      TIMELINE_ZOOMS.length - 1,
      Math.max(0, TIMELINE_ZOOMS.indexOf(zoom) + step)
    )
  ];

export interface TimelineDay {
  /** YYYY-MM-DD */
  day: string;
  /** UNIX seconds */
  start: number;
  /** UNIX seconds */
  end: number;
}

export interface TimelineRange {
  /** UNIX seconds */
  start: number;
  /** UNIX seconds */
  end: number;
  /** Every day from the first to the last, oldest first, empty days too */
  days: TimelineDay[];
}

/**
 * Every day the every-day timeline shows, side by side. It spans the loaded
 * window and every recording in it, so a day with nothing recorded is an
 * empty column rather than missing. Days are counted in the given time zone,
 * so a day with a clock change is an hour longer or shorter.
 */
export const timelineRange = (
  items: readonly Pick<RecordingLibraryItem, "start">[],
  timeZone: string,
  loaded?: { start: Date; end: Date }
): TimelineRange | undefined => {
  const keys = items.map((entry) => dayKey(entry.start, timeZone));
  if (loaded && loaded.end > loaded.start) {
    keys.push(
      dayKey(loaded.start.getTime() / 1000, timeZone),
      dayKey(loaded.end.getTime() / 1000 - 1, timeZone)
    );
  }
  if (!keys.length) {
    return undefined;
  }
  keys.sort();
  const whole = customWindow(keys[0], keys[keys.length - 1], timeZone);
  if (!whole) {
    return undefined;
  }
  const start = whole.start.getTime() / 1000;
  const end = whole.end.getTime() / 1000;
  const days: TimelineDay[] = [];
  // Noon of each day is never moved off its day by a clock change.
  for (let at = start + 43200; at < end; at += 86400) {
    const day = dayKey(at, timeZone);
    const bounds = customWindow(day, day, timeZone)!;
    days.push({
      day,
      start: bounds.start.getTime() / 1000,
      end: bounds.end.getTime() / 1000,
    });
  }
  return { start, end, days };
};
