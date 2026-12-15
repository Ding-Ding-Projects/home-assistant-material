# Canvas 66: sweep polish

Two interactive boards on one page, with a title note and a note beside each board. Each board
has a `before` stage so the problem and the fix can be compared.

| Board | What it shows |
| --- | --- |
| `DeadEndsPhone.dc.html` | On a phone: the restore card that waits for its password (with the Enter password button and its dialog), the configuration check card on Developer tools, and the hint under "1 update is ready" |
| `NamesWide.dc.html` | Wide: dashboard states, integration names, the Areas count and an automation trigger, shown as readable names instead of raw values |

## Rules the boards carry

- A card that asks for something offers the way to do it on the same card. A paused restore that
  needs its password has a filled Enter password button; the password dialog says why it is asked
  again and retries the restore.
- A hint never names a button the page does not show. With one update the hint says to press
  Update; with several and no Update all button it says to use each row's own button.
- On a narrow screen a status card keeps its icon beside the text and puts its button under the
  text, never in a third column.
- Raw values (state ids, integration domains, "Unknown trigger") are replaced by the names the
  integration itself gives them.
- The page title, the Settings row and the sidebar call Developer tools by the same name, and the
  sidebar highlights it while it is open.
- The cloud service is called Home Assistant Link everywhere.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`:
DeadEndsPhone `queue_after`, `queue_before`, `password`, `yaml_after`, `yaml_before`,
`updates_after`, `updates_before`; NamesWide `after`, `before`. Turning `motion` off, or a
reduced-motion preference, stops every animation.

## Motion

Cards rise in one after another, and the password dialog rises in when Enter password is pressed.
