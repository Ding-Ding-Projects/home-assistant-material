# Tabbed card visual editor

The community [tabbed card](https://github.com/kinghat/tabbed-card) (`custom:tabbed-card`, a
separate download through HACS or a dashboard resource) shows several cards behind a row of tabs.
The card ships an editor of its own, but in this interface that editor opened as an empty pane, so
the card could only be changed in YAML. Home Assistant Material now opens its own visual editor for
this card type, in place of the card's editor.

## What you can change

**Whole card**

- **Tab shown first**: picked by tab name. Stored as `options.defaultTabIndex` (counted from 0).
- **All tabs**: an icon used on every tab, and four switches: icon above label (`stacked`),
  compact tabs (`minWidth`), indicator only under the label (`isMinWidthIndicator`) and fade the
  indicator instead of sliding (`isFadingIndicator`). Stored under `attributes`.
- **Colors and size for all tabs**: selected tab color (`--mdc-theme-primary`), other tab label
  color (`--mdc-tab-text-label-color-default`), label size (`--mdc-typography-button-font-size`),
  tab height (`--mdc-tab-height`), icon size (`--mdc-icon-size`), and **Other styles** for any
  other CSS custom property of the tab bar. Stored under `styles`.

**Each tab** (pick it in the row of tab chips, which show each tab's icon and label)

- Tab label and tab icon.
- **This tab's look**: each of the four switches can follow all tabs, or be on or off for this
  tab only.
- **Colors and size for this tab**: the same fields as for all tabs, for this tab only.
- Move left or right, duplicate, copy, cut and delete the tab.
- The card inside the tab, with its own visual or code editor.
- **+** adds a tab: pick its card, and the tab is named "Tab N" until you rename it.

Empty fields are left out of the saved configuration, and keys the editor does not know about, on
the card or on a tab, are kept as they are.

## Behaviour and limits

- The editor is used for `custom:tabbed-card` whether or not the card file has loaded yet. Without
  the card file the dashboard still shows "Custom element doesn't exist: tabbed-card", but the
  configuration can be edited.
- Colors and sizes are plain CSS values (for example `#ff9800`, `rgba(255, 255, 255, 0.6)`,
  `48px`). The editor does not check them; an invalid value is ignored by the browser.
- The counts on the sections show only options that are set: a value that repeats the field's
  default (such as "Same as all tabs") is not counted.

## Design

The editor's boards are on design canvas 52:
[`design/canvases/52-tabbed-card-editor/`](../../../design/canvases/52-tabbed-card-editor/README.md).

## Verification

Seen on a throwaway instance with tabbed card v0.3.3 loaded, using this source served against
build 2026.11.3.579: every field above was changed and saved, the stored configuration was read
back, and the real card then showed the new labels, icons above labels, the selected color, the
taller tabs, the new and duplicated tabs, and opened on the chosen first tab. The phone-width
(390 px) layout was checked. The same run passed against published build 2026.11.3.587 on a
throwaway instance with the real card. The section-count change came after that build and is
covered by a unit test.
