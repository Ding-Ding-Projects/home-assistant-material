# Canvas 64: updates that wait for a backup or another task

Two interactive phone boards at 390 x 844 on one page, with a title note and a note beside each board.

| Page | Board | What it shows |
| --- | --- | --- |
| Wait | `UpdateAfterBackup.dc.html` | An update's own sheet while a backup runs: Update after backup, then waiting, starting, busy and failed |
| Wait | `WaitingList.dc.html` | The waiting list on the Updates page: queued rows, the order, and Update all after backup |

## Rules the boards carry

- While a backup is being made, uploaded or restored, or another update installs, an update's
  Update button is not grey. It reads Update after backup (or Update after it, while another update
  runs) and puts the update on a waiting list.
- The waiting list is kept by Home Assistant itself, not by the page, so it keeps going when the
  page or the app is closed and after Home Assistant restarts.
- Updates on the list start one at a time, in the order they were queued, about half a minute
  after nothing else is running. An update that restarts Home Assistant or the Supervisor is waited
  for, and the list carries on after it.
- The sheet and the list say when each update was queued and what it waits for, with times on the
  24-hour clock, and offer Don't wait for it (one) and Remove all from the list.
- If the Supervisor still answers that it is busy, Home Assistant asks again every minute for up
  to an hour. After that, or on any other refusal, the update is shown as not started, with the
  Supervisor's words and Try again.
- The backup switch keeps the value it had when the update was queued.
- An update that is no longer offered (installed elsewhere or skipped) leaves the list by itself.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`
(first board: `backup`, `other-update`, `queued`, `starting`, `busy`, `failed`; second board:
`blocked`, `waiting`, `running`, `done`). Turning `motion` off, or a reduced-motion preference,
stops every animation.

## Motion

The notes rise in, the backup spinner turns, the progress bar sweeps when an update starts, and
the Updating button pulses while it runs.
