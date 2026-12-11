import { describe, expect, it } from "vitest";
import { cleanMessDecision } from "../../../src/common/reminders/clean-mess";
import { normalizePersonalPreferences } from "../../../src/common/preferences/personal-preferences";

const HOUR = 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 11, 9, 0);

const prefs = (change: Record<string, unknown> = {}) => ({
  cleanMessReminder: true,
  cleanMessHours: 3,
  cleanMessLastAt: START,
  lowStimulation: false,
  ...change,
});

const at = (now: number, free = true, quiet = false) => ({ now, free, quiet });

describe("cleanMessDecision", () => {
  it("starts the interval on the first look instead of reminding at once", () => {
    expect(cleanMessDecision(prefs({ cleanMessLastAt: 0 }), at(START))).toBe(
      "start"
    );
  });

  it("waits the whole interval, then reminds once", () => {
    expect(cleanMessDecision(prefs(), at(START + 3 * HOUR - 1))).toBe("wait");
    expect(cleanMessDecision(prefs(), at(START + 3 * HOUR))).toBe("show");
  });

  it("gives one reminder after a long sleep, not one per missed interval", () => {
    const afterSleep = START + 30 * HOUR;
    expect(cleanMessDecision(prefs(), at(afterSleep))).toBe("show");
    // Showing records the time, so the next look waits again.
    expect(
      cleanMessDecision(prefs({ cleanMessLastAt: afterSleep }), at(afterSleep))
    ).toBe("wait");
  });

  it("skips in quiet hours rather than saving the reminder up", () => {
    expect(cleanMessDecision(prefs(), at(START + 4 * HOUR, true, true))).toBe(
      "skip"
    );
  });

  it("holds while the page is hidden or in full screen", () => {
    expect(cleanMessDecision(prefs(), at(START + 4 * HOUR, false))).toBe(
      "hold"
    );
  });

  it("is silent when turned off or with Low stimulation", () => {
    expect(
      cleanMessDecision(
        prefs({ cleanMessReminder: false }),
        at(START + 9 * HOUR)
      )
    ).toBe("off");
    expect(
      cleanMessDecision(prefs({ lowStimulation: true }), at(START + 9 * HOUR))
    ).toBe("off");
  });

  it("starts again when the last time is in the future", () => {
    expect(
      cleanMessDecision(prefs({ cleanMessLastAt: START + HOUR }), at(START))
    ).toBe("start");
  });
});

describe("stored reminder settings", () => {
  it("never allows an interval shorter than 3 hours", () => {
    expect(
      normalizePersonalPreferences({ cleanMessHours: 1 }).cleanMessHours
    ).toBe(3);
    expect(
      normalizePersonalPreferences({ cleanMessHours: 99 }).cleanMessHours
    ).toBe(24);
  });

  it("is on by default", () => {
    expect(normalizePersonalPreferences({}).cleanMessReminder).toBe(true);
  });
});
