import type { RepairsIssue } from "../../../../src/data/repairs";
import type { EntityInput } from "../../../../src/fake_data/entities/types";
import type { MockHomeAssistant } from "../../../../src/fake_data/provide_hass";
import { minutesAgo } from "../connectivity/helpers";
import type { ConnectivityFixtures } from "../connectivity/types";
import { PRINTER_DOOR_ENTRY_ID } from "./printer_3d";

// Settings > Repairs: a printer that moved to a new address (made-up
// addresses from 192.0.2.0/24), and a published alert that asks for an urgent
// Home Assistant Core update, which the Core update entity below can install.

const LATEST_CORE = "2026.12.2";
const INSTALLED_CORE = "2026.12.0";

const ISSUES: RepairsIssue[] = [
  {
    domain: "homeassistant_alerts",
    issue_domain: "homeassistant",
    issue_id: "demo_security_fix.markdown_homeassistant",
    is_fixable: false,
    severity: "critical",
    breaks_in_ha_version: null,
    ignored: false,
    created: minutesAgo(180),
    dismissed_version: null,
    learn_more_url: null,
    translation_key: "urgent_update",
    translation_placeholders: {
      title: `Security fix in Home Assistant Core ${LATEST_CORE}`,
      description: `This sample alert asks every installation to update to Home Assistant Core ${LATEST_CORE} or later.`,
    },
  },
  {
    domain: "printer_door",
    issue_domain: null,
    issue_id: `printer_moved_${PRINTER_DOOR_ENTRY_ID}`,
    is_fixable: false,
    severity: "warning",
    breaks_in_ha_version: null,
    ignored: false,
    created: minutesAgo(95),
    dismissed_version: null,
    learn_more_url: null,
    translation_key: "printer_moved",
    translation_placeholders: {
      name: "Workshop P1S",
      old_host: "192.0.2.41",
      new_host: "192.0.2.57",
    },
  },
];

let issues = ISSUES.map((issue) => ({ ...issue }));

/** The update entity that installs Home Assistant Core, with an update waiting. */
export const coreUpdateEntity = (): EntityInput => ({
  entity_id: "update.home_assistant_core_update",
  state: "on",
  attributes: {
    auto_update: false,
    installed_version: INSTALLED_CORE,
    in_progress: false,
    latest_version: LATEST_CORE,
    release_summary: null,
    release_url: null,
    skipped_version: null,
    title: "Home Assistant Core",
    friendly_name: "Home Assistant Core Update",
    // Install, progress, backup and release notes
    supported_features: 29,
  },
});

export const repairsFixtures: ConnectivityFixtures = {
  components: ["homeassistant_alerts"],
  backendTranslations: {
    title: {
      "component.homeassistant_alerts.title": "Home Assistant alerts",
    },
    issues: {
      "component.homeassistant_alerts.issues.urgent_update.title":
        "Urgent: {title}",
      "component.homeassistant_alerts.issues.urgent_update.description":
        "{description}",
      "component.printer_door.issues.printer_moved.title":
        "Printer moved to a new address and reconnected",
      "component.printer_door.issues.printer_moved.description":
        "{name} moved from {old_host} to {new_host}. Home Assistant found it again by its serial number (auto-bound by serial) and reconnected, so nothing needs to be done. Ignore this message to dismiss it.",
    },
  },
};

export const mockRepairs = (hass: MockHomeAssistant) => {
  hass.mockWS("repairs/list_issues", () => ({
    issues: issues.map((issue) => ({ ...issue })),
  }));
  hass.mockWS("repairs/get_issue_data", () => ({ issue_data: null }));
  hass.mockWS(
    "repairs/ignore_issue",
    (msg: { domain: string; issue_id: string; ignore: boolean }) => {
      issues = issues.map((issue) =>
        issue.domain === msg.domain && issue.issue_id === msg.issue_id
          ? {
              ...issue,
              ignored: msg.ignore,
              dismissed_version: msg.ignore ? INSTALLED_CORE : null,
            }
          : issue
      );
      hass.mockEvent("repairs_issue_registry_updated");
    }
  );
};
