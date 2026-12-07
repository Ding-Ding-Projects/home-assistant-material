/**
 * How an update the Supervisor refused with "not now" is tried again: whether
 * it is tried at all, how many times, and how long to wait between tries. The
 * wait starts at the first wait and doubles each time, up to the longest wait.
 *
 * The settings belong to this browser and apply at once, also to an update
 * that is already queued.
 */

export interface AutoRetrySettings {
  /** Queue the update and try again, instead of failing at once. */
  enabled: boolean;
  /** How many times to try again after the first refusal. */
  tries: number;
  /** The wait before the first try again, in seconds. */
  firstWaitSeconds: number;
  /** The longest wait between two tries, in seconds. */
  longestWaitSeconds: number;
}

export const AUTO_RETRY_LIMITS = {
  tries: { min: 1, max: 100 },
  firstWaitSeconds: { min: 5, max: 3600 },
  longestWaitSeconds: { min: 5, max: 86400 },
} as const;

/** Fifteen tries that wait about one hour together. */
export const DEFAULT_AUTO_RETRY: AutoRetrySettings = {
  enabled: true,
  tries: 15,
  firstWaitSeconds: 15,
  longestWaitSeconds: 300,
};

export const AUTO_RETRY_STORAGE_KEY = "updateAutoRetry";

const clampInt = (
  value: unknown,
  limits: { min: number; max: number },
  fallback: number
): number => {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(limits.max, Math.max(limits.min, Math.round(num)));
};

/** Turn anything into valid settings; missing or wrong values get defaults. */
export const normalizeAutoRetry = (raw: unknown): AutoRetrySettings => {
  const value =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const firstWaitSeconds = clampInt(
    value.firstWaitSeconds,
    AUTO_RETRY_LIMITS.firstWaitSeconds,
    DEFAULT_AUTO_RETRY.firstWaitSeconds
  );
  const longestWaitSeconds = Math.max(
    firstWaitSeconds,
    clampInt(
      value.longestWaitSeconds,
      AUTO_RETRY_LIMITS.longestWaitSeconds,
      DEFAULT_AUTO_RETRY.longestWaitSeconds
    )
  );
  return {
    enabled:
      typeof value.enabled === "boolean"
        ? value.enabled
        : DEFAULT_AUTO_RETRY.enabled,
    tries: clampInt(
      value.tries,
      AUTO_RETRY_LIMITS.tries,
      DEFAULT_AUTO_RETRY.tries
    ),
    firstWaitSeconds,
    longestWaitSeconds,
  };
};

export const loadAutoRetry = (): AutoRetrySettings => {
  try {
    const stored = window.localStorage.getItem(AUTO_RETRY_STORAGE_KEY);
    return stored
      ? normalizeAutoRetry(JSON.parse(stored))
      : { ...DEFAULT_AUTO_RETRY };
  } catch (_err) {
    return { ...DEFAULT_AUTO_RETRY };
  }
};

type Listener = (settings: AutoRetrySettings) => void;

// Used only when the browser refuses to store the settings.
let memory: AutoRetrySettings | undefined;
const listeners = new Set<Listener>();

/** Save the settings; returns what was saved after the values were checked. */
export const saveAutoRetry = (
  settings: Partial<AutoRetrySettings>
): AutoRetrySettings => {
  const saved = normalizeAutoRetry({ ...currentAutoRetry(), ...settings });
  try {
    window.localStorage.setItem(AUTO_RETRY_STORAGE_KEY, JSON.stringify(saved));
    memory = undefined;
  } catch (_err) {
    // Storage is not available; the settings last until the page reloads.
    memory = saved;
  }
  listeners.forEach((listener) => listener(saved));
  return saved;
};

/** The settings in force now. */
export const currentAutoRetry = (): AutoRetrySettings =>
  memory ?? loadAutoRetry();

export const resetAutoRetry = (): AutoRetrySettings => {
  memory = undefined;
  return saveAutoRetry(DEFAULT_AUTO_RETRY);
};

export const subscribeAutoRetry = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The wait before try number `attempt` (1 is the first), in milliseconds. */
export const retryDelayMs = (
  settings: AutoRetrySettings,
  attempt: number
): number => {
  const doubled =
    settings.firstWaitSeconds * 2 ** Math.max(0, Math.min(attempt - 1, 30));
  return Math.min(doubled, settings.longestWaitSeconds) * 1000;
};

/** How long all the tries wait together, in milliseconds. */
export const totalRetryWaitMs = (settings: AutoRetrySettings): number => {
  let total = 0;
  for (let i = 1; i <= settings.tries; i++) {
    total += retryDelayMs(settings, i);
  }
  return total;
};
