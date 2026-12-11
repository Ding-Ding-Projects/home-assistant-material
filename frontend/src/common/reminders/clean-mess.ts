import { modeText } from "../language-mode/language-mode";
import {
  getPersonalPreferences,
  savePersonalPreferences,
} from "../preferences/personal-preferences";
import type { PersonalPreferences } from "../preferences/personal-preferences";
import { isQuietNow } from "../sound/action-sound";
import type { HomeAssistant } from "../../types";
import { showToast } from "../../util/toast";

/**
 * "Did you clean the mess yet?": a small reminder, at most once per interval
 * (3 hours or longer), shown as an ordinary toast that takes no focus and
 * leaves by itself. The time of the last one is a personal preference, so it
 * follows the person across tabs, windows, restarts and devices, and a
 * second tab never shows its own reminder inside the interval.
 */

const HOUR_MS = 60 * 60 * 1000;
/** How often the clock is looked at while the page is open. */
const CHECK_EVERY_MS = 60 * 1000;
/** How long the reminder stays before it leaves by itself. */
const SHOW_FOR_MS = 15 * 1000;

export type CleanMessDecision =
  /** Turned off, or Low stimulation is on: nothing happens. */
  | "off"
  /** The first look: the interval starts now. */
  | "start"
  /** Not yet due. */
  | "wait"
  /** Due, but the page is hidden or busy: look again later. */
  | "hold"
  /** Due inside quiet hours: skipped, and the interval starts again. */
  | "skip"
  /** Due: show it now. */
  | "show";

export interface CleanMessContext {
  now: number;
  /** The page is visible and not in full screen or another takeover. */
  free: boolean;
  /** Quiet hours apply now. */
  quiet: boolean;
}

export const cleanMessDecision = (
  prefs: Pick<
    PersonalPreferences,
    | "cleanMessReminder"
    | "cleanMessHours"
    | "cleanMessLastAt"
    | "lowStimulation"
  >,
  context: CleanMessContext
): CleanMessDecision => {
  if (!prefs.cleanMessReminder || prefs.lowStimulation) {
    return "off";
  }
  // A last time in the future comes from a clock that was wrong; start again.
  if (!prefs.cleanMessLastAt || prefs.cleanMessLastAt > context.now) {
    return "start";
  }
  if (context.now - prefs.cleanMessLastAt < prefs.cleanMessHours * HOUR_MS) {
    return "wait";
  }
  if (context.quiet) {
    return "skip";
  }
  return context.free ? "show" : "hold";
};

const pageIsFree = (): boolean =>
  document.visibilityState === "visible" && !document.fullscreenElement;

/**
 * Starts looking at the clock for the shell `host`. Returns a function that
 * stops it.
 */
export const startCleanMessReminder = (
  host: HTMLElement,
  hass: () => HomeAssistant | undefined
): (() => void) => {
  const text = (key: string) => {
    const localize = hass()?.localize;
    return localize ? modeText(localize, `ui.clean_mess.${key}`) : "";
  };
  const look = () => {
    const prefs = getPersonalPreferences();
    const now = Date.now();
    const decision = cleanMessDecision(prefs, {
      now,
      free: pageIsFree(),
      quiet: isQuietNow(prefs, new Date(now)),
    });
    if (decision === "start" || decision === "skip") {
      savePersonalPreferences({ cleanMessLastAt: now });
      return;
    }
    if (decision !== "show") {
      return;
    }
    // Right after the page loads the translations may not be there yet; an
    // empty reminder is worse than one a minute later.
    const title = text("title");
    const reason = text("reason");
    if (!title || !reason) {
      return;
    }
    // Recorded before it shows, so another tab or window looking at the same
    // moment sees it as done and waits for the next interval.
    savePersonalPreferences({ cleanMessLastAt: now });
    showToast(host, {
      id: "clean-mess-reminder",
      message: title,
      supportingText: reason,
      duration: SHOW_FOR_MS,
      dismissable: true,
      action: { text: text("cleaned"), action: () => undefined },
      secondaryAction: {
        text: text("later"),
        action: () => savePersonalPreferences({ cleanMessLastAt: Date.now() }),
      },
      tertiaryAction: {
        text: text("turn_off"),
        action: () => savePersonalPreferences({ cleanMessReminder: false }),
      },
    });
  };
  const timer = window.setInterval(look, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", look);
  look();
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", look);
  };
};
