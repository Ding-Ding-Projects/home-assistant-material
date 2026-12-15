import type { DemoArea } from "../../stubs/area_registry";

// The rooms the sections dashboard groups its cards under. Entities are not
// assigned to them, so the names shown on the dashboard stay the same, but
// Settings and the Areas page show a real home instead of an empty one.
export const demoAreasSections: DemoArea[] = [
  {
    area_id: "living_room",
    name: "Living room",
    icon: "mdi:sofa",
    temperature_entity_id: "sensor.living_room_temperature",
    humidity_entity_id: "sensor.living_room_humidity",
  },
  { area_id: "kitchen", name: "Kitchen", icon: "mdi:fridge" },
  { area_id: "study", name: "Study", icon: "mdi:desk-lamp" },
  { area_id: "outdoor", name: "Outdoor", icon: "mdi:tree" },
];
