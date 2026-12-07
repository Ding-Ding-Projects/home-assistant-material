# Canvas 53: queued updates and camera recordings in backups

Two phone boards at 390 x 844, one page per category, a title note per page and a note beside
every board. Both boards are interactive.

| Page | Board | What it shows |
| --- | --- | --- |
| Updates | `QueuedUpdate.dc.html` | An update the Supervisor refused with "not ready, try again later" is queued instead of failed |
| Backups | `BackupRecordings.dc.html` | The Camera recordings switch in backup settings and the folders it covers |

## Rules the boards carry

- A refusal that only means "not now" (not ready, try again later, busy, another job running) is
  queued. Any other refusal fails at once, as before.
- Waits grow: 15 s, 30 s, 1 min, 2 min, then every 5 min, for at most 15 tries, about one hour.
  The next try is shown on the 24-hour clock with the try count. Nothing is installed until a try
  is taken.
- Try now sends the queued update at once. Stop trying turns it into the failed card. When the
  tries run out, the failed card says the automatic retries stopped.
- The activity tray and the Update all queue treat a queued update as still running.
- Camera recordings off leaves every recording folder out of every backup, made by hand or on the
  schedule, on this machine and through the Supervisor. The recordings themselves are kept.
- The folders the switch covers are listed under it.

## Tweaks

Both boards declare `accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light)
and `stage`. Turning `motion` off, or a reduced-motion preference, stops every animation.

## Motion

Cards rise in, in order; the queued clock pulses; the waiting bar sweeps; the accepted try pops in;
the failed card shakes once; the switch thumb springs; the backup size pops when it changes.

## Built

The queue, the card, the tray line, the Update all wait, the switch, the setting, the exclude file
and both backup writers are built in the same change. The size estimate on the backups board is a
sample and is not built.
