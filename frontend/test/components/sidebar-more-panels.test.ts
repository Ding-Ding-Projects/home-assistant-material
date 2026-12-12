import { describe, expect, it } from "vitest";
import { computeMorePanels } from "../../src/components/sidebar-more-panels";
import type { HomeAssistant, PanelInfo } from "../../src/types";

const panel = (url_path: string, extra: Partial<PanelInfo> = {}): PanelInfo =>
  ({
    component_name: "lovelace",
    icon: null,
    title: url_path.charAt(0).toUpperCase() + url_path.slice(1),
    url_path,
    config: null,
    ...extra,
  }) as PanelInfo;

const panels = (...list: PanelInfo[]): HomeAssistant["panels"] =>
  Object.fromEntries(list.map((item) => [item.url_path, item]));

const locale = { language: "en" } as HomeAssistant["locale"];

// The "More pages" row must hold exactly the pages the main list leaves out,
// or a page becomes unreachable or shows twice.
describe("computeMorePanels", () => {
  it("folds pages the person hid, sorted by name", () => {
    const result = computeMorePanels(
      panels(panel("lovelace"), panel("security"), panel("climate")),
      "lovelace",
      [],
      ["security", "climate"],
      locale
    );
    expect(result.map((item) => item.url_path)).toEqual([
      "climate",
      "security",
    ]);
  });

  it("folds pages that are not shown until added", () => {
    const result = computeMorePanels(
      panels(
        panel("lovelace"),
        panel("lights", { default_visible: false }),
        panel("media", { default_visible: false })
      ),
      "lovelace",
      ["media"],
      [],
      locale
    );
    expect(result.map((item) => item.url_path)).toEqual(["lights"]);
  });

  it("never folds the default page, fixed pages or pages kept out of the sidebar", () => {
    const result = computeMorePanels(
      panels(
        panel("lovelace"),
        panel("config"),
        panel("profile"),
        panel("hidden-dash", { show_in_sidebar: false }),
        panel("untitled", { title: null })
      ),
      "lovelace",
      [],
      ["lovelace", "config", "profile", "hidden-dash", "untitled"],
      locale
    );
    expect(result).toEqual([]);
  });
});
