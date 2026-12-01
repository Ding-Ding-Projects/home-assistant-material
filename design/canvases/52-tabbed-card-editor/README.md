# Canvas 52: tabbed card visual editor

The dashboard card editor for the community tabbed card (`custom:tabbed-card`). The card's own
editor opened as an empty pane in this interface, so the interface now opens its own editor for this
card type. These boards draw that editor as it ships in source (`hui-tabbed-card-editor.ts`), the
card it produces on a dashboard, and two stages: adding a tab and the card file not being loaded.
One canvas page per category, a title note per page and a note beside every board.

5 boards: 3 wide dialog boards at 1280 x 900, 1 dashboard board at 1280 x 640 and 1 phone board at
390 x 844. Every board is interactive.

## Editor

| Board | Size | What it shows |
| --- | --- | --- |
| `Main.dc.html` | Wide, 1280 x 900 | The dialog with the editor on the left and a live preview of the tabbed card on the right |
| `TabPhone.dc.html` | Phone, 390 x 844 | The same dialog as a bottom sheet, scrolled to the selected tab with "This tab's look" open |

**Editor, wide** (`Main.dc.html`). "Tab shown first" picked by tab name; "All tabs" open with the
icon for every tab and the four switches (icon above label, compact tabs, indicator only under the
label, fade the indicator instead of sliding); "Colors and size for all tabs" closed; tab chips with
each tab's icon and name and a + button; the selected tab's toolbar (code editor, move, duplicate,
copy, cut, delete), label, icon, "This tab's look", "Colors and size for this tab", and the card in
the tab. Try: the switches, "Tab shown first", the chips and the preview tabs all change the
preview; turning off "Icon above label" moves each icon beside its label
(`frames/Main-stacked-off.png`). The counts show only options that are set: a value that repeats
the field's default is not counted.

**Editor, phone** (`TabPhone.dc.html`). The bottom sheet at phone width with the four "This tab's
look" dropdowns (same as all tabs, on, off), one set to On, so the count reads 1/4. Try: open and
close the two sections and change the dropdowns.

## On the dashboard

| Board | Size | What it shows |
| --- | --- | --- |
| `CardResult.dc.html` | Wide, 1280 x 640 | The tabbed card after saving: four tabs, icons above labels, the second tab selected and shown first |

Try: click the tabs; the indicator slides (or fades with the fade Tweak) and a soft glow runs under
the newly selected tab. The glow is a proposal on this board; the community card does not draw it.

## Stages

| Board | Size | What it shows |
| --- | --- | --- |
| `AddTab.dc.html` | Wide, 1280 x 900 | After + : "Pick the card for the new tab." with the card picker filtered to Markdown |
| `NotLoaded.dc.html` | Wide, 1280 x 900 | The card file is not loaded: the preview shows the configuration error, the editor still works |

## Tweaks

Every board declares `accent` (colour: `#ff9800`, `#1f53d6`, `#0f9d58`, `#c2185b`; default
`#ff9800`, the selected-tab colour), `motion` (default on) and `dark` (default off). `Main.dc.html`
adds `stacked` and `fade`; `CardResult.dc.html` adds `tabCount` (2 to 6, default 4) and `fade`.

## Motion

Turning `motion` off, or a reduced-motion preference, stops all of it.

- `Main.dc.html`, normal: the dialog rises in and its parts fade up in order; sections open with an
  animated height; switch thumbs slide; chips change smoothly; the preview indicator slides or fades
  and the preview content fades in on each change.
- `TabPhone.dc.html`, normal: the sheet slides up, sections open with an animated height, the "On"
  badge pops in.
- `CardResult.dc.html`, dramatic: a glow sweeps under a newly selected tab; the indicator slides or
  fades; the content fades in.
- `AddTab.dc.html`, normal: the + button shows pressed, the picker opens and its cards come in one
  after another.
- `NotLoaded.dc.html`, dramatic: the error card fades in and pulses twice, then stays still.

## Review

The boards were rendered to frames with the canvas runtime (`frames/`) and checked against the
shipped editor's screenshots. The first render found sections squeezed to empty strips or clipped
at the bottom in three boards, and font declarations that browsers dropped; all were fixed and
rendered again. Design process guidance: Stageshow `299140f` (the fresh install matched that
pinned copy), with its framing, restraint and review steps applied; its marketing-only rules (logo
walls, demo cursors) did not apply to an editor dialog.

## State and limits

- These boards document an editor that exists in source (`3f8da96e7`, `72cd0478f` and the counting
  change that follows them). The editor was exercised from source against tabbed card v0.3.3 on a
  test instance; it has not yet been seen in a published build.
- The default accent `#ff9800`, used as text for the selected tab on white, has a contrast of about
  2.2:1, below 4.5:1. It is kept because the community card looks that way; the `accent` Tweak
  offers `#1f53d6`, which passes.
- Simplified on the boards: the card inside a tab is shown as one Markdown content field, the card
  picker shows descriptions instead of live previews, the Style and Visibility panes are not drawn,
  and the toolbar actions are shown but not wired.
