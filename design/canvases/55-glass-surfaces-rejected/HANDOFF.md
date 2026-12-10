# Glass surfaces canvas (10 December 2026)

Seven boards on four pages. Every board has a sticky note beside it saying what it shows, what to
try, what real behaviour it stands for and what is unverified. Nothing on this canvas claims that
the implementation has been seen in a running build.

| Page | Board | Tweaks | Motion |
| --- | --- | --- | --- |
| Glass Material surfaces | `Main.dc.html`: Overview dashboard on glass | accent, dark, surface, motion | cards rise in turn, hover lift, colour field drifts |
| Glass Material surfaces | `Settings.dc.html`: Settings front on glass | accent, dark, surface, density, motion | groups rise, rows slide on hover |
| Glass Material surfaces | `Dialog.dc.html`: glass dialog over the dashboard | accent, dark, surface, motion | scrim fades, dialog springs in |
| Surface style setting | `SurfaceSetting.dc.html`: the new Personal settings row | accent, dark, motion | preview card changes thickness |
| Fallbacks and phone | `Fallback.dc.html`: when glass turns solid | accent, dark, motion | cards rise |
| Fallbacks and phone | `Phone.dc.html`: dashboard at phone width | accent, dark, surface, motion | tiles rise in turn |
| Deploy Assistant desktop app | `DeployAssistant.dc.html`: Deploy tab on glass | accent, dark, surface, motion | target cards rise, hover lift |

The motion Tweak and `prefers-reduced-motion` both still every animation on every board.

## What the boards stand for in code

- `frontend/src/common/preferences/surface-style.ts`: the Glass, Frosted and Solid surface style,
  written to `html[data-surface-style]`, with solid forced by low stimulation,
  `prefers-reduced-transparency: reduce` and browsers without `backdrop-filter`.
- `frontend/src/panels/config/personal/ha-config-section-personal.ts`: the Surface style row with
  its live preview, beside List density.
- `deploy-assistant/src/renderer/parts/app-extra.css`: the glass block for the Deploy Assistant,
  off under Low stimulation, More contrast and reduced transparency; motion off under Reduce
  motion and the system setting.

## Not yet done

- No board or code has been seen in a running build or a real browser.
- The full type check did not finish in the available memory; a scoped check showed no errors in
  the changed files.

## Rejected by the owner, 10 December 2026

The owner reviewed the glass direction and rejected it: it looked worse than the original design.
The implementation (`2a23e743c`) was reverted the same day, so the app and the Deploy Assistant are
back to their earlier look. These boards stay here only as the record of a rejected direction; do
not build from them.
