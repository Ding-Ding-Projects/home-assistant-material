# Updates that wait for a backup or another update

While a backup is being made, uploaded or restored, or another update installs, an update no
longer has to be pressed again later. It can go on a waiting list and start by itself right after
what holds it back. The design boards are
`design/canvases/64-update-after-tasks/UpdateAfterBackup.dc.html` and
`design/canvases/64-update-after-tasks/WaitingList.dc.html`.

## What the page offers

- In an update's own sheet: where the Update button was held back by a backup, it now reads
  "Update after backup" and is enabled. While another update installs, a second button "Update
  after it" sits beside Update (Update itself stays as it was). The backup switch keeps working and
  its value is stored with the entry.
- Once queued, the sheet says what the update waits for, when it was queued (24-hour time) and that
  the page can be closed, with "Don't wait for it". The Update button reads "Queued".
- On the Updates page: a row whose Update button is held back by a backup or by another update
  offers "Update after backup" or "Update after it" instead. A queued row shows "Queued".
  "Update everything" becomes "Update all N after backup" (or "after it"), with the same kind of
  confirmation, and puts the updates on the list in the queue's order.
- A card at the top of the Updates page lists the waiting updates in order, what each waits for,
  a remove button on each and "Remove all from the list".

## What the server does

The list is kept by the `auto_update` integration in
`core/homeassistant/components/auto_update/waiting_list.py` and stored, so it keeps going without
any browser open and after Core restarts.

- Something holds updates back while the backup manager is not idle, or while any update entity
  reports `in_progress`.
- Entries start one at a time, in the order they were added, once nothing has held updates back
  for 30 seconds. The install waits until the new version shows, as automatic updates do.
- A busy answer from the Supervisor ("another job is running", "try again later" and the like) is
  tried again every minute for up to an hour. Any other refusal, or an hour of busy answers, marks
  the entry as failed with the answer; adding it again tries again.
- An entry leaves the list by itself when its update is installed or skipped elsewhere, or when the
  update entity has been gone for 30 minutes.
- A start cut off by a restart (Core or Supervisor updates restart things) is judged when Core is
  back: an update that landed leaves the list, any other waits again; after three such restarts it
  is marked failed.

Websocket commands, all for administrators only: `auto_update/waiting/subscribe` (sends
`entries`, `blocker` and `quiet_since` now and on every change, including when an update starts or
ends), `auto_update/waiting/add` (`entity_id`, `backup`; errors `not_found`, `not_installable`,
`up_to_date`, `installing`, `full`), `auto_update/waiting/remove` and `auto_update/waiting/clear`.

Code: `frontend/src/data/update-waiting-list.ts`,
`frontend/src/panels/config/core/updates/ha-update-waiting-list.ts`,
`frontend/src/dialogs/more-info/controls/more-info-update.ts` and
`frontend/src/panels/config/core/ha-config-section-updates.ts`.

Tests: `core/tests/components/auto_update/test_waiting_list.py` and
`frontend/test/data/update-waiting-list.test.ts`.

In the demo, "Back up now" on the Backups page runs a backup for one minute, and the waiting list
is simulated in `frontend/demo/src/stubs/auto_update.ts` with the same rules (30 seconds of quiet,
one at a time).

State: built and unit tested. Not yet seen with a real backup.
