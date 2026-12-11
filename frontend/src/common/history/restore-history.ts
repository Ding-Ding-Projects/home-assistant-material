import { ACCESSIBILITY_STORAGE_KEY } from "../accessibility/accessibility-tools";
import { reloadAppearance } from "../appearance/appearance-session";
import { getStorage } from "../decorators/storage";
import type { HistoryEntry, HistorySubject } from "./local-history";
import { HISTORY_SUBJECTS, noteLocalChange } from "./local-history";

/**
 * Puts a stored choice back and has its owner apply it at once. Returns false
 * when the stored value cannot be read, and nothing is changed.
 */
export const putBackHistoryValue = (
  subject: HistorySubject,
  raw: string | null
): boolean => {
  const key = HISTORY_SUBJECTS[subject].key;
  if (subject === "appearance") {
    try {
      if (raw === null) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, raw);
      }
    } catch (_err) {
      return false;
    }
    reloadAppearance();
    noteLocalChange("appearance");
    return true;
  }
  // Only these are kept with their values; the others (locks among them)
  // are listed as a fact and never put back from here.
  if (
    subject !== "accessibility" &&
    subject !== "tabs" &&
    subject !== "tabOrder" &&
    subject !== "tabPins"
  ) {
    return false;
  }
  let value: unknown;
  try {
    value = raw === null ? undefined : JSON.parse(raw);
  } catch (_err) {
    return false;
  }
  getStorage().setValue(
    subject === "accessibility" ? ACCESSIBILITY_STORAGE_KEY : key,
    value
  );
  return true;
};

/** Undoes (before) or reapplies (after) one kept history entry. */
export const restoreHistoryEntry = (
  entry: HistoryEntry,
  side: "before" | "after"
): boolean =>
  entry.kept
    ? putBackHistoryValue(
        entry.subject,
        (side === "before" ? entry.before : entry.after) ?? null
      )
    : false;
