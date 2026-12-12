import type {
  QueueBlocker,
  QueuedAction,
  QueuePauseReason,
} from "../../data/action_queue";
import { blockerKey } from "../../data/action_queue";

/**
 * Takes keys relative to ui.panel.config.action_queue, the way every caller's
 * own localize helper does, for example "runs_after".
 */
type Localize = (key: string, values?: Record<string, unknown>) => string;

/** "the current backup", "Restart Mosquitto broker", … */
export const blockerText = (
  localize: Localize,
  blocker: QueueBlocker | null
): string => {
  const { key, values } = blockerKey(blocker);
  return localize(`waiting_for.${key}`, values);
};

/** "Runs after the current backup" */
export const runsAfterText = (
  localize: Localize,
  blocker: QueueBlocker | null
): string => localize(`runs_after`, { what: blockerText(localize, blocker) });

/** Why a paused item has not run. */
export const pausedText = (
  localize: Localize,
  reason: QueuePauseReason | null
): string => {
  if (!reason) {
    return localize(`paused.unknown`);
  }
  if (reason.kind === "item_failed") {
    return localize(`paused.item_failed`, { title: reason.title });
  }
  if (reason.kind === "needs_secret") {
    return localize(`paused.needs_secret`);
  }
  return localize(`paused.blocker_failed`, {
    what: blockerText(localize, reason.blocker),
  });
};

/** The one line under an item's title that says where it stands. */
export const itemStatusText = (
  localize: Localize,
  item: QueuedAction
): string => {
  switch (item.state) {
    case "waiting":
      return runsAfterText(localize, item.waiting_for);
    case "running":
      return localize(`state.running`);
    case "paused":
      return pausedText(localize, item.paused_because);
    case "failed":
      return localize(`state.failed`, { error: item.error ?? "" });
    case "cancelled":
      return localize(`state.cancelled`);
    default:
      return localize(`state.done`);
  }
};
