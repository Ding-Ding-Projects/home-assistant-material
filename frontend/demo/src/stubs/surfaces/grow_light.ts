import type { EntityRegistryEntry } from "../../../../src/data/entity/entity_registry";
import type { EntityInput } from "../../../../src/fake_data/entities/types";
import type { GrowLightChange } from "../../../../src/panels/lovelace/cards/grow-light/grow-light-common";
import {
  configEntry,
  device,
  minutesAgo,
  registryEntry,
  withRegistryLinks,
} from "../connectivity/helpers";
import type { ConnectivityFixtures } from "../connectivity/types";
import { manifest } from "../manifest";

// Two made-up grow lights of the grow_light integration: basil under the
// light and chillies paused because the tent door is open. The cards find the
// entities of a light by their translation keys on one device.

const ENTRY_ID = "mock-grow-light";

const minutesFromNow = (minutes: number) =>
  new Date(Date.now() + minutes * 60000).toISOString();

const STAGES = [
  { stage: "germination", days: 7, light_hours: 16, water_every_days: 1 },
  { stage: "seedling", days: 14, light_hours: 16, water_every_days: 2 },
  { stage: "vegetative", days: 28, light_hours: 14, water_every_days: 3 },
  { stage: "harvest", days: 30, light_hours: 12, water_every_days: 3 },
];

interface DemoGrowLight {
  slug: string;
  name: string;
  plant: string;
  status: "on" | "paused" | "off_hours";
  stage: string;
  dayInStage: number;
  daysSincePlanting: number;
  minutesToday: number;
  soilMoisture: number;
  openDoors: string[];
  changes: GrowLightChange[];
}

const LIGHTS: DemoGrowLight[] = [
  {
    slug: "basil",
    name: "Basil grow light",
    plant: "Basil",
    status: "on",
    stage: "vegetative",
    dayInStage: 9,
    daysSincePlanting: 30,
    minutesToday: 490,
    soilMoisture: 41,
    openDoors: [],
    changes: [
      {
        at: minutesAgo(35),
        cause: "door_closed",
        status: "on",
        plug: "on",
        door: "Tent door",
      },
      {
        at: minutesAgo(48),
        cause: "door_opened",
        status: "paused",
        plug: "off",
        door: "Tent door",
      },
      {
        at: minutesAgo(520),
        cause: "on_hours_started",
        status: "on",
        plug: "on",
      },
    ],
  },
  {
    slug: "chilli",
    name: "Chilli grow light",
    plant: "Chilli",
    status: "paused",
    stage: "seedling",
    dayInStage: 4,
    daysSincePlanting: 11,
    minutesToday: 365,
    soilMoisture: 28,
    openDoors: ["binary_sensor.chilli_tent_door"],
    changes: [
      {
        at: minutesAgo(6),
        cause: "door_opened",
        status: "paused",
        plug: "off",
        door: "Chilli tent door",
      },
      {
        at: minutesAgo(380),
        cause: "on_hours_started",
        status: "on",
        plug: "on",
      },
    ],
  },
];

const deviceId = (light: DemoGrowLight) => `grow-light-${light.slug}`;

// Entity id suffix and translation key of every entity of one light.
const KEYS: [string, string, string][] = [
  ["sensor", "status", "status"],
  ["sensor", "light_today", "light_today"],
  ["sensor", "next_change", "next_change"],
  ["sensor", "stage", "stage"],
  ["sensor", "next_watering", "next_watering"],
  ["sensor", "last_watered", "last_watered"],
  ["sensor", "light_energy", "energy"],
  ["sensor", "light_cost", "cost"],
  ["sensor", "next_sowing", "next_sowing"],
  ["button", "watered", "watered"],
  ["button", "sown_again", "sown"],
  ["switch", "schedule", "schedule"],
];

const entityId = (light: DemoGrowLight, domain: string, suffix: string) =>
  `${domain}.${light.slug}_grow_light_${suffix}`;

const REGISTRY_ENTRIES: EntityRegistryEntry[] = LIGHTS.flatMap((light) =>
  KEYS.map(([domain, suffix, key]) => ({
    ...registryEntry(
      entityId(light, domain, suffix),
      deviceId(light),
      ENTRY_ID,
      "grow_light"
    ),
    translation_key: key,
  }))
);

const lightStates = (light: DemoGrowLight): Record<string, EntityInput> => {
  const id = (domain: string, suffix: string) =>
    entityId(light, domain, suffix);
  const state = (
    domain: string,
    suffix: string,
    value: string,
    friendly: string,
    attributes: Record<string, unknown> = {}
  ): [string, EntityInput] => [
    id(domain, suffix),
    {
      entity_id: id(domain, suffix),
      state: value,
      attributes: { friendly_name: `${light.name} ${friendly}`, ...attributes },
    },
  ];
  const stage = STAGES.find((item) => item.stage === light.stage)!;
  return Object.fromEntries([
    state("sensor", "status", light.status, "Status", {
      device_class: "enum",
      options: ["on", "paused", "off_hours", "schedule_off"],
      open_doors: light.openDoors,
      recent_changes: light.changes,
    }),
    state("sensor", "light_today", String(light.minutesToday), "Light today", {
      unit_of_measurement: "min",
      on_hours: stage.light_hours,
      window_start: minutesAgo(light.minutesToday + 40),
    }),
    state("sensor", "next_change", minutesFromNow(170), "Next change", {
      device_class: "timestamp",
    }),
    state("sensor", "stage", light.stage, "Growth stage", {
      device_class: "enum",
      options: STAGES.map((item) => item.stage),
      plant: light.plant,
      stages: STAGES,
      light_hours: stage.light_hours,
      day_in_stage: light.dayInStage,
      stage_days: stage.days,
      days_since_planting: light.daysSincePlanting,
      total_days: STAGES.reduce((sum, item) => sum + item.days, 0),
      water_every_days: stage.water_every_days,
      water_note: "Water at the base and let the top of the soil dry out.",
    }),
    state("sensor", "next_watering", minutesFromNow(1320), "Next watering", {
      device_class: "timestamp",
      soil_moisture: light.soilMoisture,
      dry_below: 30,
      water_every_days: stage.water_every_days,
      watering: false,
    }),
    state("sensor", "last_watered", minutesAgo(2880), "Last watered", {
      device_class: "timestamp",
    }),
    state("sensor", "light_energy", "1.84", "Light energy", {
      device_class: "energy",
      state_class: "total_increasing",
      unit_of_measurement: "kWh",
    }),
    state("sensor", "light_cost", "0.52", "Light cost", {
      device_class: "monetary",
      unit_of_measurement: "EUR",
    }),
    state("sensor", "next_sowing", minutesFromNow(30 * 1440), "Next sowing", {
      device_class: "timestamp",
    }),
    state("button", "watered", "unknown", "Watered"),
    state("button", "sown_again", "unknown", "Sown again"),
    state("switch", "schedule", "on", "Schedule"),
  ]);
};

export const growLightFixtures: ConnectivityFixtures = {
  components: ["grow_light"],
  manifests: [
    manifest("grow_light", "Grow light", {
      integration_type: "service",
      iot_class: "calculated",
    }),
  ],
  configEntries: [
    { type: "service", entry: configEntry(ENTRY_ID, "grow_light", "Garden") },
  ],
  devices: LIGHTS.map((light) =>
    device(
      deviceId(light),
      light.name,
      "Grow light",
      "Light schedule",
      ENTRY_ID,
      {
        entry_type: "service",
      }
    )
  ),
  entityRegistryEntries: REGISTRY_ENTRIES,
  entities: () =>
    withRegistryLinks(REGISTRY_ENTRIES, {
      ...lightStates(LIGHTS[0]),
      ...lightStates(LIGHTS[1]),
      // The door the chilli light waits for, from another integration
      "binary_sensor.chilli_tent_door": {
        entity_id: "binary_sensor.chilli_tent_door",
        state: "on",
        attributes: {
          friendly_name: "Chilli tent door",
          device_class: "door",
        },
      },
    }),
  backendTranslations: {
    title: { "component.grow_light.title": "Grow light" },
    entity: {
      "component.grow_light.entity.sensor.status.name": "Status",
      "component.grow_light.entity.sensor.status.state.on": "On",
      "component.grow_light.entity.sensor.status.state.paused":
        "Paused, door open",
      "component.grow_light.entity.sensor.status.state.off_hours":
        "Outside on hours",
      "component.grow_light.entity.sensor.status.state.schedule_off":
        "Schedule off",
      "component.grow_light.entity.sensor.stage.state.germination":
        "Germination",
      "component.grow_light.entity.sensor.stage.state.seedling": "Seedling",
      "component.grow_light.entity.sensor.stage.state.vegetative": "Vegetative",
      "component.grow_light.entity.sensor.stage.state.harvest": "Harvest",
    },
  },
};
