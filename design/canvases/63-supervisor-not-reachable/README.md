# Canvas 63: the Supervisor is not answering

Two interactive phone boards at 390 x 844 on one page, with a title note and a note beside each board.

| Page | Board | What it shows |
| --- | --- | --- |
| Restart | `SupervisorUnreachable.dc.html` | A restart that failed because the Supervisor is not answering, with what to do |
| Restart | `ForceRestart.dc.html` | Force restart the Supervisor, then wait for it, then reboot the machine if it stays silent |

## Rules the board carries

- When a restart fails because Home Assistant cannot reach the Supervisor, the page does not show
  the raw error alone. It shows a sheet that says the Supervisor is not answering, that it restarts
  itself right after its own update and that this can take a few minutes, and how long it has been
  silent, with times on the 24-hour clock.
- The sheet asks the Supervisor every 15 seconds, and Check now asks at once. When it answers, the
  sheet turns green and offers Restart Home Assistant.
- The steps are: wait, Force restart, reboot the machine, and at the machine itself `login` then
  `systemctl restart hassos-supervisor` (Home Assistant OS), or turning it off and on.
- Force restart and reboot go through the machine's service manager, not the Supervisor. If Home
  Assistant cannot reach it, those two steps are replaced by a line that says so, and only the
  console steps remain.
- Both use the two-key confirmation. Force restart says that an update the Supervisor is in the
  middle of may be cut short, and that Home Assistant itself keeps running. Reboot says that
  everything on the machine restarts and the page loses its connection for a few minutes.
- After Force restart the sheet waits for an answer. After 3 minutes without one it offers Reboot
  the machine.
- The raw error stays available under What Home Assistant said.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`
(first board: `unreachable`, `checking`, `back`, `no-host`; second board: `confirm`, `restarting`,
`back`, `still-down`, `reboot-confirm`, `rebooting`). Turning `motion` off, or a reduced-motion
preference, stops every animation.

## Motion

The sheet and its steps rise in, the checking spinner turns, the progress bar sweeps while the
Supervisor restarts, and Restart Home Assistant pops in when it answers again.
