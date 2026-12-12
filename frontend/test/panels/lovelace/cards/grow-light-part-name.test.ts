import { describe, expect, it } from "vitest";
import type { HassEntity } from "home-assistant-js-websocket";
import { growLightPartName } from "../../../../src/panels/lovelace/cards/grow-light/grow-light-common";
import type { HomeAssistant } from "../../../../src/types";

const state = (entityId: string, name: string): HassEntity =>
  ({
    entity_id: entityId,
    state: "1",
    attributes: { friendly_name: name },
  }) as unknown as HassEntity;

const hass = (entityName?: string) =>
  ({
    entities: {
      "sensor.basil_light_today": {
        entity_id: "sensor.basil_light_today",
        device_id: "basil",
        name: entityName,
      },
    },
    devices: { basil: { id: "basil", name: "Basil grow light" } },
  }) as unknown as HomeAssistant;

describe("growLightPartName", () => {
  it("leaves out the device name in front", () => {
    expect(
      growLightPartName(
        hass(),
        state("sensor.basil_light_today", "Basil grow light Light today")
      )
    ).toBe("Light today");
  });

  it("uses the entity's own name when it has one", () => {
    expect(
      growLightPartName(
        hass("Daylight"),
        state("sensor.basil_light_today", "Basil grow light Light today")
      )
    ).toBe("Daylight");
  });

  it("keeps a name that does not start with the device name", () => {
    expect(
      growLightPartName(hass(), state("sensor.other", "Greenhouse light"))
    ).toBe("Greenhouse light");
  });

  it("is empty with no entity", () => {
    expect(growLightPartName(hass(), undefined)).toBe("");
  });
});
