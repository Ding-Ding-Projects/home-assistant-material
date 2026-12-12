# Canvas 63: queue it instead of waiting

Six interactive boards on three pages, with a title note on each page and a note beside each board.

| Page | Board | What it shows |
| --- | --- | --- |
| Backups | `QueueBackup.dc.html` | Back up now while a backup runs becomes Queue a backup |
| Backups | `QueueRestore.dc.html` | The restore dialog offers Restore after the backup |
| Apps and more | `QueueApp.dc.html` | An app action while the Supervisor is busy is queued instead of failing |
| Apps and more | `QueueMore.dc.html` | Z-Wave device routes, data disk move, upload and camera test clip |
| Queue page | `QueuePage.dc.html` | Settings > System > Queue at 1280 wide |
| Queue page | `QueuePhone.dc.html` | The same page on a phone |

## Rules the boards carry

- No button is greyed out only because another job is running. Where the action can run after
  that job, the button offers to queue it.
- Queueing asks once, at the time it is queued, and every choice (what to back up, what to
  restore, the password, the confirmation for a restart or a data disk move) is made then. Nothing
  asks again when the item runs.
- A queued item says what it runs after, its place in line and when it was queued, and offers
  Cancel and Open queue wherever it is shown.
- Home Assistant runs the queue itself, in order, one item at a time per lane (system, Z-Wave,
  camera). It keeps working with every page closed and after a restart. A restore never brings
  an old queue back.
- If the job an item waits for fails, the item does not run. It waits under Needs you with
  Try again, Run now (which asks first) and Cancel, and a notification says so.
- Upload and the camera test clip need this browser, so they wait on the page and say
  Keep this page open.
- The Queue page lists Running now, Waiting, Needs you and Finished today, can be searched with
  the pattern workbench, moves waiting items up and down, and has Cancel all behind a confirm.
- Updates that wait for a backup keep their own queue on the Updates page (canvas 62); the Queue
  page links to it.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`, whose
values are listed in each board's note. Turning `motion` off, or a reduced-motion preference,
stops every animation.
