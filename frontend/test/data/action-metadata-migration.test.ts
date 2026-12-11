import { describe, expect, it } from "vitest";
import { VIRTUAL_ACTIONS } from "../../src/data/action";
import { migrateAutomationAction } from "../../src/data/script";
import type { Action } from "../../src/data/script";

// Core rejects an action whose metadata is a list ("expected dictionary"), so
// the editor repairs it when it loads the automation.
describe("action metadata repair", () => {
  it("turns a metadata list into an empty dictionary", () => {
    const action = {
      action: "media_player.volume_set",
      metadata: [],
      target: { entity_id: "media_player.laba" },
      data: { volume_level: 0.71 },
    } as unknown as Action;
    migrateAutomationAction(action);
    expect(action).toEqual({
      action: "media_player.volume_set",
      metadata: {},
      target: { entity_id: "media_player.laba" },
      data: { volume_level: 0.71 },
    });
  });

  it("repairs steps nested in a sequence and keeps good metadata", () => {
    const actions = [
      { action: "script.toggle", metadata: { source: "kept" } },
      { sequence: [{ action: "light.turn_on", metadata: [] }] },
    ] as unknown as Action[];
    migrateAutomationAction(actions);
    expect(actions[0]).toMatchObject({ metadata: { source: "kept" } });
    const nested = (actions[1] as { sequence: Action[] }).sequence[0] as {
      metadata: unknown;
    };
    expect(Array.isArray(nested.metadata)).toBe(false);
    expect(nested.metadata).toEqual({});
  });

  // Core accepts a list or a template for for_each, never a dictionary.
  it("starts Repeat for each with a list core accepts", () => {
    const repeat = (
      VIRTUAL_ACTIONS.repeat_for_each as { repeat: { for_each: unknown } }
    ).repeat;
    expect(repeat.for_each).toEqual([]);
  });
});
