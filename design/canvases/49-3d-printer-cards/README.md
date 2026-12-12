# Canvas 49: 3D printer status and control cards

Two new built-in dashboard cards, offered in the Add to dashboard dialog: "3D printer status" and "3D printer controls". Each is set up by picking one printer (a device). The cards find that printer's entities by the integration's entity keys (the community Bambu Lab integration, domain `bambu_lab`), so nothing is picked entity by entity, and anything a printer does not have is left out: a single-nozzle printer shows one nozzle, and a printer without a chamber sensor shows no chamber.

The status card shows the stage, the job, progress with layers left and time left, problems, and the temperature of each nozzle, the bed and the chamber. The control card gathers every printer control into six groups. Both sit inside the app's Material 3 dashboard and use its tokens, with a look of their own: a progress bar drawn as thin layer lines, a big percentage, temperature tiles with current and target, and a stage chip with a quiet pulsing dot.

4 boards: 3 phone boards at 390 x 844 and 1 fluid wide board at 1280 px. One canvas page per subject, a title note per page and a note beside every board.

This is a new design, so no board has a `before` stage. The search field in the Add to dashboard dialog has the pattern workbench beside it and it works on the board; that board has `pattern` and `pattern-invalid` stages.

## Status card

Status card: a new dashboard card that shows one 3D printer's stage, job, progress, layers left, time left, problems and temperatures, in every state from printing to offline.

| Board | Size | Default stage | Stages |
| --- | --- | --- | --- |
| `Main.dc.html` | Phone, 390 x 844 | `after` | after, single, heating, problem, finished, idle, offline, choose |

**3D printer status card, phone** (`Main.dc.html`). Shows the new 3D printer status card on a phone dashboard, above a room card for context. The card shows the printer name, model and online dot, a stage chip with a quiet pulsing dot, a short note beside the chip only when it adds something (print speed, or since when it is paused), the job with its cover image, a big percentage, a progress bar drawn as 40 thin layer lines, layers left, time left and finish time, a problems panel or a quiet "No problems" line, and temperature tiles for each nozzle, the bed and the chamber with current, target and a heating, cooling or at-target mark. The H2D chamber tile shows its target; single-nozzle printers show one nozzle and no chamber. The offline stage is greyed and shows no live values. Try: tap the card header to see where it leads; tap the two top bar buttons; in the problem stage collapse the problems panel and tap "What this means"; in the choose stage pick a printer and press "Show this printer". Built: the status card (frontend/src/panels/lovelace/cards/hui-printer-status-card.ts, shared parts in frontend/src/panels/lovelace/cards/printer-3d/printer-3d-common.ts) with every part above, the pulsing dot stopping with reduced motion, the problems panel that folds with What this means links, the greyed offline state, and the header opening the printer's device page (more info for people who are not administrators). The choose stage is built too: the supported printers as a radio group and Show this printer (frontend/src/panels/lovelace/cards/printer-3d/hui-printer-3d-choose.ts). The printer lookup by entity keys is in frontend/src/data/printer_3d.ts, tested in frontend/test/data/printer_3d.test.ts. Not built: a printer picked on the card itself is remembered in this browser only, because a card cannot change the dashboard's saved settings; the card editor saves it for everyone. The two top bar buttons are the dashboard's own. Not yet seen in a running build. Tweaks: accent, motion (off also stops the pulsing dot), theme (dark or light), stage.

## Control card

Control card: a new dashboard card that gathers every control of one 3D printer into six tidy groups, with a confirmation before stopping a print.

| Board | Size | Default stage | Stages |
| --- | --- | --- | --- |
| `ControlsPhone.dc.html` | Phone, 390 x 844 | `after` | after, paused, stop-confirm, idle, single, offline |

**3D printer control card, phone** (`ControlsPhone.dc.html`). Shows the new 3D printer controls card on a phone dashboard. One card per printer, with six collapsible groups: Print (Pause or Resume, and Stop, which always asks first), Speed (Silent, Standard, Sport, Ludicrous), Temperature (a stepper per nozzle, bed and chamber with the current reading and a heating, cooling or at target mark; the first raise from Off jumps to a usable target), Fans (slider plus switch each), Lights, and More (airduct mode, camera, prompt sound, silence buzzer, force refresh). Parts a printer lacks are left out: the single stage has no buzzer button, and rack buttons appear only on printers with a hotend rack, so neither sample shows them. Try: tap Stop and answer the sheet; raise the right nozzle target and watch the mark change; drag a fan to zero, then switch it back on. Built: the controls card (frontend/src/panels/lovelace/cards/hui-printer-controls-card.ts) with the six folding groups, Stop asking first, the four speeds, a temperature stepper per nozzle, bed and chamber whose first raise from Off jumps to a usable target, fans with slider and switch (back on at their last speed), lights, and More with airduct mode, camera, prompt sound, silence buzzer, force refresh and the rack buttons, each only where the printer has it; the choose stage as on the status card. Not built: Stop asks in the app's own confirmation dialog, not a sheet drawn by the card. Not yet seen in a running build. Tweaks: accent, motion, theme (dark or light), stage.

## Adding and setting up the cards

Adding and setting up the cards: both cards in the Add to dashboard dialog, and the card editors with a printer picker and switches for what to show.

| Board | Size | Default stage | Stages |
| --- | --- | --- | --- |
| `AddCardPhone.dc.html` | Phone, 390 x 844 | `after` | after, pattern, pattern-invalid, status-editor, control-editor, no-printer |

**Adding the cards, phone** (`AddCardPhone.dc.html`). Shows how the two new 3D printer cards are added and set up on a phone. The Add to dashboard dialog lists "3D printer status" and "3D printer controls" with picture-only previews drawn exactly like the cards on the other boards; its search has the pattern workbench beside it. Add opens the card editor: a short preview window that stays on top and moves to the part a setting changes, a printer picker listing only supported printers, and switches for what to show. With no supported printer, the editor says so, links to adding an integration and keeps Save off. Try: clear the search to see every card, or apply ^3d printer (status|controls)$ in the workbench. Add the status card, pick Office P1S, turn Chamber temperature off, then press Show all. In the control editor, hide groups, then press Stop in the preview. Built: both entries in Add to dashboard (frontend/src/panels/lovelace/editor/lovelace-cards.ts); the dialog's search now takes a pattern from the workbench, tested against card names, shows a broken pattern's error while every card stays listed, counts the cards and offers Clear the search when nothing matches (frontend/src/panels/lovelace/editor/card-editor/hui-card-picker.ts, card-picker-search.ts); the editors with the printer picker, the Show switches, and the no-printer case that links to adding an integration and keeps Save off (frontend/src/panels/lovelace/editor/config-elements/hui-printer-card-editors.ts); on a phone the preview stays on top under a Preview label with Show all and Show less, and moves to the part a switch changes (frontend/src/panels/lovelace/editor/card-editor/hui-dialog-edit-card.ts, preview-part.ts). Tests in frontend/test/panels/lovelace/editor/card-editor/. Not built: the dialog's previews are the live cards drawn in preview mode, not pictures; the Preview label and Show all appear on a phone for every card, not only these two. Not yet seen in a running build. Tweaks: accent, motion, theme (dark or light), stage.

## Wide dashboard

Wide dashboard: the status and control cards for one printer side by side, with a second printer's status card in its own section below.

| Board | Size | Default stage | Stages |
| --- | --- | --- | --- |
| `DashboardWide.dc.html` | Wide, 1280 px, fluid | `after` | after, problem, idle, offline |

**Both cards on a wide dashboard** (`DashboardWide.dc.html`). Shows a wide dashboard with the Workshop H2D status and control cards side by side and the Office P1S status card in its own section below. The status card has a stage chip with a quiet pulsing dot, a big percentage, a bar of thin layer lines, time left, problems, and temperature tiles with current, target and a heating or cooling mark; the active nozzle stays marked while idle. The control card groups Print, Speed, Temperature, Fans, Lights and More in a grid that folds to one column at phone width. When the printer is offline every control is truly disabled and the reason stays readable. Try: press Pause then Resume and watch the status card follow, with focus staying on the button; press Stop and answer the confirmation; raise the left nozzle target or drag a fan slider. Built: both cards (frontend/src/panels/lovelace/cards/hui-printer-status-card.ts, hui-printer-controls-card.ts) read the same printer entities, found by entity keys in frontend/src/data/printer_3d.ts, so the status card follows Pause and Resume at once and focus stays on the same button; the groups sit in a grid that folds to one column; offline disables every control and keeps the reason readable. Not built: nothing found missing. Not yet seen in a running build. Tweaks: accent, motion, theme (dark or light), stage.

## Tweaks

Every board declares the same four Tweaks: `accent` (colour: `#98CBFF`, `#7DD3A8`, `#FFB874`, `#D0BCFF`; default `#98CBFF`), `motion` (on or off; default on), `theme` (`dark` or `light`; default `dark`) and `stage` (that board's stages; default `after`). With motion off there are no transitions or animations at all, and the pulsing dot on the stage chip stops.

## Sample data

"Workshop H2D" (model H2D, two nozzles) is printing "Bracket v3": 62%, layer 236 of 380, 1 h 24 min left, done at 21:47, left nozzle 218 of 220 °C (active), right nozzle 38 °C with no target, bed 65 of 65 °C, chamber 34 °C, speed Standard. "Office P1S" (one nozzle) is idle: nozzle 26 °C, bed 24 °C. The problem stages show the stage "Paused: filament runout" with two sample items from the printer's health messages. All of it is made up; times are 24-hour.

## State

Built in code:

- The printer lookup by entity keys: `frontend/src/data/printer_3d.ts` (tested in `frontend/test/data/printer_3d.test.ts`).
- The status card: `frontend/src/panels/lovelace/cards/hui-printer-status-card.ts`; the control card: `hui-printer-controls-card.ts`; shared parts in `cards/printer-3d/printer-3d-common.ts`.
- The choose stage on both cards, a radio group of supported printers and Show this printer: `cards/printer-3d/hui-printer-3d-choose.ts`.
- The Add to dashboard entries: `frontend/src/panels/lovelace/editor/lovelace-cards.ts`; pattern search in that dialog: `editor/card-editor/hui-card-picker.ts` and `card-picker-search.ts`.
- The card editors: `editor/config-elements/hui-printer-card-editors.ts`; the phone preview with Show all and the move to the part a switch changes: `editor/card-editor/hui-dialog-edit-card.ts` and `preview-part.ts` (tests in `frontend/test/panels/lovelace/editor/card-editor/`).

Not built, and why: a printer picked on a card that has none set is remembered in that browser only, because a card cannot change the dashboard's saved settings (the card editor saves it for everyone); Stop asks in the app's own confirmation dialog rather than a sheet drawn by the card; the dialog's previews are the live cards in preview mode, not pictures. None of it has been seen in a running build yet.

Each board's script was checked under Node for every stage in both themes with motion on and off.
