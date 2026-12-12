# Continuation prompt

## Objective

Let people queue an action instead of waiting while a backup, an update or another job runs,
everywhere in Home Assistant Material and on its project page. Every queued action says what it
runs after, can be cancelled, and is listed on one page.

## Latest user direction (12 December 2026)

- Make updates able to queue and run right after a backup or another task completes. The Updates
  page queue is handled by separate work (`e23cef810`, `2c1f05527`); this work does not touch
  `frontend/src/panels/config/core/updates/`, `ha-config-section-updates.ts`,
  `more-info-update.ts` or `frontend/src/dialogs/restart/`.
- See what else can be queued so the person is not forced to wait, and treat this as a
  requirement in every app and site.
- Start a release when the work is worth one, and report its result.

## Current source state

Main is `c1a872bc8` ("Queue actions that would wait for a backup, an update or another job"),
confirmed with `git ls-remote`. The push started Release run 48967930823 and Project page run
48967930802.

- Core: `core/homeassistant/components/action_queue/` (manager, executors, WebSocket commands),
  loaded by default, its store left out of backups by Core and the Supervisor. 17 tests in
  `core/tests/components/action_queue/` pass; ruff is clean. The Supervisor test case for the
  backup exclusion was added but not run (no Supervisor environment here).
- Frontend: queue offers on New backup (overview and list), Back up selected recordings,
  Restore, app start/stop/restart/rebuild/install/uninstall, Move data disk and the Z-Wave device
  route rebuild; page-held waits for backup upload and the camera test clip; the Queue page at
  `/config/queue`; demo stubs. Types, ESLint and Prettier are clean; vitest for the queue helpers,
  language modes and the backup panel passes.
- Design canvas 63 (`design/canvases/63-queue-instead-of-wait`), feature doc
  `docs/features/action-queue/README.md`, ROADMAP section "Queue instead of waiting", site data
  and changelog are updated.

## Not yet verified

- Nothing has been seen against a real busy Supervisor, a real Z-Wave network rebuild or a real
  camera recording.
- The Queue page and queued actions have not yet been seen in a browser; this machine has no
  browser. Check them in the published demo after the release (Settings > System > Queue, the
  Backups overview, the restore dialog) at full width and at 360 pixels.

## Next steps

1. Read the Release run's result and check the published demo as above.
2. Host restart and shutdown queue kinds (`host_reboot`, `host_shutdown`) exist on the server;
   the restart dialog that would offer them belongs to the Updates queue work.
