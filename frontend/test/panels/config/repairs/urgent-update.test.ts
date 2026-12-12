import type { HassEntities } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import type { RepairsIssue } from "../../../../src/data/repairs";
import {
  findCoreUpdateEntity,
  isUrgentCoreUpdate,
} from "../../../../src/panels/config/repairs/urgent-update";

const issue = (extra: Partial<RepairsIssue>): RepairsIssue =>
  ({
    domain: "homeassistant_alerts",
    issue_id: "orjson.markdown_homeassistant",
    issue_domain: "homeassistant",
    translation_key: "urgent_update",
    severity: "critical",
    ignored: false,
    is_fixable: false,
    ...extra,
  }) as RepairsIssue;

const update = (entity_id: string, title?: string) => ({
  entity_id,
  state: "on",
  attributes: title ? { title } : {},
  context: { id: "", parent_id: null, user_id: null },
  last_changed: "",
  last_updated: "",
});

// "Update now" must only appear on alerts about Core itself, and must install
// the Core update entity, never another one.
describe("urgent Core update", () => {
  it("recognises an urgent alert about Home Assistant Core", () => {
    expect(isUrgentCoreUpdate(issue({}))).toBe(true);
    expect(isUrgentCoreUpdate(issue({ issue_domain: null }))).toBe(true);
  });

  it("ignores ordinary alerts, alerts about integrations and other repairs", () => {
    expect(isUrgentCoreUpdate(issue({ translation_key: "alert" }))).toBe(false);
    expect(isUrgentCoreUpdate(issue({ issue_domain: "zwave_js" }))).toBe(false);
    expect(
      isUrgentCoreUpdate(issue({ domain: "homeassistant", issue_domain: null }))
    ).toBe(false);
    expect(isUrgentCoreUpdate(issue({ translation_key: "urgent" }))).toBe(
      false
    );
  });

  it("finds the Core update entity by id, then by title", () => {
    const byId = {
      "update.home_assistant_core_update": update(
        "update.home_assistant_core_update"
      ),
    } as unknown as HassEntities;
    expect(findCoreUpdateEntity(byId)?.entity_id).toBe(
      "update.home_assistant_core_update"
    );
    const byTitle = {
      "update.zigbee": update("update.zigbee", "Zigbee firmware"),
      "update.core": update("update.core", "Home Assistant Core"),
    } as unknown as HassEntities;
    expect(findCoreUpdateEntity(byTitle)?.entity_id).toBe("update.core");
  });

  it("finds nothing on an installation without the Supervisor", () => {
    const states = {
      "update.zigbee": update("update.zigbee", "Zigbee firmware"),
      "sensor.core": {
        ...update("sensor.core", "Home Assistant Core"),
      },
    } as unknown as HassEntities;
    expect(findCoreUpdateEntity(states)).toBeUndefined();
  });
});
