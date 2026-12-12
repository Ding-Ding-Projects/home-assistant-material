import type { HassEntities } from "home-assistant-js-websocket";
import type { RepairsIssue } from "../../../data/repairs";
import type { UpdateEntity } from "../../../data/update";

/** The title the Supervisor gives the update entity of Home Assistant Core. */
export const CORE_UPDATE_TITLE = "Home Assistant Core";

/** The entity id the Supervisor gives that update entity by default. */
export const CORE_UPDATE_ENTITY_ID = "update.home_assistant_core_update";

/**
 * Is this repair a published alert that asks for an update of Home Assistant
 * Core itself, such as a security fix?
 */
export const isUrgentCoreUpdate = (issue: RepairsIssue): boolean =>
  issue.domain === "homeassistant_alerts" &&
  issue.translation_key === "urgent_update" &&
  (!issue.issue_domain || issue.issue_domain === "homeassistant");

/**
 * The update entity that installs a new Home Assistant Core, if this
 * installation has one. Installations without the Supervisor have none, and
 * then the alert can only explain what to do.
 */
export const findCoreUpdateEntity = (
  states: HassEntities
): UpdateEntity | undefined => {
  const byId = states[CORE_UPDATE_ENTITY_ID];
  if (byId) {
    return byId as UpdateEntity;
  }
  return Object.values(states).find(
    (entity) =>
      entity.entity_id.startsWith("update.") &&
      entity.attributes.title === CORE_UPDATE_TITLE
  ) as UpdateEntity | undefined;
};
