import {
  compact,
  duration,
  L,
  notice,
  selector,
  slider,
  stepper,
  temporal,
  textBox,
  tiles,
  toggle,
} from "../../quick-helpers";
import type {
  DomainEditor,
  QuickContext,
  QuickControl,
} from "../../quick-types";
import { NOTIFY_CHIPS } from "../media";

/**
 * Tailored action editors for the services Core 2026.12 added (share G).
 * New integrations live here whole; an integration that already has an
 * editor in another share gains only its new services, merged by the
 * registry. Label keys follow `<domain>__<field>`.
 */

type Make = (ctx: QuickContext) => QuickControl | undefined;

const F = (domain: string, field: string) => L(`${domain}__${field}`);

const build =
  (...makers: Make[]) =>
  (ctx: QuickContext): QuickControl[] =>
    compact(makers.map((make) => make(ctx)));

const noFields = (): QuickControl[] => [];

/** A one-line explanation shown beside a service. */
const info =
  (domain: string, name: string): Make =>
  () =>
    notice(name, F(domain, `note_${name}`));

const text =
  (
    domain: string,
    key: string,
    extra: Partial<Extract<QuickControl, { kind: "text" }>> = {}
  ): Make =>
  (ctx) =>
    textBox(ctx, key, F(domain, key), extra);

const message =
  (domain: string, key: string): Make =>
  (ctx) =>
    textBox(ctx, key, F(domain, key), {
      multiline: true,
      showCount: true,
      chips: NOTIFY_CHIPS,
    });

const range =
  (
    domain: string,
    key: string,
    min: number,
    max: number,
    step: number,
    unit?: string
  ): Make =>
  (ctx) =>
    slider(ctx, key, F(domain, key), min, max, step, unit ? { unit } : {});

const count =
  (
    domain: string,
    key: string,
    min: number,
    max: number,
    step = 1,
    unit?: string
  ): Make =>
  (ctx) =>
    stepper(ctx, key, F(domain, key), min, max, step, unit);

/** Tiles whose option labels are translated under `<domain>__<key>__`. */
const pick =
  (domain: string, key: string, values: string[]): Make =>
  (ctx) =>
    tiles(ctx, key, F(domain, key), values, F(domain, `${key}__`));

const flag =
  (domain: string, key: string): Make =>
  (ctx) =>
    toggle(ctx, key, F(domain, key));

const clock =
  (domain: string, key: string): Make =>
  (ctx) =>
    duration(ctx, key, F(domain, key), "hms");

const moment =
  (domain: string, key: string, kind: "time" | "date" | "datetime"): Make =>
  (ctx) =>
    temporal(ctx, key, F(domain, key), kind);

const device =
  (domain: string, key: string, integration: string): Make =>
  (ctx) =>
    selector(ctx, key, F(domain, key), { device: { integration } }, "other");

const entry =
  (
    domain: string,
    key: string,
    integration: string,
    labelKey = F(domain, key)
  ): Make =>
  (ctx) =>
    selector(ctx, key, labelKey, { config_entry: { integration } }, "other");

const objectBox =
  (domain: string, key: string, config: Record<string, unknown> = {}): Make =>
  (ctx) =>
    selector(ctx, key, F(domain, key), { object: config }, "object");

const listOfText =
  (domain: string, key: string): Make =>
  (ctx) =>
    selector(ctx, key, F(domain, key), { text: { multiple: true } }, "list");

/** A dropdown that also takes a typed value, such as an icon theme name. */
const pickOrType =
  (domain: string, key: string, values: string[]): Make =>
  (ctx) =>
    selector(
      ctx,
      key,
      F(domain, key),
      {
        select: {
          mode: "dropdown",
          custom_value: true,
          options: values.map((value) => ({
            value,
            label: value.replace(/[_-]/g, " "),
          })),
        },
      },
      "list"
    );

const pickMany =
  (domain: string, key: string, values: string[]): Make =>
  (ctx) =>
    selector(
      ctx,
      key,
      F(domain, key),
      {
        select: {
          multiple: true,
          mode: "list",
          options: values.map((value) => ({
            value,
            label: value.replace(/_/g, " "),
          })),
        },
      },
      "list"
    );

/* ---------------------------------------------------------------- shared */

const FORECAST_TYPES = ["daily", "hourly"];

const ABRP_CHARGING_STATES = [
  "charging_ac",
  "charging_dc",
  "charging_unknown",
  "not_charging",
  "plugged_in",
];

const timerId = text("timer_list", "timer_id");

const sofarEntry = entry("sofar", "config_entry_id", "sofar");

/* ---------------------------------------------------------------- editors */

export const INTEGRATION_EDITORS_G: Record<string, DomainEditor> = {
  abrp: {
    controls: {
      send_telemetry: build(
        device("abrp", "vehicle", "abrp"),
        moment("abrp", "time", "datetime"),
        (ctx) =>
          selector(
            ctx,
            "location",
            F("abrp", "location"),
            { location: { radius: false } },
            "location"
          ),
        range("abrp", "soc", 0, 100, 0.1, "%"),
        count("abrp", "power", -1000, 1000, 0.1, "kW"),
        count("abrp", "odometer", 0, 10000000, 0.1, "km"),
        count("abrp", "estimated_range", 0, 10000000, 0.1, "km"),
        count("abrp", "battery_temperature", -100, 100, 0.1, "°C"),
        pick("abrp", "charging_state", ABRP_CHARGING_STATES)
      ),
    },
  },
  ebusd: {
    controls: {
      ebusd_write: build(text("ebusd", "name"), text("ebusd", "value")),
    },
  },
  foreca: {
    siblings: [
      "get_minute_forecast",
      "get_15_minute_forecast",
      "get_3_hour_forecast",
      "get_forecasts_extra",
      "get_air_quality_forecast",
    ],
    controls: {
      get_minute_forecast: build(info("foreca", "api_limit")),
      get_15_minute_forecast: build(info("foreca", "api_limit")),
      get_3_hour_forecast: build(info("foreca", "api_limit")),
      get_air_quality_forecast: build(
        pick("foreca", "type", FORECAST_TYPES),
        info("foreca", "api_limit")
      ),
      get_forecasts_extra: build(
        pick("foreca", "type", FORECAST_TYPES),
        info("foreca", "no_request")
      ),
    },
  },
  geosphere_austria_warnings: {
    controls: {
      get_warnings: build(
        entry(
          "geosphere_austria_warnings",
          "config_entry_id",
          "geosphere_austria_warnings"
        )
      ),
    },
  },
  google_weather: {
    controls: {
      get_minute_forecast: build(info("google_weather", "api_quota")),
    },
  },
  honeywell: {
    controls: {
      set_hold_until: build(
        moment("honeywell", "until", "time"),
        count("honeywell", "temperature", 0, 250, 0.1, "°")
      ),
    },
  },
  irm_kmi: {
    controls: {
      get_forecasts_radar: build(flag("irm_kmi", "include_past_forecasts")),
    },
  },
  myuplink: {
    siblings: ["get_datapoints", "set_datapoint"],
    cautions: { set_datapoint: F("myuplink", "caution_set_datapoint") },
    controls: {
      get_datapoints: build(
        device("myuplink", "device_id", "myuplink"),
        objectBox("myuplink", "datapoints", {
          multiple: true,
          label_field: "datapoint_id",
          fields: {
            datapoint_id: {
              required: true,
              selector: { number: { min: 1, max: 99999, mode: "box" } },
            },
          },
        })
      ),
      set_datapoint: build(
        device("myuplink", "device_id", "myuplink"),
        count("myuplink", "datapoint_id", 0, 99999),
        text("myuplink", "value")
      ),
    },
  },
  shelly: {
    cautions: { command: F("shelly", "caution_command") },
    controls: {
      command: build(
        device("shelly", "device_id", "shelly"),
        text("shelly", "command"),
        objectBox("shelly", "params")
      ),
    },
  },
  skoda: {
    controls: {
      get_image_url: build(entry("skoda", "config_entry_id", "skoda")),
    },
  },
  sofar: {
    siblings: ["set_battery_cutoffs"],
    cautions: { set_battery_cutoffs: F("sofar", "caution_inverter") },
    controls: {
      set_battery_cutoffs: build(
        sofarEntry,
        range("sofar", "on_grid_discharge_cutoff_soc", 10, 100, 1, "%"),
        range("sofar", "off_grid_discharge_cutoff_soc", 10, 30, 1, "%"),
        range("sofar", "off_grid_recovery_soc", 15, 100, 1, "%"),
        range("sofar", "charge_cutoff_soc", 60, 100, 1, "%")
      ),
    },
  },
  swiss_public_transport: {
    siblings: ["fetch_connections", "fetch_departures"],
    controls: {
      fetch_departures: build(
        entry(
          "swiss_public_transport",
          "config_entry_id",
          "swiss_public_transport",
          F("swiss_public_transport", "stationboard")
        ),
        (ctx) =>
          slider(
            ctx,
            "limit",
            F("swiss_public_transport", "departures_limit"),
            1,
            15,
            1
          )
      ),
    },
  },
  switchbot: {
    siblings: ["add_password", "get_keypad_info"],
    controls: {
      get_keypad_info: build(device("switchbot", "device_id", "switchbot")),
    },
  },
  system_bridge: {
    siblings: ["send_message", "dismiss_message"],
    controls: {
      send_message: build(
        text("system_bridge", "title"),
        message("system_bridge", "message"),
        pickOrType("system_bridge", "icon", [
          "dialog-information",
          "dialog-warning",
          "dialog-error",
          "dialog-question",
        ]),
        pick("system_bridge", "urgency", ["low", "normal", "critical"]),
        clock("system_bridge", "duration"),
        objectBox("system_bridge", "buttons", {
          multiple: true,
          label_field: "label",
          description_field: "id",
          fields: {
            id: { required: true, selector: { text: {} } },
            label: { required: true, selector: { text: {} } },
          },
        }),
        text("system_bridge", "sound"),
        text("system_bridge", "url", { inputType: "url" }),
        text("system_bridge", "path")
      ),
      dismiss_message: build((ctx) =>
        selector(
          ctx,
          "id",
          F("system_bridge", "message_id"),
          { number: { min: 1, mode: "box" } },
          "other"
        )
      ),
    },
  },
  tankerkoenig: {
    controls: { get_opening_times: noFields },
  },
  timer_list: {
    siblings: [
      "create_timer",
      "pause_timer",
      "unpause_timer",
      "add_time",
      "subtract_time",
      "finish_timer",
      "cancel_timer",
      "remove_timer",
    ],
    cautions: { remove_timer: F("timer_list", "caution_remove_timer") },
    controls: {
      create_timer: build(
        text("timer_list", "name"),
        clock("timer_list", "duration")
      ),
      pause_timer: build(timerId),
      unpause_timer: build(timerId),
      cancel_timer: build(timerId),
      finish_timer: build(timerId),
      add_time: build(timerId, clock("timer_list", "duration")),
      subtract_time: build(timerId, clock("timer_list", "duration")),
      remove_timer: build(timerId),
      get_timers: build(
        pickMany("timer_list", "status", [
          "active",
          "paused",
          "finished",
          "cancelled",
        ])
      ),
    },
  },
  tomorrowio: {
    controls: {
      get_minute_forecast: build(info("tomorrowio", "no_request")),
    },
  },
  webdav: {
    controls: {
      upload: build(
        entry("webdav", "config_entry_id", "webdav"),
        listOfText("webdav", "filename"),
        text("webdav", "destination_folder")
      ),
    },
  },
  zonneplan: {
    controls: {
      get_electricity_prices: build(
        entry("zonneplan", "config_entry", "zonneplan"),
        pick("zonneplan", "interval", ["hour", "quarter"])
      ),
    },
  },
};
