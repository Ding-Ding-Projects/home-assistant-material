import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateEntity } from "../../../../src/data/update";
import type { HomeAssistant } from "../../../../src/types";

import {
  installUpdatesTracked,
  isBusyRefusal,
  updateInstallTracker,
} from "../../../../src/components/update-progress/update-install-tracker";
import type { QueueState } from "../../../../src/panels/config/core/updates/update-queue";
import {
  evaluateStep,
  parseStoredQueue,
  requeueSupervisorFirst,
  STEP_TIMEOUT_MS,
  stepQuietSince,
  SUPERVISOR_AGAIN_MAX,
} from "../../../../src/panels/config/core/updates/update-queue";
import { UpdateQueueController } from "../../../../src/panels/config/core/updates/update-queue-controller";

vi.mock(
  "../../../../src/components/update-progress/update-install-tracker",
  async (importOriginal) => {
    const real = await importOriginal<Record<string, unknown>>();
    return {
      ...real,
      installUpdatesTracked: vi.fn(),
      updateInstallTracker: {
        isQueued: vi.fn(() => false),
        get: vi.fn(() => undefined),
        cancelQueued: vi.fn(),
      },
    };
  }
);

// Protects the Updates queue from the run that was reported stuck: Core was
// started right after the Supervisor, the Supervisor answered "supervisor
// needs to be updated first", and the queue then showed Core as updating for
// minutes while nothing ran, with no way out.

const SUP = "update.home_assistant_supervisor_update";
const CORE = "update.home_assistant_core_update";
const REFUSAL =
  "Error updating Home Assistant Core: 'HomeAssistantCore.update' blocked from execution, supervisor needs to be updated first";

const entity = (
  id: string,
  title: string,
  attrs: Partial<UpdateEntity["attributes"]> = {},
  state = "on"
): UpdateEntity =>
  ({
    entity_id: id,
    state,
    attributes: {
      title,
      installed_version: "1",
      latest_version: "2",
      skipped_version: null,
      in_progress: false,
      update_percentage: null,
      ...attrs,
    },
  }) as unknown as UpdateEntity;

const sup = (attrs: Partial<UpdateEntity["attributes"]> = {}, state = "on") =>
  entity(SUP, "Home Assistant Supervisor", attrs, state);
const core = (attrs: Partial<UpdateEntity["attributes"]> = {}, state = "on") =>
  entity(CORE, "Home Assistant Core", attrs, state);

const queueWithCoreRunning = (
  supervisorAgain?: number,
  base = Date.now() - 60_000
): QueueState => ({
  version: 1,
  backup: false,
  stopRequested: false,
  ...(supervisorAgain ? { supervisorAgain } : {}),
  steps: [
    {
      entityId: SUP,
      targetVersion: "718",
      fromVersion: "694",
      state: "done",
      role: "supervisor",
      seenInProgress: true,
      startedAt: base - 32_000,
      endedAt: base,
      idleSince: null,
    },
    {
      entityId: CORE,
      targetVersion: "721",
      fromVersion: "596",
      state: "updating",
      role: "core",
      seenInProgress: true,
      startedAt: base,
      idleSince: base + 1000,
    },
  ],
});

describe("the Supervisor-first refusal", () => {
  it("counts as 'not yet', so it is tried again instead of failing", () => {
    expect(isBusyRefusal(REFUSAL)).toBe(true);
    expect(isBusyRefusal("Version 9 does not exist")).toBe(false);
  });

  it("puts a newer Supervisor back in line before Core", () => {
    const next = requeueSupervisorFirst(
      queueWithCoreRunning(),
      CORE,
      sup({ installed_version: "718", latest_version: "721" })
    );
    expect(next?.steps.map((s) => [s.entityId, s.state])).toEqual([
      [SUP, "waiting"],
      [CORE, "waiting"],
    ]);
    expect(next?.steps[0]).toMatchObject({
      targetVersion: "721",
      fromVersion: "718",
      again: true,
      startedAt: null,
    });
    expect(next?.steps[1].startedAt).toBeNull();
    expect(next?.supervisorAgain).toBe(1);
  });

  it("adds the Supervisor when the run did not have it", () => {
    const queue = queueWithCoreRunning();
    queue.steps = [queue.steps[1]];
    const next = requeueSupervisorFirst(
      queue,
      CORE,
      sup({ installed_version: "718", latest_version: "721" })
    );
    expect(next?.steps.map((s) => s.entityId)).toEqual([SUP, CORE]);
    expect(next?.steps[0].role).toBe("supervisor");
  });

  it("leaves the queue alone when no newer Supervisor is on offer", () => {
    expect(
      requeueSupervisorFirst(
        queueWithCoreRunning(),
        CORE,
        sup({ installed_version: "718", latest_version: "718" }, "off")
      )
    ).toBeUndefined();
    expect(
      requeueSupervisorFirst(
        queueWithCoreRunning(),
        CORE,
        sup({
          installed_version: "718",
          latest_version: "721",
          in_progress: true,
        })
      )
    ).toBeUndefined();
  });

  it("stops putting the Supervisor back after a few rounds", () => {
    expect(
      requeueSupervisorFirst(
        queueWithCoreRunning(SUPERVISOR_AGAIN_MAX),
        CORE,
        sup({ installed_version: "718", latest_version: "721" })
      )
    ).toBeUndefined();
  });

  it("keeps the round count and the mark across a reload", () => {
    const next = requeueSupervisorFirst(
      queueWithCoreRunning(),
      CORE,
      sup({ installed_version: "718", latest_version: "721" })
    )!;
    const restored = parseStoredQueue(JSON.stringify(next));
    expect(restored?.supervisorAgain).toBe(1);
    expect(restored?.steps[0].again).toBe(true);
  });
});

describe("a step that cannot end on its own", () => {
  it("ends when its update stays gone past the step limit", () => {
    const step = { targetVersion: "2", seenInProgress: true, startedAt: 0 };
    expect(evaluateStep(undefined, step, 60_000, true).kind).toBe("waiting");
    expect(evaluateStep(undefined, step, STEP_TIMEOUT_MS + 1, true)).toEqual({
      kind: "failed",
      reason: "timeout",
    });
    // Without a connection nothing is concluded.
    expect(evaluateStep(undefined, step, STEP_TIMEOUT_MS + 1, false).kind).toBe(
      "waiting"
    );
  });

  it("says since when nothing has run, but not while a try is planned", () => {
    const step = {
      state: "updating" as const,
      idleSince: 5000,
      seenInProgress: true,
      startedAt: 1000,
    };
    expect(stepQuietSince(step, false, false)).toBe(5000);
    expect(stepQuietSince(step, true, false)).toBeUndefined();
    expect(stepQuietSince(step, false, true)).toBeUndefined();
    expect(
      stepQuietSince(
        { ...step, idleSince: null, seenInProgress: false },
        false,
        false
      )
    ).toBe(1000);
  });
});

const makeHass = (states: UpdateEntity[], connected = true) =>
  ({
    connected,
    config: { version: "596" },
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    localize: (key: string) => key,
  }) as unknown as HomeAssistant;

const makeController = (getHass: () => HomeAssistant) =>
  new UpdateQueueController(
    { addController: () => undefined, requestUpdate: () => undefined } as any,
    getHass
  );

const flush = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe("the queue with a stuck Core step", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.mocked(installUpdatesTracked).mockReset();
    vi.mocked(updateInstallTracker.isQueued).mockReturnValue(false);
    vi.mocked(updateInstallTracker.get).mockReturnValue(undefined);
    vi.mocked(updateInstallTracker.cancelQueued).mockReset();
  });

  it("stops at once when Core is refused while the connection stays up", async () => {
    let hass = makeHass([
      core({ installed_version: "596", latest_version: "721" }),
    ]);
    vi.mocked(installUpdatesTracked).mockImplementation(async () => {
      // Home Assistant marks the update as running while the call is open.
      hass = makeHass([
        core({
          installed_version: "596",
          latest_version: "721",
          in_progress: true,
        }),
      ]);
      controller.tick();
      hass = makeHass([
        core({ installed_version: "596", latest_version: "721" }),
      ]);
      throw { message: "Version 721 does not exist" };
    });
    const controller = makeController(() => hass);
    controller.start(
      [core({ installed_version: "596", latest_version: "721" })],
      false
    );
    await flush();
    expect(controller.queue?.failure?.reason).toBe("error");
    expect(controller.queue?.steps[0].state).toBe("failed");
  });

  it("runs a newer Supervisor again when Core is queued for it", () => {
    window.sessionStorage.setItem(
      "ha-update-queue",
      JSON.stringify(queueWithCoreRunning())
    );
    vi.mocked(updateInstallTracker.get).mockReturnValue({
      queuedUntil: Date.now() + 15_000,
      queuedReason: REFUSAL,
    } as any);
    vi.mocked(updateInstallTracker.isQueued).mockReturnValue(true);
    const hass = makeHass([
      sup({ installed_version: "718", latest_version: "721" }),
      core({ installed_version: "596", latest_version: "721" }),
    ]);
    const controller = makeController(() => hass);
    controller.hostConnected();
    expect(updateInstallTracker.cancelQueued).toHaveBeenCalledWith(CORE);
    expect(controller.queue?.steps[0]).toMatchObject({
      entityId: SUP,
      state: "updating",
      again: true,
    });
    expect(controller.queue?.steps[1].state).toBe("waiting");
    expect(installUpdatesTracked).toHaveBeenCalledWith(
      expect.anything(),
      [SUP],
      false,
      false
    );
    controller.hostDisconnected();
  });

  it("lets the person stop waiting, then try again", () => {
    window.sessionStorage.setItem(
      "ha-update-queue",
      JSON.stringify(queueWithCoreRunning())
    );
    const hass = makeHass([
      sup({ installed_version: "718", latest_version: "718" }, "off"),
      core({ installed_version: "596", latest_version: "721" }),
    ]);
    const controller = makeController(() => hass);
    controller.hostConnected();
    // Nothing runs for Core: the card can say so and offer Stop waiting.
    expect(controller.quietSince()).toBeTypeOf("number");
    controller.stopWaiting();
    expect(controller.queue?.failure).toEqual({
      entityId: CORE,
      reason: "stopped",
    });
    expect(controller.queue?.steps[1].state).toBe("failed");
    expect(controller.quietSince()).toBeUndefined();
    controller.retry();
    expect(controller.queue?.failure).toBeUndefined();
    expect(controller.queue?.steps[1].state).toBe("updating");
    expect(installUpdatesTracked).toHaveBeenCalledWith(
      expect.anything(),
      [CORE],
      false,
      false
    );
    controller.hostDisconnected();
  });
});
