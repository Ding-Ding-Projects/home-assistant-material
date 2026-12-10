# Backups kept as pointers

Once a backup is safely stored in a supported remote location, the copy on this disk
can be replaced by a small record, a **pointer**, to save space. Google Drive, OneDrive, and the container registry integration support full readback checks.
The backup stays listed because its remote location still lists it. Restoring it brings
the copy back first.

Design reference: `design/canvases/38-progress-drafts-entities/Pointer.dc.html`.

Page: **Settings > System > Backups > Saving space** (`/config/backup/pointers`),
also found by the quick bar as "Backups as pointers". Administrators only.

## The rules

1. Off by default. The switch "Keep only a pointer here" can be turned on only
   while at least one supported remote location is set up and loaded. Every websocket command is admin only.
2. The copy on this disk is removed only after the remote copy is read back in
   full and its size and SHA-256 match the copy on this disk. The container
   registry integration also fetches and opens every sealed part before it
   reports the check. Local deletion must also be bound to that verified size
   and SHA-256. Core stages new archives and uses one locked, no-replace path
   for creation, upload, bring-back, and deletion. A local adapter without
   conditional deletion is not offered for pointer conversion, and its copy is
   kept whole. Any other outcome keeps the whole copy and records why:
   `failed` (damaged or tampered), `no_answer` (rate limited or unavailable),
   `timed_out`, `missing`, `unknown`, `registry_copy_differs` (the remote copy
   reads back but is not the same file, for example because it was encrypted
   differently on upload), `local_copy_unreadable`, `local_copy_not_removed`.
3. The newest backups chosen by the owner stay whole: None, Newest 1 (default)
   or Newest 3.
4. A pointer holds no key, no password and no token. Its fields are: backup id,
   name and date, the agent id and name of the remote location, the repository,
   the local agent and file name the copy came from, the size, the check value
   (`sha256:` and the SHA-256 of the backup file), the number and size of the
   parts, when it was made, when the remote copy was last read back in full,
   and the result of the last daily check. A test fails if a field name could
   hold a secret, and if the token, the password or the vault key appear in the
   file.
5. The backup stays listed. Counts are separate: "whole here" counts backups
   with a copy on this system, "pointer" counts pointers. A pointer is not a copy
   on this system, so the self-check, the "on this system" counts and the
   per-location retention for this system do not see it as one.
6. Restore brings the copy back, checks it against the check value (both the
   bytes as they arrive and the file as written), then opens the normal restore
   of that backup. "Bring back here" does only the first half. Both show bytes
   and parts done, and a plain reason when they fail. Downloaded bytes are
   checked in a temporary file before they can be placed at the normal local
   path. An existing local archive is never replaced; if it is already there,
   its size and SHA-256 must match the pointer. A newly placed copy that fails
   its final readback leaves the current local path untouched, while the pointer
   stays for recovery. This prevents a failed transfer from deleting a different
   archive that arrived at the same name-and-date path.
7. A pointer whose remote copy is missing turns its row red and is never
   offered as restorable; bringing it back is refused with
   `registry_copy_missing` after one more check.
8. A delete proof backup can become a pointer and keeps its mark: neither the
   pointer nor the remote copy can be deleted, because every delete goes
   through the delete proof check first. The backup made before going back to an
   earlier build (`extra.reason` is `before_going_back`, made by the Supervisor
   job `home_assistant_core_downgrade_backup`) stays whole until the going back
   has finished. A backup without a verified remote copy is never made a
   pointer by anything: making a pointer is the only path that removes the
   copy, and it always reads back first. Retention never makes pointers.
9. The page says plainly that with only pointers, losing the remote account or
   the password means losing those backups.
10. Incoming local uploads are also placed without replacing an occupied path.
    If a local name-and-date path is already occupied, the upload fails and the
    existing archive stays intact.

## Where things are kept

- Pointers, the setting and the last reason each backup was kept whole:
  `backups/pointers.json` in the configuration folder, next to
  `delete_proof.json`. The configuration folder's `backups` directory is not
  part of a restored backup, so a restore does not bring back old pointers.
- Where the copy on this disk lives: on Core and Container installations,
  `backups/*.tar` in the configuration folder (agent `backup.local`); on
  supervised installations, the Supervisor's local backup storage (agent
  `hassio.local`). Removing it goes through that agent, so on a supervised
  installation the Supervisor removes the `.local` location only and the backup
  stays listed through the remote location.

## When the passes run

- After every backup created by Home Assistant (one minute later, after its
  self-check, and never while a backup, upload or restore runs).
- After an uploaded backup is registered with Google Drive, OneDrive, or the
  container registry, when Saving space is enabled.
- When the setting is turned on or the number kept whole changes.
- Once a day, after the daily check.
- On request: "Save space now" and "Check pointers now" on the page.

## The daily check

Each pointer is checked once a day against a fresh listing from its remote
location. The container registry also checks its index and manifest. Google
Drive and OneDrive confirm that the backup remains in their current listings.
Archive bytes are not fetched by this light check.

What the light check does not notice: it does not download the archive bytes. A
remote copy whose contents changed but remains listed is noticed only when the
backup is brought back or restored. If the remote location is not
loaded (for example when its sign-in is unavailable), the state is "could not be
reached", not "missing".

## Offline

With no network the daily check records "could not be reached" and nothing
changes. Restore and bring back need the remote location to answer; that is why the
newest backup is kept whole by default.

## When a remote location cannot be reached

The page reads the backups through `backup/pointer/info`, which asks every
place to list its backups. The command answers within about 2 seconds. If the
full listing has not finished by then, only the backups on this system are
listed and every remote location is reported in `checking`: still being asked,
neither reached nor unreachable. The full listing keeps going for up to 10
seconds, and the page asks again shortly after such an answer; that request
joins the listing already under way instead of starting a new one, and reads
its result once it is in. A listing that finished but was not read is kept for
30 seconds for that follow-up.

Only a place whose listing did not finish within the full 10 seconds, whose
listing failed, or that is not loaded at all (for example while its entry is
waiting to retry setup) is reported in `unreachable`.

The same answer also carries `local_backups`: every backup the agents on this
system hold, newest first, with its name, date, size and the local agents that
hold it. The agents on this system have their own limit of about 2 seconds, so
these rows arrive within it whatever the places elsewhere do. The saving space
page shows them as rows "whole here" as soon as this answer arrives, instead
of waiting for the full backup list of the backups page, which waits for every
place. When the full list arrives it replaces these rows; only then can a row
also say that the backup is in the remote location. A Core without `local_backups`
leaves the page as before: a loading state until the full list arrives.

A pointer whose backup no place lists is shown as follows:

- Its remote location answered and does not list it: **missing** ("the
  remote copy is missing"). Restore and Bring back are not offered.
- Its remote location is still being asked: **checking** ("still checking
  with the remote location"). Restore and Bring back stay available; the row settles
  when the page's follow-up request reads the full listing.
- Its remote location did not answer, did not answer in time, or is not
  loaded: **unknown** ("the remote location could not be reached, so whether its copy
  is there is not known"). Restore and Bring back stay available; they ask the
  remote location again, and if it still does not answer the failure line says to try
  again later. The page never calls such a pointer missing.
- A pointer the daily check found missing stays missing either way.

After a successful bring back, the page keeps the line "Brought back and
checked. It is whole on this disk again." under the detail panel until the
next bring back starts, because the row leaves the pointer list at once.

## Why a bring back failed

A failed bring back answers with one of these reason codes, and the page shows
the matching sentence. The log line names the backup, the remote location, the
step that failed, how many bytes had arrived, the reason code and the
technical error (for a disk error, its errno name such as `EACCES`).

| Reason | Meaning |
| --- | --- |
| `registry_copy_missing` | The remote location no longer has the backup |
| `place_not_loaded` | The remote location is not loaded |
| `registry_refused` | The remote location refused the request |
| `no_answer` | The remote location did not answer (or was busy) |
| `timed_out` | The remote location took too long to answer |
| `failed` | The remote copy is damaged |
| `check_failed` | The copy that came back did not match its size or check value, was not a readable backup, or was another backup; mismatched bytes are refused before placement, and a final local mismatch leaves the current file and pointer in place |
| `disk_full` | This disk is full (`ENOSPC`, `EDQUOT`) |
| `disk_refused` | Writing or placing the copy was not allowed, or another program held the file (`EACCES`, `EPERM`, `EROFS`, `EBUSY`, `ETXTBSY`); the final link is tried four times, half a second apart |
| `disk_error` | Any other disk error |
| `not_a_pointer` | The backup is already whole here |
| `not_local` | There is no local backup location to bring it back to |
| `unknown` | Anything else; the log names the error |

The steps named in the log are: asking the remote location for the copy, receiving
the copy into the temporary folder, writing the copy into the backup folder,
reading the copy that came back, moving the copy into place, and listing the
copy in the local backup location (or, on a supervised installation,
registering the copy with the local backup location). A partly written copy is
always removed.

## Websocket commands

| Command | Does |
| --- | --- |
| `backup/pointer/info` | Setting, availability, honest counts, every pointer with `restorable`, the last kept-whole reasons, the current transfer, `unreachable`: the places that failed to list their backups or did not answer within 10 seconds, `checking`: the places still being asked when the command answered after about 2 seconds, and `local_backups`: the backups on this system with name, date, size and agent ids |
| `backup/pointer/settings` | `enabled`, `keep_whole` (0, 1 or 3); turning on without a supported remote location answers `no_registry_place` |
| `backup/pointer/run` | Runs a pass now and returns each outcome |
| `backup/pointer/check` | Runs the daily check now |
| `backup/pointer/bring_back` | Brings one backup back and checks it |
| `backup/pointer/restore` | Brings back, checks, then restores through `BackupManager.async_restore_backup` |
| `backup/pointer/subscribe` | Sends bring back progress (bytes and parts) as it changes |

## Limits

- The remote copy must be the same file as the copy here. If the backup was
  encrypted or decrypted differently when uploaded, it is
  kept whole with `registry_copy_differs`.
- On a supervised installation the Supervisor refuses to remove a copy of a
  delete proof backup, so such a backup stays whole there with
  `local_copy_not_removed`. Its local-storage API also does not accept an
  expected size and SHA-256 for deletion, so pointer conversion is unavailable
  when that is the only local location. On Core, an eligible backup can become
  a pointer after readback and conditional local deletion.
- Whether a going back has finished is read from the Supervisor's
  `/core/downgrade_status`: finished when there is no record, when it failed, or
  when Home Assistant already runs the version it went to. If it cannot be read,
  the backup stays whole.
- The page opens the normal restore after bringing a backup back; it does not
  choose what to restore by itself.

## Verification

- Core tests: `core/tests/components/registry_storage/test_backup_pointer.py`
  (against the in-memory registry: verified swap, each failure keeps
  the whole copy, newest kept whole, no secret in the pointer, bring back and
  restore byte for byte, missing copy detected, delete proof, going back,
  retention, counts and self-check, admin only, a registry that fails to list
  reported as unreachable, a registry that never answers holding the page
  only for the short limit, a slow registry reported as still checking with
  the follow-up joining the same listing, and a registry still silent after
  the full limit reported unreachable on the follow-up).
- Interface unit tests: `frontend/test/data/backup_pointer.test.ts`.
- Six focused cases in `core/tests/components/backup/test_manager.py` pass:
  changed-byte deletion refusal, no-replace storage, conditional-local-capability
  availability, and all three upload-trigger scheduling cases.
- The full registry pointer suite and interface unit suite were not run. The
  feature has not been seen in a browser or run against a real instance or
  remote provider.
