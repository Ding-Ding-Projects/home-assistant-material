import type { LovelaceCardConfig } from "../../../../data/lovelace/config/card";

/**
 * Why the card editor's preview cannot show the card as configured.
 *
 * - `no_entity`: a card that shows one entity has none picked yet.
 * - `entity_missing`: the picked entity is not in Home Assistant now.
 */
export type CardPreviewNotice = "no_entity" | "entity_missing";

/** Cards that show one entity and have nothing to draw without it. */
const SINGLE_ENTITY_CARDS = new Set([
  "alarm-panel",
  "entity",
  "gauge",
  "humidifier",
  "light",
  "media-control",
  "picture-entity",
  "plant-status",
  "sensor",
  "statistic",
  "thermostat",
  "tile",
  "weather-forecast",
]);

/**
 * What the card editor should say about the preview, if anything. An entity
 * that is missing is reported for any card that names one, because the
 * preview then shows a warning in place of the card.
 */
export const cardPreviewNotice = (
  config: LovelaceCardConfig | undefined,
  hasEntity: (entityId: string) => boolean
): CardPreviewNotice | undefined => {
  if (!config?.type) {
    return undefined;
  }
  const entity: unknown = config.entity;
  if (typeof entity === "string" && entity.trim()) {
    return hasEntity(entity.trim()) ? undefined : "entity_missing";
  }
  if (SINGLE_ENTITY_CARDS.has(config.type) && !entity) {
    return "no_entity";
  }
  return undefined;
};
