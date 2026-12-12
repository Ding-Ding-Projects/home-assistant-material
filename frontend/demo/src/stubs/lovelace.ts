import type { LocalizeFunc } from "../../../src/common/translations/localize";
import {
  safeGetStored,
  safeSetStored,
} from "../../../src/common/preferences/safe-storage";
import type { LovelaceDashboard } from "../../../src/data/lovelace/dashboard";
import type { LovelaceConfig } from "../../../src/data/lovelace/config/types";
import type { LovelaceInfo } from "../../../src/data/lovelace/resource";
import type { MockHomeAssistant } from "../../../src/fake_data/provide_hass";
import {
  selectedDemo,
  selectedDemoConfig,
  setDemoConfig,
} from "../configs/demo-configs";
import { isDefaultDashboard, withGardenView } from "../configs/garden-view";
import "../custom-cards/cast-demo-row";
import "../custom-cards/ha-demo-card";
import "../custom-cards/ha-demo-next-card";
import { mockMap } from "./map";

let dashboards: LovelaceDashboard[] = [];
const dashboardKey = (path?: string | null) =>
  `material-demo:dashboard:${selectedDemo}:${path || "default"}`;

export const mockLovelace = (
  hass: MockHomeAssistant,
  localizePromise: Promise<LocalizeFunc>,
  data: LovelaceDashboard[] = []
) => {
  dashboards = data;
  hass.mockWS("lovelace/config", ({ url_path }) => {
    if (url_path === "map") {
      mockMap(hass);
      return {
        strategy: {
          type: "map",
        },
      };
    }
    const saved = safeGetStored<LovelaceConfig>(dashboardKey(url_path));
    if (saved && !isDefaultDashboard(url_path)) return saved;
    return Promise.all([selectedDemoConfig, localizePromise]).then(
      ([config, localize]) =>
        // The default dashboard also shows the grow lights and printers, also
        // when it was saved by an older demo that did not have them yet.
        isDefaultDashboard(url_path)
          ? withGardenView(saved ?? config.lovelace(localize), localize)
          : config.lovelace(localize)
    );
  });

  hass.mockWS("lovelace/info", () =>
    Promise.resolve({ resource_mode: "storage" } as LovelaceInfo)
  );
  hass.mockWS("lovelace/config/save", ({ url_path, config }) => {
    safeSetStored(dashboardKey(url_path), config);
  });
  hass.mockWS("lovelace/resources", () => Promise.resolve([]));
  hass.mockWS("lovelace/dashboards/list", () =>
    dashboards.map((dashboard) => ({ ...dashboard }))
  );
  hass.mockWS("lovelace/dashboards/delete", (msg: { dashboard_id: string }) => {
    const index = dashboards.findIndex((d) => d.id === msg.dashboard_id);
    if (index === -1) {
      throw new Error(`Dashboard ${msg.dashboard_id} not found`);
    }
    dashboards.splice(index, 1);
  });
};

customElements.whenDefined("hui-root").then(() => {
  // eslint-disable-next-line
  const HUIRoot = customElements.get("hui-root")!;

  const oldFirstUpdated = HUIRoot.prototype.firstUpdated;

  HUIRoot.prototype.firstUpdated = function (changedProperties) {
    oldFirstUpdated.call(this, changedProperties);
    this.addEventListener("set-demo-config", async (ev) => {
      const demo = (ev as CustomEvent).detail.demo;
      try {
        await setDemoConfig(this.hass, this.lovelace!, demo);
      } catch (_err: any) {
        setDemoConfig(this.hass, this.lovelace!, selectedDemo);
        alert("Failed to switch config :-(");
      }
    });
  };
});
