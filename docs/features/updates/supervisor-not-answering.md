# When the Supervisor is not answering

Restart, Reboot and Shut down go through the Supervisor. Right after a Supervisor update, or when
the Supervisor has stopped, these actions fail with an error such as "Error occurred connecting to
supervisor". Instead of a short error line, the restart dialog now opens a sheet that says what is
wrong and what can be done. The design boards are
`design/canvases/63-supervisor-not-reachable/SupervisorUnreachable.dc.html` and
`design/canvases/63-supervisor-not-reachable/ForceRestart.dc.html`.

## The sheet

- Opens when Restart Home Assistant, Reboot system or Shut down system fails and Core says the
  Supervisor does not answer its ping. If Core cannot be asked, the sheet opens when the error text
  is a connection error to the Supervisor.
- Shows when the failure happened (24-hour time) and asks again every 15 seconds. "Check now" asks
  at once. When the Supervisor answers, the title becomes "The Supervisor is back" and the footer
  offers the action that failed, for example "Restart Home Assistant".
- Steps, in order: wait a few minutes; Force restart (only when Core can reach the host, see
  below); Reboot the machine (same condition); and the console steps `login` then
  `systemctl restart hassos-supervisor`. When Core cannot reach the host, a line says so and only
  the console steps remain.
- "What Home Assistant said" holds the raw error.

## Force restart and Reboot without the Supervisor

These go from Core straight to the host, not through the Supervisor:

- Core opens the host's system bus at `/run/dbus/system_bus_socket` (mounted into the Core
  container on Home Assistant OS and supervised installs).
- Force restart asks systemd to restart `hassos-supervisor.service`, or `hassio-supervisor.service`
  on a supervised install, whichever is loaded.
- Reboot asks logind to reboot the machine. Everything on it restarts, apps included.
- Both use the two-key confirmation (on a phone: type DELETE, then hold). Both are logged with the
  user id.

What they cannot reach: they need Home Assistant Core to be running and the browser to be connected
to it. They do not work when the system bus is not mounted into Core, or when neither Supervisor
unit exists (for example a container install). The sheet then hides both buttons.

Websocket commands, all for administrators only:

- `hassio/supervisor_recovery/info` returns `answers`, `host_bus`, `unit`, `force_restart` and
  `reboot`.
- `hassio/supervisor_recovery/restart_supervisor` returns `{"unit": ...}`; errors `no_host_bus`,
  `no_unit` or `refused`.
- `hassio/supervisor_recovery/reboot_host`; errors `no_host_bus` or `refused`.

Code: `core/homeassistant/components/hassio/supervisor_recovery.py`,
`frontend/src/data/hassio/supervisor-recovery.ts`,
`frontend/src/dialogs/supervisor-unreachable/` and `frontend/src/dialogs/restart/dialog-restart.ts`.

Tests: `core/tests/components/hassio/test_websocket_api.py` (with a fake system bus),
`frontend/test/data/hassio/supervisor-recovery.test.ts` and
`frontend/test/dialogs/supervisor-unreachable/dialog-supervisor-unreachable.test.ts`.

State: built and unit tested. Not tried on a real machine; the demo has no Supervisor to stop.
