import type { HomeAssistant } from "../../types";

/**
 * What Home Assistant can reach while the Supervisor is not answering.
 *
 * `force_restart` and `reboot` go through the machine's service manager over
 * the system bus, not through the Supervisor, so they still work when the
 * Supervisor is down. They are false when Home Assistant cannot reach that
 * bus, or (for `force_restart`) when the machine has no Supervisor service.
 */
export interface SupervisorRecoveryInfo {
  answers: boolean;
  host_bus: boolean;
  unit: string | null;
  force_restart: boolean;
  reboot: boolean;
}

/** How often the sheet asks whether the Supervisor answers again. */
export const SUPERVISOR_CHECK_MS = 15 * 1000;

/** How long after a force restart the sheet waits before offering a reboot. */
export const FORCE_RESTART_WAIT_MS = 3 * 60 * 1000;

export const fetchSupervisorRecoveryInfo = (hass: HomeAssistant) =>
  hass.callWS<SupervisorRecoveryInfo>({
    type: "hassio/supervisor_recovery/info",
  });

export const forceRestartSupervisor = (hass: HomeAssistant) =>
  hass.callWS<{ unit: string }>({
    type: "hassio/supervisor_recovery/restart_supervisor",
  });

export const rebootHostWithoutSupervisor = (hass: HomeAssistant) =>
  hass.callWS<null>({ type: "hassio/supervisor_recovery/reboot_host" });

// What Home Assistant and its Supervisor client say when the Supervisor does
// not answer, as seen in "Error occurred connecting to supervisor".
const CONNECTION_ERROR =
  /connecting to (?:the )?supervisor|cannot connect to host supervisor|supervisor (?:is )?(?:not |un)(?:reachable|available)|supervisor is not answering/i;

const errorMessage = (err: unknown): string => {
  if (typeof err === "string") {
    return err;
  }
  if (err && typeof err === "object") {
    const record = err as {
      message?: unknown;
      error?: unknown;
      body?: unknown;
    };
    for (const value of [record.message, record.error, record.body]) {
      if (typeof value === "string") {
        return value;
      }
      if (value && typeof value === "object" && "message" in value) {
        const inner = (value as { message?: unknown }).message;
        if (typeof inner === "string") {
          return inner;
        }
      }
    }
  }
  return "";
};

/** The message of an error, for showing it as Home Assistant said it. */
export const supervisorErrorText = (err: unknown): string => errorMessage(err);

/** Whether an error says that Home Assistant could not reach the Supervisor. */
export const isSupervisorConnectionError = (err: unknown): boolean =>
  CONNECTION_ERROR.test(errorMessage(err));

/** "4:05" for a length of time, "1:02:05" past an hour. */
export const formatRecoveryDuration = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
};

/**
 * Decide, after a restart, reboot or shutdown failed, whether the Supervisor
 * is the reason. Asks Home Assistant first; if it cannot say (an older Core
 * without the recovery commands), goes by the error text.
 */
export const supervisorUnreachable = async (
  hass: HomeAssistant,
  err: unknown
): Promise<SupervisorRecoveryInfo | undefined> => {
  try {
    const info = await fetchSupervisorRecoveryInfo(hass);
    return info.answers ? undefined : info;
  } catch (_infoErr) {
    return isSupervisorConnectionError(err)
      ? {
          answers: false,
          host_bus: false,
          unit: null,
          force_restart: false,
          reboot: false,
        }
      : undefined;
  }
};
