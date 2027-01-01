# Continuation prompt

## Marketplace links

Read [the package guide](docs/features/marketplace/install-from-github.md). The link path uses a checked repository index, one explicit trust decision and the existing package updater. Server access stays outside the browser. The isolated installation, digest rejection, disabled update and synthetic upgrade were exercised. Before release, verify a signed-in end-to-end installation. The frontend type check still reports an unrelated conversion in test/components/ha-sortable.test.ts.


## Profile security, 2026-12-29

The session and script access lists now share search, regular expressions and confirmed batch removal. The focused suites passed 103 tests using synthetic data. Keep the two scopes separate and verify a disposable account before any live acceptance claim. Earlier work follows below.

## Objective

Confusion and polish sweep of Home Assistant Material, requested by the owner on 15 December
2026 at 17:37 Eastern: go through the demo screens, fix what is unclear, unfinished or cramped,
keep every feature, merge to main often, then start a release.

## Latest user direction (15 December 2026)

- Do a full sweep for confusing and unfinished screens, polish, and merge to main.
- Start a release after the polish is on main.
- Never remove features.

## Current source state

Main was `838c9004a` before the first version of this prompt. The sweep landed in five commits on main:

- `00168657d` Paused restore gets an Enter password button; demo shows readable states,
  integration names, trigger names and its four areas; the Developer tools title, Settings row
  and sidebar agree; the configuration check card fits a phone; the update hint only names
  buttons that exist; the cloud service is called Home Assistant Link everywhere.
- `921c2eae4` Logs source picker sits under the title on a phone; the Camera recording row text
  is shorter; the build ring says "{done} of {total} jobs done".
- `a2d716486` List pages with a numbers strip say their count sentence once; device rows on a
  phone list the maker and model once; the Model column gets more width.
- `172348537` The Logs source picker can use the whole line on a phone.
- `838c9004a` Design canvas 66 (sweep polish) has three boards with before and after stages.

Each change was checked in the published demo at wide and phone widths. The full unit test
run passed (10914 tests). The only type error is an older one in
`test/components/ha-sortable.test.ts`.

## Second pass (15 and 16 December 2026)

The owner asked to carry on until every screen was swept. These landed on main, each checked in
the published demo at wide and phone widths unless noted:

- `134aca0c3` Bundled pictures and map tiles load from the configured static path, so the Map
  shows its tiles, zones, people and zoom buttons again in the demo.
- `54f16191b` A one-day Recordings range names its day once; Scenes leaves out the page heading
  when the empty card already explains scenes; the last Profile card has a More settings heading.
- `914ef2128` Demo data: grouped entities on the grow light devices get their own names, so rows
  read Growth stage and Last watered instead of repeating the device name.
- `edf2226ff` Map buttons sit on a solid backing with a gap; the notifications drawer link reads
  Open as a page instead of being blank.
- `c24f5699e` The queue card for a restore that needs its password says Enter password.
- `3ecbabbda` The details dialog offers History and Settings once, as tabs, not again in its
  header. The end-to-end test now clicks the History tab.
- `3caf582ca` Sortable column names in tables use the same small capitals as the others.
- `5a1a28664` Entities on a phone, grouped by device, stop naming the device on every row. A table
  column can say it holds the same value as another column with `sameValueAs`.
- `fad4b210c` Design canvas 66 has two more boards (RepeatsPhone, MapNamesWide) with before and
  after stages.

The full unit test run passed (10914 tests). It also reports 7 unhandled errors from
`test/panels/config/tags/tag-card-details.test.ts` (ResizeObserver is not defined in
`ha-skeleton`); they were there before this pass. The only type error is the older one in
`test/components/ha-sortable.test.ts`.

## Not in the demo

Logbook, To-do, Calendar, Media and History are not demo panels, so they could not be checked
live. Their routes redirect to the home page in the demo.

## Left as is

- A phone page sometimes shows a thin horizontal scrollbar at the bottom (Scenes, Profile).
- Profile settings show a heading and a field label with the same words, as upstream does.
- The Basement sensor rows keep the device name, because its entity names do not start with it.

## Release

A release run of release.yml is started from main by hand right after this file is pushed,
as the last step of the pass. It is the newest workflow_dispatch run in the list and waits
behind any run already in progress.

## Next step

Read the release run's result. If it fails, read the failing job and fix it on main. The tag card
test's ResizeObserver errors are the next small cleanup.
