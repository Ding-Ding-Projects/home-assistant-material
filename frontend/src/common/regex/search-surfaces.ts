/**
 * Every place in the interface that has a search field, written by hand.
 *
 * A search field offers the pattern workbench, and the list it filters must
 * understand a regular expression written as `/pattern/flags`. This file
 * records, for each field, where that understanding lives.
 * `test/common/regex/search-surfaces.test.ts` fails when a search field is
 * added without an entry here, when an entry no longer has a field, or when
 * the file named in `matcher` stops calling a pattern-aware function.
 *
 * To add a search field: use `ha-input-search`, filter with `searchMatcher`,
 * `filterByRegexQuery` or `fuseSearch`, and add an entry below.
 */
export interface SearchSurface {
  /** The file that renders the search field, relative to `src/`. */
  file: string;
  /** What the field searches, for people reading this list. */
  searches: string;
  /**
   * The file where the search text meets a pattern-aware function, relative
   * to `src/`. Left out when it is the same file.
   */
  matcher?: string;
  /**
   * Set when the text is sent somewhere that does its own searching. The
   * field then leaves the workbench button out.
   */
  external?: string;
}

const TABLE_WORKER = "components/data-table/sort-filter-worker.ts";
const FUZZY = "resources/fuseMultiTerm.ts";
const LOG_LINES = "components/ha-ansi-to-html.ts";
const GRAPH = "components/chart/ha-network-graph.ts";

export const SEARCH_SURFACES: SearchSurface[] = [
  {
    file: "panels/profile/ha-security-list.ts",
    searches:
      "Signed-in sessions and long-lived access tokens by name, client, IP or date",
    matcher: "panels/profile/security-list.ts",
  },
  {
    file: "panels/config/recordings/ha-config-recordings.ts",
    searches:
      "Every recording on the Recordings page (camera name, entity ID, time, kind, place, file name)",
    matcher: "panels/config/recordings/recordings-library.ts",
  },
  {
    file: "panels/config/camera-recording/ha-config-camera-recording.ts",
    searches:
      "Cameras of every recording place on the Camera recording page (name, entity ID, state, amount, place)",
    matcher: "panels/config/camera-recording/camera-recording-list.ts",
  },
  {
    file: "components/data-table/ha-data-table.ts",
    searches: "The rows of any table that shows its own search field",
    matcher: TABLE_WORKER,
  },
  {
    file: "layouts/hass-tabs-subpage-data-table.ts",
    searches:
      "The rows of every settings list: devices, entities, automations, scenes, scripts, helpers, areas, labels, backups and the rest",
    matcher: TABLE_WORKER,
  },
  {
    file: "components/data-table/ha-data-table-select-rules.ts",
    searches:
      "The text of a rule in the Select by rule dialog of a settings list",
    matcher: "common/select-by-rule/select-by-rule.ts",
  },
  {
    file: "components/ha-filter-devices.ts",
    searches: "Devices in the filter pane of a list",
  },
  {
    file: "components/ha-filter-domains.ts",
    searches: "Domains in the filter pane of a list",
  },
  {
    file: "components/ha-filter-entities.ts",
    searches: "Entities in the filter pane of a list",
  },
  {
    file: "components/ha-filter-chip-menu.ts",
    searches:
      "Rows in the filter chip menus of the entities, automations and devices lists (domain, area, category, label, blueprint, integration)",
  },
  {
    file: "components/ha-filter-states.ts",
    searches:
      "Choices in a filter pane section that asks for a search field, such as the cameras on the Video recordings tab",
  },
  {
    file: "panels/config/backup/components/config/ha-backup-config-data.ts",
    searches:
      "Cameras in the Video recordings choice of the Backup data card (name, entity ID, folders)",
  },
  {
    file: "components/ha-filter-entity-types.ts",
    searches: "Entity types in the filter pane of a list",
  },
  {
    file: "components/ha-filter-integrations.ts",
    searches: "Integrations in the filter pane of a list",
  },
  {
    file: "components/ha-filter-labels.ts",
    searches: "Labels in the filter pane of a list",
  },
  {
    file: "components/ha-filter-blueprints.ts",
    searches:
      "Blueprints in the filter pane of the automation and script lists, by name and identifier",
  },
  {
    file: "components/ha-filter-categories.ts",
    searches: "Categories in the filter pane of a list, by name",
  },
  {
    file: "components/ha-filter-floor-areas.ts",
    searches:
      "Floors and areas in the filter pane of a list. A matching floor keeps all its areas; otherwise a floor keeps only its matching areas",
  },
  {
    file: "components/ha-filter-logbook-causes.ts",
    searches: "People and cause groups in the cause filter of the activity log",
  },
  {
    file: "panels/config/core/ha-config-system-navigation.ts",
    searches:
      "The pages of the System page by name and description, and by the words inside each page (its own interface text), saying where a match was found",
    matcher: "panels/config/settings-page-search.ts",
  },
  {
    file: "panels/config/connectivity/ha-config-connectivity.ts",
    searches:
      "The pages of the Connectivity page by name, description and the words inside each page, plus the settings pages one step further in",
    matcher: "panels/config/dashboard/ha-config-navigation.ts",
  },
  {
    file: "panels/config/zone/ha-config-zone.ts",
    searches:
      "Zones in the zone list, by name, shown from more than eight zones. The map keeps every zone",
  },
  {
    file: "panels/config/person/ha-config-person.ts",
    searches:
      "People on the people page, by name, shown from more than eight people",
  },
  {
    file: "components/ha-selector/ha-selector-select.ts",
    searches:
      "The options of a select field shown as a list of radio buttons or checkboxes, from eight options on",
  },
  {
    file: "components/ha-picker-combo-box.ts",
    searches:
      "The choices of every picker: entities, devices, areas, floors, labels, icons, languages and the rest. Pickers with sections search through the function their owner gives them",
    matcher: FUZZY,
  },
  {
    file: "components/appearance/ha-appearance-tools.ts",
    searches: "Entries of the menu that opens on any element",
  },
  {
    file: "components/phone/ha-phone-bar.ts",
    searches:
      "Open pages in the Pages sheet on a phone, and in its catalog the pages, plus one field per catalog group (pinned, pages, settings, tools) that filters only that group",
  },
  {
    file: "components/phone/ha-phone-bulk-close.ts",
    searches:
      "The visible title of the open pages, to review which ones Close pages containing text and Close pages not containing text would close",
    matcher: "common/tabs/bulk-close.ts",
  },
  {
    file: "components/tabs/ha-tab-close-by-text.ts",
    searches:
      "The visible label of the open tabs, to review which ones Close tabs containing text and Close tabs not containing text would close",
    matcher: "common/tabs/tab-close-plans.ts",
  },
  {
    file: "components/tabs/ha-tab-catalog.ts",
    searches: "Pages in the New tab catalog, in the field at the top of it",
  },
  {
    file: "components/tabs/ha-tab-searches.ts",
    searches:
      "One field per catalog group (pinned, pages, settings, tools) that filters only that group, plus the field at the top of the bar that hands its text to the search of everything, plus the tab searches: the open tabs of the strip, the groups by name, and one field inside each group the person made",
  },
  {
    file: "components/tabs/ha-tab-search-all.ts",
    searches:
      "Search all tabs: every open tab on every strip, by visible label, in its own panel",
  },
  {
    file: "components/tabs/ha-tab-group-picker.ts",
    searches: "The groups of the tab group picker, by name",
  },
  {
    file: "components/section-tabs/ha-section-tabs.ts",
    searches:
      "The tabs of a settings surface in its More tabs list: the tabs out of view, in collapsed groups, hidden and the arranging list, by visible label",
  },
  {
    file: "components/section-tabs/ha-section-hide-dialog.ts",
    searches:
      "The visible label of the tabs of a settings surface, to review which ones Hide tabs containing text and Hide tabs not containing text would hide",
    matcher: "common/tabs/tab-close-plans.ts",
  },
  {
    file: "components/locks/ha-lock-list.ts",
    searches: "The locks of this browser, by name, kind and policy",
  },
  {
    file: "components/dialog/ha-dialog-tools.ts",
    searches: "The text of the dialog it is in, marked where it is found",
    matcher: "common/page/find-in-page.ts",
  },
  {
    file: "components/page/ha-page-tools.ts",
    searches: "The text of the page it is on, marked where it is found",
    matcher: "common/page/find-in-page.ts",
  },
  {
    file: "components/page/ha-page-tool-panel.ts",
    searches:
      "The page from the tools panel on a small screen, the local history, and the help articles",
  },
  {
    file: "components/help/dialog-help-article.ts",
    searches: "Titles and paths of the offline documentation articles",
  },
  {
    file: "components/media-player/ha-media-player-browse.ts",
    searches:
      "Titles in a media folder. The second field on this page sends plain text to the media source and tests a pattern against the titles in the open folder",
  },
  {
    file: "panels/config/apps/app-view/log/supervisor-app-log-tab.ts",
    searches: "Lines of an app's log",
    matcher: LOG_LINES,
  },
  {
    file: "components/log-terminal/ha-log-terminal.ts",
    searches:
      "Lines of the log terminal that shows an app install, update or removal, and the app's own log",
    matcher: "common/log-terminal/log-terminal-logic.ts",
  },
  {
    file: "components/ha-top-bar-search.ts",
    searches:
      "The page search drawn in the top bar of any page built on the subpage layouts that opts in with the searchable property. Pages moved onto it: personal settings and sidebar labels, release notes, notifications, support, apps installed and available, extensions, the logs page, the integrations page, the help page, the problem log, tags and scenes in card view, the Settings home page, automation versions and repositories, the commits of one automation, the history of dashboards and of one dashboard, the activity record of one day, guided setup, the Ollama models, the AC Defender and Heat Defender guards, the changes list of the Updates page, and the Linked tab of the media page, which puts the same search in its own top bar, plus the developer tools tabs for action history, the file converter, statistics and YAML, which report their search to the tools page. The matching stays on each page, in its own file",
    matcher: "panels/config/personal/ha-config-section-personal.ts",
  },
  {
    file: "panels/config/activity-record/ha-config-activity-record.ts",
    searches:
      "The loaded entries of one day of the permanent activity record, by name, text, entity and cause; and the search over all days, whose pattern filters the rows the server returns",
  },
  {
    file: "components/history/ha-version-picker.ts",
    searches:
      "Versions offered by the version picker of the history pages, by message, date and short identifier",
  },
  {
    file: "panels/config/automation/add-automation-element-dialog.ts",
    searches: "Triggers, conditions and actions to add to an automation",
    matcher: FUZZY,
  },
  {
    file: "panels/config/automation/dialog-new-automation.ts",
    searches: "Blueprints to start an automation or script from",
    matcher: FUZZY,
  },
  {
    file: "panels/config/dashboard/dialog-new-dashboard.ts",
    searches: "Dashboard starting points",
  },
  {
    file: "panels/config/integrations/dialog-add-integration.ts",
    searches: "Integrations and brands to add",
  },
  {
    file: "panels/config/integrations/dialog-live-log.ts",
    searches: "Lines of an integration's live log",
    matcher: LOG_LINES,
  },
  {
    file: "panels/config/integrations/ha-config-integration-page.ts",
    searches: "Entries and devices of one integration",
  },
  {
    file: "panels/config/integrations/integration-panels/bluetooth/bluetooth-network-visualization.ts",
    searches: "Devices on the Bluetooth map",
    matcher: GRAPH,
  },
  {
    file: "panels/config/integrations/integration-panels/lorawan/lorawan-topology.ts",
    searches: "Gateways and devices on the LoRaWAN map",
    matcher: GRAPH,
  },
  {
    file: "panels/config/integrations/integration-panels/matter/matter-network-visualization.ts",
    searches: "Devices on the Matter map",
    matcher: GRAPH,
  },
  {
    file: "panels/config/integrations/integration-panels/zha/dialog-zha-add-group-members.ts",
    searches: "Zigbee devices to add to a group",
  },
  {
    file: "panels/config/integrations/integration-panels/zha/zha-device-endpoint-list.ts",
    searches: "Zigbee device endpoints",
  },
  {
    file: "panels/config/integrations/integration-panels/zha/zha-network-visualization-page.ts",
    searches: "Devices on the Zigbee map",
    matcher: GRAPH,
  },
  {
    file: "panels/config/integrations/integration-panels/zwave_js/zwave_js-network-visualization.ts",
    searches: "Devices on the Z-Wave map",
    matcher: GRAPH,
  },
  {
    file: "panels/config/logs/dialog-logs.ts",
    searches: "Lines of a system log shown in a dialog",
  },
  {
    file: "panels/config/tools/event/event-subscribe-card.ts",
    searches: "Keys and values of the events being listened to",
  },
  {
    file: "panels/config/tools/state/tools-state.ts",
    searches:
      "Entities by name, state, device, area and attribute, one field each",
  },
  {
    file: "panels/config/voice-assistants/dialog-expose-entity.ts",
    searches: "Entities to expose to a voice assistant",
  },
  {
    file: "panels/config/automation/search/ha-automation-search-bar.ts",
    searches:
      "The steps of the automation or script being edited, by description, alias, type, entity, device, area, label, service, template text and data values, plus the entities those steps use",
    matcher: "panels/config/automation/search/automation-search.ts",
  },
  {
    file: "panels/config/automation/ha-automation-sortable-list-mixin.ts",
    searches:
      "The rows of one nested list in the automation editor (Choose options, then and else, repeat, parallel, nested conditions), by everything inside each row",
    matcher: "panels/config/automation/search/automation-search.ts",
  },
  {
    file: "panels/lovelace/editor/badge-editor/hui-badge-picker.ts",
    searches: "Badge types",
  },
  {
    file: "panels/lovelace/editor/card-editor/hui-card-picker.ts",
    searches: "Card types",
  },
  {
    file: "panels/config/core/updates/ha-update-backup-choice.ts",
    searches:
      "The installed apps in the choice of which updates get a backup first",
  },
  {
    file: "panels/lovelace/editor/dashboard-tools-dialog/hui-dialog-dashboard-tools.ts",
    searches:
      "Every card on a dashboard, by type, name, section, view and entity",
  },
  {
    file: "panels/lovelace/editor/tools/hui-tool-entities.ts",
    searches:
      "Entities used on a dashboard, by entity ID, card type and card name",
  },
  {
    file: "panels/lovelace/editor/tools/hui-tool-library.ts",
    searches: "The user's own saved cards, by name and card type",
  },
  {
    file: "panels/config/problem-log/ha-problem-log-send.ts",
    searches:
      "The signed-in GitHub account's repositories, when choosing where the problem log is sent. Plain text is also searched on the server; a pattern is matched on the page",
    matcher: "panels/config/problem-log/problem-log-send-logic.ts",
  },
  {
    file: "panels/lovelace/editor/card-editor/hui-suggestion-entity-tree.ts",
    searches: "Entities to suggest cards for",
    matcher: FUZZY,
  },
];

/** The functions that understand `/pattern/flags`. */
export const PATTERN_AWARE_FUNCTIONS = [
  "searchMatcher",
  "filterByRegexQuery",
  "regexQuery",
  "fuseSearch",
  "multiTermSearch",
  "multiTermSortedSearch",
];
