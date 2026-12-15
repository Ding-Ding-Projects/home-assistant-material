# Canvas 66: sweep polish

Five interactive boards on one page, with a title note and a note beside each board. Each board
has a `before` stage so the problem and the fix can be compared.

| Board | What it shows |
| --- | --- |
| `DeadEndsPhone.dc.html` | On a phone: the restore card that waits for its password (with the Enter password button and its dialog), the configuration check card on Developer tools, and the hint under "1 update is ready" |
| `ListsPhone.dc.html` | On a phone: the Devices list with its count sentence said once and each row listing its maker and model once, and the Logs source picker using the whole line |
| `NamesWide.dc.html` | Wide: dashboard states, integration names, the Areas count and an automation trigger, shown as readable names instead of raw values |
| `RepeatsPhone.dc.html` | On a phone: the queue card's Enter password button, the details dialog with History only as a tab, Entities rows grouped by device without the device repeated, a one-day Recordings range and the More settings heading on Profile |
| `MapNamesWide.dc.html` | Wide: map tiles, markers and buttons on a solid backing, table column names in one case, and the named Open as a page link in the notifications drawer |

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
- A list page says its counts once. When it has a numbers strip, the folded strip shows the
  page's count sentence and unfolding shows every number.
- A row never shows the same maker and model twice. On a phone, where the second line already
  lists the visible columns, the maker line under the name is left out.
- A picker under a title on a phone can use the whole line, so its value is not cut short.
- A button names the step it starts. A queue card that waits for a password says Enter password.
- A choice is offered once. When a dialog shows a tab for a view, its header does not offer the
  same view again.
- A row does not repeat the name of the group it sits in, and a range of one day names the day once.
- Bundled pictures and map tiles load from the configured static path, so they work wherever the
  app is served from.
- Map buttons sit on a solid backing so they read on any map, and every link has words.
- All column names in a table header use the same small capitals.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`:
DeadEndsPhone `queue_after`, `queue_before`, `password`, `yaml_after`, `yaml_before`,
`updates_after`, `updates_before`; NamesWide, ListsPhone, RepeatsPhone and MapNamesWide `after`, `before`. Turning `motion` off, or a
reduced-motion preference, stops every animation.

## Motion

Cards rise in one after another, and the password dialog rises in when Enter password is pressed.
