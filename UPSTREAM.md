# Upstream sources

Home Assistant is developed across several repositories. This repository vendors each
one into its own subfolder at a pinned release, so the whole product builds from a
single checkout.

| Subfolder | Upstream repository | Pinned release | Commit |
| --- | --- | --- | --- |
| `core/` | https://github.com/home-assistant/core | `2026.12.3` | `88cf139e2cae5a6b00e7c4ee747b0cf28178b572` |
| `frontend/` | https://github.com/home-assistant/frontend | `20261125.7` | `fdda759a62a4231de9ece48ba06c7b2d26546ecc` |
| `supervisor/` | https://github.com/home-assistant/supervisor | `2026.12.4` | `d86616857913bb082ab9026feae2649bd537757b` |
| `operating-system/` | https://github.com/home-assistant/operating-system | `18.5` | `fc301f556647b53281e853b9ce7f44915b3c7b14` |
| `operating-system/buildroot/` | https://github.com/home-assistant/buildroot | branch `2025.02.x-haos` | `c3ac9875ad93f900966d2fcba705665be6fe77c7` |
| `landingpage/` | https://github.com/home-assistant/landingpage | default branch | `8c7183f7befdf9279dbf2a4fb1230fbb9615da25` |
| `version/` | https://github.com/home-assistant/version | default branch | `b2fac6e872fdac21c0ae833780a227f4b25d1360` |

Notes:

- Upstream Core 2026.12.3 requires Frontend 20261125.7, which is the vendored Frontend release,
  so Core's Frontend pins match upstream again and the image installs the bundled wheel built
  from `frontend/`.
- `operating-system/buildroot/` is vendored as plain files, and
  `operating-system/.gitmodules` is removed. Home Assistant OS 18.5 pins Buildroot at
  `5c344b3789e3f6d620cf11ffab60e522a875cc79`. The table records this project's
  newer pin on the same maintained branch. It advances the original pin by 325 commits, including
  package security fixes. The OS release remains 18.5.
- Every subfolder keeps its upstream licence file. Home Assistant projects are Apache-2.0;
  Buildroot is GPL-2.0-or-later. See `NOTICE.md`.
- Workflow files inside the subfolders (`*/.github/workflows`) are kept for reference only.
  GitHub runs only the workflows in the root `.github/workflows` folder.

Checked on 9 November 2026: at the commit that vendored each subfolder, every file's Git blob
is identical to the same file in the upstream commit above. The only differences are the removed
`.gitmodules` files and the Buildroot submodule link, which is replaced by the files themselves.
That check was made against the releases pinned at the time (`core/` `2026.11.1` at
`d8a0dc698c8946b44e455d904000db563cfbf1ba`, `frontend/` `20261028.5` at
`e32bc0696ebefde323f5b791269ad0c57f3f99d9`, `landingpage/` at
`1ef7039863c87797af19cd6240fb58cb5d2ac465`, `version/` at
`e1d16116d4cad3e7c137040755b6210946eecc80`).

Moved on 19 November 2026: `core/` to `2026.11.2`, `frontend/` to `20261028.6`, and
`landingpage/` and `version/` to the head of their default branches. Each move applied the
upstream difference between the old and the new commit to the subfolder with a three-way
merge, so this project's own changes stay in place. In `frontend/`, four files needed a hand
merge: `src/components/data-table/ha-data-table.ts`,
`src/layouts/hass-tabs-subpage-data-table.ts`,
`src/panels/config/automation/ha-automation-picker.ts` and
`src/panels/config/scene/ha-scene-dashboard.ts`. `supervisor/`, `operating-system/` and
`operating-system/buildroot/` were already at the newest stable release and did not move.

Moved on 30 November 2026: `core/` to `2026.11.3`, `frontend/` to `20261028.8`,
`supervisor/` to `2026.11.1`, and `landingpage/` and `version/` to the head of their
default branches. Each move applied the upstream difference between the old and the new
commit to the subfolder with a three-way merge, so this project's own changes stay in
place. In `frontend/`, two files needed a hand merge:
`src/components/ha-web-rtc-player.ts` and
`src/panels/config/integrations/integration-panels/mqtt/mqtt-subscribe-card.ts`. In
`supervisor/`, three files needed a hand merge: `supervisor/api/__init__.py`,
`supervisor/api/backups.py` and `supervisor/backups/manager.py`.
`operating-system/` and `operating-system/buildroot/` were already at the newest stable
release and did not move.

Moved on 10 December 2026: `core/` from `2026.12.0` to `2026.12.2`, and `supervisor/` from
`2026.12.0` to `2026.12.3`, for the critical security release: Core 2026.12.2 replaces orjson
with meteorjson, a patched fork, because of vulnerabilities in orjson, and Supervisor 2026.12.3
carries the matching security fix. Each move applied the upstream difference file by file with
a three-way merge against the old upstream tree, so this project's own changes stay in place.
Core needed no hand merge. In `supervisor/`, `tests/conftest.py` needed one: both sides added an
import. `frontend/` stays at `20261125.5`, the version Core 2026.12.2 asks for.

Moved on 15 December 2026: `frontend/` from `20261125.5` to `20261125.6`, the newest Frontend
patch release. It lets the Matter add-device dialog close properly (it used to vanish at once,
skipping its close animation and cleanup), centres entity pictures on the map, and stops the
tree indicator in lists from making the list scroll. The upstream difference touched four files
that this project does not change, so it applied cleanly with a three-way merge. Core's three
Frontend pins and its generated icon list version now name 20261125.6.
`operating-system/buildroot/` moved from `03654f11c632` to `b6835e9409f8` on its maintained
`2025.02.x-haos` branch: four commits that move BlueZ from 5.85 to 5.88 and stop installing the
deprecated `gatttool`. BlueZ 5.88 drops the health and SAP plugins; no board configuration here
enables either, so nothing else changes. `version/` moved to the head of its default branch: 36
upstream commits that only change version numbers (stable now names Core 2026.12.2 and
Supervisor 2026.12.2, which this project's update feed replaces with its own builds) and point
the Raspberry Pi Imager list at the new Home Assistant Yellow installer. `core/` (2026.12.2),
`supervisor/` (2026.12.3), `operating-system/` (18.5) and `landingpage/` were already at the
newest stable release or default-branch head and did not move.

Moved on 21 December 2026: `core/` from `2026.12.2` to `2026.12.3`, `frontend/` from
`20261125.6` to `20261125.7`, and `supervisor/` from `2026.12.3` to `2026.12.4`. Each move
applied the upstream difference file by file with a three-way merge against the old upstream
tree, so this project's own changes stay in place. In `core/`, the four Frontend pins
(`homeassistant/components/frontend/manifest.json`, `homeassistant/package_constraints.txt`,
`requirements_all.txt` and the generated icon list version in `packages/pylint-home-assistant`)
took the upstream value 20261125.7. In `supervisor/`, two files needed a hand merge:
`supervisor/os/manager.py`, where upstream passes the version to the bundle download so a missing
bundle is reported as an unknown version, while this project downloads the bundle in `update()`
rather than in the install step, and `tests/api/test_os.py`, where both sides added an import.
`operating-system/buildroot/` moved from `b6835e9409f8` to `c3ac9875ad93` on its maintained
`2025.02.x-haos` branch: 101 commits, mostly package security updates (among them OpenSSH,
Dropbear, glibc, expat, Go, Node.js, cryptsetup and Qt 5). `version/` moved to the head of its
default branch. `operating-system/` (18.5) and `landingpage/` were already at the newest stable
release or default-branch head and did not move. No upstream beta or release candidate was newer
than these stable releases.

For a source refresh, merge the exact delta from the old pin to the new pin into each
vendored directory using the old upstream tree as the common base. Reconcile changes that
overlap the local patches in `docs/material-changes.md` and update the table. Keep the
recorded OS release and its independently tracked Buildroot pin distinct.
