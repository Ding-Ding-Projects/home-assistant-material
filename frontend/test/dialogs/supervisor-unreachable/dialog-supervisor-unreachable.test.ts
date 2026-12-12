import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupervisorRecoveryInfo } from "../../../src/data/hassio/supervisor-recovery";
import type { HomeAssistant } from "../../../src/types";

const confirm = vi.fn(async (_el: unknown, _params: unknown) => true);
vi.mock("../../../src/dialogs/generic/show-dialog-box", () => ({
  showConfirmationDialog: (el: unknown, params: unknown) => confirm(el, params),
}));

// The frame and the controls are left as plain elements: the test reads what
// the sheet says, not how they draw.
vi.mock("../../../src/components/ha-adaptive-dialog", () => ({}));
vi.mock("../../../src/components/ha-alert", () => ({}));
vi.mock("../../../src/components/ha-button", () => ({}));
vi.mock("../../../src/components/ha-dialog-footer", () => ({}));
vi.mock("../../../src/components/ha-expansion-panel", () => ({}));
vi.mock("../../../src/components/ha-spinner", () => ({}));
vi.mock("../../../src/components/ha-svg-icon", () => ({}));
vi.mock("../../../src/components/progress/ha-progress-bar", () => ({}));

await import("../../../src/dialogs/supervisor-unreachable/dialog-supervisor-unreachable");

// The sheet that replaces "Error occurred connecting to supervisor". It must
// keep asking until the Supervisor answers, offer Force restart and a reboot
// only when Home Assistant can reach the machine without the Supervisor, ask
// with the two-key confirmation first, and offer a reboot once a force
// restart has had 3 minutes.

const DOWN: SupervisorRecoveryInfo = {
  answers: false,
  host_bus: true,
  unit: "hassos-supervisor.service",
  force_restart: true,
  reboot: true,
};

const makeHass = (answer: (type: string) => unknown) =>
  ({
    localize: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
    callWS: vi.fn(async (msg: { type: string }) => answer(msg.type)),
    connection: { connected: true },
    config: { components: ["hassio"] },
  }) as unknown as HomeAssistant;

type Dialog = HTMLElement & {
  hass: HomeAssistant;
  showDialog: (params: unknown) => void;
  updateComplete: Promise<boolean>;
  shadowRoot: ShadowRoot;
};

const open = async (hass: HomeAssistant, info = DOWN) => {
  const el = document.createElement("dialog-supervisor-unreachable") as Dialog;
  el.hass = hass;
  document.body.appendChild(el);
  el.showDialog({
    info,
    actionLabel: "Restart Home Assistant",
    error: "Error occurred connecting to supervisor",
    failedAt: Date.now(),
    again: vi.fn(),
  });
  await el.updateComplete;
  return el;
};

const text = (el: Dialog) =>
  `${el.shadowRoot.querySelector("ha-adaptive-dialog")?.getAttribute("header-title") ?? ""} ${el.shadowRoot.textContent ?? ""}`;
// Presses the button whose words are exactly this key.
const press = async (el: Dialog, key: string) => {
  const button = [...el.shadowRoot.querySelectorAll("ha-button")].find(
    (b) => b.textContent?.trim() === key
  );
  expect(button, key).toBeDefined();
  button!.dispatchEvent(new MouseEvent("click"));
  await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
};

const flush = async (el: Dialog) => {
  await Promise.resolve();
  await Promise.resolve();
  await el.updateComplete;
};

describe("dialog-supervisor-unreachable", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    confirm.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("says the Supervisor is not answering, with every step", async () => {
    const el = await open(makeHass(() => DOWN));
    const shown = text(el);
    expect(shown).toContain("supervisor_unreachable.step_wait");
    expect(shown).toContain("supervisor_unreachable.step_force");
    expect(shown).toContain("supervisor_unreachable.step_reboot");
    expect(shown).toContain("systemctl restart hassos-supervisor");
    expect(shown).toContain("Error occurred connecting to supervisor");
  });

  it("leaves out Force restart when the machine cannot be reached", async () => {
    const el = await open(
      makeHass(() => DOWN),
      {
        ...DOWN,
        host_bus: false,
        unit: null,
        force_restart: false,
        reboot: false,
      }
    );
    const shown = text(el);
    expect(shown).toContain("supervisor_unreachable.step_no_host");
    expect(shown).not.toContain("supervisor_unreachable.step_force");
    expect(shown).toContain("systemctl restart hassos-supervisor");
  });

  it("asks every 15 seconds and turns to Restart again when it answers", async () => {
    let answers = false;
    const hass = makeHass(() => ({ ...DOWN, answers }));
    const el = await open(hass);
    await vi.advanceTimersByTimeAsync(15_000);
    await flush(el);
    expect(hass.callWS).toHaveBeenCalledWith({
      type: "hassio/supervisor_recovery/info",
    });
    expect(text(el)).not.toContain("supervisor_unreachable.title_back");
    answers = true;
    await vi.advanceTimersByTimeAsync(15_000);
    await flush(el);
    expect(text(el)).toContain("supervisor_unreachable.answered_at");
    expect(text(el)).toContain("Restart Home Assistant");
    const calls = (hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect((hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      calls
    );
  });

  it("force restarts after the two-key confirmation, then offers a reboot after 3 minutes", async () => {
    const hass = makeHass((type) =>
      type.endsWith("restart_supervisor")
        ? { unit: "hassos-supervisor.service" }
        : DOWN
    );
    const el = await open(hass);
    await press(el, "ui.dialogs.supervisor_unreachable.force");
    await flush(el);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(
      (confirm.mock.calls[0][1] as { destructive?: boolean }).destructive
    ).toBe(true);
    expect(hass.callWS).toHaveBeenCalledWith({
      type: "hassio/supervisor_recovery/restart_supervisor",
    });
    expect(text(el)).toContain("supervisor_unreachable.title_restarting");
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
    await flush(el);
    expect(text(el)).toContain("supervisor_unreachable.title_still");
  });

  it("does nothing when the confirmation is turned down", async () => {
    confirm.mockResolvedValueOnce(false);
    const hass = makeHass(() => DOWN);
    const el = await open(hass);
    await press(el, "ui.dialogs.supervisor_unreachable.reboot");
    expect(hass.callWS).not.toHaveBeenCalledWith({
      type: "hassio/supervisor_recovery/reboot_host",
    });
  });

  it("shows why a force restart failed", async () => {
    const hass = makeHass((type) => {
      if (type.endsWith("restart_supervisor")) {
        throw { code: "refused", message: "Access denied" };
      }
      return DOWN;
    });
    const el = await open(hass);
    await press(el, "ui.dialogs.supervisor_unreachable.force");
    await flush(el);
    expect(text(el)).toContain("force_failed");
    expect(text(el)).toContain("Access denied");
  });
});
