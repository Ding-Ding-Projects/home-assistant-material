# Queue it instead of waiting

A button that would have to wait for a backup, an update or another job no longer goes grey or
fails with "try again later". It offers to queue the action, and Home Assistant runs it by itself
right after the job it waits for, even with every page closed. Every queued action says what it
runs after and its place in line, can be cancelled until it starts, and is listed on one page.

Code: server part in `core/homeassistant/components/action_queue/`; interface in
`frontend/src/data/action_queue.ts`, `frontend/src/common/action-queue/`,
`frontend/src/components/ha-queued-actions.ts` and `frontend/src/panels/config/queue/`.
Design: canvas 63 in `design/canvases/63-queue-instead-of-wait`.

## What can be queued

| Action | Where | Waits for |
| --- | --- | --- |
| New backup (with your settings or automatic settings) | Backups overview, Backups list, Recordings "Back up selected" | A backup, restore or upload that runs |
| Restore a backup | Restore dialog: "Restore after it" | A backup or restore that runs |
| Start, stop, restart, rebuild, install, uninstall an app | App page, when the Supervisor refuses because another job runs | That Supervisor job |
| Move the data disk | Move data disk dialog, on the same refusal | That Supervisor job |
| Rebuild the routes of one Z-Wave device | Rebuild routes dialog: "Rebuild after it" | The rebuild of the whole network |

Host restart and shutdown are queue kinds too; the restart dialog that offers them belongs to the
update queue's work. Updates themselves are queued by the Updates page
([`../updates/progress-and-queue.md`](../updates/progress-and-queue.md)), not by this queue.

Two actions cannot go to the server, because what they need is on the device: uploading a backup
file and the camera test clip. They wait on the page instead, say "Keep this page open", start by
themselves when the job ends, and can be stopped with "Stop waiting".

## How it runs

- **Ask once.** Every choice the action needs is made when it is queued (which backup, which
  folders, the password). Nothing is asked again when it runs.
- **Lanes.** Backups, apps and the system share one lane and run one at a time in order; Z-Wave
  has its own lane. Each queued action names the one before it: "Runs after Restart Node-RED".
- **Checks.** The queue checks the backup manager, the Supervisor's running jobs and the Z-Wave
  controller. It also starts when a job ends and checks again every 20 seconds. A busy refusal
  puts the action back in line instead of failing it.
- **When something fails.** If the job an action waited for fails, or the action before it fails,
  the action is not run: it stays under "Needs you" with Try again, Run now and Cancel, and holds
  its place so the order is kept. A notification links to the queue.
- **Passwords** are kept in memory only, never written to disk. After a restart, an action that
  needed one waits under "Needs you" for it to be entered again.
- **Restarts.** The queue is kept across a restart of Home Assistant. It is left out of backups,
  so a restore never brings back an old queue.

## The Queue page

Settings > System > Queue (`/config/queue`, admins only) lists Running now, Needs you, Waiting
(numbered, by lane, with Move up and Move down) and Finished today (kept 24 hours). It can be
searched from the top bar and has Cancel all. Each place that can queue also shows its own queued
actions with Cancel and Open queue.

## WebSocket commands

All admin only: `action_queue/list`, `action_queue/subscribe` (sends the whole queue on every
change), `action_queue/add`, `action_queue/cancel`, `action_queue/cancel_all`,
`action_queue/move`, `action_queue/retry`, `action_queue/run_now` and `action_queue/remove`.

## Verification

- Core: 17 tests in `core/tests/components/action_queue/` pass (order, runs after, one at a
  time, busy refusal back in line, a failure pausing the next action, run now, cancel, secrets
  never stored, load after a restart, the WebSocket commands and admin only).
- Frontend: types and lint clean; `test/data/action_queue.test.ts` passes.
- Not yet seen against a real busy Supervisor or a real Z-Wave network rebuild. The demo shows
  the Queue page and the queued actions from a stub.
