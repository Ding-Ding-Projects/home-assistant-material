import { afterEach, describe, expect, it } from "vitest";
import { isLockSurface } from "../../../src/common/locks/element-lock-session";

describe("isLockSurface", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("finds a lock screen through a shadow root", () => {
    const cover = document.createElement("ha-lock-start");
    const root = cover.attachShadow({ mode: "open" });
    const button = document.createElement("button");
    root.appendChild(document.createElement("div")).appendChild(button);
    document.body.appendChild(cover);
    expect(isLockSurface(button)).toBe(true);
  });

  it("finds the prompt and the wizard themselves", () => {
    for (const tag of ["ha-lock-prompt", "ha-lock-wizard", "ha-lock-list"]) {
      const el = document.createElement(tag);
      document.body.appendChild(el);
      expect(isLockSurface(el)).toBe(true);
    }
  });

  it("leaves ordinary elements lockable", () => {
    const host = document.createElement("ha-config-automation");
    const root = host.attachShadow({ mode: "open" });
    const button = document.createElement("button");
    root.appendChild(button);
    document.body.appendChild(host);
    expect(isLockSurface(button)).toBe(false);
    expect(isLockSurface(document.body)).toBe(false);
  });
});

describe("startup locks on a lock screen", () => {
  it("are never asked for by the start cover", async () => {
    const { startupLockKeys, targetsLockSurface } =
      await import("../../../src/common/locks/startup-lock");
    const good =
      "element:/config/automation/dashboard#>home-assistant/ha-data-table/div";
    const bad =
      "element:/config/automation/dashboard#>ha-lock-start/div>div>div>button";
    expect(targetsLockSurface(bad)).toBe(true);
    expect(targetsLockSurface(good)).toBe(false);
    const record = (key: string, created: number) => ({
      key,
      policy: "pin",
      factors: [],
      duration: { kind: "surface" },
      onStart: true,
      created,
      failures: 0,
      blockedUntil: 0,
    });
    const store = {
      locked: [good, bad],
      failures: 0,
      blockedUntil: 0,
      records: { [good]: record(good, 1), [bad]: record(bad, 2) },
    };
    expect(startupLockKeys(store as any, new Set())).toEqual([good]);
  });
});
