import type { Connection } from "home-assistant-js-websocket";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UpdateTrackerDeps } from "../../../src/components/update-progress/update-install-tracker";
import {
  AUTO_RETRY_MAX,
  autoRetryDelay,
  deriveUpdateTrayRows,
  isBusyRefusal,
  updateInstallTracker,
} from "../../../src/components/update-progress/update-install-tracker";
import type { UpdateEntity } from "../../../src/data/update";
import {
  normalizeAutoRetry,
  resetAutoRetry,
  retryDelayMs,
  saveAutoRetry,
  totalRetryWaitMs,
} from "../../../src/components/update-progress/auto-retry-settings";
import {
  stepWait,
  waitParts,
} from "../../../src/panels/config/core/updates/ha-update-auto-retry";

// Protects the automatic queue for an update the Supervisor refused because
// it was not ready yet: the update waits and is sent again on its own instead
// of being shown as a failure, and the tries end after about one hour.

const NOT_READY =
  "Error updating Home Assistant Core: Supervisor is not ready to perform this operation, please try again later";

const entityOf = (entityId: string): UpdateEntity =>
  ({
    entity_id: entityId,
    state: "on",
    attributes: {
      title: "Home Assistant Core",
      installed_version: "1",
      latest_version: "2",
      in_progress: false,
      supported_features: 1,
    },
  }) as unknown as UpdateEntity;

const depsWith = (
  callService: UpdateTrackerDeps["callService"]
): UpdateTrackerDeps => ({
  connection: {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    subscribeEvents: vi.fn(async () => () => undefined),
    sendMessagePromise: vi.fn(async () => []),
  } as unknown as Connection,
  localize: ((key: string) => key) as UpdateTrackerDeps["localize"],
  callService,
  instanceVersion: "x",
  backupAvailable: false,
});

afterEach(() => {
  vi.useRealTimers();
  resetAutoRetry();
});

describe("busy refusals", () => {
  it("knows a Supervisor that is not ready from a real refusal", () => {
    expect(isBusyRefusal(NOT_READY)).toBe(true);
    expect(isBusyRefusal("Another job is running")).toBe(true);
    expect(isBusyRefusal("Version 9 does not exist")).toBe(false);
    expect(isBusyRefusal(undefined)).toBe(false);
  });

  it("waits longer each time, up to five minutes", () => {
    expect(autoRetryDelay(1)).toBe(15_000);
    expect(autoRetryDelay(4)).toBe(120_000);
    expect(autoRetryDelay(AUTO_RETRY_MAX)).toBe(300_000);
    let total = 0;
    for (let i = 1; i <= AUTO_RETRY_MAX; i++) {
      total += autoRetryDelay(i);
    }
    expect(total).toBeLessThanOrEqual(60 * 60 * 1000);
  });
});

describe("an update refused because the Supervisor was not ready", () => {
  it("is queued, not failed, and sent again on its own", async () => {
    vi.useFakeTimers();
    const entityId = "update.core_queued";
    const callService = vi.fn().mockResolvedValue(undefined);
    const deps = depsWith(callService as any);
    const generation = updateInstallTracker.begin(deps, entityOf(entityId), {
      entity_id: entityId,
    });
    updateInstallTracker.finishCall(
      entityId,
      new Error(NOT_READY),
      NOT_READY,
      generation
    );

    const run = updateInstallTracker.get(entityId)!;
    expect(run.stage).not.toBe("failed");
    expect(run.notStarted).toBeFalsy();
    expect(run.queuedAttempt).toBe(1);
    expect(updateInstallTracker.isQueued(entityId)).toBe(true);
    const [row] = deriveUpdateTrayRows([run], Date.now());
    expect(row.state).toBe("running");
    expect(row.queuedUntil).toBe(run.queuedUntil);

    await vi.advanceTimersByTimeAsync(autoRetryDelay(1));
    expect(callService).toHaveBeenCalledWith(
      "update",
      "install",
      { entity_id: entityId },
      undefined,
      false
    );
    expect(updateInstallTracker.isQueued(entityId)).toBe(false);
    updateInstallTracker.stopQueued(entityId);
  });

  it("shows the failure, with a note, once the tries run out", async () => {
    vi.useFakeTimers();
    const entityId = "update.core_gave_up";
    const callService = vi.fn().mockRejectedValue(new Error(NOT_READY));
    const deps = depsWith(callService as any);
    const generation = updateInstallTracker.begin(deps, entityOf(entityId), {
      entity_id: entityId,
    });
    updateInstallTracker.finishCall(
      entityId,
      new Error(NOT_READY),
      undefined,
      generation
    );
    for (let i = 1; i <= AUTO_RETRY_MAX; i++) {
      // eslint-disable-next-line no-await-in-loop
      await vi.advanceTimersByTimeAsync(autoRetryDelay(i));
    }
    const run = updateInstallTracker.get(entityId)!;
    expect(callService).toHaveBeenCalledTimes(AUTO_RETRY_MAX);
    expect(run.stage).toBe("failed");
    expect(run.notStarted).toBe(true);
    expect(run.autoRetryGaveUp).toBe(true);
    updateInstallTracker.dismiss(entityId);
  });

  it("stops trying when asked and shows the refusal", () => {
    vi.useFakeTimers();
    const entityId = "update.core_stopped";
    const deps = depsWith(vi.fn() as any);
    const generation = updateInstallTracker.begin(deps, entityOf(entityId), {
      entity_id: entityId,
    });
    updateInstallTracker.finishCall(
      entityId,
      new Error(NOT_READY),
      NOT_READY,
      generation
    );
    updateInstallTracker.stopQueued(entityId);
    const run = updateInstallTracker.get(entityId)!;
    expect(run.stage).toBe("failed");
    expect(run.notStarted).toBe(true);
    expect(run.error).toBe(NOT_READY);
    updateInstallTracker.dismiss(entityId);
  });

  it("fails at once for a refusal that is not about being busy", () => {
    const entityId = "update.core_refused";
    const deps = depsWith(vi.fn() as any);
    const generation = updateInstallTracker.begin(deps, entityOf(entityId), {
      entity_id: entityId,
    });
    updateInstallTracker.finishCall(
      entityId,
      new Error("Version 9 does not exist"),
      undefined,
      generation
    );
    expect(updateInstallTracker.get(entityId)?.stage).toBe("failed");
    expect(updateInstallTracker.isQueued(entityId)).toBe(false);
    updateInstallTracker.dismiss(entityId);
  });
});

describe("retry settings", () => {
  it("keeps every value inside its limits", () => {
    expect(normalizeAutoRetry({ tries: 0 }).tries).toBe(1);
    expect(normalizeAutoRetry({ tries: 999 }).tries).toBe(100);
    expect(normalizeAutoRetry({ tries: "7" }).tries).toBe(7);
    expect(normalizeAutoRetry({ firstWaitSeconds: 1 }).firstWaitSeconds).toBe(
      5
    );
    const crossed = normalizeAutoRetry({
      firstWaitSeconds: 600,
      longestWaitSeconds: 60,
    });
    expect(crossed.longestWaitSeconds).toBe(600);
    expect(normalizeAutoRetry("junk").enabled).toBe(true);
  });

  it("doubles the wait from the first wait up to the longest", () => {
    const settings = normalizeAutoRetry({
      tries: 4,
      firstWaitSeconds: 10,
      longestWaitSeconds: 30,
    });
    expect([1, 2, 3, 4].map((i) => retryDelayMs(settings, i))).toEqual([
      10_000, 20_000, 30_000, 30_000,
    ]);
    expect(totalRetryWaitMs(settings)).toBe(90_000);
  });

  it("is saved, and read again", () => {
    saveAutoRetry({ tries: 3 });
    expect(
      normalizeAutoRetry(JSON.parse(localStorage.getItem("updateAutoRetry")!))
        .tries
    ).toBe(3);
    expect(autoRetryDelay(1)).toBe(15_000);
  });

  it("steps the waits along a ladder and words them in parts", () => {
    const limits = { min: 5, max: 3600 };
    expect(stepWait(15, 1, limits)).toBe(30);
    expect(stepWait(15, -1, limits)).toBe(10);
    expect(stepWait(17, -1, limits)).toBe(15);
    expect(stepWait(3600, 1, limits)).toBe(3600);
    expect(waitParts(3725)).toEqual({ hours: 1, minutes: 2, seconds: 5 });
  });

  it("uses the chosen number of tries", async () => {
    vi.useFakeTimers();
    saveAutoRetry({ tries: 2, firstWaitSeconds: 5, longestWaitSeconds: 5 });
    const entityId = "update.core_custom_tries";
    const callService = vi.fn().mockRejectedValue(new Error(NOT_READY));
    const generation = updateInstallTracker.begin(
      depsWith(callService as any),
      entityOf(entityId),
      { entity_id: entityId }
    );
    updateInstallTracker.finishCall(
      entityId,
      new Error(NOT_READY),
      undefined,
      generation
    );
    expect(updateInstallTracker.get(entityId)?.autoRetryMax).toBe(2);
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    const run = updateInstallTracker.get(entityId)!;
    expect(callService).toHaveBeenCalledTimes(2);
    expect(run.stage).toBe("failed");
    expect(run.autoRetryGaveUp).toBe(true);
    updateInstallTracker.dismiss(entityId);
  });

  it("fails at once when queuing is turned off", () => {
    saveAutoRetry({ enabled: false });
    const entityId = "update.core_retry_off";
    const generation = updateInstallTracker.begin(
      depsWith(vi.fn() as any),
      entityOf(entityId),
      { entity_id: entityId }
    );
    updateInstallTracker.finishCall(
      entityId,
      new Error(NOT_READY),
      NOT_READY,
      generation
    );
    const run = updateInstallTracker.get(entityId)!;
    expect(run.stage).toBe("failed");
    expect(run.autoRetryGaveUp).toBeFalsy();
    expect(updateInstallTracker.isQueued(entityId)).toBe(false);
    updateInstallTracker.dismiss(entityId);
  });
});
