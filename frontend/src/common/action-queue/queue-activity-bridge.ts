import type { ActionQueueSnapshot } from "../../data/action_queue";
import { OPEN_QUEUE_STATES } from "../../data/action_queue";
import type { HomeAssistant } from "../../types";
import {
  activityStore,
  finishActivity,
  startActivity,
  updateActivity,
} from "../activity/activity-store";
import { modeText } from "../language-mode/language-mode";
import { itemStatusText } from "./queue-text";

/**
 * Mirrors the open items of the action queue into the shared activity list,
 * so a queued action stays visible in the activity tray after the page that
 * queued it has been left. Only what the server reported is shown.
 */

const mirrored = new Map<string, string>();
let watchers = 0;

const FINISH: Record<string, "done" | "failed" | "cancelled"> = {
  done: "done",
  failed: "failed",
  cancelled: "cancelled",
};

export const mirrorActionQueue = (
  hass: Pick<HomeAssistant, "localize">,
  snapshot: ActionQueueSnapshot
): void => {
  const l = (key: string, values?: Record<string, unknown>) =>
    modeText(
      hass.localize as any,
      `ui.panel.config.action_queue.${key}`,
      values as any
    );
  const seen = new Set<string>();
  for (const item of snapshot.items) {
    seen.add(item.id);
    const activityId = mirrored.get(item.id);
    const status = itemStatusText(l, item);
    if (OPEN_QUEUE_STATES.includes(item.state)) {
      if (!activityId || !activityStore.get(activityId)) {
        mirrored.set(
          item.id,
          startActivity({
            title: item.title,
            kind: "other",
            status,
            openPath: "/config/queue",
          })
        );
      } else {
        updateActivity(activityId, { status });
      }
    } else if (activityId) {
      if (activityStore.get(activityId)?.state === "running") {
        finishActivity(activityId, FINISH[item.state] ?? "ended", {
          message: status,
          details: item.error ?? undefined,
        });
      }
      mirrored.delete(item.id);
    }
  }
  for (const [itemId, activityId] of mirrored) {
    if (!seen.has(itemId)) {
      if (activityStore.get(activityId)?.state === "running") {
        finishActivity(activityId, "ended");
      }
      mirrored.delete(itemId);
    }
  }
};

/** Counts the places that keep the mirror up to date. */
export const watchActionQueueActivity = (): (() => void) => {
  watchers += 1;
  return () => {
    watchers -= 1;
    if (watchers > 0) {
      return;
    }
    // Nothing follows the queue any more: drop entries nobody updates.
    for (const activityId of mirrored.values()) {
      if (activityStore.get(activityId)?.state === "running") {
        activityStore.dismiss(activityId);
      }
    }
    mirrored.clear();
  };
};
