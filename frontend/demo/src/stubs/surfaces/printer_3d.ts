import type { EntityRegistryEntry } from "../../../../src/data/entity/entity_registry";
import type { EntityInput } from "../../../../src/fake_data/entities/types";
import {
  configEntry,
  device,
  registryEntry,
  withRegistryLinks,
} from "../connectivity/helpers";
import type { ConnectivityFixtures } from "../connectivity/types";
import { manifest } from "../manifest";

// Two made-up 3D printers of the Bambu Lab integration: one printing in the
// workshop and one idle. The printer cards find the entities of a printer by
// their translation keys on one device. The printer door integration watches
// the workshop printer; its "printer moved" repair is in ../repairs.

const ENTRY_ID = "mock-bambu-lab";
export const PRINTER_DOOR_ENTRY_ID = "mock-printer-door";

export const WORKSHOP_PRINTER = "printer-workshop";
const STUDIO_PRINTER = "printer-studio";

const minutesFromNow = (minutes: number) =>
  new Date(Date.now() + minutes * 60000).toISOString();

const SPEEDS = ["silent", "standard", "sport", "ludicrous"];

// [entity id, translation key, state, attributes]
type Row = [string, string, string, Record<string, unknown>?];

const WORKSHOP: Row[] = [
  [
    "sensor.workshop_p1s_print_progress",
    "print_progress",
    "62",
    { unit_of_measurement: "%" },
  ],
  ["sensor.workshop_p1s_current_layer", "current_layer", "148"],
  ["sensor.workshop_p1s_total_layers", "total_layers", "240"],
  [
    "sensor.workshop_p1s_remaining_time",
    "remaining_time",
    "47",
    { unit_of_measurement: "min", device_class: "duration" },
  ],
  [
    "sensor.workshop_p1s_end_time",
    "end_time",
    minutesFromNow(47),
    { device_class: "timestamp" },
  ],
  [
    "sensor.workshop_p1s_print_elapsed_time",
    "print_elapsed_time",
    "76",
    { unit_of_measurement: "min", device_class: "duration" },
  ],
  ["sensor.workshop_p1s_current_stage", "stage", "printing"],
  ["sensor.workshop_p1s_print_status", "print_status", "running"],
  ["sensor.workshop_p1s_task_name", "subtask_name", "Cable clip v3"],
  ["sensor.workshop_p1s_speed_profile", "speed_profile", "standard"],
  [
    "sensor.workshop_p1s_nozzle_temperature",
    "nozzle_temp",
    "219.6",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.workshop_p1s_nozzle_target_temperature",
    "target_nozzle_temp",
    "220",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.workshop_p1s_bed_temperature",
    "bed_temp",
    "59.8",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.workshop_p1s_bed_target_temperature",
    "target_bed_temp",
    "60",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.workshop_p1s_chamber_temperature",
    "chamber_temp",
    "34",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "binary_sensor.workshop_p1s_hms_errors",
    "hms_errors",
    "off",
    { device_class: "problem" },
  ],
  [
    "binary_sensor.workshop_p1s_print_error",
    "print_error",
    "off",
    { device_class: "problem" },
  ],
  [
    "binary_sensor.workshop_p1s_online",
    "online",
    "on",
    { device_class: "connectivity" },
  ],
  ["button.workshop_p1s_pause_printing", "pause", "unknown"],
  ["button.workshop_p1s_resume_printing", "resume", "unknown"],
  ["button.workshop_p1s_stop_printing", "stop", "unknown"],
  [
    "select.workshop_p1s_printing_speed",
    "printing_speed",
    "standard",
    { options: SPEEDS },
  ],
  [
    "number.workshop_p1s_nozzle_target",
    "target_nozzle_temperature",
    "220",
    { min: 0, max: 300, step: 1, unit_of_measurement: "°C" },
  ],
  [
    "number.workshop_p1s_bed_target",
    "target_bed_temperature",
    "60",
    { min: 0, max: 110, step: 1, unit_of_measurement: "°C" },
  ],
  [
    "fan.workshop_p1s_cooling_fan",
    "cooling_fan",
    "on",
    { percentage: 80, percentage_step: 10, supported_features: 1 },
  ],
  [
    "fan.workshop_p1s_aux_fan",
    "aux_fan",
    "off",
    { percentage: 0, percentage_step: 10, supported_features: 1 },
  ],
  [
    "fan.workshop_p1s_chamber_fan",
    "chamber_fan",
    "on",
    { percentage: 40, percentage_step: 10, supported_features: 1 },
  ],
  [
    "light.workshop_p1s_chamber_light",
    "chamber_light",
    "on",
    { supported_color_modes: ["onoff"], color_mode: "onoff" },
  ],
  ["switch.workshop_p1s_prompt_sound", "prompt_sound", "off"],
];

const STUDIO: Row[] = [
  ["sensor.studio_a1_mini_current_stage", "stage", "idle"],
  ["sensor.studio_a1_mini_print_status", "print_status", "finish"],
  ["sensor.studio_a1_mini_task_name", "subtask_name", "Plant label"],
  [
    "sensor.studio_a1_mini_print_progress",
    "print_progress",
    "100",
    { unit_of_measurement: "%" },
  ],
  [
    "sensor.studio_a1_mini_nozzle_temperature",
    "nozzle_temp",
    "31",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.studio_a1_mini_nozzle_target_temperature",
    "target_nozzle_temp",
    "0",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.studio_a1_mini_bed_temperature",
    "bed_temp",
    "27",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "sensor.studio_a1_mini_bed_target_temperature",
    "target_bed_temp",
    "0",
    { unit_of_measurement: "°C", device_class: "temperature" },
  ],
  [
    "binary_sensor.studio_a1_mini_online",
    "online",
    "on",
    { device_class: "connectivity" },
  ],
  [
    "light.studio_a1_mini_camera_light",
    "camera_light",
    "off",
    { supported_color_modes: ["onoff"], color_mode: "onoff" },
  ],
];

const PRINTERS: { id: string; name: string; model: string; rows: Row[] }[] = [
  { id: WORKSHOP_PRINTER, name: "Workshop P1S", model: "P1S", rows: WORKSHOP },
  {
    id: STUDIO_PRINTER,
    name: "Studio A1 mini",
    model: "A1 mini",
    rows: STUDIO,
  },
];

const REGISTRY_ENTRIES: EntityRegistryEntry[] = PRINTERS.flatMap((printer) =>
  printer.rows.map(([entityId, key]) => ({
    ...registryEntry(entityId, printer.id, ENTRY_ID, "bambu_lab"),
    translation_key: key,
  }))
);

// The friendly name is the device name and the name of the key.
const keyName = (key: string) => {
  const text = key.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const states = (): Record<string, EntityInput> =>
  Object.fromEntries(
    PRINTERS.flatMap((printer) =>
      printer.rows.map(([entityId, key, state, attributes]) => [
        entityId,
        {
          entity_id: entityId,
          state,
          attributes: {
            friendly_name: `${printer.name} ${keyName(key)}`,
            ...attributes,
          },
        },
      ])
    )
  );

const STATE_NAMES: Record<string, Record<string, string>> = {
  "sensor.stage": { printing: "Printing", idle: "Idle" },
  "sensor.print_status": { running: "Printing", finish: "Finished" },
  "sensor.speed_profile": {
    silent: "Silent",
    standard: "Standard",
    sport: "Sport",
    ludicrous: "Ludicrous",
  },
  "select.printing_speed": {
    silent: "Silent",
    standard: "Standard",
    sport: "Sport",
    ludicrous: "Ludicrous",
  },
};

export const printer3DFixtures: ConnectivityFixtures = {
  components: ["bambu_lab", "printer_door"],
  manifests: [
    manifest("bambu_lab", "Bambu Lab", {
      is_built_in: false,
      integration_type: "hub",
      iot_class: "local_push",
    }),
    manifest("printer_door", "Printer door", {
      integration_type: "device",
      iot_class: "local_push",
    }),
  ],
  configEntries: [
    { type: "hub", entry: configEntry(ENTRY_ID, "bambu_lab", "Bambu Lab") },
    {
      type: "device",
      entry: configEntry(PRINTER_DOOR_ENTRY_ID, "printer_door", "Workshop P1S"),
    },
  ],
  devices: PRINTERS.map((printer) =>
    device(printer.id, printer.name, "Bambu Lab", printer.model, ENTRY_ID, {
      // Made-up serial numbers
      serial_number: `DEMO${printer.model.replace(/\W/g, "")}0000001`,
    })
  ),
  entityRegistryEntries: REGISTRY_ENTRIES,
  entities: () => withRegistryLinks(REGISTRY_ENTRIES, states()),
  backendTranslations: {
    title: {
      "component.bambu_lab.title": "Bambu Lab",
      "component.printer_door.title": "Printer door",
    },
    entity: Object.fromEntries(
      Object.entries(STATE_NAMES).flatMap(([key, names]) => {
        const [domain, translationKey] = key.split(".");
        return Object.entries(names).map(([state, name]) => [
          `component.bambu_lab.entity.${domain}.${translationKey}.state.${state}`,
          name,
        ]);
      })
    ),
  },
};
