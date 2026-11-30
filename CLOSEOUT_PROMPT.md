# Continuation handoff

Updated 30 November 2026. The vendored sources moved to core `2026.11.3`, frontend
`20261028.8` and supervisor `2026.11.1`; the landing page and version files moved to their
default-branch heads. Previous pass: 29 November 2026. Longer record: [HANDOFF.md](HANDOFF.md).
The authoritative state is [ROADMAP.md](ROADMAP.md).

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
