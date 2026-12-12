import { describe, expect, it, vi } from "vitest";
import {
  formatRecoveryDuration,
  isSupervisorConnectionError,
  supervisorErrorText,
  supervisorUnreachable,
} from "../../../src/data/hassio/supervisor-recovery";
import type { HomeAssistant } from "../../../src/types";

// A restart that fails because the Supervisor does not answer gets a sheet
// with what to do. Any other failure keeps the plain error, so the test for
// "the Supervisor is the reason" must not fire on other errors.
describe("isSupervisorConnectionError", () => {
  it("knows the error Home Assistant shows while the Supervisor is down", () => {
    expect(
      isSupervisorConnectionError({
        message: "Error occurred connecting to supervisor",
      })
    ).toBe(true);
    expect(
      isSupervisorConnectionError(
        "Failed to perform the action homeassistant/restart. Error occurred connecting to supervisor"
      )
    ).toBe(true);
    expect(
      isSupervisorConnectionError({
        error: "Cannot connect to host supervisor:80",
      })
    ).toBe(true);
  });

  it("leaves other failures alone", () => {
    expect(isSupervisorConnectionError({ message: "Not allowed" })).toBe(false);
    expect(
      isSupervisorConnectionError({
        message: "supervisor needs to be updated first",
      })
    ).toBe(false);
    expect(isSupervisorConnectionError(undefined)).toBe(false);
  });

  it("reads the message where Home Assistant puts it", () => {
    expect(supervisorErrorText({ body: { message: "inner" } })).toBe("inner");
    expect(supervisorErrorText({ message: "outer" })).toBe("outer");
  });
});

describe("formatRecoveryDuration", () => {
  it("writes minutes and seconds, and hours past an hour", () => {
    expect(formatRecoveryDuration(0)).toBe("0:00");
    expect(formatRecoveryDuration(550_000)).toBe("9:10");
    expect(formatRecoveryDuration(3_725_000)).toBe("1:02:05");
    expect(formatRecoveryDuration(-5)).toBe("0:00");
  });
});

const hassWith = (callWS: (msg: { type: string }) => Promise<unknown>) =>
  ({ callWS: vi.fn(callWS) }) as unknown as HomeAssistant;

describe("supervisorUnreachable", () => {
  const info = {
    answers: false,
    host_bus: true,
    unit: "hassos-supervisor.service",
    force_restart: true,
    reboot: true,
  };

  it("asks Home Assistant and returns what can be reached", async () => {
    const hass = hassWith(async () => info);
    await expect(supervisorUnreachable(hass, new Error("x"))).resolves.toEqual(
      info
    );
    expect(hass.callWS).toHaveBeenCalledWith({
      type: "hassio/supervisor_recovery/info",
    });
  });

  it("is not the reason when the Supervisor answers", async () => {
    const hass = hassWith(async () => ({ ...info, answers: true }));
    await expect(
      supervisorUnreachable(hass, {
        message: "Error occurred connecting to supervisor",
      })
    ).resolves.toBeUndefined();
  });

  it("goes by the error text when Home Assistant cannot say, with no force steps", async () => {
    const hass = hassWith(async () => {
      throw new Error("Unknown command.");
    });
    await expect(
      supervisorUnreachable(hass, {
        message: "Error occurred connecting to supervisor",
      })
    ).resolves.toEqual({
      answers: false,
      host_bus: false,
      unit: null,
      force_restart: false,
      reboot: false,
    });
    await expect(
      supervisorUnreachable(hass, { message: "Not allowed" })
    ).resolves.toBeUndefined();
  });
});
