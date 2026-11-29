import { TZDate } from "@date-fns/tz";
import { startOfDay } from "date-fns";
import type { ReactiveController, ReactiveControllerHost } from "lit";
import type {
  EntityHistoryState,
  HistoryStates,
} from "../../../../data/history";
import type { HomeAssistant } from "../../../../types";

type RecordedRow = EntityHistoryState & { baseline?: boolean };

interface DayReading {
  start: number;
  through: number;
  states: Record<string, RecordedRow[]>;
}

// The two dashboard cards each own one batch, even when several crops share a plug.
export class GrowLightHistory implements ReactiveController {
  reading?: DayReading;
  loading = false;
  stale = false;
  private summaries = new Map<string, ReturnType<typeof summarizeLight>>();
  private generation = 0;
  private key = "";
  private connected?: boolean;
  private connection?: HomeAssistant["connection"];
  private timer?: number;
  private rollover?: number;

  constructor(
    private host: ReactiveControllerHost & {
      hass?: HomeAssistant;
      isConnected: boolean;
    }
  ) {
    host.addController(this);
  }

  hostConnected() {
    this.host.requestUpdate();
  }

  hostDisconnected() {
    this.invalidate();
  }

  summary(id?: string) {
    if (!id || !this.reading?.states[id]?.length) return undefined;
    let result = this.summaries.get(id);
    if (!result) {
      const { states, start, through } = this.reading;
      result = summarizeLight(states[id], start, through);
      this.summaries.set(id, result);
    }
    return result;
  }

  private invalidate() {
    this.summaries.clear();
    this.generation++;
    this.key = "";
    this.reading = undefined;
    this.loading = false;
    this.stale = false;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.rollover);
  }

  update(statusIds: string[]) {
    const hass = this.host.hass;
    if (!this.host.isConnected || !hass?.user) {
      this.invalidate();
      return;
    }
    const ids = new Set<string>();
    const sources: string[] = [];
    for (const id of statusIds) {
      const plug = hass.states[id]?.attributes.plug_entity_id;
      if (typeof plug === "string" && hass.states[plug]) {
        sources.push(`${id}=${plug}`);
        ids.add(plug);
        ids.add(id);
      }
    }
    const through = Date.now();
    const zone = hass.config.time_zone;
    const start = startOfDay(new TZDate(through, zone)).getTime();
    const key = JSON.stringify([hass.user.id, zone, start, sources.sort()]);
    const sameScope = key === this.key && this.connection === hass.connection;
    if (sameScope && this.connected === hass.connected) return;
    const previousReading = sameScope ? this.reading : undefined;
    this.invalidate();
    this.reading = previousReading;
    this.stale = !!previousReading;
    this.connected = hass.connected;
    this.key = key;
    this.connection = hass.connection;
    if (!ids.size) return;
    const generation = this.generation;
    const midnight = new TZDate(through, zone);
    midnight.setHours(24, 0, 0, 0);
    const nextDay = midnight.getTime();
    this.rollover = window.setTimeout(
      () => {
        this.invalidate();
        this.host.requestUpdate();
      },
      Math.max(0, nextDay - through)
    );
    if (!hass.connected) return;
    const entityIds = [...ids];
    const refresh = async () => {
      const end = Date.now();
      if (end >= nextDay) {
        this.key = "";
        this.host.requestUpdate();
        return;
      }
      const previous = this.reading;
      // Re-read the trailing five minutes to pick up recently flushed recorder writes.
      const from = Math.max(start, (previous?.through ?? start) - 300_000);
      this.loading = !previous;
      const states: DayReading["states"] = {};
      try {
        for (let i = 0; i < entityIds.length; i += 64) {
          // Keep the recorder's default initial state at the start of each range.
          const batch = await hass.callWS<HistoryStates>({
            type: "history/history_during_period",
            start_time: new Date(from).toISOString(),
            end_time: new Date(end).toISOString(),
            entity_ids: entityIds.slice(i, i + 64),
            minimal_response: true,
            no_attributes: true,
          });
          if (generation !== this.generation) return;
          for (const id of entityIds.slice(i, i + 64)) {
            const rows = batch[id];
            if (!rows?.length) {
              const prior = previous?.states[id];
              if (previous && prior?.length) {
                // Preserve what the last successful snapshot actually covered.
                const last = prior[prior.length - 1];
                states[id] =
                  last.s === "unknown"
                    ? prior
                    : [
                        ...prior,
                        {
                          lu: previous.through / 1000,
                          s: "unknown",
                          baseline: true,
                        },
                      ];
              }
              continue;
            }
            const old = previous?.states[id]?.filter(
              (row) => row.lu * 1000 < from
            );
            if (!old?.length) {
              states[id] = rows;
              continue;
            }
            // Reconcile the recorder baseline with the retained prefix. A
            // missing baseline leaves an unknown interval until the next row.
            const suffix: RecordedRow[] = rows.map((row) =>
              row.lu * 1000 <= from
                ? { ...row, lu: from / 1000, baseline: true }
                : row
            );
            if (!suffix.length || suffix[0].lu * 1000 > from) {
              suffix.unshift({ lu: from / 1000, s: "unknown", baseline: true });
            }
            if (suffix[0].s === old[old.length - 1].s) suffix.shift();
            states[id] = old.concat(suffix);
          }
        }
        this.summaries.clear();
        this.reading = { start, through: end, states };
        this.stale = false;
      } catch (err) {
        if (generation !== this.generation) return;
        const code =
          typeof err === "object" && err && "code" in err
            ? err.code
            : undefined;
        if (
          code === "unauthorized" ||
          code === "forbidden" ||
          code === 401 ||
          code === 403
        ) {
          this.reading = undefined;
          this.summaries.clear();
        }
        this.stale = !!this.reading;
      }
      this.loading = false;
      this.host.requestUpdate();
      this.timer = window.setTimeout(
        refresh,
        Math.max(0, Math.min(60_000, nextDay - Date.now()))
      );
    };
    void refresh();
  }
}

function summarizeLight(rows: RecordedRow[], start: number, end: number) {
  let state: string | undefined;
  let cursor = start;
  let on = 0;
  let known = 0;
  const changes: { time: number; state: string }[] = [];
  const countUntil = (time: number) => {
    if (state === "on") on += time - cursor;
    if (state === "on" || state === "off") known += time - cursor;
  };
  for (const row of rows) {
    const time = row.lu * 1000;
    if (time > end || !Number.isFinite(time)) continue;
    if (time <= start) {
      state = row.s;
      continue;
    }
    if (time < cursor) continue;
    countUntil(time);
    if (!row.baseline && state !== undefined && state !== row.s) {
      changes.push({ time, state: row.s });
      if (changes.length > 5) changes.shift();
    }
    cursor = time;
    state = row.s;
  }
  countUntil(end);
  return { on, known, partial: known < end - start, changes };
}
