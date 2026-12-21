# Changes made to the vendored upstream sources

Every edit to a vendored subfolder is listed here so it can be re-applied when that
subfolder moves to a newer upstream release.

## Updates come from this repository

| File | Change |
| --- | --- |
| `supervisor/supervisor/const.py` | `URL_HASSIO_VERSION` reads the update feed from this repository's `channel` branch. |
| `supervisor/supervisor/supervisor.py` | The default supervisor image is `ghcr.io/ding-ding-projects/{arch}-hassio-supervisor`. |
| `supervisor/supervisor/homeassistant/module.py` | The default core image is `ghcr.io/ding-ding-projects/{machine}-homeassistant`. |
| `operating-system/buildroot-external/rootfs-overlay/usr/sbin/haos-supervisor` | The boot service starts this repository's supervisor image and falls back to this repository's feed. |
| `operating-system/buildroot-external/package/hassio/dind-import-containers.sh` | The preloaded supervisor image is tagged with this repository's image name. |
| `operating-system/buildroot-external/package/hassio/hassio.mk` | The build reads this repository's feed, or the file named by `HAOS_VERSION_JSON` when a build pins exact versions. |

The AppArmor profile URLs still point at upstream. The DNS, audio, CLI, multicast and
observer images are unchanged upstream images.

## System release-note links

| File | Change |
| --- | --- |
| `core/homeassistant/components/hassio/update.py` | Core, Supervisor and operating-system update entities link to this project's public updates log. Both parsers normalize the same ASCII whitespace; every component must be ASCII decimal, the count must match the platform, and the suffix is bounded to 64 characters and JavaScript's safe integer range before conversion. Malformed versions use the index. |
| `frontend/src/data/update.ts` | Identifies the three built-in system update kinds from their stable titles. |
| `frontend/src/data/build-notes.ts` | Uses platform-specific version component counts; it trims the same ASCII whitespace as the backend, validates each ASCII decimal component, and bounds the suffix before numeric conversion. Invalid versions fall back to the updates index. |
| `frontend/src/panels/config/core/ha-config-section-updates.ts` | Routes offered and completed system update links through the project build-notes helper. |
| `frontend/src/panels/config/core/updates/ha-update-queue-card.ts` | Completed system updates use stable system IDs and saved target versions, recover legacy roles from stable entity IDs, and use the updates index when the target is absent; other update types keep their entity URL. |
| `frontend/src/panels/config/core/updates/update-queue.ts` | Resolves built-in update roles from stable entity IDs and titles using own-property checks, including records saved before the role field existed. |
| `frontend/src/dialogs/more-info/controls/more-info-fan.ts` | Keeps the current stable accessible label without the duplicate Material binding. |
| `frontend/src/panels/config/backup/dialogs/dialog-backup-onboarding.ts` | Preserves mode-aware copy wording and the upstream wrapping row without a duplicate label binding. |
| `frontend/test/data/build-notes.test.ts` | Updates the expected fallback for system versions without a project build. |

## Material Design 3 interface

| File | Change |
| --- | --- |
| `frontend/src/resources/theme/color/core.globals.ts` | Primary and neutral colour scales replaced with the design's scales. |
| `frontend/src/resources/theme/color/color.globals.ts` | Window, pane and card surface colours for light and dark; the sidebar uses the window colour and the header uses the pane colour. |
| `frontend/src/layouts/home-assistant-main.ts` | Navigation rail width; the floating pane, drawn by a frame and reported to pages as safe area. |
| `frontend/src/components/ha-sidebar.ts` | Collapsed sidebar is a navigation rail with a selection pill and labels; expanded rows use a pill selection. |
| `frontend/src/components/ha-drawer.ts` | No rule between the rail and the pane. |
| `frontend/src/components/ha-card.ts` | Cards are borderless with a 24 px radius. |
| `frontend/src/components/ha-tab-group.ts`, `ha-tab-group-tab.ts` | Tabs are pills: the active tab is filled and there is no underline track. |
| `frontend/src/panels/lovelace/hui-root.ts` | Header title weight; view tabs centred in the header. |
| `frontend/src/resources/google-sans-flex.ts`, `theme/theme.ts`, `theme/typography.globals.ts` | Google Sans Flex is the interface typeface, loaded from vendored files; Roboto remains the fallback. Headings use the medium weight. |
| `frontend/public/static/fonts/google-sans-flex/` | Vendored font files, licence and checksums, written by `scripts/vendor-fonts.sh`. |
| `frontend/.gitattributes` | Font files are marked binary, so line-ending conversion cannot alter them. |
| `frontend/build-scripts/bundle.cjs`, `frontend/src/types.ts` | Build-time constants `__MATERIAL_BUILD__` and `__BUILD_TIME__`. |
| `frontend/src/components/ha-sidebar.ts`, `frontend/src/translations/en.json` | Version and build time shown at the foot of the rail on the first screen. |
| `frontend/src/state/quick-bar-mixin.ts`, `frontend/src/dialogs/shortcuts/dialog-shortcuts.ts` | The quick bar opens with Ctrl+Shift+F instead of Ctrl+K. |
| `frontend/src/components/ha-page-tabs.ts` (new) | The bar of open pages: every page open by default, close buttons, the New tab catalog with search, and Open every tab. Only the closed list is stored, in the browser. |
| `frontend/src/layouts/home-assistant-main.ts`, `frontend/src/translations/en.json` | The bar is placed at the top of the pane on wide screens and its height is reported to pages as safe area; its strings. |
| `frontend/src/common/accessibility/accessibility-tools.ts` (new) | Accessibility choices: storage, the stylesheet that turns them into theme variables, the focus ring that follows the focused control through components and dialogs, and reading a page aloud. |
| `frontend/src/components/ha-accessibility-tools.ts` (new) | The accessibility tools panel. |
| `frontend/src/components/ha-page-tabs.ts` | Search button (opens the command search) and accessibility button at the end of the bar. |
| `frontend/src/layouts/home-assistant-main.ts` | Applies the accessibility choices, hosts the panel, handles Alt+A, and keeps the rail at the top of the window. |
| `frontend/src/components/ha-sidebar.ts` | The rail grows with the text size. |
| `frontend/src/common/regex/` (new) | Search queries that can be plain text or `/pattern/flags`: parsing, compiling with limits, static risk screening, the explainer, code generation, the worker used by the workbench, the helpers lists filter with (`filter.ts`) and the hand-written catalogue of search fields (`search-surfaces.ts`). |
| `frontend/src/components/regex/ha-regex-workbench.ts` (new) | The pattern workbench panel. |
| `frontend/src/components/input/ha-input.ts`, `ha-input-search.ts` | A hook for fixed content after the input; the search field's workbench button, loaded on first use. |
| `frontend/src/components/data-table/sort-filter-worker.ts`, `frontend/src/resources/fuseMultiTerm.ts` | Table filtering and fuzzy search accept `/pattern/flags`. `fuseSearch` replaces direct Fuse.js calls in the pickers and add dialogs. |
| `frontend/src/components/ha-filter-*.ts`, `ha-ansi-to-html.ts`, `chart/ha-network-graph.ts`, `media-player/ha-media-player-browse.ts`, `ha-page-tabs.ts` | Filter panes, log lines (with highlighting), network maps, media folders and the New tab catalog filter through the shared matcher. |
| `frontend/src/panels/config/` (apps, helpers, integrations, zha, logs, tools/state, voice-assistants, dashboard), `frontend/src/panels/lovelace/editor/` (badge and card pickers) | Their own filters go through the shared matcher or `fuseSearch`. |
| `frontend/src/common/tabs/bulk-close.ts` (new), `frontend/src/components/ha-page-tabs.ts` | Close tabs that match the catalog search, or that do not; guards for an empty search and an unusable pattern; Undo. |
| `frontend/src/panels/config/automation/condition/ha-automation-condition-row.ts`, `option/ha-automation-option-row.ts` | A visible test button on every condition, and a test button on every Choose option that checks the option's conditions. |
| `frontend/src/common/vocabulary/` (new) | Private vocabulary: the strict parser for the wording file, the whole-word replacer that leaves addresses and identifiers alone, the browser cache, file import and the confirmation overlay. |
| `frontend/src/common/translations/localize.ts`, `frontend/src/state/translations-mixin.ts` | Localized text passes through the private vocabulary; the localize function is rebuilt when the vocabulary changes. |
| `frontend/src/panels/profile/ha-personal-wording-card.ts` (new), `ha-profile-section-localization.ts` | The private vocabulary card on Profile, Localization. |
| `frontend/src/layouts/home-assistant-main.ts` | A wording file dropped anywhere in the window is loaded; a dropped file never replaces the page. |
| `frontend/src/common/appearance/` (new) | Per-element appearance: the model, storage, styles, element paths, and the page-wide session that applies stored choices. |
| `frontend/src/components/appearance/ha-appearance-tools.ts`, `ha-appearance-editor.ts` (new) | The menu on every element, the pick tool, the shortcut, and the appearance editor. |
| `frontend/src/layouts/home-assistant-main.ts`, `frontend/src/components/ha-page-tabs.ts` | The tools are created by the main layout; a paint button in the top bar starts the pick tool. |
| `core/homeassistant/components/automation_repos/` (new), `core/tests/components/automation_repos/` (new) | The integration that keeps a Git repository for each automation and a master repository. See `docs/automation-repositories.md`. |
| `core/homeassistant/components/default_config/manifest.json` | Loads `automation_repos` with the default configuration. |
| `frontend/src/data/automation_repos.ts`, `frontend/src/common/automation/version-tests.ts` (new) | Calls to the repositories integration; the logic for testing and running versions, with the guard for locks, doors and alarms. |
| `frontend/src/panels/config/automation-history/` (new), `config-sections.ts`, `ha-panel-config.ts` | The history manager page and its tab beside Automations. |
| `frontend/src/data/automation.ts` | `testAllConditions`: several conditions tested as one. |
| `frontend/src/common/page/` (new) | Search this page (ranges of matches, drawn as CSS highlights), the export of a page and its tables, and the list of help articles. |
| `frontend/src/common/locks/` (new), `frontend/src/common/util/sha256.ts` (new) | Page locks: the store, the PIN as a salted hash, the waits after wrong PINs, and a controller that tells a layout its page is locked. SHA-256 is written out because the browser only offers its own on secure origins. |
| `frontend/src/common/history/local-history.ts` (new) | The journal of local changes, and the hook the stores call after a change. |
| `frontend/src/components/page/` (new) | The page tools cluster, the tools panel (export, history, lock, help), the page footer and the locked-page line. |
| `frontend/src/layouts/hass-subpage.ts`, `hass-tabs-subpage.ts`, `hass-tabs-subpage-data-table.ts` | The shared page layouts carry the page tools and the footer, and stop input on a locked page. They are now flex columns: the header, the tab row and the footer take what they need and the content gets the rest, so the table and filter pane no longer size themselves from the window. Section tabs moved from the header into a row under it, and the page title is always shown. |
| `frontend/src/panels/config/dashboard/ha-config-dashboard.ts`, `ha-config-navigation.ts`, `section-summaries.ts` (new), `frontend/src/components/ha-config-navigation-list.ts` | Settings home: its own header with a large title, a search of the sections, banners, the sections as a grid of cards with live counts, the page tools and the footer. The list of sections is one flat list. |
| `frontend/src/common/confirm/two-key.ts`, `frontend/src/components/ha-two-key-confirm.ts` (new), `frontend/src/dialogs/generic/dialog-box.ts` | Two-key confirmation: a question marked `destructive` shows the two keys and the slider in place of its confirm button. |
| `frontend/src/panels/config/core/ha-config-system-navigation.ts` | System: the card about the running system and the grid of sections. |
| `frontend/src/layouts/hass-subpage.ts` | A breadcrumb above the title for pages reached from Settings; `breadcrumb` sets or removes it. |
| `frontend/src/components/dialog/ha-dialog-tools.ts` (new), `frontend/src/components/ha-dialog.ts`, `frontend/src/dialogs/generic/dialog-box.ts` | The row of tools at the foot of every dialog, and no input in a locked dialog. `without-tools` leaves the row out; alerts and the plain question dialog have none. |
| `frontend/src/common/dom/is-not-shown.ts` (new), `frontend/src/common/accessibility/accessibility-tools.ts` | Reading the text of a page no longer stops at an element without a box of its own (a slot, or a wrapper with `display: contents`). |
| `frontend/src/components/ha-top-app-bar-fixed.ts`, `ha-two-pane-top-app-bar-fixed.ts` | The page tools in the actions, the footer under the content, and no input on a locked page. `no-page-tools` leaves them out; the loading and error screens and the dashboard code editor set it. |
| `frontend/src/panels/lovelace/hui-root.ts` | Dashboards end in the page footer and stop taking input when locked. |
| `frontend/src/common/home/home-greeting.ts`, `frontend/src/panels/lovelace/cards/hui-home-greeting-card.ts` (new), `cards/types.ts`, `create-element/create-card-element.ts`, `strategies/home/home-overview-view-strategy.ts` | The `home-greeting` card and the facts behind its sentence; Home uses it in place of the welcome line. |
| `frontend/src/panels/config/notifications/ha-config-notifications.ts` (new), `ha-panel-config.ts`, `frontend/src/dialogs/notifications/notification-drawer.ts` | Notifications as a page at `/config/notifications`, and a link to it in the drawer. |
| `frontend/src/panels/config/info/ha-config-info.ts` | About is about this project: its version and build time, where updates come from, that it is free and independent. The foundation card, the merchandise link and the upstream issue links are removed. |
| `frontend/src/common/changelog/parse-changelog.ts`, `frontend/src/data/changelog.json`, `frontend/build-scripts/sync-changelog.mjs`, `frontend/src/panels/config/changelog/ha-config-changelog.ts` (new), `ha-panel-config.ts` | What changed: the changelog bundled with the build and the page that shows it, at `/config/changelog`. |
| `frontend/src/common/color/translate-color.ts`, `frontend/src/panels/config/tools/colour/tools-colour.ts` (new), `tools-router.ts`, `ha-panel-tools.ts` | The Colour tool and its tab under Tools. |
| `frontend/src/common/base64/base64.ts`, `frontend/src/panels/config/tools/base64/tools-base64.ts` (new), `tools-router.ts`, `ha-panel-tools.ts` | The Base64 toolkit and its tab under Tools. |
| `frontend/src/common/home/home-hero.ts`, `frontend/src/panels/lovelace/cards/hui-home-hero-card.ts` (new) | The `home-hero` card: the large cards on Home and the facts behind them. Home's view strategy adds it as its first section. |
| `frontend/src/components/ha-sidebar.ts` | An Assist button at the top of the rail. |
| `frontend/src/state/connection-mixin.ts` | The rail starts compact (`dockedSidebar: "auto"`). |
| `frontend/src/components/ha-page-tabs.ts` | A language button and the user's picture in the top bar. |
| `frontend/src/components/data-table/ha-data-table.ts` | `row-cards`: each row drawn as a rounded card, without changing row or column geometry. |
| `frontend/src/layouts/hass-tabs-subpage.ts`, `hass-tabs-subpage-data-table.ts`, `frontend/src/panels/config/config-sections.ts`, `ha-panel-config.ts` | A breadcrumb above the title (the panel, then the section, which the settings panel resolves from the tabs); list pages show a large title, a `summary` line and an export button, and use row cards. |
| `frontend/src/panels/config/` (devices, entities, automations, scripts, scenes, helpers), `frontend/src/panels/marketplace/dashboards/ha-marketplace-dashboard.ts` | Each passes a summary line with its own noun and count. |
| `frontend/src/layouts/home-assistant-main.ts`, `frontend/src/common/appearance/` | The tools panel is created by the main layout; local history starts there; the appearance store reports its changes and can be read again after an undo. |
| `frontend/build-scripts/check-minify-templates.mjs` (new) | Runs the production template minifier over given files, with the legacy browser targets, so a template that only breaks a production build is found before pushing. |
| `frontend/test/common/regex/` (new) | Tests for the query, explainer, code generation and filter helpers, and the guard that every search field is in the catalogue. |

| `core/homeassistant/config.py`, `core/homeassistant/bootstrap.py`, `core/CODEOWNERS`, `core/homeassistant/components/guided_setup/` (new), `core/tests/components/guided_setup/` (new) | Guided setup. `config.py` merges every `<config>/guided_setup/*.yaml` file as a package, so entries made in the interface load without editing `configuration.yaml`; `bootstrap.py` loads the new integration by default. |
| `frontend/src/panels/config/guided-setup/` (new), `frontend/src/data/guided_setup.ts` (new), `frontend/src/dialogs/config-flow/` (`step-flow-guidance.ts` new, `dialog-data-entry-flow.ts`), `frontend/src/panels/config/integrations/dialog-yaml-integration.ts`, `dialog-add-integration.ts` | The guided setup page and wizard, the ways into it, and a guidance note in setup dialogs. |
| `frontend/src/common/locks/`, `frontend/src/components/locks/` (new), `frontend/src/components/page/ha-page-tool-panel.ts`, `frontend/src/components/appearance/ha-appearance-tools.ts` | Element locks with their own credentials, the lock wizard, prompt, keypad and list; the element menu opens by touch and hold and scrolls on a phone. |
| `frontend/src/panels/config/personal/` (new), `frontend/src/common/preferences/` (new), `frontend/src/common/sound/` (new), `frontend/src/layouts/home-assistant-main.ts` | The personal settings page, its stored preferences applied at start, and action sounds. |
| `frontend/src/components/ha-sidebar.ts` | A Developer tools item above Settings. |
| `frontend/src/components/media-player/ha-media-player-browse.ts`, `frontend/src/panels/config/tools/event/event-subscribe-card.ts` | Their search and filter fields use the pattern workbench. |

| `core/homeassistant/components/analytics/` (reduced to a no-op; `http.py`, `config_flow.py`, `const.py`, `strings.json` removed), `core/homeassistant/components/onboarding/` (`const.py`, `__init__.py`, `views.py`), `core/homeassistant/generated/labs.py`, `config_flows.py`, `core/homeassistant/bootstrap.py`, their tests | Nothing is sent to the upstream analytics service and first-run setup has no analytics step. Stored preferences from earlier builds still load. |
| `supervisor/supervisor/utils/sentry.py`, `config.py`, `core.py`, `bootstrap.py`, `api/supervisor.py`, their tests | Crash reporting and diagnostics are off and cannot be turned on. |
| `core/homeassistant/components/problem_log/` (new), `core/tests/components/problem_log/` (new), `frontend/src/panels/config/problem-log/` (new), `frontend/src/data/problem_log.ts` (new) | Warnings and errors are written, with private values removed, to a Git repository at `<config>/problem_log/` and listed on a page. Loaded by default. |
| `frontend/src/onboarding/`, `frontend/src/panels/config/labs/ha-config-labs.ts`, `logs/dialog-system-log-detail.ts`, `integrations/ha-config-integration-page.ts`, `info/ha-config-info.ts`, `integrations/integration-panels/zwave_js/zwave_js-config-dashboard.ts`, `frontend/src/panels/my/ha-panel-my.ts`; removed `frontend/src/components/ha-analytics.ts`, `frontend/src/data/analytics.ts`, `system_log_report.ts`, `frontend/src/common/url/github.ts`, the analytics settings pages | Report, feedback and analytics entries removed from the interface; where a report button stood, a link to the problem log. |
| `frontend/src/common/vocabulary/`, `frontend/src/components/wording/` (new), `frontend/src/panels/profile/ha-personal-wording-card.ts` | A celebration and sounds when a wording file is applied or refused. |
| `frontend/src/panels/config/storage/`, `hardware/`, `network/`, `core/ha-config-section-general.ts`, `tools/state/`, `tools/action/`, `tools/template/`, and the everyday panels under `frontend/src/panels/` (home, energy, map, logbook, history, todo, calendar, light, climate, security, lovelace cards) | Pages drawn to their boards on canvases 01 and 06. |
| `frontend/src/components/phone/` (new), `frontend/src/components/ha-page-tabs.ts`, `ha-accessibility-tools.ts`, `frontend/src/components/support/` (new), `frontend/src/dialogs/generic/`, `frontend/src/components/ha-two-key-confirm.ts`, `frontend/src/util/show-error-toast.ts` (new) | The phone bar and sheet of open pages, the support desk, replacements for blocking browser boxes and the two-step confirmation. |

## Added later on 10 November 2026

| File | Change |
| --- | --- |
| `core/homeassistant/components/passkey/` (new), `core/tests/components/passkey/` (new), `core/homeassistant/bootstrap.py` | Passkey sign-in beside the password, added to the default integrations. `frontend/src/auth/ha-passkey-login.ts`, `frontend/src/panels/profile/ha-passkeys-card.ts`, `frontend/src/data/passkey.ts` (new) draw the sign-in button and the profile card. See `docs/features/access/passkeys.md`. |
| `core/homeassistant/components/google_setup/` (new), `core/tests/components/google_setup/` (new), `frontend/src/panels/config/google-setup/` (new), `frontend/src/data/google_setup.ts` (new), `core/homeassistant/bootstrap.py` | One-time Google setup. See `docs/features/setup/google-setup.md`. |
| `core/homeassistant/components/dashboard_repos/` (new), `core/tests/components/dashboard_repos/` (new), `core/homeassistant/components/default_config/manifest.json`, `frontend/src/panels/config/dashboard-history/` (new), `frontend/src/data/dashboard_repos.ts` (new) | A Git repository for every dashboard and every tab, with history, restore, remote and push. See `docs/features/dashboard-history/README.md`. |
| `frontend/src/panels/lovelace/import-export/` (new), `frontend/src/panels/config/dashboard/`, `frontend/src/panels/maintenance/` | Editable copies of built-in dashboards, dashboard export and import by drop with a summary. See `docs/features/dashboards/edit-export-import.md`. |
| `core/homeassistant/components/minecraft_manager/` (new), `core/tests/components/minecraft_manager/` (new), `frontend/src/panels/config/minecraft/` (new), `frontend/src/data/minecraft_manager.ts` (new), `core/homeassistant/bootstrap.py` | Minecraft server definitions with a guided form; starting servers is not built. See `docs/features/minecraft-server/README.md`. |
| `core/homeassistant/components/ollama_suite/` (new), `core/tests/components/ollama_suite/` (new), `frontend/src/panels/config/ollama/` (new), `frontend/src/data/ollama_suite.ts` (new), `core/homeassistant/bootstrap.py` | Read-only view of Ollama servers and models. See `docs/features/ollama/README.md`. |
| `frontend/public/static/help/` (new), `frontend/src/components/help/` (new), `frontend/src/util/documentation-url.ts`, `frontend/build-scripts/sync-help-articles.mjs` (new), `frontend/build-scripts/help-articles-convert.mjs` (new), `frontend/landing-page/src/` | Help links open bundled copies of the documentation inside the interface, including on the sign-in and landing pages. The licence notice is `frontend/public/static/help/LICENSE-NOTICE.md`. See `docs/features/help-and-privacy/offline-help.md`. |
| `frontend/src/panels/config/tools/converter/` (new), `frontend/src/common/converter/` (new), `frontend/src/panels/config/tools/drawing/` (new), `frontend/src/common/drawing/` (new), `tools-router.ts`, `ha-panel-tools.ts` | The Convert and Drawing tabs under Tools. |
| `frontend/src/panels/config/identity/` (new), `frontend/src/common/identity/` (new), `frontend/src/panels/config/release-notes/` (new), `frontend/src/panels/maintenance/`, `frontend/src/panels/notfound/` (new), `frontend/src/layouts/` (`ha-init-page.ts`, `hass-error-screen.ts`, `hass-loading-screen.ts`, `hass-not-found-screen.ts`) | Name and logo, release notes, the maintenance page, the not-found screen and the redrawn status screens. |
| `frontend/src/common/language-mode/`, `common/playful/`, `common/narration/`, `common/preferences/` (`one-thing.ts`, `attention-modes.ts`), `translations/yue-own.json`, `frontend/src/panels/config/personal/` | Language modes, playfulness, the on-device narrator, School mode, one thing at a time and attention modes. See `docs/features/language-and-voice/`. |
| `frontend/src/panels/config/automation/` (`ha-automation-status-bar.ts`, `motion-styles.ts`, `motion-helpers.ts`, `run-helpers.ts`, `automation-check.ts`), `frontend/src/panels/config/script/ha-script-editor.ts`, `frontend/src/components/ha-expansion-panel.ts` | Choose step test and run, editor motion, status bar and enable switch, the script editor, and expansion panels that complete directly under reduced motion. |
| `frontend/src/dialogs/more-info/`, `frontend/src/dialogs/config-flow/`, `frontend/src/onboarding/`, `frontend/src/panels/config/backup/`, `frontend/src/panels/my/` | Redrawn entity dialogs and shared state controls, setup dialogs that check fields as you type, first-run setup without cloud restore or outside links, the backup encryption default, and link confirmation. |
| `core/homeassistant/components/guided_setup/`, `frontend/src/panels/config/guided-setup/` | Guided setup with drawn fields for 223 of 240 integrations. |
| `frontend/src/panels/config/notifications/`, `frontend/src/layouts/hass-tabs-subpage-data-table.ts`, `frontend/src/components/data-table/ha-data-table.ts`, `frontend/src/common/page/export-page.ts` | Notification history, the selection bar, the header checkbox keeping hidden selections only where a page opts in, and export in a tab-separated format. |
| `.github/workflows/release.yml` | A push is compared with the last build that published images, not with the previous commit, so a documentation-only push on top of unbuilt code still builds that code. |
| `.github/workflows/release.yml`, `scripts/ci/check-release.py` (new) | No release exists until every build job of the run has succeeded. Jobs stage their files as workflow artifacts; a final `publish` job creates one normal release, reads it back, checks every file and size, and only then moves the update feed; any failure removes the release and its tag. The release waits for the operating system images. Runs are queued one at a time (workflow-level concurrency, no cancelling of a started run). Container images are still pushed by their own jobs, so an image tag can exist for a build that never becomes a release. |
| `deploy-assistant/` (new), `.github/workflows/deploy-assistant.yml` (new) | The Deploy Assistant and its release workflow; see `deploy-assistant/README.md` and `deploy-assistant/FEATURES.md`. |

## Added on 12 and 13 November 2026

| File | Change |
| --- | --- |
| `core/homeassistant/components/recorder/storage_usage.py` (new), `core/homeassistant/components/recorder/websocket_api.py` | Two administrator-only websocket commands, `recorder/storage/overview` and `recorder/storage/entity`: database size, table size, growth, the biggest entities and rows per day, run in the recorder executor with bounded limits. |
| `core/homeassistant/components/recorder/entity_options.py` (new), `entity_rules.py` (new), `__init__.py` | Per-entity recording rules: `recorder/entity_options/get` and `set` (administrators only) with `recording_disabled`, `min_interval` (0 to 3600 seconds) and `always_on_change`, kept in `.storage/recorder.entity_options` and applied at once. The recorder consults an in-memory rule set beside the YAML filter, which stays authoritative. A change to a different value is recorded at once unless `always_on_change` is off. |
| `core/homeassistant/helpers/config_validation.py` | `editor_locked` is accepted and dropped on automation steps, so a step locked in the editor still validates and runs. |
| `core/homeassistant/components/marketplace/upload.py` (new), `upload_archive.py` (new), `strings.json`, `__init__.py` | An administrator-only endpoint, `POST /api/marketplace/upload`, that places an item from an uploaded ZIP archive: size, entry-count, unpacked-size and ratio limits, no `..`, absolute or drive paths, symlinks, encrypted entries or ZIP64, built-in integration domains refused, and nothing it did not create is overwritten. |
| `frontend/src/data/marketplace/` (`archive-zip.ts`, `archive-detect.ts`, `archive-upload.ts`), `frontend/src/panels/marketplace/` | The browser side of Add from a file: reads the archive's directory, detects the item by marker files and shows the "Repository found" dialog. |
| `frontend/src/data/dashboard-visibility.ts`, `data/presentation-roles.ts`, `data/frontend.ts` | Visibility conditions and presentation roles kept in the shared frontend settings (`dashboard_visibility`, `default_panel_overrides`); roles are evaluated in the browser only. No core dashboard record is changed. |
| `frontend/src/panels/config/automation/tools/`, `frontend/src/panels/lovelace/editor/tools/`, `frontend/src/panels/config/storage/`, `frontend/src/panels/config/core/`, `frontend/src/panels/config/dashboard/`, `frontend/src/layouts/tool-pill-order.ts` (new), `frontend/landing-page/` | Automation and dashboard tools, the Storage page, the navigation pane and tool pill, the "preparing" page. |

## Added on 13 November 2026 (batches 52 to 54)

| File | Change |
| --- | --- |
| `core/homeassistant/components/wall_tablet/` (new: `__init__.py`, `manifest.json`, `services.yaml`, `strings.json`), `core/homeassistant/components/default_config/manifest.json` | A system integration for wall tablets, in the default set: websocket commands to announce, list, command and forget a tablet, and the services `wake`, `sleep`, `reload` and `navigate` (a path starting with two slashes is refused). Run for real on a throwaway instance. |
| `core/homeassistant/components/energy/data.py`, `websocket_api.py` (`colors`) | A colour per energy source and device, stored with the preferences; a value that is not a colour is refused. Saved, read back and cleared on a throwaway instance. |
| `core/homeassistant/helpers/config_validation.py` | `editor_group` is accepted and dropped on triggers, so a trigger placed in a group in the editor still validates and runs. |
| `core/homeassistant/components/frontend/helpers.py` (web app manifest) | Four shortcuts are listed in the web app manifest. |

## Notes from the move to core 2026.11.2 and frontend 20261028.6 (19 November 2026)

| File | Change |
| --- | --- |
| `frontend/src/components/data-table/ha-data-table.ts` | Upstream replaced the per-group action slots with a `renderGroupActions` function. The sticky group header keeps this project's `_modeLocalize` and passes the new function. |
| `frontend/src/layouts/hass-tabs-subpage-data-table.ts` | The slot pass-through and its observer are gone, as upstream; this project's empty-action slot, tool-row fitting and phone chip row fade are kept. `disconnectedCallback` keeps only this project's clean-up. |
| `frontend/src/panels/config/automation/ha-automation-picker.ts` | Category group actions are passed as `renderGroupActions`, as upstream; the filter chip menus stay. |
| `frontend/src/panels/config/scene/ha-scene-dashboard.ts` | Unchanged: this page is drawn by this project without the grouped table, so the upstream category group actions do not apply to it. |

## Notes from the move to core 2026.11.3, frontend 20261028.8 and supervisor 2026.11.1 (30 November 2026)

| File | Change |
| --- | --- |
| `frontend/src/components/ha-web-rtc-player.ts` | Upstream now cleans the stream up at once when a companion app is hidden, using `isExternal`. That behaviour and its import are kept; this project's own state panel (buttons in place of the upstream alert) stays. |
| `frontend/src/panels/config/integrations/integration-panels/mqtt/mqtt-subscribe-card.ts` | Upstream narrowed and centred the card and changed the form padding. This project's card is laid out by its own page, so its own rules stay; only `direction: ltr` remains. |
| `supervisor/supervisor/api/__init__.py` | Upstream registers the CLI, Observer, Multicast, DNS and Audio plugins through one helper, so the `APICli` import is gone. The helper and plugin imports are taken; this project's `cloud_host` API is unchanged. |
| `supervisor/supervisor/api/backups.py` | Upstream schedules a location reload as a job. Its `JobSchedulerOptions` import is added; this project's backup exceptions and `LANDINGPAGE` import stay. |
| `supervisor/supervisor/backups/manager.py` | Upstream moved the backup job names to constants and schedules reloads as jobs. Its imports are added; this project's `LANDINGPAGE` handling stays. |

## Notes from the move to Core 2026.12.0, Frontend 20261125.5 and Supervisor 2026.12.0 (4 December 2026)

| Area | Reconciliation |
| --- | --- |
| Core onboarding, analytics and Marketplace | Keep backup-restore status and the local analytics no-op. Keep the Marketplace update flow independent of the removed warning acknowledgement. |
| Core Energy and automation validation | Store both gas-device preferences and custom statistic colors. Keep editor lock and grouping metadata handling with the upstream schema changes. |
| Core Supervisor interface | Preserve the signed-in user's binding for backup-free downgrade passes alongside the upstream dedicated, permission-checked ingress endpoints. |
| Frontend selectors and automation editors | Preserve regular-expression filtering, clearable empty states, language-mode labels and editor layouts while adopting upstream typed list selection and structured validation. |
| Frontend Energy and cover controls | Keep the Energy overview, color preferences and section links. Carry the local presentation and accessible copy into the new linked editors and cover controls. |
| Frontend restore and dashboard dialogs | Preserve local restore and dashboard-copy flows. Copying a dashboard also rewrites links to its new path. |
| Frontend distribution requirements | None since Core 2026.12.3: upstream asks for Frontend 20261125.7, the vendored release, so installation resolves the wheel built from this repository without a local pin. |
| Buildroot Go downloads | Use the upstream configurable proxy. Its default keeps this project's previous official mirror and direct fallback. |

The original OS 18.5 Buildroot pin and this project's later maintenance-branch pin are recorded
separately in [UPSTREAM.md](../UPSTREAM.md).

## Notes from the move to Core 2026.12.2 and Supervisor 2026.12.3 (10 December 2026)

A critical security release: Core 2026.12.2 replaces orjson with the patched meteorjson.
Every upstream file merged without a hand merge except `supervisor/tests/conftest.py`, where both
sides added an import. The interface is unchanged; Frontend stays at 20261125.5.

| Files | Change |
| --- | --- |
| `core/homeassistant/components/homeassistant_alerts/` (`__init__.py`, `const.py`, `coordinator.py`, `manifest.json`, `strings.json`; `services.py`, `services.yaml`, `icons.json` new), `core/tests/components/homeassistant_alerts/test_services.py` (new) | Show urgent notification, Clear urgent notification and Check for alerts now actions. An urgent notification is a critical, persistent repair plus an `error.`-ranked notification. Alert refreshes only touch ids that do not start with `urgent_`. A published alert about Home Assistant itself with a fixed version is raised as critical with the `urgent_update` text. |
| `frontend/src/components/action-editors/domains/system.ts`, `frontend/src/components/action-editors/inventory.ts` | Forms for the three actions in the action editor. |

## Notes from the move to Frontend 20261125.6 (15 December 2026)

A Frontend patch release on the same Core 2026.12.2. The upstream difference touched
`src/components/ha-tree-indicator.ts`, `src/components/map/ha-entity-marker.ts`,
`src/panels/config/integrations/integration-panels/matter/dialog-matter-add-device.ts` and
`pyproject.toml`; none of them carries a change of this project, so all four merged without a
hand merge. Core's manifest, package constraints and generated requirements, and the generated
icon list version in `core/packages/pylint-home-assistant`, now name 20261125.6 so installation
resolves the wheel built from this repository.

## Notes from the move to Core 2026.12.3, Frontend 20261125.7 and Supervisor 2026.12.4 (21 December 2026)

Patch releases. Core's four Frontend pins took the upstream value 20261125.7, so this project no
longer carries a Frontend pin of its own. Frontend's difference touched files this project does
not change and merged cleanly. Supervisor 2026.12.4 reports a missing OS update bundle as an
unknown version; upstream does this by passing the version into the bundle download, which this
project calls from `update()` because it also installs bundles from a drive, so the version is
passed there. `tests/api/test_os.py` keeps both sides' imports.

## Build-time stamping (not committed)

`scripts/ci/set-versions.py` writes the build number into `core/homeassistant/const.py`,
`core/pyproject.toml` and `operating-system/buildroot-external/meta` inside the build
runner. The committed files keep the upstream version numbers.
