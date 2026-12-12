import type {
  QueueActionRequest,
  QueueBlocker,
  QueuedAction,
} from "../../data/action_queue";
import { isActionQueueLoaded, queueAction } from "../../data/action_queue";
import {
  showAlertDialog,
  showConfirmationDialog,
} from "../../dialogs/generic/show-dialog-box";
import type { HomeAssistant } from "../../types";
import { modeText } from "../language-mode/language-mode";
import { blockerText } from "./queue-text";

const KEY = "ui.panel.config.action_queue";

export interface QueueOfferOptions {
  /** What the action would have to wait for, when it is known. */
  blocker?: QueueBlocker | null;
  /** Already localized; replaces the default title of the dialog. */
  title?: string;
  /** Already localized; replaces the default text of the dialog. */
  text?: string;
  /** Already localized; replaces the default confirm button. */
  confirmText?: string;
  /** Skip the question: the person already chose to queue on a button that said so. */
  skipQuestion?: boolean;
}

/**
 * Offers to queue an action that cannot run now, and queues it on a yes.
 * Every choice the action needs was already made by the caller, so nothing
 * is asked again when it runs. Resolves to the queued item, or undefined
 * when the person said no or the queue is not available.
 */
export const offerToQueue = async (
  element: HTMLElement,
  hass: HomeAssistant,
  request: QueueActionRequest,
  options: QueueOfferOptions = {}
): Promise<QueuedAction | undefined> => {
  if (!isActionQueueLoaded(hass)) {
    return undefined;
  }
  const l = (key: string, values?: Record<string, unknown>) =>
    modeText(hass.localize as any, `${KEY}.${key}`, values as any);
  if (!options.skipQuestion) {
    const what =
      options.blocker === undefined
        ? l("waiting_for.unknown_job")
        : blockerText(l, options.blocker);
    const yes = await showConfirmationDialog(element, {
      title: options.title ?? l("offer.title"),
      text: options.text ?? l("offer.text", { what, action: request.title }),
      confirmText: options.confirmText ?? l("offer.queue"),
      dismissText: l("offer.not_now"),
    });
    if (!yes) {
      return undefined;
    }
  }
  try {
    return await queueAction(hass, request);
  } catch (err: any) {
    await showAlertDialog(element, {
      title: l("offer.failed"),
      text: err?.message ?? String(err),
    });
    return undefined;
  }
};
