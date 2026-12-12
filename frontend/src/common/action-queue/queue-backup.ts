import type { GenerateBackupParams } from "../../data/backup";
import type { QueueActionRequest, QueueBlocker } from "../../data/action_queue";
import { isActionQueueLoaded, isBusyRefusal } from "../../data/action_queue";
import type { HomeAssistant } from "../../types";
import { modeText } from "../language-mode/language-mode";
import { offerToQueue } from "./offer-queue";

const KEY = "ui.panel.config.action_queue";

const l = (
  hass: HomeAssistant,
  key: string,
  values?: Record<string, unknown>
) => modeText(hass.localize as any, `${KEY}.${key}`, values as any);

/** The queue request for a backup with the choices the person made. */
export const backupQueueRequest = (
  hass: HomeAssistant,
  params: GenerateBackupParams | "automatic"
): QueueActionRequest => {
  if (params === "automatic") {
    return {
      kind: "backup_create_automatic",
      title: l(hass, "kind.backup_create_automatic"),
    };
  }
  const { password, ...rest } = params;
  return {
    kind: "backup_create",
    title: params.name || l(hass, "kind.backup_create"),
    params: Object.fromEntries(
      Object.entries(rest).filter(
        ([, value]) => value !== undefined && value !== null
      )
    ),
    secret: password || undefined,
  };
};

export type RunOrQueueResult = "started" | "queued" | "not_now";

/**
 * Starts the work, or, when another job runs, offers to queue it instead of
 * failing. `busy` says whether the page already knows that something runs;
 * a busy refusal from the server is offered the same way.
 */
export const runOrQueue = async (
  element: HTMLElement,
  hass: HomeAssistant,
  options: {
    busy: boolean;
    blocker?: QueueBlocker | null;
    run: () => Promise<unknown>;
    request: () => QueueActionRequest;
    title?: string;
    text?: string;
    confirmText?: string;
  }
): Promise<RunOrQueueResult> => {
  const offer = async (): Promise<RunOrQueueResult> =>
    (await offerToQueue(element, hass, options.request(), {
      blocker: options.blocker,
      title: options.title,
      text: options.text,
      confirmText: options.confirmText,
    }))
      ? "queued"
      : "not_now";
  if (options.busy && isActionQueueLoaded(hass)) {
    return offer();
  }
  try {
    await options.run();
    return "started";
  } catch (err) {
    if (isActionQueueLoaded(hass) && isBusyRefusal(err)) {
      return offer();
    }
    throw err;
  }
};

/** The texts of the backup offer, as on the Backups page boards. */
export const backupOfferTexts = (hass: HomeAssistant) => ({
  title: l(hass, "backup.queue_title"),
  text: l(hass, "backup.queue_text"),
  confirmText: l(hass, "backup.queue_confirm"),
});
