# "Did you clean the mess yet?" reminder

Now and then the interface asks "Did you clean the mess yet?", and always says why in full:
"Your brother's expectations are sky high. Even an atom growing wrong will start a war!" In
Cantonese it reads 「執咗啲嘢未？」 and 「你兄弟要求高到上天，連一粒原子生錯咗都會開戰！」.

## How it behaves

- At most one reminder every 3 hours. The first comes 3 hours after you start, and the next no
  sooner than 3 hours after the last, however that one ended. Missed reminders never pile up:
  after a long time away there is one at most.
- The time of the last reminder is a personal setting of your account, so a second tab, a second
  window, a restart or another device never adds a second reminder inside the interval.
- It is an ordinary toast at the bottom of the page. It never opens a dialog, never takes the
  keyboard focus and leaves by itself after 15 seconds. It waits while the page is hidden or in
  full screen.
- It offers **Cleaned**, **Remind me in 3 hours** and **Turn off**. None is required, and
  answering records nothing about anyone and sends nothing anywhere.
- In quiet hours it is skipped, not saved up, and it never appears while Low stimulation is on.

## Settings

Settings, Personal settings, Motion and attention:

- **Did you clean the mess yet?** On by default.
- **Remind me every** 3 to 24 hours. It cannot be shorter than 3 hours.

The switch is also in the search of everything (Ctrl+Shift+F), where Space turns it on or off.

## Where it lives

- `frontend/src/common/reminders/clean-mess.ts`: the decision and the clock.
- `frontend/src/common/preferences/personal-preferences.ts`: `cleanMessReminder`,
  `cleanMessHours` and `cleanMessLastAt`.
- `frontend/src/managers/notification-manager.ts`: toasts can carry a third action.
- `frontend/test/common/reminders/clean-mess.test.ts`: one reminder per interval, one after a
  long sleep, skipped in quiet hours, held while hidden, never shorter than 3 hours.

## Verification

Seen on 11 December 2026 in a development build against a real Core at 1280 px: the reminder
appeared after the interval with the full sentence and its three choices, the keyboard focus
stayed on the page, and a second tab opened at the same time showed no reminder. The settings
rows were seen in Personal settings.

## Not done

- The small animation (a grain of rice that turns) is not drawn.
- A household cannot yet put its own name in place of "Your brother".
- Not yet seen on a phone, in Cantonese mode, or under reduced motion.
