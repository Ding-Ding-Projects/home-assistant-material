# The whole app, polished (10 December 2026)

Sixteen boards on six pages, each a whole real screen in the app's current look, built on
`design/source/m3.css`, with the flaws found in today's captures fixed. This replaces the
rejected glass direction in `55-glass-surfaces-rejected`. Every board has a sticky note saying
what it shows, what to try, the real page it stands for and what is only a proposal.

Every board has the same four Tweaks: accent (default `#00639B`), dark, density
(comfortable or compact) and motion. Turning motion off, or the system's reduced-motion
setting, stops every animation.

| Page | Board | Motion |
| --- | --- | --- |
| Everyday | `Main.dc.html` Overview dashboard | sections rise in turn, tile icons bump on, menus and snackbar scale in |
| Everyday | `Energy.dc.html` Energy dashboard | cards rise, flow dots move, bars grow, gauge animates |
| Everyday | `Map.dc.html` Map | map glides on re-centre and zoom, markers follow the history slider, pulse ring |
| Everyday 2 | `Activity.dc.html` Activity and history | staggered rise, tab underline slides, hour cursor glides |
| Everyday 2 | `Media.dc.html` Media | artwork disc spins while playing, equaliser bounces, play button morphs |
| Everyday 2 | `DashEdit.dc.html` Editing a dashboard | picker scales in, editor sheet slides in, previews pop |
| Settings | `Settings.dc.html` Settings | tiles rise in turn, menu scales in |
| Settings | `Devices.dc.html` Devices and services | cards rise, side panel slides in |
| Settings | `Entities.dc.html` Entities | rows rise, filters pane slides, bulk bar scales in |
| Automations | `Automations.dc.html` Automations and scenes | rows rise, switches spring, dialog scales in |
| Automations | `AutomationEditor.dc.html` Automation editor | blocks open with a rise, chevrons turn, trace steps stagger |
| Automations | `Updates.dc.html` Updates | progress bars fill, current stage spins, log lines push up |
| System | `Backups.dc.html` Backups | sheet slides in over a fading scrim, progress grows |
| System | `DeployHome.dc.html` Deploy Assistant: Deploy | detail panel re-enters per target, spinner, log lines fade in |
| System | `DeployInstances.dc.html` Deploy Assistant: Instances | cards rise, status dots pulse, bars glide, snackbar slides up |
| Urgent notifications | `Urgent.dc.html` Urgent notifications: where people see them, and the action | critical cards rise first and pulse twice, notification centre and picker scale in, update bar fills, snackbar slides up |

## Flaws in today's app that the boards fix

- The Settings tip named Ctrl+K, which opens nothing. Fixed in code on 10 December
  (`3757208a5`): the tip now names Ctrl+Shift+F.
- Raw state words shown to people (`not_home`, `above_horizon`): boards show Away and Above
  the horizon. Seen in demo-mode captures; still to confirm on a real system.
- A tile that is off showed an empty grey slider: boards show "Off · last set to 64 %".
- The bottom row of the dashboard was cut off: every row is visible.
- Sidebar: a stray overflow dot with a badge and Settings listed twice: boards show one
  Settings entry and a "More pages (3)" row.
- Seven unlabelled icon buttons in the Settings top bar: boards group them into one labelled
  Page tools menu plus Help.

## Urgent notifications (added 10 December 2026)

The `Urgent.dc.html` board draws a feature built the same day in Core: the Home Assistant
Alerts actions Show urgent notification, Clear urgent notification and Check for alerts now,
and published alerts about Home Assistant itself shown as critical. The Update now progress
card and the live preview beside the form are proposals.

## Built in code (11 December 2026)

- One labelled Page tools button plus Help in every page header (`ha-page-tools`).
- Settings once in the side pane, under System (`ha-page-tabs`).
- An off light tile says "Off · last set to 64 %" (`hui-light-brightness-card-feature`).
- Checked against a real Core with the demo integration at 1280 px: no raw state words on
  the overview, map, activity, history, energy, entities or automations pages, and the
  dashboard's bottom row is fully visible. Both flaws came from the demo-mode captures.

## Not done

- The other proposals on these boards (the Update now progress card, the urgent-notification
  preview, the "More pages" row) are not built.
- The boards were checked by rendering them in the canvas viewer at 1200 px. Editing a
  dashboard shows the card picker and editor overlapping at that width; at 1440 px they sit
  side by side.
