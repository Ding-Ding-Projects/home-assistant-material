import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import { isPressable } from "../../../../src/panels/lovelace/cards/printer-3d/printer-3d-common";

const button = (state: string): HassEntity => ({
  entity_id: "button.printer_pause",
  state,
  attributes: {},
  last_changed: "",
  last_updated: "",
  context: { id: "", parent_id: null, user_id: null },
});

describe("isPressable", () => {
  it("lets a button that was never pressed be pressed", () => {
    expect(isPressable(button("unknown"))).toBe(true);
  });

  it("lets a button pressed before be pressed again", () => {
    expect(isPressable(button("2026-12-12T01:00:00+00:00"))).toBe(true);
  });

  it("does not let an unavailable button be pressed", () => {
    expect(isPressable(button("unavailable"))).toBe(false);
  });

  it("does not let a missing button be pressed", () => {
    expect(isPressable(undefined)).toBe(false);
  });
});
