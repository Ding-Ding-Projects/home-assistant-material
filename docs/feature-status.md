# Feature status (record to 13 November 2026)

**This file is no longer the current state.** It was last brought up to date on 13 November 2026
(through batch 54) and is kept as the row-by-row record of that time, because many rows name the
evidence and the code in more detail than anywhere else. For the current state read:

- [`../ROADMAP.md`](../ROADMAP.md): the checklist of every item, with `[x]` only for what was seen
  working in a real build or a real run. This is the authoritative state.
- [`../HANDOFF.md`](../HANDOFF.md): what is live, what is published and being verified, what is on
  main and not built, known faults and next steps. Its newest section is at the top.
- [`features/`](features/README.md): one file per feature, each with its own verification section.

Where a row below and those files disagree, those files are newer.

## Current state at a glance, 18 November 2026

- The hosted instance runs build 2026.11.1.524, built from `c9e3a5e67`. It was verified before it
  went live by a page-load pass (0 page errors in four modes) and a real update run on a
  throwaway full hosting copy.
- Build 2026.11.1.525, built from `44d5a60e5`, is published and being verified; it is not live.
- `6db767de3` (state words following the language mode, and ten small fixes) is on main and in no
  build.
- A release for `a3cb56d37` (the integration commit that carries `6db767de3` and everything after
  it) was dispatched on 18 November and is being built and verified; it is not live.
- The design is 616 boards on 40 canvases in `../design/canvases/` (counted from the folders on
  18 November 2026).

**How the rows below are worded.** Every row starts with one of these words, followed by one sentence of evidence and where the code
lives.

| State | Meaning |
| --- | --- |
| Built and seen in a running build | The feature was opened or driven in a running instance (a published image, a container made from these files, or the frontend served from this repository). |
| Built, exercised on a running copy | A server part whose commands were really driven on a running copy; no interface was involved, or the interface was not seen. |
| Built, not yet seen in a running build | The code is in the repository and passes lint, the type check and unit tests where they exist, but nobody has opened it in a running build. |
| Partly built | Some of the board or contract is built; the row says what is missing. |
| Designed | Only a board exists in `design/`. |
| Not started | Nothing exists, not even a board. |
| Not applicable | The product has no use for it. |

A "seen" claim for work done on 10 November 2026 is limited to the list directly below. Rows
that were seen working in an earlier pass keep their screenshot named in the row; changes made
since then to the same feature are stated as not yet seen.

## Seen or driven in a running build on 10 November 2026

- The About page.
- The first-run Welcome screen (it still showed upstream items: a cloud restore and outside
  links; the fix is in source and has not been seen).
- The dashboards settings page and its Add dashboard dialog, at phone width.
- Dashboard edit mode on a dashboard that had been created.
- "Edit cards and layout" on Overview making an editable copy, at phone width: the confirmation,
  the question about the default page and the copy opening. Opening the copy straight in edit
  mode was broken and is fixed in source; the fix has not been seen.
- The welcome banner covering the Overview header at phone width. The fix is in source; it was
  confirmed live only by applying the same rule inside the open page.
- Google setup server commands: status, and a bad key refused without being echoed or logged.
- Dashboard history server commands: two saves, history, restore, and deleting an archived history.
- Passkey server tests: 143 passing in a running copy. No real authenticator was used.
- The four, then five, new integrations (passkey, Google setup, dashboard history, Minecraft
  manager, Ollama suite) loading at start without errors.

Everything else built on 10 November 2026 is "not yet seen in a running build".

## Seen in a running build on 11 November 2026

Seen in build 2026.11.1.96, on a throwaway copy, at 390 px wide:

- The Marketplace list scrolls with its group header pinned at the top. Before the fix the list
  opened a blank band and showed the group name twice (commit `f86ff751a`).
- On the Personal settings page the preview scrolls away and only the group chips stay pinned.
- The accessibility panel's rows no longer overlap. In that build its text size "+" button wrapped
  onto its own line; the fix for that is in batch 19 and has not been seen.

Everything else added in batches 18 and 19 and in the dashboard tools commit is "not yet seen in a
running build" unless the next section lists it, including the "Add media" fix reported broken on
an iPhone (fixed in source only).

## Seen in a running build on 11 November 2026, builds 103 and 106

Seen in build 2026.11.1.103, on a throwaway copy, in a headless browser at 390 px wide, signed in
with a generated test account:

- The file converter: its categories show Ready and none shows "Unavailable".
- The support page.
- The Minecraft servers page with no server (its empty state).
- The profile security page with the authenticator card.
- The Ollama page with no server (its empty state).
- The updates page.
- Media sources.
- The dashboard history overview, with its search field and correct plural forms. One defect was
  seen there (a tab's version count wrapped onto two lines); it is fixed in commit `5fbf6d91b` and
  the fix has not been seen.
- The voice assistants page, with no promotion of the paid cloud service.

Seen in build 2026.11.1.106 the same way: the Permanent record page (status Recording, counts, one
day listed).

Seen on the hosted instance (build 106) by running it, not in a browser: the activity record
created its repository and its first day file.

Seen or run for real on 11 November 2026, in build 106 on a throwaway copy with a headless
browser at 390 px wide: the expanded menu's rows measure 48 px; in the media Manage dialog
pressing "Add media" opened a file chooser, an uploaded picture was listed and was on disk,
and a new folder was created; the version picker opened, listed the versions and a chosen
version produced a compare. The Ollama pages and test chat were run against a real Ollama
server, and the Minecraft manager against a real SSH and Docker host (a throwaway container
with its own Docker engine); see their feature pages. That run found the Paper version list
address retired by its service, fixed in batch 24.

Seen or run for real on 11 November 2026 in build 109, at 390 px wide with a headless browser:
the save bar in the automation, script and scene editors (Saved, Unsaved changes, Saved);
schedules (a rule made, applied and kept after a reload); the converter (zip, tar, gzip, PDF,
DOCX and WAV conversions each produced a real file); the embedded page panel's reload and its
slow-page notice; a finished entry in the activity tray with Open, Undo and Dismiss; the Ollama
models table scrolling sideways with no word broken, and a download failing cleanly when the
server was stopped part way; passkeys with a browser virtual authenticator (add, sign in
without the password, remove, clean failures); Enter confirming the New folder prompt; and the
Minecraft version lists refreshing for real, with vanilla 1.21.8 starting.

Not seen in any browser, as of build 109: the update install progress and recovery card during a real install.
The build 109 operating system image was booted in a virtual machine on 11 November 2026 and
its Updates page offered nothing, because the update feed still names operating system 18.5.71:
the operating system jobs of builds 111 and 114 failed when an outside Go module host refused
connections, and those of 110 and 113 were cancelled by newer pushes. Closed by the owner's
decision on 11 November 2026 without a device check: "Add media" on a real iPhone (seen working
in a headless browser in builds 106 and 109) and a passkey on a hardware key or phone (run with a
browser virtual authenticator). Seen in build 113: an activity tray entry while running (a real
model download with its progress bar, Cancel and Open), finishing, and cancelled from the tray;
the download stops by design when its page is left, and the entry says so. The three batch 25 changes were run in build 111 on a throwaway
copy: through the manager on a real SSH and Docker host, vanilla 26.3 and Paper 26.3 started on
the Java 25 image, 1.21.8 on Java 21, 1.20.1 on Java 17 and 1.16.5 on Java 8, each with the
server's own "Done" line and the right image named on its page; with the Ollama server stopped
the Models section said no server is answering, and listed models again once it was back; the
"Page not showing?" button showed its explanation on a page that refuses framing, Dismiss and
Reload cleared it, and the toolbar fitted at 390 px wide.

## Batches 41 to 54, 12 and 13 November 2026

Published build 371 (batches 47 to 49) was viewed in a headless browser: 80 pictures (24 pages,
light and dark, wide and phone), no sideways overflow, and the live instance moved to it at 01:02
Toronto time on 13 November. Build 368 (batch 46) was viewed wide in the light theme. Build 348
(batch 45) was viewed at 1440 and 390 px. Build 401 (batch 50) was viewed in the light theme wide
and the dark theme at phone width, with no page errors: the storage page draws its ring, facts and
biggest entities, and the build stamp is in 24-hour form. The live instance was on core
2026.11.1.401, healthy and supported, at 01:42 Toronto time on 13 November. Batches 52 to 54 were
not viewed. Only the parts named as seen below were seen; everything else in these batches is
unit tested and not seen in a browser. Where a server part was run for real on a throwaway
instance, the row says so.

Seen in published build 371: the greeting and the "Needs you" card on the home page, the pane's role
line and tools menu, the page menu last in the tool pill, one title block with a summary on
Devices, the motion editor page, the floating phone bar, and card rows with round select marks.
Seen in build 348: the tool pill on settings sub-pages and the automation editor, one bar and one
Save in the automation editor, and the floating pill bottom bar with Settings and its count.
Seen wrong in published build 371 and still open: "Notifications" in the pane sits off centre,
the welcome banner is cut at the top edge on a wide home page, and one page error (`this._layoutElement.setConfig is not a function`) once in 80 page loads on a
built-in overview page, not reproduced on other passes.

| Feature | State | Evidence and where |
| --- | --- | --- |
| Design foundation: kit colours, tertiary tone, container pairs, soft shadows, motion tokens, 28 px cards (batch 42) | Built, not yet seen in a running build | Viewed in light and dark at 1440, 390 and 320 px in build 347: 14 pages, no page errors, no sideways overflow. Not done: per-row entrance animation, hover lift on cards. Dark contrast of the new tones, custom themes, high contrast and right to left still need a browser. |
| Navigation pane as the default shell (batches 41, 45, 46) | Built, partly seen in published build 371 | The floating pane with role line and tools menu was seen. Docks other than left, collapsed pane, toggle off, right to left and both-languages mode were not seen. The edge is stored as `pageTabsEdge`. `docs/features/interface/navigation-pane-and-tool-pill.md`. |
| Floating tool pill, page menu last, one title block with a summary line (batches 45 to 47) | Built and seen in published build 371 | On Devices and settings sub-pages. Not built: large title and breadcrumb on dashboards beyond the segmented views row. |
| Phone shell: floating bar, quick tools, pages as cards, tools folding into More (batches 45, 48, 49) | Partly built | The floating bar and card rows with round select marks were seen in published build 371. The More sheet, quick tools, touch picking and bottom sheets are not seen. Not built: the grid and edit icons at the top of phone pages, the three discovery browsers as one page. `docs/features/interface/phone-shell.md`. |
| 24-hour time by default, 24-hour build stamp (batches 46, 50, 52) | Built and seen in build 401 | The 24-hour default was live in build 368. The build stamp used the 12-hour clock in 371 and is in 24-hour form in 401. The session clock chip in 24-hour form (batch 52) is not seen. |
| Visibility conditions for views and dashboards (batch 46) | Built, not yet seen in a running build | Conditions are kept in `dashboard_visibility`, evaluated in the browser. `docs/features/dashboards/visibility-roles-and-default-dashboards.md`. |
| Presentation roles, "Who can see this", view-only level (batches 47, 48) | Built, not yet seen in a running build | Roles change what is shown and are not access control. Same article. |
| Default dashboards per kind of device (batch 47) | Built, not yet seen in a running build | `default_panel_overrides` in the shared frontend settings. Same article. |
| Automation tools: flow, trace, simulator, replay of a recorded day, conflicts, plain language, steps and locks, variables, blueprint maker, health, week ahead, entity swap, breakpoints, test cases with coverage (batches 44, 48) | Built, not yet seen in a running build | `docs/features/automations/automation-tools.md`. |
| Lock on automation steps (`editor_locked`) | Built, server call run for real on a throwaway instance | Steps carrying `editor_locked` validate. The pytest files could not run on this machine. `core/homeassistant/helpers/config_validation.py`. |
| Live states on automation rows (batch 47) | Built, not yet seen in a running build | Each trigger and condition shows its entity's state; a condition says whether it passes now, throttled. |
| Dashboard editor tools: screens, layout and resize, visibility, interactions and tap feedback, style, state simulator, entity inspector, accessibility scan, wall panel, card library and card files, performance, checkpoints and diff (batches 44, 48) | Built, not yet seen in a running build | `docs/features/dashboards/dashboard-editor-tools.md`. Not built: free pixel layout, per-gesture animation, share as an extension. |
| Pop-up cards, card styling tab, history compare (batches 47, 48) | Built, not yet seen in a running build | `docs/features/dashboards/popups-styling-and-history-compare.md`. |
| Scenes edited on paper with Preview; raw editor Go to line, status bar and Replace entity (batch 47) | Built, not yet seen in a running build | `docs/features/interface/scenes-and-raw-editor.md`. |
| Storage usage: measured size, growth, biggest entities, per-entity view (batch 48) | Built, server calls run for real; page seen in build 401 | `recorder/storage/overview` and `recorder/storage/entity` returned real figures and refused a limit of 9999. The page said it could not be read in build 371; in build 401 (batch 50 fix) it draws its ring, facts and biggest entities. The per-entity view and the purge were not driven. |
| Recording rules per entity (batch 49) | Built, server call run for real on a throwaway instance | Switching an entity off and on, a minimum interval and the 3601 second refusal were driven with two test sensors. pytest has not run on this machine. `docs/features/interface/storage-usage-and-recording-rules.md`. |
| Motion editor under Personal settings (batch 48) | Built and seen in published build 371 | `docs/features/interface/motion-editor.md`. |
| Help page and guidance notes (batch 48) | Built, not yet seen in a running build | `docs/features/help-and-privacy/help-page-and-guidance-notes.md`. |
| Progress with the failed step, Start again and Copy details for app jobs; Extensions page with recorded consent (batch 48) | Built, not yet seen in a running build | Not built: resuming an app job part way (the Supervisor cannot), enabling or disabling a resource. `docs/features/interface/extensions-and-job-progress.md`. |
| Select by rule in every settings list (batch 50) | Built, not yet seen in a running build | `docs/features/interface/select-by-rule.md`. |
| Add from a file (ZIP) in the Marketplace (batch 51) | Built, server endpoint run for real on a throwaway instance | An archive without `.git` was placed, a repeat replaced it, and a wrong path, a `../` entry, a built-in domain and a non-archive were each refused. Dialog not seen. `docs/features/marketplace/add-from-a-file.md`. |
| Scan a tag (batch 46) | Built, not yet seen in a running build | Not tried with a real tag; iPhone browsers have no reader. `docs/features/interface/scan-a-tag.md`. |
| "Needs you" card; lights, security, energy and climate page tops; number tiles on protocol pages (batches 46, 48) | "Needs you" seen in published build 371; the rest built, not yet seen | `docs/features/interface/everyday-page-tops-and-needs-you.md`. Analytics switches are not built (analytics is deliberately a no-op). |
| Pattern workbench: step trace, Python and PCRE import, search in files, encodings (batches 46, 48) | Built, not yet seen in a running build | Searching the instance's own files is not built (needs a server call that reads files; the owner decides). `docs/features/tools/pattern-workbench-additions.md`. |
| A lock on one appearance value; several pages locked at once (batch 48) | Built, not yet seen in a running build | `docs/features/access/appearance-value-lock.md`. |
| Two-key confirmation with no typed word on any device (batch 52); titles of confirmation dialogs wrap | Built, unit tested, not seen in a browser | The owner decided that the confirmation is the two keys and the slider on every device and that nothing is typed; the typed-word form from batch 48 is out of use. `docs/features/interface/scenes-and-raw-editor.md` and `storage-usage-and-recording-rules.md` were corrected. |
| Release notes with the update time (batch 52) | Built, not seen | An "Updated:" line gives the Toronto time and UTC. |
| Automation editor fast mode, trigger groups, Relationships tool and "From ..." chips, Simple, Advanced and YAML levels (batch 52) | Built, unit tested; trigger group validation run for real on a throwaway instance | A collapsed branch no longer builds its children, long lists draw 40 rows at a time, and a synthetic 530-row configuration built 5 rows with its branches closed (a unit test). `editor_group` on triggers validates on the server. The interface is not seen. `docs/features/automations/automation-tools.md`. |
| "Add a step here" between steps; keys T, C and A (batch 54) | Built, unit tested, not seen in a browser | Inserts at that position in the root and nested lists, joins a trigger group when placed inside one, respects fast mode and folded groups. Keys apply in the visual editor only, not in fields or dialogs, and only when keyboard shortcuts are on. Ctrl Shift F was not rebound. |
| String builder for template text fields (batch 53) | Built, 14 model tests, not seen in a browser | "Build text" on action text fields and the template editor; live server preview; round trip. `docs/features/interface/string-builder.md`. |
| Performance diagnostics and offline cache health (batch 52) | Built, unit tested, not seen | Settings, System, Performance with real timings and a Fix where a stored dashboard can change; an offline cache page with counted stalls and a reset. `docs/features/interface/performance-and-offline-cache.md`. |
| Multi-select, shared clipboard, duplicate, Dashboards card, swiping between dashboards (batch 52) | Built, unit tested, not seen | Selecting many cards works in sections views. `docs/features/dashboards/multi-select-clipboard-and-duplicate.md`. |
| Light card sliders, energy colours per source and device, rainbow that opens the full colour picker (batch 52) | Built, unit tested; energy colours run for real on a throwaway instance | `colors` in the energy preferences saved, read back and cleared, and a value that is not a colour was refused. Cards not seen. `docs/features/dashboards/light-sliders-energy-colours-and-colour-picker.md`. |
| Wall tablet mode and the `wall_tablet` integration (batch 52) | Built; commands and services run for real on a throwaway instance; interface not seen | The instance started with the integration loaded and its four services; list, command and forget answered and a path starting with two slashes was refused. `docs/features/interface/wall-tablets.md`. |
| Setup forms in two columns with step chips; accessible entity picker (batch 52) | Built, unit tested, not seen | The picker had six defects fixed. |
| Notes on devices and entities (batch 52) | Built, unit tested, not seen | Kept in the shared frontend settings under `registry_notes`. `docs/features/interface/device-and-entity-notes.md`. |
| The list of an editor's own key bindings (batch 52) | Built, unit tested, not seen | A shortcut list inside the editor. |
| Sidebar names and default pages, outside link choice, quick bar pins and recents (batch 52) | Built, unit tested, not seen | `docs/features/interface/sidebar-links-and-quick-bar.md`. |
| Dark mode readability check (batch 52) | Built, unit tested, not seen | `docs/features/help-and-privacy/dark-mode-readability-check.md`. |
| Web app manifest shortcuts (batch 52) | Built; run for real on a throwaway instance | The manifest listed four shortcuts. |
| Phone home-screen widgets and car actions; a step total in setup forms; a per-field connection check in setup forms; lazy loading switches; the board's Ctrl Shift F row | Not built | Widgets and car actions need the native phone apps, which are not in this repository. The Ctrl Shift F row would not be true, because the key is not rebound. For the step total, the per-field connection check and the lazy loading switches, the record of the batch does not give a reason beyond the owner-side limits of what the setup flow and the card framework report; none was started. |
| Roles on tabs from a menu; the three discovery browsers as one page; resuming an app job; a pytest run for the new server code | Not built | Roles on tabs are not built. Discovery is still three addresses behind one tab strip. The Supervisor cannot resume a job. The Python on this machine lacks the product's packages, so the new server tests have not run here. |
| Local production builds | Not working | A local production build mounted into a container stays on the loading screen with no error (the application chunk loads and stops at an asynchronous locale data chunk), while published builds of the same source load. Not solved; local builds are not a usable preview. |

## What was checked for batches 20 to 23 (commits `d68fda3b1`, `88b36b5d8`, `ba7a6a431`, `e0f2d7235`, `5fbf6d91b`)

Checked, and how:

- The frontend type check is clean.
- 5,401 frontend tests pass; the baseline of 3 failing tests and 46 test files that do not load is
  unchanged.
- Server tests in a Linux container: activity record 124 passed, automation and dashboard history
  157 passed, media source 141 passed, Ollama 88 passed. The media source tests were seen failing
  against the old code (19 failures) before the folder fix.
- The activity record was run on a throwaway copy across two restarts: it kept its first-version day
  file, wrote the new chunk and committed at shutdown. On the hosted instance it created its
  repository and first day file.
- Builds 102 and 105 were skipped on purpose: 102 lacked the media folder safety fix and 105 had the
  first version of the activity record.

Not checked: see the list of what has not been seen in any browser in the section above. The
activity record can still lose entries in the ways `docs/features/activity-record/README.md` lists,
and the operating system image was built in build 109 after the two unit files were renamed (the generic virtual machine image and the Raspberry Pi 3 image; the Raspberry Pi 4 and 5 jobs of that build were cancelled by a newer push), and the build log shows both mount units enabled under their real names; that image was booted in a virtual machine on 11 November 2026 (first start finished, the supervisor reported healthy, and the journal shows both mounts made).

## What was checked for batches 18 and 19 (commits `8fa63f05d`, `f86ff751a`, `0d056629e`)

Checked, and how:

- The frontend type check is clean.
- 5,337 frontend tests pass; the baseline of 3 failing tests and 46 test files that do not load is
  unchanged.
- Server tests in a Linux container: media source 109 passed and Ollama 88 passed (batch 19);
  earlier on 11 November: passkey 143, Minecraft manager 217, frontend storage 36, automation and
  dashboard history 157.

Not checked:

- Update install progress and the recovery card, the Minecraft server page, Ollama unload, model
  details and test chat, the support page and bundle, the save bar in the automation, script and
  scene editors, the embedded page panel changes, media folder management, the "Add media" fix,
  the image upload button, hiding of the paid cloud service in the interface (the server
  integration is unchanged, by the owner's instruction), the new converter formats, the history
  search and version picker, the "Git remote" wording and the Cantonese additions.
- The "+" button fix in the accessibility panel (batch 19).
- The dashboard tools dialog (commit `cbefeaf48`, unit tests of its editing functions only).
- The operating system image was built in build 109 after the two unit files were renamed (the generic virtual machine image and the Raspberry Pi 3 image; the Raspberry Pi 4 and 5 jobs of that build were cancelled by a newer push), and the build log shows both mount units enabled under their real names; that image was booted in a virtual machine on 11 November 2026 (first start finished, the supervisor reported healthy, and the journal shows both mounts made).

## What was checked for the last batch of 10 November 2026 (commits `5b2c6af85` and `0d9dc73d4`)

Checked, and how:

- 623 server tests pass in a Linux container: passkey 143, Minecraft manager 217, Ollama suite 70,
  frontend storage 36, automation and dashboard history 157.
- The frontend type check is clean. 5,093 frontend tests pass; the baseline of 3 failing tests and
  46 test files that do not load is unchanged from before this batch.
- The production frontend container build completes with the processor cap.
- A plain `git clone` checks out on Windows 11.
- The changed server integrations load without errors in a running copy.

Not checked:

- None of the pages and components of that batch has been opened in a browser: the authenticator
  card, the activity tray and recovery card, schedules and shared defaults for personal settings,
  the information buttons, split panes and the filter pane resize, starting points for empty
  editors, appearance and wording saved to the instance, the changes to the import summary, and
  the archive list on the history pages.
- The operating system image was built in build 109 after the two unit files were renamed (the generic virtual machine image and the Raspberry Pi 3 image; the Raspberry Pi 4 and 5 jobs of that build were cancelled by a newer push), and the build log shows both mount units enabled under their real names; that image was booted in a virtual machine on 11 November 2026 (first start finished, the supervisor reported healthy, and the journal shows both mounts made).
- The new release workflow jobs have not run: attaching the Deploy Assistant, withdrawing a
  release that has no files, and publishing no release for a documentation-only push.
- `deploy-assistant\build.bat` was added by another lane and was not run by this work.
- The build fix has been run on one computer only; a second computer has not tried it.

## Product

| Feature | State | Evidence and where |
| --- | --- | --- |
| Release only when the whole run succeeded | Built, not yet seen in a running build | A final job creates the release, attaches every file, reads it back and then moves the update feed, only when every build job succeeded; runs are queued one at a time and a started run is not cancelled. Not run yet (`.github/workflows/release.yml`, `scripts/ci/check-release.py`). Operating system builds failed in builds 111, 114 and 115 on an outside Go module host; the build now asks the official mirror first, not proven. |
| Upstream sources in one repository | Built and seen in a running build | The published images are made from it; the pinned releases are listed in `UPSTREAM.md`. |
| Release on every push that changes the product, with a unique tag | Built and seen in a running build | Build 1 was verified through its container image; `.github/workflows/release.yml`. A push that changes only documentation or design files now publishes no release (see the next row). Before that, every push published one, which left 37 releases with no files at all; they existed because a push that built nothing still created a release and its tag. They were removed. |
| Release workflow: attach Deploy Assistant, withdraw an empty release | Built and seen in a running build | Observed: every release now carries the Deploy Assistant installers (seen on v2026.11.1.88, .91 and .93), and runs replaced by a newer push are cancelled and leave no release. The installers are copied straight after the release is created, so a new release page is not empty while the long builds wait (commit `3ce9e087a` records this; the message of `b64779d75`, which made the change, belongs to another project). A release is withdrawn when no build job of its own attached a file. 37 empty releases were removed by hand. Not observed yet: a documentation-only push publishing no release. |
| Release workflow: documentation-only pushes and the comparison with the last published images | Built and seen in a running build | Observed on 11 November 2026: a documentation-only push (run 112, 11 November 2026) finished without publishing a release, as intended. Builds 64 and 65 were published without images because a push that changed many files was mistaken for a documentation-only push; the workflow now compares with the build that last published images (`.github/workflows/release.yml`, the version step), and no push since has shown the new comparison working. Build 66 is the first with images again. |
| Container image for amd64 and arm64 | Built and seen in a running build | Publicly pullable and run from the registry (see the table below). |
| Core, machine, landing page and supervisor images | Built and seen in a running build | Built in build 1; the core image has been run many times. The others were built and published; only the core was driven. |
| Update feed and updater pointed at this project | Built, not yet seen in a running build | The feed is live (`channel` branch); an update between two builds has not been observed. `docs/material-changes.md`. |
| Operating system images: Raspberry Pi 3, 4, 5 and VirtualBox | Built and seen in a running build | `haos_ova-18.5.33.ova` started on VMware Workstation on Windows 11: it took a network address, finished its first start and showed first-run setup on port 80, reached from a second device (`ovftool` needs `--skipManifestCheck`, see the README). It has not been booted in VirtualBox or on a Raspberry Pi. |
| Plain `git clone` on Windows | Built and seen in a running build | Two systemd mount units whose names contain a backslash are stored as `__x2d__` and the operating system post-build script renames them back, so a clone checks out on Windows 11 (seen). The rename was seen in the operating system build of build 109 (generic virtual machine image and Raspberry Pi 3): the build log shows both mount units enabled under their real names. That image was booted in a virtual machine on 11 November 2026 (first start finished, the supervisor reported healthy, and the journal shows both mounts made) (`operating-system/buildroot-external/scripts/post-build.sh`, `README.md`). |
| Local frontend build on a machine with many processors | Built and seen in a running build | The frontend container compile is held to four processors (two on a retry) and the minifier worker count follows it; the build context no longer carries the host's `node_modules`. On Windows 11 with 32 processors the build crashed before this and produced the wheel after it; the production container build completes. Seen on one computer only (`build/frontend.Dockerfile`, `frontend/build-scripts/rspack.cjs`). |
| Hosted instance on the owner's network | Built and seen in a running build | On 18 November 2026 it runs build 2026.11.1.524 (see `HANDOFF.md`). On 13 November it ran build 2026.11.1.106. Builds 88 and 91 were skipped on purpose: they contained a defect where settings saved on the instance could cross between two accounts on one browser, fixed in batch 18 (see the row on appearance and wording saved on the instance). Builds 102 and 105 were skipped on purpose too: 102 lacked the media folder safety fix and 105 had the first version of the activity record. |
| Operating system updates over the air | Built, not yet seen in a running build | Wired; the two signing secrets are set since 10 November 2026. No build has finished its operating system images since, and no update between two such builds has been watched. |
| `build.sh`, `build.bat`, `build-installer.bat`, dependency installers | Built, not yet seen in a running build | Written at the repository root; not run end to end. `deploy-assistant\build.bat` (builds the Deploy Assistant installer on Windows) was added by another lane and has not been run. |
| Deploy Assistant (`deploy-assistant/`, version 1.3.0) | Partly built | Docker on this computer was run end to end in a test on 10 November 2026: two instances side by side, a backup, a restore and a removal; the card writer wrote and read back a test image through the packaged app. Versions 1.1 to 1.3 add the two-pane deploy wizard, extensions, offline project pages, QR scanning, an update self-test, ADHD modes, a narrator, schedule rules, two-key confirmation, logo upload, exports in eleven formats, record history and a live chart; they were checked in the browser demo and in Electron on Linux. Not seen on Windows or macOS hardware, auto-update has not been seen applying a real release, and SSH hosts, VirtualBox, VMware and a real card are not seen working. `deploy-assistant/FEATURES.md` lists every contract feature, including those not started (virtual disks, game servers, local models, drawing). Open review findings are in `HANDOFF.md`. Later commits by another lane (not run or seen by this work) add a Convert tab (PDF, images, ZIP, data and text), a Base64 toolkit, a QR maker, a ZIP of every export, a drawing tab, shared School mode with an unlock ladder, Windows Snap layouts and an extension manager. |
| Backup archive pointers | Partly built | Google Drive, OneDrive and container-registry uploads use streamed readback and size/SHA-256 checks, and successful uploads schedule pointer conversion. Core uses locked no-replace placement for creation, uploads and bring-back; conditional deletion rechecks the expected size and SHA-256. Six focused cases pass on Linux. The full Core and interface suites, product build, browser evidence, and live provider upload or restore remain unverified. Supervisor-only local storage is excluded because its current API cannot accept the expected digest. See `core/homeassistant/components/backup/pointer.py`, `core/homeassistant/components/backup/backup.py`, `core/homeassistant/components/backup/manager.py`, `core/homeassistant/components/google_drive/backup.py`, `core/homeassistant/components/onedrive/backup.py` and `docs/features/backups/pointers.md`.
| Dedicated build application | Not started | Nothing exists in the repository. |
| Visual web app builder | Not started | No builder surface, project exchange, deployment flow, or matching design board exists in the inspected source. See [`visual-web-app-builder.md`](features/interface/visual-web-app-builder.md). |
| Project website | Built and seen in a running build | Published on GitHub Pages; `docs/site/check_site.py` opened it in Chrome at 1440 and 360 px: twelve tabs open by default, including the Deploy Assistant with its downloads and a demo of its window, the status page and every design board. Nothing links away except downloads. `docs/site/`. |

## Checked in published images

Published images have been pulled from the registry and run, not only built:

| Build | What was checked in the running image |
| --- | --- |
| `2026.11.1.26` | Starts, first-run setup completes, the interface loads; the pattern workbench on the Entities table; `host.sh` end to end |
| `2026.11.1.29` | The version shown is 29; the menu on an element and the appearance tools; the private vocabulary card |
| `2026.11.1.32` | The automation repositories integration is built in and answers (no custom integration); the release has the VirtualBox image and the Raspberry Pi 3, 4 and 5 images |
| `2026.11.1.35` | The breadcrumb, the large title with its count, rows as cards and the export button are in it |
| `2026.11.1.38` | Run with a small demo home: the Home greeting and its sentence, the settings home grid with live counts, the compact rail, and the row of tools in an entity dialog are in it |
| `2026.11.1.46` | Started on Windows 11 by `host.bat --detached` with nothing but its configuration folder: healthy, the first-run setup answers, and it was reached from a second device on the network. The features added after build 38 were not checked in it |
| `2026.11.1.34` | Run with only its configuration folder mounted (`docs/screenshots/published-34-export.png`): the page tools, the tools panel and the footer are in it; a CSV export downloaded, a page locked and unlocked by a hold, a PIN was set and the wait after three wrong PINs was shown, and the help articles opened |

The history manager page was checked with the frontend served from this repository on the
build 32 image. Work added on 10 November 2026 after build 66 has been checked only as listed in
the section above.

## Interface

| Feature | State | Evidence and where |
| --- | --- | --- |
| Settings saved on the instance for the account | Built and seen in a running build | Preferences, schedules, locks, table layouts, saved patterns, history, name and logo and tool drafts are saved in frontend user data (`settings_bundle`) and reach every device; tokens, caches, per-device switches and typed console text stay in the browser. Seen in a local build of the working tree: a fresh browser received them and a second account saw none. Two defects proved by a review (upload loop, upload after an account switch in another tab) are fixed with tests and were seen fixed in build 119 (`frontend/src/common/instance-sync/`, `docs/features/instance-sync/README.md`). |
| Locks on a plain http page, and lock names | Built and seen in a local build | Hashing falls back to script when `crypto.subtle` is missing; a lock made on a non-secure address opened on a secure one. A lock is named by its card's label, heading or first line (`frontend/src/common/locks/soft-crypto.ts`, `frontend/src/components/locks/lock-text.ts`). |
| Schedule rules that depend on an entity | Built and seen in a local build | A rule can require an entity to be, not be, be above or be below a value, alone or with a time window; it re-checks when that entity changes (`frontend/src/common/preferences/preference-schedule.ts`, `frontend/src/panels/config/personal/ha-personal-schedules.ts`). |
| No plain browser form controls | Built and seen in a running build; last touch-target fixes not seen | Selects, sliders, checkboxes, radio buttons and colour inputs in 20 files use the product's own components, and a test fails on a new plain one (`frontend/test/common/native-controls/`). Fixes made after the browser review (message strings, info button names, notification selection, start cover, touch targets in the pattern workbench) were seen in build 119. Sliders, the compact text field, table filter chips and the colour marker were fixed after that and are not seen. |
| Phone layout: YAML tools, no top strip, tighter menu, Personal settings width | Built and seen in a running build (Personal settings in a local build) | Build 115 at 390 px: YAML tools in one column, no strip at the top, menu rows and header 48 px. Personal settings no longer pans sideways (local build). |
| Material Design 3 shell: rail, pane, pill tabs, tokens | Partly built | Colour scales, surfaces, typeface, navigation rail, floating pane, borderless cards and pill tabs are in the frontend and were seen in its demo build (`docs/screenshots/`). Not built: the dark theme check on every page, motion tokens. See Home greeting and Phone layout rows. |
| Activity: permanent record | Built, exercised on a running copy, page seen in a running build | A new integration writes everything the Activity page shows to a Git repository in the configuration folder, one folder of chunk files for each day (about 1 MB each, so a commit stores only the small active chunk), committed in batches (every ten minutes by default and at shutdown) and never purged, rewritten or squashed. It takes entries from the logbook's own live stream, so it records what the page shows and leaves out what the page leaves out. A write that fails goes back to the front of the queue and is retried; a bad entry becomes a line saying so; a drop is counted only on a real overflow and kept on disk; a deleted or edited day file is restored from the last commit with a copy of the edited file kept beside it; a key for a Git remote lives outside the repository; a second instance on the same folder is refused. The Permanent record page lists the days, shows a day, searches one day or all days and holds the Git remote settings; nothing leaves the instance unless an administrator sets a remote and pushes. It grows for ever by design and the folder is included in backups. Verified: 124 server tests pass in a Linux container; on a throwaway copy it kept its first-version day file, wrote the new chunk and committed at shutdown across two restarts; on the hosted instance (build 106) it created its repository and first day file; the page was seen in build 106 at 390 px wide (status Recording, counts, one day listed). Known limits: it can still lose entries (a power cut in the seconds before a flush, a real queue overflow, shutdown while the disk is failing); it does not import entries from before it started; searching, a long history and a push to a real remote have not been seen in a browser or against a real remote host. `core/homeassistant/components/activity_record/`, `frontend/src/panels/config/activity-record/`, `docs/features/activity-record/README.md`. |
| Smaller rows in the expanded menu | Built and seen in a running build | Seen in build 106 at 390 px wide, rows measured 48 px. Rows in the expanded menu are 48 px, down from 56 px, so the whole menu fits a phone screen; the collapsed rail keeps 56 px (`frontend/src/components/ha-sidebar.ts`). |
| Dark theme | Partly built | Home, Settings home, Devices and the Base64 toolkit were seen in the dark colour scheme (`docs/screenshots/dark-theme.jpg`). Other pages and the boards' own dark versions are not checked. |
| Motion with a reduced-motion path | Partly built | Reduced motion is honoured by the accessibility tools, the personal settings and the automation editor's motion (`frontend/src/panels/config/automation/motion-styles.ts`, `motion-helpers.ts`); the board's motion tokens are not built, and none of it was seen moving in a running build. |
| Live charts | Designed | Board `Energy`; nothing built beyond upstream charts. |
| First-run setup (wizard, review, password strength, date and unit preview) | Built, not yet seen in a running build | `frontend/src/onboarding/`: three steps, password strength, a preview of dates and units, a review step, no cloud restore and no outside links, and nothing contacts an outside map service until a button that says so is pressed. The Welcome screen was seen on 10 November showing the old upstream items; the fix is in source and unseen. Open: the location step's lookup behind a confirmation dialog, the integrations step is not interactive, and a review found that a failed flow can leave both buttons off (see `HANDOFF.md`). |
| Setup wizards: guided setup, lock wizard, Google setup, backup setup | Built, not yet seen in a running build | Each has real controls, live validation, a review of what will be written and Back and Next (`frontend/src/panels/config/guided-setup/`, `frontend/src/components/locks/ha-lock-wizard.ts`, `frontend/src/panels/config/google-setup/`, `frontend/src/panels/config/backup/dialogs/dialog-backup-onboarding.ts`). Whether each wizard has save and resume, jump to a step and a test of the new value has not been confirmed. |
| First-run integrations step | Built, not yet seen in a running build | Cards with a switch, Set up button, status and result line; a pure state machine (`frontend/src/onboarding/onboarding-integration-state.ts`) that always ends a flow in a normal state. Checked by lint, types and unit tests only. `docs/features/setup/first-run-integrations.md`. |
| Guided setup: draft, jump rules, Save and close | Built, not yet seen in a running build | 14-day draft, jump refused past invalid options, side step list on wide screens (`frontend/src/panels/config/guided-setup/`). Checked by unit tests only. `docs/features/setup/guided-setup-resume.md`. |
| Nest registration guidance in Google setup | Built, not yet seen in a running build | Six-step checklist, live project ID check, redirect address, client file held in memory only (`frontend/src/panels/config/google-setup/nest-guidance.ts`). `docs/features/setup/google-nest-guidance.md`. |
| Language modes (English, Cantonese, both) | Built, not yet seen in a running build | `frontend/src/common/language-mode/`; Cantonese copy for this project's own surfaces is in `frontend/src/translations/yue-own.json` (tabs, the search of everything, the phone bar, locks, the wording card and Personal settings). Cantonese for pages not written by this project is not written. Checked by unit tests only. |
| Playfulness levels | Built, not yet seen in a running build | Two sliders in Personal settings change real messages (`frontend/src/common/playful/playful-text.ts`). |
| Dialog emoji switch | Built, not yet seen in a running build | A switch in Personal settings; dialogs that provide an emoji show one (`frontend/src/dialogs/generic/dialog-box.ts`, `common/preferences/personal-preferences.ts`). |
| School mode | Built, not yet seen in a running build | A switch with rules that each have an effect, and a name (`SCHOOL_RULES` in `frontend/src/common/preferences/personal-preferences.ts`). The shared switch across other apps and an unlock credential are not built. |
| One thing at a time | Built, not yet seen in a running build | `frontend/src/common/preferences/one-thing.ts`, a switch in Personal settings. |
| Attention modes | Built, not yet seen in a running build | A small clock, and an offer to go back to the last page (`frontend/src/common/preferences/attention-modes.ts`); also the focus spotlight and low stimulation. |
| Spoken narrator | Built, not yet seen in a running build | Off by default; it reads the name of the focused control and uses only a voice that runs on the device, and stays silent when there is none (`frontend/src/common/narration/`). Cantonese speech needs a Cantonese voice on the device. Unit tests only. |
| Action sounds | Built, not yet seen in a running build | Sounds with volume and quiet hours, applied at start (`frontend/src/common/sound/action-sound.ts`). |
| Private vocabulary file and drop to apply | Built and seen in a running build | A card on Profile, Localization chooses, replaces or clears a JSON file (schema version 1, up to 256 KiB, UTF-8), or a file can be dropped anywhere in the window. The file is checked in full first and a refused file changes nothing; wording applies only where text is localized, so addresses, paths and identifiers stay literal; nothing is sent anywhere. Seen: an invalid file refused, a 324-entry file loaded, labels on Settings changed and still in place after a reload. `frontend/src/common/vocabulary/`, 31 unit tests. The file is now also saved on the instance for the signed-in account (see the row on appearance and wording saved on the instance; not seen). Changed since, not yet seen: a key in small letters also matches a capital-first word, the celebration and its sounds, and text that carries links keeps the wording on its plain parts. Not built: an entry in the command search. |
| Scheduled and external settings sources | Partly built | Built, not yet seen in a running build: time rules for personal settings and shared defaults for every signed-in person (`frontend/src/common/preferences/preference-schedule.ts`, `preference-schedule-store.ts`, `shared-preference-defaults.ts`, `frontend/src/panels/config/personal/ha-personal-schedules.ts`, `ha-personal-shared-defaults.ts`; unit tests). Not built: triggers from an entity or a web service. Board `Schedule`. |
| Renaming the app and logo customization | Built, not yet seen in a running build | Settings, name and logo (`frontend/src/panels/config/identity/`, `frontend/src/common/identity/`); About keeps the product name. Since the last batch the logo's pixel size is read from its header before it is used and the server caps the stored value (unit tests, not seen). |
| Appearance and personal wording saved on the instance | Built, not yet seen in a running build | Appearance choices and the personal wording file are stored for the signed-in account on the instance, with the browser copy kept as a cache, and are included in backups (`frontend/src/common/instance-sync/`, `frontend/src/common/appearance/appearance-sync.ts`, `frontend/src/common/vocabulary/wording-sync.ts`, `core/homeassistant/components/frontend/storage.py`). Server storage tests (36) and frontend sync tests pass; a second computer picking the choices up, and a restore from a backup, have not been tried. Batch 18 ties the saved settings to the signed-in account: a browser cache that belongs to another account is cleared before anything is shown or uploaded, and a cache from before the feature is claimed once (unit test of the first frame; not seen with two accounts in one browser). A personal setting a person chose is kept even when it equals the default; picture layers may only be embedded images or paths on this instance; a hostile appearance value can no longer write onto shared prototypes (unit tests). |
| Dim sum surprise | Built and seen in a development build | About one start in ten a card with a real dish from the public photo catalogue drops by for six seconds, never in the way, and the Personal settings switch cannot turn it off (`frontend/src/components/dim-sum/`, `frontend/src/common/dim-sum/`, `core/homeassistant/components/dim_sum/`). Seen at 1440x900 and 390x800 in English, Cantonese and both, with the draw forced; not shown above 10 percent, in School mode or on the sign in page; the switch springs back. Not seen: dialog open, unsaved changes, connection down, update running, error screen (unit tests only), screen reader, sound. One outbound request kind, to the public catalogue (`docs/features/language-and-voice/dim-sum-surprise.md`). Board `DimSum`. |
| Per-element appearance editor | Built and seen in a running build | Any element can be picked by the menu, Ctrl+Shift+E or the pick tool; fill layers, text, corners, border, shadow, accent, size and opacity; saved in the browser, and now also on the instance for the signed-in account (see the row on appearance and wording saved on the instance; not seen) (`docs/screenshots/appearance-editor.png`, `appearance-pick.png`; `frontend/src/common/appearance/`, `components/appearance/`; 16 unit tests). Not seen: inside a modal dialog, on a phone, with the keyboard only. Not built: masks, per-state layers, picture filters, export and import. Added since and not seen: the editor's own colour picker (`ha-appearance-color-picker.ts`). |
| Page tools cluster in the dashboard header | Built, not yet seen in a running build | `frontend/src/panels/lovelace/dashboard-page-tools.ts` and `hui-root.ts`. Search this page is not shown in edit mode; the shared overflow panel on a phone in edit mode may still list lock and read aloud. `docs/features/dashboards/header-page-tools.md`. |
| Command search keyboard operation | Built, not yet seen in a running build | Wrapping arrows, Space to toggle, Escape, active-row ring, polite status line, three new entries (`frontend/src/dialogs/quick-bar/`). `docs/features/interface/command-search-keyboard.md`. |
| Colour picker and translator | Partly built | The Colour tab was seen in a running instance (`docs/screenshots/colour-tool.png`). Since then a typed colour is applied when typing ends and a drag is stored a few times, not at every move (not seen). The board's named palette, gamut chips and animated rainbow are not built. |
| Fonts and type scale | Partly built | A fonts dialog lists only typefaces that ship with the app or are on the device (`frontend/src/components/appearance/ha-appearance-fonts.ts`); not seen in a running build; the type scale board is not built. |
| Accessibility tools | Built and seen in a running build | Panel on wide screens: text size, contrast, reduced motion, focus ring, larger targets, keyboard help, reset (`docs/screenshots/accessibility.png`, `contrast.png`). Added since and not seen: line spacing and letter spacing, narrow-screen and focus fixes. Read aloud is built and now uses only an on-device voice; not heard working. No button on a phone yet; Alt+A works there with a keyboard. |
| Resizable panels, collapsible filters and statistics | Partly built | Built, not yet seen in a running build: split panes with a keyboard-usable divider, and a filter pane that can be resized on the shared list layout (`frontend/src/components/layout/ha-split-panels.ts`, `ha-split-divider.ts`, `split-panels-logic.ts`, `frontend/src/layouts/hass-tabs-subpage-data-table.ts`; unit tests of the sizing logic). Not built: collapsible statistics. Board `Panels`. |
| Stacked toasts | Built, not yet seen in a running build | Up to three at once, a queue with a waiting chip, per-toast timers, primary and secondary actions (`frontend/src/common/toast/toast-stack.ts`, `frontend/src/components/ha-toast.ts`). Covered by unit tests of the queue rules. The phone bottom-bar offset needs a layout to publish `--ha-bottom-bar-height`. See `docs/features/interface/toast-stack.md`. |
| Notification severity | Built, not yet seen in a running build | Level from an explicit id marker only, edge, icon and word, filter chips, sort by severity (`frontend/src/panels/config/notifications/notification-insight.ts`). The marker table is a project convention, not a field the instance reports. See `docs/features/interface/notification-severity.md`. |
| Collapsible statistics strip | Built, not yet seen in a running build | An optional `statistics` property on the shared list layout; no page sets it yet (`frontend/src/components/layout/ha-collapsible-statistics.ts`). See `docs/features/interface/collapsible-statistics.md`. |
| Draft recovery, template editor | Built, not yet seen in a running build | Saved after a pause, banner with Restore, Compare and Discard (`frontend/src/common/drafts/`, `frontend/src/components/drafts/`). Other editors are not covered. See `docs/features/interface/draft-recovery.md`. |
| Update installs in the activity tray | Built, not yet seen in a running build | Rows derived from the install tracker, with stage, progress, recovery card and Show update (`frontend/src/components/update-progress/update-install-tracker.ts`). See `docs/features/interface/update-in-activity-tray.md`. |
| Context menu entries for what was clicked | Built, not yet seen in a running build | Entity, device, area and link entries resolved from the clicked element (`frontend/src/components/appearance/context-menu-entries.ts`). See `docs/features/interface/context-menu-entries.md`. |
| Tab options: dock, groups, pins, locks, looks, overflow, four searches, tab menu | Built and seen in a local build; opened in published build 130 | Batches 31 to 33 (`6330c10d9`, `875b30677`, `8a37d4c04`) closed the first pass's gaps, open settings pages and tools as tabs, and give section tabs and the phone Pages sheet their own menus; in build 130 the strip, a section tab menu, the catalog and the phone sheet were opened at 1440 and 390 px, their actions were not carried through there. Commit `447cde08f`. Seen at all four edges, 390 and 320 px, dark, right to left, Cantonese. Not yet seen in a published build. Gaps listed in `HANDOFF.md`. |
| Settings section tabs and the phone Pages sheet actions | Built and seen in a local build | Overflow list, pin, hide, reorder, saved per section; per-page actions, pinned group and bulk close on the phone. |
| App install progress and log terminal | Built and seen in a local build | Seen on a throwaway full-mode instance. No layer list or Cancel (the Supervisor reports a percentage only). `docs/features/apps/install-progress.md`. |
| Drop anywhere upload, larger limits, automatic conversion, Add media on phones | Built and seen in a local build | Simulated drags and a scripted file chooser only. `docs/features/media/drop-anywhere.md`. |
| Image store folders; download, edit name and convert in Manage | Built and seen in a local build | Image addresses unchanged. `docs/features/media/image-folders.md`. |
| Search and entity filter in the automation and script editors | Built and seen in a local build | `docs/features/automations/editor-search.md`. Not seen in dark, Cantonese or right to left. |
| Tabs open by default and the New tab catalog | Built and seen in a running build | Seen in the demo build (`docs/screenshots/tabs.png`, `tabs-bulk-close.png`); the catalog search accepts patterns and bulk close with Undo works. Added since and not seen: dragging into a new order, pinning, the order and pins kept in page history, the phone sheet following the order, the tools listed in Open a tab, screen reader and keyboard fixes, and the search shrinking to a button on a narrow screen (`frontend/src/components/ha-page-tabs.ts`). Not built: separate searches per group. |
| Phone layout: bottom bar and sheet of open pages | Built, not yet seen in a running build | `frontend/src/components/phone/ha-phone-bar.ts`; a bar at the bottom (Home, Search, Pages, Access, Menu) and a slim bar at the top. The bar hides on scroll only on pages that scroll the window. |
| Command palette on Ctrl+Shift+F | Partly built | The quick bar opens from the Search button (seen in the demo build); the key press is not seen, because the demo build does not register shortcuts. |
| Search of everything | Built, not yet seen in a running build | Lists settings and switchable entities with a live switch in the row (pointer only, not yet from the keyboard) and key hints; works for people who are not administrators (`frontend/src/common/search/`, the command palette). |
| Pattern workbench on every search | Built and seen in a running build | 38 search fields (listed in `frontend/src/common/regex/search-surfaces.ts`) have a workbench button and accept `/pattern/flags`; a test fails when a field is added without an entry. Seen on the New tab catalog in the demo build and on the Entities table in the published build 26 (`docs/screenshots/pattern-workbench.png`, `pattern-search.png`). Not seen: filter panes, pickers and logs (unit tests only). |
| Automation tests: every condition and every Choose option | Built and seen in a running build | A test button on each condition and each Choose option (`docs/screenshots/automation-option-test.png`). Since then not seen: the Choose step can test and run one option, the default actions or the whole step, a disabled condition is left out of a test, old results clear when the step is edited, an impossible option is marked, and Run asks first (`frontend/src/panels/config/automation/option/`, `run-helpers.ts`). |
| Automation editor: motion, status bar, enable switch | Built, not yet seen in a running build | Three named cards; cards open and close smoothly, new steps slide in, results fade in, with reduced motion respected; an on and off switch, a Check button and a history strip (`frontend/src/panels/config/automation/ha-automation-status-bar.ts`, `motion-styles.ts`, `motion-helpers.ts`). Review findings still open (see `HANDOFF.md`). Not built: the bottom bar, a dry run of the whole automation, the repository strip. |
| Script editor | Built, not yet seen in a running build | Redrawn with a mode selector, Run now and See past runs (`frontend/src/panels/config/script/ha-script-editor.ts`). Open: Save in a bottom bar needs the shared editor mixin, and `fields_empty` is unused. |
| Run now for automations and scripts | Built, not yet seen in a running build | Says that the saved version runs, asks first, reports the result, and is off while there are unsaved changes (`frontend/src/panels/config/automation/run-helpers.ts`). |
| A Git repository for each automation, and a master repository | Built and seen in a running build (changes since not seen: see the history row) | See `docs/automation-repositories.md`: every save commits; Commit everything commits each changed automation, then the master, and pushes where a remote is set; 20 tests with real Git; seen in a running instance. Not checked: a push to a real remote host. Not built: the per-automation repository page, the repository strip, remote settings in the interface, pull, scripts and scenes. |
| Backups carry the automation repositories | Partly built | Tests written with real Git commits that archive a throwaway configuration folder, extract it and compare files and commit ids, including a 96 MiB pack file; the tests have not been run because this machine has no securetar. No exclude pattern matches anything under `automation_repos/` (`core/tests/components/backup/test_automation_repos_backup.py`, `docs/features/automations/backups-and-repositories.md`). Not proven: a real backup and restore. |
| Automation history manager | Built and seen in a running build | A History tab lists every version with test one, test many, run many with confirmations, compare and commit everything (`docs/screenshots/automation-history-run.png`, `automation-history-compare.png`). Not seen: make live, export, Stop during a long test, a narrow screen. Named test cases and a simulated run are built and not yet seen (see their row). Automations now link to their history (not seen). Changed in the last batch and not seen: a missing, empty or truncated automations file can no longer set aside every history, archived histories can be listed and brought back, unchanged automations start no Git process, and a push sends only the ticked repositories and asks first (automation and dashboard history server tests, 157 together, pass). |
| Context menus with working shortcuts | Partly built | Seen (`docs/screenshots/element-menu.png`, `element-menu-page-tools.png`): filter, arrow keys, edit appearance, reset, read aloud, copy, search, commands, plus export, history and lock for the page. Since then not seen: Open and Open in a new tab on a link, and the phone sheet. Not built: entries specific to what was clicked (turn off, rename, hide). |
| Guided forms and per-control information buttons | Partly built | The information buttons are built and not seen (`frontend/src/components/setting-info/ha-setting-info.ts`). Not built: the board's worked example and the practise control. Board `GuidedForm`. |
| Settings that explain themselves | Partly built | Personal settings says what each control reaches and has a reset (not seen); information buttons beside settings are built as a shared component (`frontend/src/components/setting-info/ha-setting-info.ts`, not seen). The board for other pages is not built. |
| Extension support | Partly built | Board `Extensions`. Built in batch 48 and not yet seen: an Extensions page for dashboard resources and custom panels with recorded consent (`docs/features/interface/extensions-and-job-progress.md`). Not built: enabling or disabling a resource, and a store of sandboxed extensions. Also built in the Deploy Assistant. |
| Starting points for blank editors | Partly built | Built, not yet seen in a running build: starting points offered in an empty template editor and in an empty dashboard sections view (`frontend/src/components/starting-points/`, `frontend/src/panels/config/tools/template/tools-template.ts`, `frontend/src/panels/lovelace/views/hui-sections-view.ts`; a unit test of the template list). Starting points for an empty automation and script are in their own row. Board `BlankEditor`. |
| Starting points for an empty automation and script | Built, not yet seen in a running build | Six starting points for each (for example at sunset notify, every day at a time, delay then notify, choose, repeat until), no entity named, every one checked against the editors' own structures by a unit test; shown only while the editor is empty (`frontend/src/components/starting-points/automation-starting-points.ts`, `docs/features/interface/starting-points-automations.md`). |
| Named test cases and a simulated run | Built, not yet seen in a running build | A Test cases card in the history manager keeps named cases per automation in this browser (name, fake states, variables, expected outcome) and decides conditions against the fake states only, reporting unknown with a reason where it cannot decide; no service is called (`frontend/src/panels/config/automation-history/test-cases.ts`, `simulated-run.ts`, `docs/features/automations/named-test-cases.md`). |
| Dry run of a whole automation and a bottom bar | Partly built | A sticky bar with Run now, Check, Dry run and Save lists every step as would run, would skip or cannot tell without calling a service (`frontend/src/panels/config/automation/automation-dry-run.ts`, `ha-automation-bottom-bar.ts`, `docs/features/automations/dry-run-and-bottom-bar.md`). Not built: the visual and blueprint editors still draw their own save bar and Check strip, so two bars show there. Not yet seen. |
| Repository strip and repository page push | Partly built | A strip in the automation editor shows the short commit id and time, whether the saved copy matches live, the number of versions and the remote host only; the repository page has a Push that asks first (`frontend/src/panels/config/automation/ha-automation-repo-strip.ts`, `repo-strip-logic.ts`, `docs/features/automations/repository-strip.md`). Not possible: pull and an unpushed count, because the server has no such data. Not yet seen. |
| Type scale | Built, not yet seen in a running build | A switch, ratio choice, custom ratio, base and per-step sliders and a live preview in the fonts dialog; the scale multiplies with Text size and is applied at startup (`frontend/src/common/appearance/type-scale.ts`, `docs/features/interface/type-scale.md`). Unit tests cover the math and sanitising. Not built: sync through appearance-sync and Cantonese strings. |
| Appearance editor for type | Built, not yet seen in a running build | Typeface, weight, italic, line height, letter spacing, capitals, alignment and maximum lines with a reset for each, and a warning under 12 px (`frontend/src/components/appearance/appearance-type-fields.ts`, `docs/features/interface/appearance-editor-type.md`). |
| Named palette, gamut chips and rainbow in the colour tools | Built, not yet seen in a running build | 48 named colours, nearest name, sRGB, Display P3 and outside chips and a keyboard-operable hue strip in the Colour tool and the editor picker (`frontend/src/common/color/named-palette.ts`, `docs/features/interface/named-palette.md`). Display P3 is an estimate; the code is duplicated in the two pickers. |
| Worked example and practise control in setting panels | Built, not yet seen in a running build | Optional example and practise properties on the setting information panel; the practise control validates live and saves and sends nothing (`frontend/src/components/setting-info/practise-logic.ts`, `docs/features/interface/guided-form-example.md`). No page supplies an example yet. |
| Separate search for each tab group | Built, not yet seen in a running build | Pinned, Pages, Settings and Tools in the New tab catalog each have their own search with a count; Pinned and Pages have Close matching with Undo (`frontend/src/common/tabs/tab-group-search.ts`, `docs/features/interface/tab-group-search.md`). |
| General page settings that explain themselves | Built, not yet seen in a running build | An information button on each of the eight settings and a confirmed Reset for the seven that have a default (`frontend/src/panels/config/core/general-setting-help.ts`, `docs/features/interface/settings-explain-general.md`). |
| Save bar behaviour in script and scene editors | Built, not yet seen in a running build | The save bar hides when nothing changed, has Discard (through the existing unsaved-changes question), and announces Saved or the failure message; Try it in the scene editor has its own row (`frontend/src/components/editor/save-bar-logic.ts`, `ha-editor-save-bar.ts`, `docs/features/automations/save-bar.md`). |
| Two-key confirmation | Built and seen in a running build | 104 destructive questions show two keys and a slider, with nothing to type on any device (batch 52); seen deleting a throwaway automation (`docs/screenshots/two-key-confirmation.png`). Since then not seen: eleven more destructive actions use it, and fifteen of the browser's own blocking boxes are replaced by messages and dialogs. |
| Page tools in every page header | Partly built | Search this page, Edit appearance, Read aloud, History, Export, Lock and Help on the two shared page layouts, with a footer line (seen, `docs/screenshots/page-tools-find.png`). Dashboards have the footer, the lock and menu entries, but no header cluster. |
| Home greeting | Built and seen in a running build | Greeting, one sentence made from what the instance reports, scene buttons and large cards (`docs/screenshots/home-greeting.png`). The board's power card is not built. |
| Settings home drawn like its board | Built and seen in a running build | Large title, search of sections, banners and a grid of cards with live counts (`docs/screenshots/settings-home.png`). The board's cards for appearance, language and locks have no page to open yet. |
| System page drawn like its board | Built and seen in a running build | `docs/screenshots/system-page.png`. Processor, memory and temperature figures are not shown because a plain container does not report them. |
| Rail and top bar | Built, not yet seen in a running build | Compact rail by default, a language button and the user's picture in the top bar, an Assist button at the top of the rail (`frontend/src/components/ha-sidebar.ts`, `ha-page-tabs.ts`); the compact rail was seen in build 38. |
| List pages drawn like their boards | Partly built | Seen on Devices (`docs/screenshots/list-page-devices.png`): large title with a summary line, rows as cards, export button. Since then not seen: filter chips beside the search, a tick box on every row and a line under the list on Devices and Entities. Automation rows have no second line. |
| Dialog tools | Built and seen in a running build | Search this dialog, Edit appearance and Lock at the foot of every dialog except a plain question (`docs/screenshots/dialog-tools-find.png`, `dialog-tools-locked.png`). Not on the sheets that replace dialogs on a phone. The entity dialog no longer repeats the lock and appearance tools (not seen). |
| Search this page | Built and seen in a running build | Marks matches through component boundaries; plain text or `/pattern/flags` (`frontend/src/common/page/find-in-page.ts`). |
| Page locks | Partly built | Seen working (`docs/screenshots/page-tools-lock.png`): a hold or a PIN unlocks. The shared PIN is still used for pages and dialogs. |
| Unlock ladder | Partly built | Seen: the third wrong PIN waits 5 seconds, then 15 seconds, 1 minute and 5 minutes. The board's other rungs are not built. |
| Locks on single elements | Partly built | Seen working with a hold (`docs/screenshots/element-lock.png`). Unlocking elements with the PIN is written but was not exercised. |
| Locks with their own credentials | Built, not yet seen in a running build | Six ways in (PIN, password, PIN and password, password and one-time code, PIN and one-time code, all three), a six-step wizard with a QR code, a prompt that counts down a wait, and a searchable list of locks (`frontend/src/components/locks/`, `common/locks/lock-credentials.ts`). Unit tests only. Not built: locks on tabs and appearance values, the support desk, QR code for the one-time secret in history. |
| Personal settings page | Built, not yet seen in a running build | Grouped, each control says what it reaches, with a search, quiet hours, a reset and the language and attention items above (`frontend/src/panels/config/personal/ha-config-section-personal.ts`, `common/preferences/`). |
| Guided setup for integrations without a setup screen | Partly built | Run in a container made from this repository's files: it starts and lists 240 integrations; 223 get drawn fields and 17 get one checked YAML box; two integrations were checked and saved through the interface's connection and wrote the expected files. The wizard, the saved file and the reload have not been seen in the interface. `core/homeassistant/components/guided_setup/`, `frontend/src/panels/config/guided-setup/`. |
| Google setup | Built, exercised on a running copy | Server commands were driven: `google_setup/status`, and a bad service account key refused without being echoed or logged. Enabling the needed services with a real key, the client file, the sign-in and the status of connected Google integrations are not exercised. `core/homeassistant/components/google_setup/`, `frontend/src/panels/config/google-setup/`. Nest registration guidance is not built. |
| Dashboards: Overview and other built-in pages made editable | Built and seen in a running build | Seen at phone width: the dashboards settings page and its Add dashboard dialog, edit mode on a created dashboard, and "Edit cards and layout" on Overview making an editable copy (confirmation, default-page question, the copy opening). Fixed in source, not yet seen: opening the copy straight in edit mode and the welcome banner covering the Overview header (the banner fix was confirmed only by applying its rule in the open page). `frontend/src/panels/lovelace/import-export/`, `frontend/src/panels/config/dashboard/`. |
| Dashboards: export, import by drop, import summary | Built, not yet seen in a running build | Export a dashboard; a dropped dashboard file shows outside addresses, custom cards and buttons that would call a service before anything is made; imports start hidden from the rail and visible to administrators only, with Undo (`frontend/src/panels/lovelace/import-export/`). Changed in the last batch and not seen: addresses are normalised the way a browser does before the host is shown, and toggles on locks and covers are listed (unit tests, including address forms and hostile files, pass). |
| Dashboards: history per dashboard and tab, remote and push | Built, exercised on a running copy | Every dashboard and every tab has its own Git repository and history page; the server commands for two saves, history, restore and deleting an archived history were driven in a running copy; 41 tests with real Git. The page, set remote and push are not seen; no push to a real remote. The archive list (list the histories of deleted dashboards, bring one back or remove it) is built on the history pages and not seen; a push sends only the ticked repositories and asks first (server tests pass, the page is not seen). `core/homeassistant/components/dashboard_repos/`, `docs/features/dashboard-history/README.md`. |
| Backups: encryption off by default | Built, not yet seen in a running build | A storage location that needs encryption is off while encryption is off, and a stored key is never replaced or removed without asking (`frontend/src/panels/config/backup/`). Review findings on the setup dialog are open (see `HANDOFF.md`). |
| Link confirmation | Built, not yet seen in a running build | A link that opens a page of the interface from outside asks first, shows where it goes and what it passes on, and does nothing until chosen (`frontend/src/panels/my/`). |
| Not-found screen | Built, not yet seen in a running build | Unknown pages under Settings show a not-found screen (`frontend/src/panels/notfound/`, `frontend/src/layouts/hass-not-found-screen.ts`). |
| Status screens: starting, connection lost, no access, loading, error | Built, not yet seen in a running build | Redrawn (`frontend/src/layouts/ha-init-page.ts`, `hass-error-screen.ts`, `hass-loading-screen.ts`). |
| Maintenance | Built, not yet seen in a running build | Opens with what needs you; counts one row per device (`frontend/src/panels/maintenance/`). |
| Offline help reader and bundled articles | Built, not yet seen in a running build | Every help link opens a copy inside the interface, on the sign-in page too; nothing opens a new tab. 40 articles, 1,392 integration pages and 189 images ship with the interface, with source and commit recorded; licence Creative Commons Attribution-NonCommercial-ShareAlike 4.0 with attribution to the Home Assistant documentation authors (`frontend/public/static/help/LICENSE-NOTICE.md`; `frontend/src/components/help/`; `frontend/build-scripts/sync-help-articles.mjs`). The Help tool with 12 articles was seen earlier (`docs/screenshots/page-tools-help.png`). Open review findings DD1 to DD10 (see `HANDOFF.md`). |
| Passkeys | Built, exercised on a running copy | Sign in with a fingerprint, face or security key on a secure address, beside the password; add and remove passkeys on the profile page; removal needs a recent password sign-in. The server tests, 143 passing, ran in a running copy; no real authenticator was used and the sign-in page and card were not seen. `core/homeassistant/components/passkey/`, `frontend/src/auth/ha-passkey-login.ts`, `frontend/src/panels/profile/ha-passkeys-card.ts`. |
| No data sent out, and a problem log instead | Built, exercised on a running copy | Analytics, crash reports, diagnostics and report buttons are removed. Started in a container from these files: it starts clean, first-run setup has three steps, and a forced error produced files and a commit in the problem log repository. The page that lists problems has not been seen. `core/homeassistant/components/problem_log/`, `frontend/src/panels/config/problem-log/`. The supervisor's own tests still expect the removed crash reporter and need rewriting. |
| Minecraft server manager: second slice | Partly built | Definitions, SSH hosts with a key made for each host and trust on first use, version lookup on request, and the Docker over SSH target for Java servers: start, stop, log and a reachability check (`core/homeassistant/components/minecraft_manager/`, `frontend/src/panels/config/minecraft/`, `docs/features/minecraft-server/README.md`). 217 server tests pass in a Linux container, exercised earlier against a throwaway SSH server; on 11 November 2026 build 106 was run against a real SSH and Docker host in a throwaway container (host trust, a real image pull and start, logs, stop, restart, every refusal, a changed host key) and the pages were seen; that run found the Paper version list address retired, fixed in batch 24. On build 109 both version lists refreshed for real and 1.21.8 started, but vanilla 26.3 and Paper 26.3 could not start on the Java 21 image; the image now follows the game version, and in build 111 vanilla 26.3 and Paper 26.3 (Java 25), 1.21.8 (Java 21), 1.20.1 (Java 17) and 1.16.5 (Java 8) all started through the manager. Review findings fixed in the last batch (tests added): the SSH config file is never read, remote output is read in bounded chunks, containers and volumes are acted on only when they carry this manager's label, a changed host key type is reported as a changed key, and rename and delete are refused while a container exists. Not built: the other four targets, backups and the world generator. Batch 18 adds a server page with overview, logs, settings and removal tabs, and batch 19 stops the page piling up requests against an unreachable host (217 server tests pass; the manager has never been run against a real Docker host). The page's empty state, with no server, was seen in build 103 at 390 px wide; the server detail page with a real server has not been seen. |
| Local Ollama suite: third slice | Partly built | Servers, models, running models and model details for servers set up through the Ollama integration, pulling a model with progress and Cancel, deleting a model, and, new in batch 18, unloading a model, a model detail panel that names the assistants using the model, and a test chat that cannot control the home (`core/homeassistant/components/ollama_suite/`, `frontend/src/panels/config/ollama/`). Batch 19: the test chat refuses a model the server does not list. 88 server tests pass in a Linux container with fake streams; on 11 November 2026 build 106 was run against a real Ollama 0.40.16 server in a throwaway container: listing, details, pull with progress, cancel, delete, unload, the test chat and its refusals all worked, and the pages were seen at 390 and 1280 px wide. Table cells broke inside words there; fixed in batch 24, not seen. Not built: helpers. |
| Release notes page | Built, not yet seen in a running build | Lists the changelog by day with a Fixed and New filter and links to the page a note is about (`frontend/src/panels/config/release-notes/`). |
| File converter | Partly built | Tools, Convert: JSON, YAML, CSV, TSV and Markdown tables; PNG, JPEG and WebP images; text transforms such as Base64, hex, URL encoding and line endings. Batch 19 adds archives (ZIP, TAR, GZIP), text, Markdown and pictures to PDF, Word documents to and from text, audio to WAV, and a still picture from a video (unit tests). Not offered: reading PDFs, MP3 output and video-to-video conversion. Batch 21 hardened it against hostile files (a TAR header with a negative size no longer loops for ever, a photo's rotation is read only from its Exif block, pictures in a PDF stay compressed and capped, audio conversion has time limits and can be cancelled, long odd text no longer freezes the page, names with direction overrides are refused or cleaned; unit tests, including the reviewer's files). Seen in build 103 at 390 px wide: the categories show Ready and none shows "Unavailable". The new conversions have not been run in a browser (`frontend/src/panels/config/tools/converter/`, `frontend/src/common/converter/`). |
| Dashboard tools in the dashboard editor | Built, not yet seen in a running build | Edit mode has a Dashboard tools dialog: an outline of every view, section and card with a pattern-aware search and bulk duplicate, delete, move and copy as YAML; find and replace of an entity ID with a live count; a check for missing and unavailable entities, empty views and sections, duplicate view paths and cards without a type; card templates saved to the account; statistics and a phone, tablet or desktop preview width. Every change goes through the saved configuration, so undo and redo cover it. Unit tests of the editing functions only (`frontend/src/panels/lovelace/editor/dashboard-tools.ts`, `hui-dialog-dashboard-tools.ts`, `docs/features/dashboards/dashboard-tools.md`). |
| Media folder management and the Add media button | Built and seen in a running build, not on a phone | Folders can be created, renamed, moved and deleted in the Manage dialog; the server refuses names that leave the media folder and never follows a link out of it (141 server tests pass). Batch 20 fixed a defect found in review: a request naming "." as the folder resolved to the media directory itself, so a recursive delete could remove it; "." and the source root are now refused (the tests failed 19 times against the old code), the counts a person confirmed are enforced, upload and single-file delete no longer act outside the folder through a linked directory, and the Manage dialog is for administrators only. Media sources were seen in build 103. In build 106, with a headless browser at 390 px wide, pressing "Add media" opened a file chooser, an uploaded picture was listed and on disk, and a new folder was created; rename, move and delete were not driven there. The "Add media" button was reported broken on an iPhone because its file field sat outside the open dialog; it now lives inside the button, uploads to the image upload folder, and every media folder shows its filter field. Fixed in source only, not seen on a phone (`frontend/src/components/media-player/`, `core/homeassistant/components/media_source/local_source.py`, `docs/features/interface/media-folder-management.md`). |
| Update install progress and recovery card | Built, not yet seen in a running build | Update installs show real stages and a recovery card with actions; a slow restart is no longer reported as a failed update (`frontend/src/components/update-progress/`; unit tests of the stage logic and the entity state hub). Not built: the update dialog in the activity tray. |
| Support page and support bundle | Built, page seen in a running build | The page was seen in build 103 at 390 px wide; the bundle was not driven in a browser. A support page with a local bundle that is never sent anywhere; the bundle hides addresses in problem titles (`frontend/src/panels/config/support/`, `docs/features/help-and-privacy/support.md`; unit tests). |
| Editor save bar | Built, not yet seen in a running build | One save bar in every automation, script and scene editor mode; a read-only automation no longer shows an enabled Save (`frontend/src/components/editor/ha-editor-save-bar.ts`). Batch 21 makes the bottom navigation bar publish its visible height so the save bar no longer reserves room for it while it is hidden (the earlier blank strip; fixed in source, not seen). The save bar itself has not been seen in a browser. |
| Embedded page panel | Built, not yet seen in a running build | Reload, and a notice when a page refuses framing (`frontend/src/panels/iframe/`; address unit test). |
| Paid cloud service hidden in the interface | Built, seen in part in a running build | The cloud sign-in, its voice assistant steps and settings are removed from the interface; the server integration and anyone's configuration are unchanged, by the owner's instruction. Batch 20: a voice pipeline already set to a cloud engine keeps showing its engine, a configured cloud backup location is hidden, never offered for deletion and kept when settings are saved, and the network form no longer pre-fills or saves a cloud address as a custom external URL. Seen in build 103: the voice assistants page has no cloud promotion. Not seen: the pipeline, backup and network cases. Known limit: the service remains visible in a few places for someone who has it configured (an existing cloud-stored backup's location name, one entity filter). |
| History search and version picker | Built and seen in a running build | Dashboard history and automation history have a search field, and Compare uses a searchable version picker; the history and recorded problems pages say "Git remote" in full. The dashboard history overview with its search field and plural forms was seen in build 103 at 390 px wide (a tab's version count wrapped onto two lines there; fixed, not seen). Batch 21: Enter on the buttons inside the field no longer picks a version, the sheet does not raise the keyboard by itself on a touch screen and sits above it, "Show more" survives updates and a slow compare answer cannot replace a newer one (unit tests). The picker was seen in build 106 at 390 px wide: it opened, listed the versions, and choosing one produced a compare (`frontend/src/components/history/ha-version-picker.ts`, `frontend/test/panels/config/history-plurals.test.ts`). |
| Cantonese additions | Built, not yet seen in a running build | Eight more blocks, with a test that keeps them complete (`frontend/src/translations/yue-own.json`). |
| Drawing and annotation | Partly built | Tools, Drawing: pen, marker, lines, arrows, shapes, text, eraser, eyedropper, undo and redo, zoom, saving as an image or SVG (`frontend/src/panels/config/tools/drawing/`, `frontend/src/common/drawing/`). Not seen in a running build. |
| Everyday pages (canvas 01) | Partly built | Lights, Security, Climate, Map, Activity, History, To-do, Calendar, Energy and Home are started; not seen in a running build. Not started: the dashboard title row and the card picker. Left out because the instance does not report them: comparison with a usual day, the power lights draw, how many to-do items are done. |
| Tools pages (canvas 06) | Partly built | Storage, General, Labs, Restart, Events, Hardware, Network, States, Actions, Template, YAML, Statistics and Assist are written to their boards; not seen. Statistics has its sorting, grouping and address parameters back; sorting and grouping by area and the column settings are not restored. Not started: the AI and entity IDs page. The debug page is not drawn to its board. |
| Settings pages (canvases 03 to 05) | Partly built | Integrations, an integration's page, Add integration, Devices, one device, Entities, Areas, Labels, Scenes, the scene editor, Scripts, Zones, Blueprints, Dashboards, People, Users, Tags, Updates, Repairs and Logs are written to their boards; not seen except as listed above. A review found nine defects, all fixed in source. Collapsing a group is not restored on Scenes. |
| Shared list layout | Built, not yet seen in a running build | A button beside the title, filter chips on the search row, a line under the list and row checkboxes that always show, when a page asks; used by Devices, Entities, Labels and the list of automations (`frontend/src/layouts/hass-tabs-subpage-data-table.ts`). |
| Sign-in, first-run setup, About, Profile (canvas 02) and Zigbee, Z-Wave, Matter (canvas 07) | Partly built | Started on their boards; a review found four defects, all fixed in source. About was seen in a running build on 10 November (`docs/screenshots/about-page.png`); the rest was not. |
| Backups, voice assistants, cloud, energy setup, apps, automations and their history, MQTT, Thread, Bluetooth | Partly built | Started on their boards; not seen. A review found one fault that would have broken the Bluetooth page and thirteen defects, all fixed in source. The Analytics board is obsolete and will not be built. |
| Entity dialogs (canvas 08) and the dialog frame | Partly built | 35 of 36 entity dialogs are redrawn, each with a tab row and a tools block (lock, appearance, read aloud, export) and the state shown once (`frontend/src/dialogs/more-info/`). The row of tools in an entity dialog was seen in build 38; the redraws were not. Open review findings: water heater switch name, state shown by colour alone on humidifier, weather unit at 320 px, sensor attributes. A numeric sensor still shows two charts. |
| Shared state controls in entity dialogs | Built, not yet seen in a running build | Alarm, climate, lock, fan, vacuum and water heater follow the boards, behind an opt-in (`frontend/src/dialogs/more-info/components/more-info-control-style.ts`, `more-info-board-style.ts`). |
| Group dialogs and the image dialog | Built, not yet seen in a running build | Group dialogs ask before switching covers, locks or valves; the image dialog has no share button because the shared address carried an access code. |
| Date, time and calendar dialogs | Built, not yet seen in a running build | They follow the time zone chosen in the profile; the time dialog has spin controls and the date grid can be walked with the arrow keys. |
| Assist, shortcuts, release notes; credentials, discovery, infrared, serial, LoRaWAN | Partly built | Started; not seen. The Assist note says answers come from the house checks only the conversation engine. No Help page for shortcuts exists. Several boards need data the server does not supply: what uses a credential, which integration a discovery matches, learned infrared commands, reading a Modbus register. |
| Wording file celebration and sounds | Built, not yet seen in a running build | A short celebration over the whole window and a sound when a file loads, a different sound and message when refused (`frontend/src/components/wording/ha-wording-celebration.ts`). Unit tests with invented sample entries. |
| Support Tickets | Built, not yet seen in a running build | Tickets section on the Support page: create, list, status filter, search, read, notes, close and reopen; kept on this instance or in this browser, nothing sent outside (`frontend/src/panels/config/support/`). `docs/features/help-and-privacy/support-tickets.md`. |
| Authenticator and QR pairing | Partly built | Authenticator: the app card on the profile page's Security tab (setup dialog, QR picture and key, a six-digit check, removal) is built on the server's existing one-time-code module; the profile security page with the card was seen in build 103 at 390 px wide, the setup dialog was not driven, and no real authenticator app has been used (`frontend/src/panels/profile/ha-authenticator-card.ts`, `dialog-ha-authenticator-setup.ts`). Not built: the board's code generator in Tools, because the browser has no credential vault to keep a secret in. QR pairing: the board is the lock wizard's QR step, which is already built and not seen (`docs/features/access/qr-pairing.md`). |
| Local version history | Partly built | Changes made in this browser to appearance, accessibility and open tabs, with undo (seen, `docs/screenshots/page-tools-history.png`). Tab order and pins were added since and are not seen. Nothing is kept on the server and dialogs have no history. |
| Export in every format | Partly built | CSV, JSON, Markdown, plain text and HTML, preview, download, copy and print (seen, `docs/screenshots/page-tools-export.png`). Since then not seen: a tab-separated format, selected rows only, formula cells made safe, duplicate column names kept apart, and a note when rows were cut. No spreadsheet or PDF files. |
| Selection bar and bulk actions | Built, not yet seen in a running build | A bar at the bottom that counts only the rows shown, says when ticked rows are hidden by a filter and previews a destructive change; used on Notifications, Labels, Automations and Scripts (`frontend/src/layouts/hass-tabs-subpage-data-table.ts`). A header checkbox review finding is open (see `HANDOFF.md`). Bulk actions on every table are not built. |
| Bulk actions on the Tags table | Built, not yet seen in a running build | Delete with a preview, a warning for tags used by automation tag triggers, per-tag failure reporting (`frontend/src/panels/config/tags/`, `docs/features/interface/bulk-tags.md`). |
| Bulk actions on the Dashboards table | Built, not yet seen in a running build | Show in sidebar, hide from sidebar and delete with previews; the default dashboard, built-in pages and YAML dashboards are skipped with a reason (`frontend/src/panels/config/lovelace/dashboards/`, `docs/features/dashboards/bulk-dashboards.md`). |
| Bulk delete on the Resources table | Partly built | Delete with a preview of each address; the page does not load dashboard configs, so the preview says it cannot tell which dashboards use a resource (`frontend/src/panels/config/lovelace/resources/`, `docs/features/dashboards/bulk-resources.md`). |
| Bulk actions on the Scenes page | Built, not yet seen in a running build | Move to category, add and remove label, move to area, apply and delete with previews; YAML scenes skipped on delete (`frontend/src/panels/config/scene/`, `docs/features/interface/bulk-scenes.md`). |
| Bulk actions on the Blueprints table | Built, not yet seen in a running build | Re-import and delete with previews; blueprints still in use are not deleted (`frontend/src/panels/config/blueprint/`, `docs/features/interface/bulk-blueprints.md`). |
| Bulk delete on the Backups table | Built, not yet seen in a running build | Delete with a preview showing name, date, size, newest-backup and only-copy lines; locked and unfinished backups skipped (`frontend/src/panels/config/backup/`, `docs/features/interface/bulk-backups.md`). |
| Changelog viewer | Built and seen in a running build | Settings, About, What changed lists `CHANGELOG.md` by day with the commit that added each entry, a search with the pattern workbench, and export (`docs/screenshots/what-changed.png`); a test fails when the bundled list and `CHANGELOG.md` differ. |
| Rendered provider text | Designed | Board `ReleaseNotes`. |
| Notification centre and toasts | Partly built | The Notifications page was seen (`docs/screenshots/notifications-page.png`). Since then not seen: dismissed notifications kept for 30 days with Undo, no severity guessed from words, a failed dismissal reported, outside links showing their host (`frontend/src/panels/config/notifications/`). Not built: colours by severity, action buttons and stacked toasts. |
| Base64 toolkit | Built and seen in a running build | Encode, decode and data URLs for text and files with several alphabets (`docs/screenshots/base64-toolkit.png`). |
| External editor hand-off and publishing to a forge | Designed | Board `Handoff`. |
| Progress and recovery | Partly built | Built, not yet seen in a running build: an activity tray of running and finished work and a recovery card that offers to retry (`frontend/src/components/activity/`, `frontend/src/common/activity/`; unit tests; details are stripped of private values). Not built: the update dialog is not wired into the tray, and draft recovery for editors is design only (`docs/features/interface/draft-recovery.md`). Board `Progress`. |
| Fixes for defects seen in build 80 | Built, not yet seen in a running build | Language cards, plural forms, page titles, the converter's search label and the drawing board's height are fixed in source (`frontend/src/panels/config/personal/`, `frontend/src/panels/config/tools/`). Not looked at again in a browser. |
| Version and updated-at on the first screen | Built and seen in a running build | At the foot of the rail, from build-time constants; seen in the demo build. |
| Free, with nothing to buy | Built and seen in a running build | About shows this project's version and build time, where updates come from, that every feature is included and nothing is sold, and that the project is independent of the Open Home Foundation (`docs/screenshots/about-page.png`; seen again on 10 November 2026). The channel switch, automatic install switch and reachability check are not built. The launch screen no longer names the Open Home Foundation (not seen). |

## Not applicable to this product

| Feature | State | Where |
| --- | --- | --- |
| Windows virtual disk manager | Not applicable | A web application served from Linux has no Windows host to manage |
| Browser-extension download hand-off | Not applicable | No browser extension in this product |
| Job document wording | Not applicable | Applies to job-related products |
| Frameless desktop title bar | Not applicable | Runs in a browser or companion app |


## Universal feature crosswalk, December 2026

This inventory records every currently applicable requirement for the installed product, public documentation site, and repository duties. Every row was mapped on 11 December 2026 to project source, existing documentation and `ROADMAP.md`. "Built" means seen working in a running build or, for repository duties, present and in use. "Built, not yet seen" and "Built, not run on Windows" mean the source exists and that proof is still missing. "Not checked" means the proof could not be read from where the mapping was done. Tally: 47 built, 6 built, not yet seen, 5 built, not run on Windows, 47 partly built, 11 not built, 4 not checked, 8 not applicable; two rows stay partly mapped. A mapped row is not a finished feature: `ROADMAP.md` stays the authoritative state.

### Build and install

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Root `build.bat` and `build-installer.bat` | Built, not run on Windows | Both are at the root. `build.bat` builds the container image (`--run` starts it, `--demo`, `--supervisor`, `--deploy-assistant`); `build-installer.bat` builds the operating system image for a virtual machine or a Raspberry Pi into `dist\os` with its SHA-256. Running both on Windows is open in `ROADMAP.md` (Foundation). |
| One fresh Microsoft Windows build-and-run command | Built, not run on Windows | `build.bat --run` installs Docker Desktop through `download-dependencies.bat` when it is missing, builds the image and starts it on port 8123. A run on a fresh Windows computer is open in `ROADMAP.md` (Foundation). |
| One-command setup with an interactive TUI for every value | Not built | No terminal setup interface exists. `host.bat` and `host.sh` ask one question (which hosting mode); `build.bat` takes flags only. Every other value is set in the product's own first-run setup after it starts. |
| One-click dependency or prerequisite fetcher | Built, not run on Windows | `download-dependencies.bat` installs Docker Desktop with winget and returns a non-zero code when the administrator prompt is declined; `download-dependencies.sh` does the same on Linux. The Deploy Assistant's Settings, Setup installs Docker Desktop, VirtualBox, VMware, Java, Git, Python, Node.js, Ollama, VS Code and OpenSSH through Chocolatey (`deploy-assistant/FEATURES.md`). |
| Every application bundles its dependencies and prerequisites | Partly built | The container and operating system images carry everything the product needs at run time. The Deploy Assistant bundles its own runtime and fonts, but its targets (Docker, VirtualBox, VMware) stay separate installs fetched by its setup step. |
| Genuine Squirrel.Windows installers | Built, not run on Windows | The Deploy Assistant is packaged with the Squirrel maker (`deploy-assistant/forge.config.js`: `HAM-Deploy-Assistant-Setup.exe`, `RELEASES`, `.nupkg`) and every release carries its installers (`ROADMAP.md`, Release and process). The product itself ships as container and operating system images, not as a Windows installer. Installing on Windows is open. |
| Installing puts the application's command on PATH | Built | On install and every update the Deploy Assistant writes `bin\ham-deploy-assistant.cmd` beside Squirrel's stub and adds that one folder to the user PATH, read unexpanded and written back with its own registry type, then tells running programs; uninstall removes only its own entry and launcher (`deploy-assistant/src/backend/path-entry.js`, `deploy-assistant/src/squirrel-events.js`). A failure is logged in `path-setup.log` and never stops the install. Eight tests against a stand-in registry cover a long PATH, a missing PATH, the kept type, no duplicate after an update, exact restoration, an unexpected type and a foreign launcher, and two deliberate breaks turned them red. Proven on 11 December 2026 by the `Install, check the command on PATH, uninstall (Windows)` job of the Deploy Assistant workflow (run 48734504600): the built `HAM-Deploy-Assistant-Setup.exe` installed silently on a clean Windows runner, its folder was on the user PATH once with the other entries unchanged, a new shell found `ham-deploy-assistant` by name, and uninstalling restored the user PATH exactly. That job found the trailing-separator fault before it shipped. Not yet tried on the owner's own computer or across an update between two versions. |
| A local build-installer.bat publishes a GitHub release | Partly built | `build-installer.bat` checks before building that the GitHub CLI is installed and signed in, and publishes its result when the build succeeds, the operating system image or, with `--deploy-assistant`, the Squirrel `Setup.exe`, `RELEASES` and packages, through `scripts/publish-local-release.ps1`. That script refuses, publishing nothing, when tracked files have changes, HEAD is not on the default branch of origin, the tag exists or a file is missing; makes a normal release on the HEAD commit with every file's SHA-256 and the line count in its notes; reads it back (not a draft or prerelease, every file with its size, the tag on that commit) and removes it again if anything is wrong. The `Local release check` workflow drove every refusal and the plan with Windows PowerShell on a Windows runner on 11 December 2026 (run 48740404525), and saw `build-installer.bat` stop with exit 6 before Docker when the CLI was signed out. Missing: a real local build published end to end, which creates a public release and is the owner's to run. |
| Required-format self-signing only | Partly built | Operating system update bundles are signed with the project's own keys (secrets set 10 November 2026); an over-the-air update between two signed builds has not been observed. The Deploy Assistant is not code-signed and its update banner says so. |
| Chrome-style automatic updates | Built, not run on Windows | The Deploy Assistant checks its feed in the background and offers a restart (`deploy-assistant/src/backend/updates.js`, `autoUpdater`); not yet seen updating on Windows. The product updates through its own update feed and the Updates page (`docs/features/updates/`). |
| Original logo and packaged icon | Built | `deploy-assistant/build/icon.ico`, `.icns` and `.png` are packaged by Forge and Squirrel. Renaming the app and logo customization were seen in build 131 (`ROADMAP.md`, Language and voice). |

### Built-in tools and hand-off

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Universal local file converter | Partly built | Deploy Assistant Convert tab and the product's converter (`docs/features/tools/converter.md`). Missing: audio, video, Office and HEIC adapters, a queue that survives a restart, conversion in a separate process (`deploy-assistant/FEATURES.md`). |
| Full local Base64 toolkit | Built | Deploy Assistant Base64 tab with every encoding mode, files with a SHA-256 round trip and a ZIP of results. Missing: pause and resume for one very large file (`deploy-assistant/FEATURES.md`). |
| Universal quicktype type generator and GUI JSON editor | Not built | Absent from source; `deploy-assistant/FEATURES.md` lists the whole feature as missing. |
| Full Microsoft Windows virtual disk manager | Partly built | Deploy Assistant virtual disk library with create, attach, resize, compact, convert, merge and checkpoints (`deploy-assistant/src/backend/vdisk.js`). Not yet run on Windows. Missing: copying a physical disk, SDDL filters, a chain tree, change tracking. |
| Quick pack on a public GitHub Actions GitHub Actions runner | Not built | No quick pack route exists in either app or the workflows. |
| Universal throwaway Windows 11 test virtual machine creator and manager | Not built | The Deploy Assistant deploys the product to VirtualBox and VMware; it does not create Windows test machines. |
| Universal visual installer builder | Not built | No installer builder exists in source. |
| Universal Docker-hosted web app builder studio | Not built | Not started: no palette, canvas, inspector, project manager or deployment targets (`ROADMAP.md`, Later; `docs/features/interface/visual-web-app-builder.md`). |
| Full Minecraft server creator and manager | Partly built | Deploy Assistant Minecraft servers on four targets with catalogues, settings, players, plugins, backups and a schedule (`deploy-assistant/src/backend/minecraft.js`, `docs/features/minecraft-server/`). Not run end to end; missing Bedrock history, Forge outside Docker, permission plugins, resource packs and proxies. |
| Minecraft whitelist-player Docker-hosted web app | Not built | Allowlist editing exists inside the Deploy Assistant's server manager; no separate hosted web app for players exists. |
| Minecraft world generator in every server tab | Partly built | A world generator with a chunk grid is in the Minecraft overview (`deploy-assistant/src/renderer/parts/managers.js`); it is not repeated on every server tab. |
| Universal local Ollama suite manager | Partly built | Deploy Assistant AI models tab: install, owned process, the full library, fit verdicts, pulls, chat (`docs/features/ollama/`). Not run against a real Ollama here; missing harness profiles and resumable pulls. |
| External editor and VS Code hand-off | Built | Deploy Assistant opens an instance's Compose file and every export in VS Code (`deploy-assistant/FEATURES.md`). |
| Browser-extension download hand-off surfaces | Not applicable | Belongs to the browser extension, not to this product (`deploy-assistant/FEATURES.md`). |
| Publishing to a forge | Not built | Neither app publishes to a code forge; releases are made by the workflows. |
| Progress where it started, recovery where it broke | Partly built | Built and seen in the Deploy Assistant (deploys, Pi cards, downloads). In the product the activity tray, recovery card and update stages are built and not yet seen (`ROADMAP.md`, Shell and cross-cutting features). |
| Drawing and annotation with Drawesome | Partly built | Deploy Assistant Draw tab and the product's drawing board (`docs/features/tools/drawing.md`). Missing: drawing over every screenshot and preview in place, docking the toolbar. |

### Completeness and evidence

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Per-surface completeness inventory and parity | Partly built | This file, `ROADMAP.md` and `deploy-assistant/FEATURES.md` list every surface; parity between them and the boards has not been checked surface by surface. |
| Front-screen version and updated-at provenance | Built | Seen working: the version and update time are on the first screen and in every page footer (`ROADMAP.md`; the Settings footer reads the build and its time). |
| Real screenshots wherever a surface is described | Partly built | The public site and gallery use real captures; refreshing them from accepted captures is open (`ROADMAP.md`, Remaining required feature catalogue). |
| committed screen recording | Built | `docs/recordings/walkthrough.webm` (36 seconds, 285 KB) and its poster are committed and shown near the top of `README.md` with the commit (`5d196a8d1`) and method beside them: a development build of the frontend served by a real Core with the demo integration, driven by `scripts/record-walkthrough.mjs` in headless Chromium, recording only the app's page. It searches everything, opens Settings and Automations, and creates and saves an automation from a starting point. It has to be recorded again when the interface changes; the Deploy Assistant has no recording of its own yet. |
| Checked-in design-reference parity | Partly built | Many pages were redrawn to their boards (`ROADMAP.md`, Pages redrawn to their boards); several boards are not built. |
| Design surfaces live in the repository | Built | 55 canvas folders under `design/canvases/`, each with a handoff note. |
| layout clipping defect matrix for every built surface | Partly built | Clipping defects are logged per capture (`ROADMAP.md`, Layout defects seen in captures; canvases 46 and 47); no matrix covers every built surface. |
| Public screenshot gallery at usage limit reached | Partly mapped | The existing public gallery is live at `https://ding-ding-projects.github.io/home-assistant-material-gallery/`; its main source is `0923636e95e4275c72700339d44eee4b48851494`. A read-only review checked 46 tracked source images. None has a validated per-image producer receipt or source revision, and none matches an existing gallery asset by bytes, so no new image was published. The live home page and three sampled image URLs returned HTTP 200, which is not a full browser audit. Gallery issue 3 remains open for long-hash overflow at 360 pixels. Further publication requires source-bound receipts and privacy review.

### GitHub Pages and shared links

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| A Material Design 3 GitHub Pages carrying every feature | Built | `docs/site` uses the Material 3 styles in `docs/site/m3.css` and lists every feature with its state; deployed by `.github/workflows/pages.yml`. |
| A mobile-friendly GitHub Pages | Built | Responsive viewport and layout rules in `docs/site/app.css`; checked at phone widths in earlier runs (`ROADMAP.md`). |
| Verified installer download on Home | Built | Seen on the live site on 11 December 2026 at 1280 and 390 px; the downloaded `HAM-Deploy-Assistant-Setup.exe` of 1.5.22 matched the SHA-256 the page shows. Home has a Download for Windows card with the newest Deploy Assistant installer, its size and the SHA-256 GitHub recorded for it, with a copy button and the PowerShell check (`docs/site/app.js`); the Deploy Assistant page shows the SHA-256 on each card. Until 11 December the page lookup read only the newest 50 releases and found no Deploy Assistant release, so the live buttons were empty; `.github/workflows/pages.yml` now reads every page. |
| One detailed article per feature on the GitHub Pages | Built | `docs/site/build-documentation.mjs` renders all 170 files under `docs/features/` to `docs/site/guides/features/`. |
| Complete, scripted font vendoring | Built | `scripts/vendor-fonts.sh` downloads Google Sans Flex with a SHA-256 manifest and its licence; the Deploy Assistant and the site carry their fonts. |
| A real picture when a link is pasted into Discord | Built | `docs/site/index.html` sets `og:image` to the 1280 by 640 `social-preview-1.png`. |
| The GitHub Pages linked from the repository | Built | The repository's website field points to `https://ding-ding-projects.github.io/home-assistant-material/`. |
| private vocabulary only after authentication | Built | The personal wording file applies only inside the signed-in interface and is saved per account (`docs/features/language-and-voice/saved-on-the-instance.md`); the public site never loads it. |
| Private GitHub Pages delivered as a packaged desktop application | Partly built | The Deploy Assistant carries the site's articles offline in its Help and Articles tabs (`deploy-assistant/src/renderer/site-data.js`); there is no separate packaged copy of the whole site. |
| mobile PDF edition of every GitHub Pages | Partly built | `docs/site/build-pdf.mjs` builds one PDF of every article and the wiki from the guides the documentation build wrote: 100 by 178 mm pages, a contents page whose entries are links, links between articles rewritten to land inside the PDF, and a PDF outline. `docs/site/check-pdf.py` fails the build unless the page size, the outline, every internal link and the full article inventory are right; it turned red when one article was dropped from the contents. On 11 December 2026 it gave 922 pages, 175 articles and 866 internal links, all landing. The project-page workflow publishes it beside the site and the Articles page links it; the release workflow builds and checks it and attaches it to the release. Missing: a published release carrying it, which is made only when the release workflow is run by hand. |

### Language, voice, and personalization

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Default wording for job-related documents | Not applicable | The product has no job-related workflows. |
| Language modes | Built | English, Cantonese and both; seen in build 131 at three widths (`docs/features/language-and-voice/language-modes.md`). Cantonese for other pages is still partial. |
| Funny-level sliders and the dialog emoji switch | Built | Seen on 11 December 2026 in Personal settings: playfulness 1 to 5 for English and for Cantonese, the emoji switch and a live preview of a real message. |
| Local personal-vocabulary JSON upload | Built | Choose a file, checked in full, replace and clear; seen working (`ROADMAP.md`, Shell and cross-cutting features). |
| Drop a personal-vocabulary JSON onto the application | Built | Dropping the file works the same as choosing it; seen working. The celebration and sounds are built and not yet seen. |
| Universal School mode | Built, not yet seen | Built with one thing at a time and the attention modes (`docs/features/language-and-voice/school-and-attention-modes.md`); not yet seen in a running build of the product. On 11 December 2026 its settings were seen in Personal settings (name, the rules applied while it is on); it was not switched on, because that needs its PIN step. |
| Spoken narrator and voice pickers | Built, not yet seen | On-device voices only (`docs/features/language-and-voice/narrator-and-read-aloud.md`); not yet heard in a running build. |
| Polished action sounds with a Settings switch | Built, not yet seen | Built with a switch in Personal settings; not yet heard in a running build. |
| Scheduled and external settings sources | Partly built | Time rules and shared defaults are built and not yet seen (`docs/features/language-and-voice/schedules-and-shared-defaults.md`). Not built: triggers from an entity or a web service. |
| Renaming the application | Built | Seen in build 131: sidebar, tab title, reset. In the Deploy Assistant, notifications, About and a history entry are missing. |
| ADHD modes | Built, not yet seen | Built in the product with School mode; built and seen in the Deploy Assistant. On 11 December 2026 the Low stimulation, Focus spotlight, Time awareness, Momentum and One thing at a time switches were seen in Personal settings; their effect on other pages was not checked. |
| Dim sum surprise | Built | Seen in a running build on 11 December 2026 at 1100 px: a card with a dish from the public catalogue (`docs/features/language-and-voice/dim-sum-surprise.md`). |
| Public dim-sum photo source | Built | Photos and names come from the public catalogue `Ding-Ding-Projects/dim-sum-photos` and are cached locally. |

### Material Design 3, appearance, and layout

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Material Design 3 conformance | Partly built | Colour, type and shape tokens are in; motion tokens are not (`ROADMAP.md`, Shell and cross-cutting features). |
| Workflow navigation and window chrome | Built | Rail, floating pane and pill tabs, seen working; the Deploy Assistant has its own frameless title bar (not yet seen on Windows). |
| Material Design 3 motion with a complete reduced-motion path | Partly built | Reduced motion is honoured by the accessibility tools and the boards; motion tokens are not in the product yet. |
| Live charts in the Liveline style | Partly built | Built in the Deploy Assistant (smooth line, live dot, crosshair, reduced motion). The product's charts are the upstream ones. |
| "Did you clean the mess yet?" every 3 hours | Partly built | Built and seen on 11 December 2026 in a development build against a real Core: one non-blocking toast per interval with the full reason sentence, Cleaned, Remind me in 3 hours and Turn off, focus left on the page, no second reminder from a second tab, a switch and a 3 to 24 hour interval in Personal settings and the search of everything ([`clean-mess-reminder.md`](features/interface/clean-mess-reminder.md)). Missing: the rice-grain animation, a household's own name in place of "Your brother", and checks on a phone, in Cantonese and under reduced motion. |
| "Update coming soon" with detailed progress | Built | The card and its quiet state were seen working (`docs/features/updates/update-coming-soon.md`, `ROADMAP.md`). |
| Per-element appearance editor | Built | Fill layers, text, shape, accent and size for one element or every one of its kind; seen working. Type, layers and masks are built and not yet seen. |
| Infinite colour picker and translator | Partly built | A Colour tab was seen; the named palette, gamut chips and rainbow strip are built and not yet seen (`ROADMAP.md`, Appearance). |
| application logo customization | Built | Seen in build 131. |
| Overlays and panels | Partly built | Split panes and a resizable filter pane are built and not yet seen; panel size and position are not kept per surface. |
| Collapsible filters and statistics | Partly built | Built and not yet seen; no page sets the statistics strip's data yet. |
| Accessibility, sizing, and layout without layout clipping defect | Partly built | Accessibility tools are seen working; line and letter spacing and the fonts dialog are built and not seen; clipping defects remain open in `ROADMAP.md`. |
| Functional UI and truthful empty states | Partly built | Not-found, connection-lost, loading and error screens are built and not yet seen. |

### Navigation, search, and commands

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Practical in-app onboarding | Partly built | First-run setup with Back, Next, save and resume (`docs/features/setup/`); first-run setup was seen on the VMware image; not every wizard has all its steps. |
| application extension support | Partly built | Built and seen in the Deploy Assistant (manifest per folder, permissions, own process). The product has the upstream resources and custom panels only. |
| Browser-style tabbed navigation | Built | Every page open by default, New tab catalog, close and reopen; seen working (`docs/features/interface/navigation-pane-and-tool-pill.md`). |
| Regex builder on every search surface | Built | Pattern workbench on every search field; seen working. Full parity with the reference workbench is missing. |
| `Ctrl+Shift+F` command palette | Built | Seen on 11 December 2026 in a development build against a real Core: Ctrl+Shift+F opens it on any page with Navigate, Commands, Settings, Entities, Devices and Areas, the pattern workbench and the keyboard help (move, open, switch a row, open in a new tab, pin). Searching "dark" or "theme" now finds Theme and dark mode. |
| A context menu on every element | Partly built | The menu, its filter and page tools are in; entries specific to what was clicked are built and not yet seen. Seen on 11 December 2026 in a development build against a real Core at 1280 px: right-clicking a Settings tile opens the menu with its filter field, Open, Edit appearance, Read aloud, Copy, Lock this element, Export and History, each with its key. |
| Context menus show working shortcuts | Partly built | Shown where a menu exists; not checked against every registered shortcut. Seen on 11 December 2026 in a development build against a real Core at 1280 px: every entry of the menu shows its key. |
| Rich controls wherever a value is shown | Not checked | Not compared against the contract page by page. |
| Guided forms | Partly built | The worked example and practise control are built and not yet seen; no page supplies an example yet (`docs/features/interface/guided-form-example.md`). |
| Per-control info icon buttons | Built | Seen on 11 December 2026 beside every setting in Personal settings (`docs/features/interface/information-buttons-and-starting-points.md`). |
| Settings that explain themselves | Partly built | Personal settings and the General page explain their settings; other pages do not. |
| Quick add beside every Settings pointer | Not checked | Not mapped page by page. |
| Choose the profile folder and save folder; the profile folder is an repository | Not applicable | The product runs as a server with one configuration folder, kept as a Git repository for its records; there is no per-user profile folder to choose. |
| A drop helper beside every folder and file path box | Partly built | Every path box of the Deploy Assistant (SSH key file, virtual disk file, parent and conversion target) has a drop helper built once as `dropHelp` (`deploy-assistant/src/renderer/parts/path-drop.js`): one item of the right kind, an extension check where the box has one, the real path from `webUtils.getPathForFile`, a main-process check that it exists and whether it is a folder, refusals in words with the box unchanged, and the window-wide drop target kept out. A test turns red when a path box has no helper. Seen on 11 December 2026 in the app's page in Chromium with a stand-in for the computer: two items, a folder, a missing path refused and a file accepted. Missing: a drag and drop in the built Electron app with real paths, and boards on the design canvas. The product's own pages run in a browser and type paths on the server, where a local drop cannot give the path. |
| Presets for blank-slate editors | Partly built | Starting points for empty templates, dashboards, automations and scripts are built and not yet seen; other empty editors have none. Seen on 11 December 2026 in a development build against a real Core at 1280 px: six starting points in an empty automation. |

### Records, history, and messages

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Local version history | Partly built | Appearance, accessibility and open tabs have local history with undo from every page with page tools; not in dialogs. |
| Export everything, in every format | Partly built | CSV, JSON, Markdown, text, HTML and print from page tools; no spreadsheet or PDF formats. The Deploy Assistant exports eleven formats and a ZIP. |
| Bulk actions everywhere | Partly built | The selection bar is built on ten tables and not yet seen; other tables do not have it. Seen on 11 December 2026 in a development build against a real Core at 1280 px: the selection bar on Automations with Enable, Disable, Export, Move to category, Add label, Move to area and Delete. |
| Changelog viewer | Built | The Release notes page in Settings reads `frontend/src/data/changelog.json`, generated from `CHANGELOG.md` with a link to each commit. |
| Offline documentation browser in every application | Built | Help opens bundled articles inside the interface without other hosts; seen in build 131. The Deploy Assistant has Help and Articles tabs. |
| Provider-authored text is rendered | Partly built | Markdown is rendered in tools; release notes and changelog entries do not use one shared isolated renderer yet. |
| Non-blocking notifications and their centre | Partly built | Notifications are a page with search and selection; history, severity filters and stacked toasts are built and not yet seen. |
| Workspaces use dockview | Not built | dockview is not a dependency of either app. |
| Every rich text box uses TinyMCE | Not built | TinyMCE is not a dependency of either app. |

### Release pipeline

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| A real release on every push | Partly built | Every push to `main` that touches the product builds the images, publishes the container image and moves the update feed (`.github/workflows/release.yml`). The GitHub release with its files is published only on a manual dispatch (the `publish` job's condition), so the newest release is `v2026.11.3.591` of 1 December. |
| End-to-end workflow timing in release notes | Built | The release step writes the workflow start, release time and seconds end to end (`.github/workflows/release.yml`). |
| Line counts counted by GitHub Actions | Built | The release workflow's Count lines step runs `scripts/count-lines.py`, a committed counter with one row per part and a catch-all row, and puts its table in the release notes. Until 11 December 2026 the step counted every line outside the upstream folders, fonts and generated pages included (584,148 against 257,497). |
| Public dim-sum photo references in releases | Built | The Deploy Assistant workflow picks a dish whose photo is published in the public catalogue and names it in the release. |
| Dim sum release code names | Built | Chosen once per release from the public catalogue (`.github/workflows/deploy-assistant.yml`). |
| GitHub Actions dependency or prerequisite bootstrap and safe outputs | Built | The workflows install their own toolchains and write outputs through `GITHUB_OUTPUT` with `set -euo pipefail`. |
| Live GitHub Actions runner selection | Partly built | Runners are chosen per architecture from a fixed matrix (x86 and ARM); there is no live selection. |
| Encrypted public builder for private repositories | Not applicable | This repository is public and builds on its own runners. |

### repository records and README

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| A tabbed README, not a scroll | Built | `README.md` opens with what the project is, a table of where to go and the recording; running the container stays open, and every long reference section (operating system images, cloning on Windows, building, what is in the repository, updates, releases, size, screenshots, design) is a collapsible section under a descriptive summary. `CONTRIBUTING.md`, `LICENSE`, `SECURITY.md` and `CODE_OF_CONDUCT.md` exist, so GitHub shows them as tabs. |
| How long a human would have taken | Partly built | `scripts/count-lines.py` counts the hand-written lines by part and gives a range for how long they would take by hand, labelled as an estimate with its rate (50 to 150 finished lines a working day, 230 days a year) and arithmetic; on 11 December 2026 it gave 257,497 lines and 7.5 to 22.4 person-years. The release workflow puts the table and estimate in every release's notes, and `README.md` explains the method. Missing: the figure in `README.md`, which may only be copied from a published release, and none has been published with this count yet. |
| Sanitized instruction mirror | Partly built | `AGENTS.md` and `CLOSEOUT_PROMPT.md` carry the public form of the working rules; no complete mirror is kept. |
| Sanitized vocabulary-discipline block in `AGENTS.md` | Built | The opening section of `AGENTS.md` says the conversation vocabulary never appears in anything published and how to scan for it. |
| Vocabulary hash lock | Not built | No hash of the vocabulary is recorded in this repository. |
| `ROADMAP.md` checklist | Built | `ROADMAP.md` marks `[x]` only for what was seen working. |
| One Markdown file per feature | Built | 170 files under `docs/features/`. |
| Postman collections for HTTP APIs | Partly mapped | The backup HTTP collection, master collection, category guide and generated guide pages are present. Both JSON collections parse, source routes were reviewed, and the docs build produced 174 pages. Other API categories, live Postman import and live request behavior remain unverified. See `docs/features/http-api/README.md`, `docs/features/backups/backup-api.postman_collection.json`, and `docs/postman/home-assistant-material.postman_collection.json`.
| Wiki and GitHub Pages source kept current | Partly built | The site source in `docs/site` is rebuilt on every push; the wiki is enabled and its currency has not been checked. |
| `HANDOFF.md` and the GitHub handoff section | Built | `HANDOFF.md`, newest section first. |
| pushed `CLOSEOUT_PROMPT.md` | Built | `CLOSEOUT_PROMPT.md` is at the root. |
| Discussions as the running record | Not checked | Discussions are enabled; whether they hold a running record could not be read from here. |
| GitHub Project linked to the repository | Not checked | Projects could not be read from here. |
| repository operational skill | Partly built | `frontend/.agents/skills/` holds the upstream frontend skills; there is none for this repository's own build and release. |

### Safety, locks, and authentication

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Two-key super confirmation | Built | Every destructive question asks for two keys and a slide; seen working. |
| Toy locks on every element | Partly built | A page, a dialog or one element can be locked; PIN unlock for elements is written and only the hold was exercised (`docs/features/access/locks.md`). |
| Support Tickets recovery desk | Built | `docs/features/help-and-privacy/support-tickets.md`; built in the product and seen in the Deploy Assistant. Seen on 11 December 2026: the Support page with the ticket list, the form to open a ticket and the local support bundle. |
| The unlock ladder | Partly built | Hold and PIN with growing waits are built; the other rungs of the board's ladder are not (`ROADMAP.md`). The full ladder is built in the Deploy Assistant. |
| Built-in authenticator | Built, not yet seen | The authenticator card on the profile page is built and not yet seen; the Deploy Assistant's is built and seen. On 11 December 2026 the card was seen on the profile's Security tab; setting it up was not driven. |
| QR pairing for OTP registration | Built, not yet seen | `docs/features/access/qr-pairing.md`. |
| Free by default, honest when paid, never nagging | Built | The About page says it is free and independent; the paid cloud service is hidden in the interface (`ROADMAP.md`). |
| The first account created becomes the owner | Built | The first account made in first-run setup is the owner, as in upstream onboarding; seen on the VMware image. |

### Status Hub

| Required capability | State | Evidence or next action |
| --- | --- | --- |
| Status Hub registration and status surface | Not applicable | A duty of the working sessions and the Status Hub, not of this product (`deploy-assistant/FEATURES.md`). |
| Discord status bridge | Not applicable | Belongs to the Status Hub (`deploy-assistant/FEATURES.md`). |
| Verified panic dispatch | Not applicable | Belongs to the Status Hub (`deploy-assistant/FEATURES.md`). |
| Tidbyt status frames | Not applicable | Belongs to the Status Hub (`deploy-assistant/FEATURES.md`). |
