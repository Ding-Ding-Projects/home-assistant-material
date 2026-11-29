# Continuation handoff

## Resume the portable and appliance work

Use `dd3c69ab0cf1c5128c672fd58fb997abe1e74782` for the repaired Windows portable and `0b5498bc90995074a685364be048565c3350eb9c` for the verified standalone appliance, production container, deployment installer and add-on catalog. The portable restored all 60,185 source paths and rebuilt from its own bundled source. The add-on catalog restored all seven files and produced local AMD64 and ARM64 images. Ubuntu WSL 2 built the x86-64 OVA, VDI, VHDX and VMDK. The [current build handoff](HANDOFF.md#portable-source-restoration-and-add-on-catalog) identifies the exact build outputs and their distinct source revisions.

Public `main` was `a73ba86c18fcb5ae5e85d50502d1197979d593b9`. The full publication check remains at 8,923 findings. Keep all eleven local task branches and the original build outputs until public integration is verified. The reviewed single-file correction is `9998dd2a73e48c20e093bbbcfc88e72b706dd7d3`. Resolve the publication check before transmitting candidates. The twelve issues remain open. Outstanding checks include native Windows appliance packaging, interaction with the portable controls, first boot and device update, and Supervisor installation and ingress. Build 574 remains the last verified public release.

## Earlier handoff records

The following entries describe preceding candidates. The verified release source and current outstanding acceptance are recorded above.

## Resume the combined candidate at 9e60f5798

Start from local revision `9e60f5798`. Grow-light revision `99f8b6a95` is included. Grow-light history counts recorded on-time from household midnight and shows the scheduled target separately. Gaps leave the total partial; an empty follow-up retains observed time, and an interrupted refresh marks the last reading stale at its original observation time. Recorder and browser verification remain pending. Public `main` remains `a73ba86c18fc` with 12 open issues. The sweep and speech changes are reconciled. Read the [combined handoff](HANDOFF.md#combined-local-candidate-through-9e60f5798) for the revision map, the four checksum manifests covering 12 board images among the 29 assets in published release `v2026.11.2.574`, and the build hashes specific to the earlier `b1dc7ea100ba` revision.

Alongside the frontend wheel at `b1dc7ea100bab2e8b6bc089c38e514e82c2d366a`, the production container build from a clean, pinned WSL checkout exited 0 with local image ID `sha256:68e2e77181b05262536cc1a02ec45eed7d1c51d77324e4de44b8071a11142c7b`. The portable build, wheel and container image all predate the media and grow-light changes. The image was neither launched nor pushed. A standalone OVA build from `b1dc7ea100ba` was started locally using the published build-574 application image digest `sha256:72f12f1c0163cec4e24dc47ce1712b823f88af3444d1cc2663ad0281aae87566`. Boot was not attempted.

Resolve the full publication check before any public update. The one-file identifier correction has only a local result. Outstanding evidence includes live world generation, device boot and installation, the update path, and interaction with the dashboard controls. Use the [roadmap](ROADMAP.md) to track them. The records below describe earlier states.

### Earlier continuation history

## Current integration candidate

On 29 November, `ai/integration/20261129-issue-sweep` brought the recovered changes from `a3e247ab3` forward onto the published baseline `a73ba86c1`. The two handoff conflicts are resolved here. All 12 issues remain open. The original evidence and outstanding checks for each issue are in [HANDOFF.md](HANDOFF.md). Use [ROADMAP.md](ROADMAP.md) for the full inventory. Build 574 remains the published baseline.

## Speech options candidate

Branch `ai/fix/20261129-speech-options` starts from
`a73ba86c18fcb5ae5e85d50502d1197979d593b9`. The candidate leaves options for
`tts.speak` to the provider-aware service field and retains the existing
`tts.say` quick editor. The five implementation and documentation paths are:

- `frontend/src/components/action-editors/domains/media.ts`
- `frontend/test/components/action-editors/rich-editors.test.ts`
- `docs/features/automations/quick-actions.md`
- `ROADMAP.md`
- `HANDOFF.md`

The modern and legacy demos compiled from `9f0277b55`. Runtime acceptance remains open. The complete
public-source check reports 8,906 unreviewed candidate or encoding findings.
Transmission is blocked until those findings are adjudicated.

### Previous handoff, 29 November

Updated 29 November 2026. The issue sweep was requested and paused before any code change
because the account was at its weekly usage limit threshold. Previous pass: 27 November 2026. Longer record: [HANDOFF.md](HANDOFF.md).
The authoritative state is [ROADMAP.md](ROADMAP.md).

### Previous handoff, 27 November

Continue the 12 open issues and six handoff items on `main` in the primary checkout. The verified baseline is `ddc8aea3f78d5658563509616bdf5535155e5759`. The current edits and their remaining checks are summarized at the top of `HANDOFF.md`. Use one assigned worker per item, keep overlapping writes serialized, and preserve the existing edits. Published checks for the camera list and timeline, printer cards, and phone card editor used synthetic fixtures.

The account boundary stopped new work before an integrated build, the final publication scan, release and issue closures. Reverify the remote tip, finish and verify the candidate on isolated targets, then push `main` and check the exact remote SHA. Close each issue only once its resolution is verified. Complete the goal after all 12 closures and all six handoff items have verified results.

Updated 27 November 2026. The five features and both follow-ups reached main at `1fe47b5db`. Chromium component checks and the remaining published-build acceptance steps are recorded in [the roadmap](ROADMAP.md). The branch list below describes the original pause on 25 November. Longer record: [HANDOFF.md](HANDOFF.md).

## Objective

Finish, verify and ship the 12 open issues and the work drawn on the design canvases in
`design/canvases/`, then update the owner's instance only on a verified pass.

## State on the remote

- `main` contains pull requests #14 and #15 (merge tip `de762baa7`, followed by this handoff).
  Build 574 was published on 29 November from `ca155c427` as a normal release with 29 assets.
  Its contents have not been checked on a running system.
- On the merged tree the frontend type check, 85 frontend tests and 56 backend tests passed. The
  release run for build 574 succeeded; no local full suite or browser check ran.
- `ai/wip/20261127-issue-sweep` (`a3e247ab3`): unfinished, unverified edits for the issue sweep.
  Not merged. Its handoff lists what each issue still needs.
- `worktree-wf_d6ee1ac0-504-1` (`3eafb6dcd`): unverified card editor candidate, second commit
  stopped partway. Remove the scratch probes under
  `frontend/test/panels/lovelace/editor/scratch/` before any merge. A later check could not
  reproduce the empty Config tab for one tile card at 390 x 844; other cards were not checked.
- `ai/prepare-restore-acceptance-571` and `-572`: acceptance lanes pinned to build 572.
- `channel`: the release update feed. It has its own history and is never merged into `main`.

## Next steps

1. Build the reconciled candidate and address the remaining work for each issue. Review publication findings before any public transfer. Keep runtime checks pending until they can run.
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
