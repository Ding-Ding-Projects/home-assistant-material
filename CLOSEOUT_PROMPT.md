# Continuation prompt

## Objective

Confusion and polish sweep of Home Assistant Material, requested by the owner on 15 December
2026 at 17:37 Eastern: go through the demo screens, fix what is unclear, unfinished or cramped,
keep every feature, merge to main often, then start a release.

## Latest user direction (15 December 2026)

- Do a full sweep for confusing and unfinished screens, polish, and merge to main.
- Start a release after the polish is on main.
- Never remove features.

## Current source state

Main is `838c9004a` before this prompt. The sweep landed in five commits on main:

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

## Release

A release run was dispatched on main after the polish. It waits behind the earlier dispatched
run for `8dcc6d087`. Read its result before starting another.

## Not swept yet

Map, Logbook, To-do, Calendar, Media, Recordings, Entities, Scenes, Queue, Notifications,
Profile and the dialogs. The phone tab strip scrolls with an edge fade by design.

## Next step

Read the release run's result. If it fails, read the failing job and fix it on main. Then
continue the sweep with the screens listed above.
