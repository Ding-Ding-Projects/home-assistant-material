# Continuation prompt

## Objective

Usage-limit closeout for Home Assistant Material, requested by the owner on 12 December 2026
at 17:05 Eastern: preserve all work, then prepare a branch cleanup. This pass is preservation
first; no branch has been deleted.

## Latest user direction (12 December 2026)

- Usage-limit closeout plus the one-pass branch cleanup for this repository and two others.
- Deletions on the remote wait for the owner's own confirmation of the exact list below.
- Never remove features.
- Start a release when the merged work is worth one.

## Current source state

Main was `40d6e1187` ("Release notes: keep older releases in the change list and refresh the
notes site") before this prompt, confirmed on the remote. Every task session that worked on
this repository today has finished; their notes record their commits on main, read back.
No local work, stash or worktree was found to preserve on the closeout machine.

The newest published release is `v2026.12.2.735` (commit `17fb0f84d`). Main adds the queue
fixes (`c76322e73`, `ee7b68973`) and the release notes pipeline change (`40d6e1187`) on top,
so a Release run is dispatched on main right after this prompt lands.

## Branch cleanup candidates (tip is an ancestor of main)

| Branch | Tip | Last commit |
| --- | --- | --- |
| `ai/feature/20261204-upstream-update` | `47590fb3f` | 2026-12-04 |
| `ai/feature/20261209-backup-api-postman` | `afea54057` | 2026-12-10 |
| `ai/feature/20261209-backup-cloud-retention` | `dff17d5fd` | 2026-12-10 |
| `chicken-ai/dew-test` | `cf667c0d0` | 2026-12-11 |

A deleted branch can be recreated from its tip with
`git push origin <tip>:refs/heads/<branch>`, since every tip stays reachable from main.

## Kept: work that is not on main

- `ai/integration/20261129-issue-sweep` (`021814b97`, 23 commits not on main) and the
  branches it contains: `ai/feature/20261129-appliance-build-mode`,
  `ai/feature/20261129-dashboard-resource-state`, `ai/feature/20261129-grow-light-recorded-day`,
  `ai/feature/20261129-world-generation`, `ai/fix/20261129-dashboard-touch-and-playback`,
  `ai/fix/20261129-portable-source-cache`, `ai/fix/20261129-public-design-identifiers`,
  `ai/fix/20261129-readable-controls`, `ai/fix/20261129-speech-options`,
  `ai/release/20261129-material-candidate`.
- `ai/wip/20261127-issue-sweep` (`442a7cf47`), unfinished sweep checkpoint.
- `ai/prepare-restore-acceptance-572` (`67057e037`) and `ai/prepare-restore-acceptance-571`
  (`1b076a8e0`, contained in 572).
- `worktree-wf_d6ee1ac0-504-1` (`3eafb6dcd`), unfinished card editor follow-up.
- `channel`: the update feed branch, used by the release pipeline. Never delete it.

## Not done here

- Screenshot gallery publication for this pass: no image-gallery helper is available in the
  closeout session.
- The local archive backstop folder is not reachable from the cloud closeout machine; the tip
  table above is the restore record for the four candidates.

## Next steps

1. After the owner confirms, delete exactly the four candidate branches and read back the
   branch list.
2. Read the Release run's result and the published release (not draft, not prerelease).
3. Decide with the owner whether the 29 November issue sweep branches should be merged into
   main, since part of that work (grow light history, docked media controls) was later rebuilt
   on main in a different way.
