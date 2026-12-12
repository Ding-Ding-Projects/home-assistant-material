import type { LocalizeFunc } from "../../../src/common/translations/localize";
import type {
  LovelaceConfig,
  LovelaceRawConfig,
} from "../../../src/data/lovelace/config/types";
import type { LovelaceViewConfig } from "../../../src/data/lovelace/config/view";
import { WORKSHOP_PRINTER } from "../stubs/surfaces/printer_3d";

export const GARDEN_VIEW_PATH = "garden";

/**
 * The default dashboard reaches the demo as "lovelace", the panel's own path,
 * and as no path at all from older callers.
 */
export const isDefaultDashboard = (urlPath?: string | null): boolean =>
  !urlPath || urlPath === "lovelace";

/**
 * The grow lights and 3D printers of the sample data: the grow light card in
 * full and in the compact overview, and the printer cards, one of them with
 * no printer set so it asks which printer to show.
 */
const gardenView = (localize: LocalizeFunc): LovelaceViewConfig => {
  const t = (
    key: "title" | "grow_lights" | "overview" | "printers" | "choose_printer"
  ) => localize(`ui.panel.page-demo.config.garden.${key}`);
  return {
    title: t("title"),
    path: GARDEN_VIEW_PATH,
    icon: "mdi:sprout",
    type: "sections",
    max_columns: 3,
    sections: [
      {
        type: "grid",
        cards: [
          { type: "heading", heading: t("grow_lights"), icon: "mdi:sprout" },
          {
            type: "grow-light-card",
            entity: "sensor.basil_grow_light_status",
            grid_options: { columns: "full" },
          },
          {
            type: "grow-light-card",
            entity: "sensor.chilli_grow_light_status",
            grid_options: { columns: "full" },
          },
        ],
      },
      {
        type: "grid",
        column_span: 2,
        cards: [
          { type: "heading", heading: t("overview"), icon: "mdi:flower" },
          { type: "grow-light-overview-card" },
        ],
      },
      {
        type: "grid",
        column_span: 2,
        cards: [
          { type: "heading", heading: t("printers"), icon: "mdi:printer-3d" },
          { type: "printer-status-card", device_id: WORKSHOP_PRINTER },
          { type: "printer-controls-card", device_id: WORKSHOP_PRINTER },
        ],
      },
      {
        type: "grid",
        cards: [
          {
            type: "heading",
            heading: t("choose_printer"),
            icon: "mdi:printer-3d-nozzle",
          },
          { type: "printer-status-card" },
        ],
      },
    ],
  };
};

/** Add the garden view to a dashboard with views, unless it has one already. */
export const withGardenView = <T extends LovelaceRawConfig>(
  config: T,
  localize: LocalizeFunc
): T => {
  const views = (config as LovelaceConfig).views;
  if (!Array.isArray(views) || "strategy" in config) {
    return config;
  }
  if (views.some((view) => view.path === GARDEN_VIEW_PATH)) {
    return config;
  }
  return { ...config, views: [...views, gardenView(localize)] };
};
