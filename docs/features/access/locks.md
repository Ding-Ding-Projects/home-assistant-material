# Locks

Code: `frontend/src/common/locks/`, `frontend/src/components/locks/`,
`frontend/src/components/page/ha-page-tools.ts`.

## What it does

A page, a dialog or a single element can be locked so it stops taking clicks and keys. The
lock is a guard against accidents and a speed bump, not a replacement for accounts. It is kept
in this browser only, and clearing the site's storage removes every lock.

- Page and dialog locks: unlock with a 1.5 second hold, or the shared PIN (4 to 12 digits,
  stored as a salted hash). After the third wrong PIN in a row there is a wait of 5 seconds,
  then 15 seconds, 1 minute and 5 minutes; tries during a wait are refused.
- Element locks: Lock this element in the right-click menu. The element is outlined with
  dashes. The Lock tool lists the locked elements of the page.
- Locks with their own credentials: a lock chooses one of seven ways in (PIN, password, PIN and
  password, password and one-time code, PIN and one-time code, all three, or an NFC tag with a
  password as backup). A six-step wizard
  with a progress line and a QR code for the one-time code sets it up and can try the new lock
  before it is saved. The unlock prompt has a keypad and manual entry sharing one count of
  tries and counts down a wait. The list of locks filters and selects several.

Locks are never written to the local history.

## NFC tag unlock

An NFC tag can open a lock. The wizard asks for a password first, as the backup for a lost tag
or a device that cannot read one, and only then for the tag. Either one opens the lock on its
own: the prompt waits for the tag and offers **Use password instead**.

A tag is heard two ways at once: this browser's own reader (Web NFC, on an Android phone over
HTTPS), which gives the tag's serial number, and a scan with the Home Assistant app on any phone,
which Home Assistant reports as a `tag_scanned` event. The prompt says which of the two it can
hear. The two readings are kept apart, so a tag set up one way is tapped the same way. The lock
keeps only a salted PBKDF2 hash of the tag's identity, like a password, and a wrong tag spends
the same attempt budget. Like every lock here it is a speed bump, not security: anyone with
the tag, or able to send a `tag_scanned` event, can open it.

Code: `frontend/src/common/locks/nfc-reader.ts`, `frontend/src/components/locks/ha-lock-nfc-listen.ts`,
the `password_nfc` policy in `lock-credentials.ts`. Built and unit tested. Seen in a running build: the wizard asks for the
password, then waits for the tag and says this desktop has no reader; a `tag_scanned` event fired
through Home Assistant was read as the tag and Next opened. Not yet tried with a real tag or a
phone's own reader.

## Verification

Page and element locks with a hold, and the wrong-PIN waits, were seen working
(`../../screenshots/page-tools-lock.png`, `element-lock.png`). On 11 December 2026 a lock
with its own PIN was made and used in a running build: the wizard's seven steps (what to lock,
PIN as the way in, the PIN entered twice on the keypad, how long an unlock lasts, before you
lock with Locked on start, Try it refusing a wrong PIN and accepting the right one, Create
lock); the element outlined and refusing clicks; the start cover asking for it; the prompt
refusing a wrong PIN ("That did not match", with the count of tries) and opening on the right
one, after which the element worked again. The other six ways in are checked by unit tests only.

A lock's own screens (the start cover, the prompt, the wizard, the list) are never offered in
Lock this element, a lock already stored on one is not applied, and the start cover never asks
for one, so a lock cannot shut its own unlock screen.
Not built: locks on tabs and on appearance values, the support desk, and the board's other
unlock rungs.
