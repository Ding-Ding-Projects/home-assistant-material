import memoizeOne from "memoize-one";
import { stringCompare } from "../common/string/compare";
import { FIXED_PANELS } from "../data/panel";
import type { HomeAssistant, PanelInfo } from "../types";

/**
 * Pages that could be in the sidebar but are left out of the main list:
 * hidden by the person, or not shown until they are added. They are folded
 * under one "More pages" row instead of being unreachable from the rail.
 */
export const computeMorePanels = memoizeOne(
  (
    panels: HomeAssistant["panels"],
    defaultPanel: string,
    panelsOrder: string[],
    hiddenPanels: string[],
    locale: HomeAssistant["locale"]
  ): PanelInfo[] => {
    if (!panels) {
      return [];
    }
    return Object.values(panels)
      .filter(
        (panel) =>
          !FIXED_PANELS.includes(panel.url_path) &&
          panel.url_path !== defaultPanel &&
          !!panel.title &&
          panel.show_in_sidebar !== false &&
          (hiddenPanels.includes(panel.url_path) ||
            (panel.default_visible === false &&
              !panelsOrder.includes(panel.url_path)))
      )
      .sort((a, b) => stringCompare(a.title!, b.title!, locale.language));
  }
);
