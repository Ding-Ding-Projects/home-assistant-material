import type {
  QueueBlocker,
  QueuedAction,
  QueuePauseReason,
} from "../../data/action_queue";
import { blockerKey } from "../../data/action_queue";

type Localize = (key: string, values?: Record<string, unknown>) => string;

const KEY = "ui.panel.config.action_queue";

/** "the current backup", "Restart Mosquitto broker", … */
export const blockerText = (
  localize: Localize,
  blocker: QueueBlocker | null
): string => {
  const { key, values } = blockerKey(blocker);
  return localize(`${KEY}.waiting_for.${key}`, values);
};

/** "Runs after the current backup" */
export const runsAfterText = (
  localize: Localize,
  blocker: QueueBlocker | null
): string =>
  localize(`${KEY}.runs_after`, { what: blockerText(localize, blocker) });

/** Why a paused item has not run. */
export const pausedText = (
  localize: Localize,
  reason: QueuePauseReason | null
): string => {
  if (!reason) {
    return localize(`${KEY}.paused.unknown`);
  }
  if (reason.kind === "item_failed") {
    return localize(`${KEY}.paused.item_failed`, { title: reason.title });
  }
  if (reason.kind === "needs_secret") {
    return localize(`${KEY}.paused.needs_secret`);
  }
  return localize(`${KEY}.paused.blocker_failed`, {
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
      return localize(`${KEY}.state.running`);
    case "paused":
      return pausedText(localize, item.paused_because);
    case "failed":
      return localize(`${KEY}.state.failed`, { error: item.error ?? "" });
    case "cancelled":
      return localize(`${KEY}.state.cancelled`);
    default:
      return localize(`${KEY}.state.done`);
  }
};
