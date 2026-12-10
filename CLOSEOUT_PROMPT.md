# Continuation handoff

Updated 10 December 2026. The objective covers all 130 applicable entries in the current project
feature crosswalk across the installed product, Deploy Assistant, and public documentation
website. The backup pointer work is one subtask. The Saving space setting remains opt-in, and
newest-backup retention and rollback protections remain active.

## Expanded feature scope

The project feature-status file has 233 historical rows and a 130-row crosswalk, but the current
crosswalk has not yet mapped entries to implementation or evidence. The visual web app builder is
absent. Its inventory row and documentation are present; design, implementation, and runtime
evidence remain unfinished.

The full-scope work is tracked by issue
[#27](https://github.com/Ding-Ding-Projects/home-assistant-material/issues/27) and Discussion
[#28](https://github.com/Ding-Ding-Projects/home-assistant-material/discussions/28). The backup
subtask remains on issue [#25](https://github.com/Ding-Ding-Projects/home-assistant-material/issues/25)
and Discussion [#26](https://github.com/Ding-Ding-Projects/home-assistant-material/discussions/26).

## Current candidate

The task branch `ai/feature/20261209-backup-cloud-retention` is based on
`466e468ff3a802c67b8abbc784b197eb6cf621fc`; its current source and documentation edits are still
local and have no new commit. The shared streamed readback path covers Google Drive and OneDrive.
Uploaded backups schedule the existing pointer pass after successful locations are registered. A
full size and SHA-256 match is required before local removal. Core now stages generated archives and
uses one locked, no-replace path for creation, uploads, bring-back, and conditional deletion. A
local adapter without conditional deletion is not eligible for pointer conversion, so Supervisor-only
local storage remains unsupported until its API can accept the expected digest. The container
registry keeps its existing verification path. English and Cantonese setting copy names all three
providers.

Six focused cases pass: changed-byte deletion refusal, no-replace storage, conditional-local
capability availability, and the three upload-trigger scheduling cases. The full suite and
interface tests remain unrun. Real provider upload, restore, live-instance, and browser verification
remain pending. The documentation data contains 71 entries; its hand-written 70-item site inventory
includes the backup-pointer entry, and the full documentation builder produced 173 pages in a
temporary output. The actual browser, network, accessibility, and visual audit remains pending.

## Public record and scan status

The site generator withholds the body of historical commit
3920174d1f8d23686528d9631cd53a86c36ae5e5 while keeping its date, title, and identifier visible.
The history remains unchanged. The isolated scan of the four deployed JavaScript assets returned
exit 0. The broader source scan still has 100 lexical matches across 24,457 paths, mostly unchanged
upstream source; this is not a whole-project clean-scan result. The static site inventory check found
all 70 required site feature identifiers, then its browser portion stopped because Python Playwright
is unavailable. Six focused backup test cases pass, but the full suite and browser run remain
unverified.

## Main integration and preserved local work

user directed this work to reach the repository's `main` and requested the same for existing local
changes. The primary checkout contains 7,358 untracked companion files. Its 177,795,980-byte
`build-companion/.snapshot/source.pack` exceeds the single-file upload limit, and no supported
large-file transfer route is available. Those files remain untouched in their original checkout;
they have not been staged or partially transferred. This blocks an all-work push to `main` until a
supported transfer route is available.

## Next steps

Review and commit the completed backup changes on the task branch, push it for preservation, then
integrate the verified task contribution into `main`. Preserve the primary checkout's existing
local files and do not stage or drop the oversized source pack. Read back the exact Git remote refs after
each push. Track the Pages and release runs, and verify deployment and runtime/provider behavior
before claiming the feature is complete. Leave all missing checks explicit.

Continue from issue [#25](https://github.com/Ding-Ding-Projects/home-assistant-material/issues/25),
the rolling Discussion [#26](https://github.com/Ding-Ding-Projects/home-assistant-material/discussions/26),
[HANDOFF.md](HANDOFF.md) and [ROADMAP.md](ROADMAP.md). Previous detailed continuation notes begin
below; the newest state above controls.

## Work of 1 December 2026

- Automations list: a narrow-width enable switch on each row (`ed3a41561`). Verified on a
  throwaway copy of build `2026.11.3.579` at 390 px: the switch turned an automation off and on,
  confirmed through the API.
- Tabbed card (`custom:tabbed-card`, a community card): its own editor opens as an empty pane
  here, so this interface now always uses a built-in editor for that type (`3f8da96e7`), and
  that editor now covers every documented option (`72cd0478f`, see
  [docs/features/dashboards/tabbed-card-editor.md](docs/features/dashboards/tabbed-card-editor.md)).
  Verified from source against tabbed card v0.3.3 on a throwaway instance (every option saved,
  read back, and shown by the real card); not yet seen in a published build.
- A release run (workflow dispatch on the `main` tip that carries this handoff) was queued
  behind the push run for `3f8da96e7` at handoff. When it succeeds it publishes the next normal
  release and moves the feed; check the latest `workflow_dispatch` run of `release.yml`.
- The tabbed card editor's design is on canvas 52 (`design/canvases/52-tabbed-card-editor/`,
  five interactive boards with rendered frames). Published build 2026.11.3.587 was checked with
  the real tabbed card on a throwaway instance: every option saved, read back and shown by the
  card. Folded form sections now skip values equal to the field's default (`7c1d5fdec`, unit
  tested); that change is in the next release run, not in 587.
- The owner's instance was not reachable during this pass and was not updated.

## Objective

Finish, verify and ship the 12 open issues and the work drawn on the design canvases in
`design/canvases/`, then update the owner's instance only on a verified pass.

## State on the remote

- `main` contains pull requests #14 and #15 (merge tip `de762baa7`) and the upstream move of
  30 November (core `2026.11.3`, frontend `20261028.8`, supervisor `2026.11.1`). Build 574 was
  published on 29 November from `ca155c427` as a normal release with 29 assets. Release run 576
  finished with every job succeeded and published `v2026.11.3.576` as a normal release
  targeting `3920174d1`, with 29 assets
  ([run](https://github.com/Ding-Ding-Projects/home-assistant-material/actions/runs/46358328870)).
  The stable feed offers Core `2026.11.3.576` and Supervisor `2026.11.1.576`; the container
  image pulls anonymously. It has not been run on a device.
- On the merged tree the frontend type check, 85 frontend tests and 56 backend tests passed. The
  release run for build 574 succeeded; no local full suite or browser check ran.
- `ai/wip/20261127-issue-sweep` (`442a7cf47`): unfinished, unverified edits for the issue
  sweep, refreshed with `main` on 30 November. Not merged into `main`. Its handoff lists what
  each issue still needs.
- `worktree-wf_d6ee1ac0-504-1` (`3eafb6dcd`): unverified card editor candidate, second commit
  stopped partway. Remove the scratch probes under
  `frontend/test/panels/lovelace/editor/scratch/` before any merge. A later check could not
  reproduce the empty Config tab for one tile card at 390 x 844; other cards were not checked.
- Eleven branches from the 29 November session (`ai/feature/20261129-*`, `ai/fix/20261129-*`,
  `ai/integration/20261129-issue-sweep`, `ai/release/20261129-material-candidate`) existed only
  on one machine; on 1 December they were pushed unchanged to the remote for safekeeping. None
  is merged into `main`. Their worktrees remain on that machine.
- `ai/prepare-restore-acceptance-571` and `-572`: acceptance lanes pinned to build 572.
- `channel`: the release update feed. It has its own history and is never merged into `main`.

## Next steps

1. Finish each issue on the refreshed `ai/wip/20261127-issue-sweep` branch, run the focused
   tests, an integrated build and the publication scan, then merge it.
2. Fix the two layout defects listed at the top of the roadmap.
3. Start one release build from the verified `main`, check it on throwaway copies, and tick
   roadmap rows only with that evidence.
4. Close each issue only once its resolution is verified.
5. Only on a pass, update the owner's instance, Supervisor first and with a backup.

## Rules that must hold

- Keys only for SSH, private keys refused, port 22222 kept inside the home network.
- No confirmation is weakened; Stop on the printer asks first.
- Every search field keeps its pattern workbench. Times are 24-hour; layouts sized for a 390 px phone first.
- No private wording, machine path, serial, access code or real address in any file here.
