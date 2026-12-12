# Canvas 43: grow light

Boards for the Grow light helper (23 November 2026). The helper is built from these boards.

| Board | Size | What it shows |
| --- | --- | --- |
| `Main.dc.html` | Phone, 390 px | The grow light's card: light now, the paused banner while a door is open, the on-hours bar with a now marker, the next change, the Schedule switch. The door and time buttons are a working demo. |
| `Setup.dc.html` | Phone, 390 px | The "Add grow light" step: name, plug or switch, start time, hours per day, door sensors. |
| `Desktop.dc.html` | PC screen, 1280 px, fluid | The same grow light on a wide screen: status tiles, a 24-hour bar with the paused stretch, a recent changes list, settings beside it. Below about 900 px the settings move under the main column. |
| `CropPicker.dc.html` | Phone, 390 px | The Crop field as a search over the whole catalogue: each row has a photo of the plant, group, day-length type, days to the end and photo credit. |
| `CropCard.dc.html` | Phone, 390 px | One crop: photo, growth stage with a stage bar, today's light hours, next watering, the watering note and a Watered button. Crop pills and a day slider make it a working demo using the real catalogue. |
| `Crops.dc.html` | PC screen, 1280 px, fluid | The crops grown at home side by side, each with photo, stage bar, light hours and watering interval, with a days-since-sowing slider. |
| `Alerts.dc.html` | Phone, 390 px | Alerts the seven home crops send on a chosen day (stage changes, harvest, watering due, sowing reminders), soil moisture deciding between waiting and watering, and light energy and cost from the light power. |

The photos in `photos/` are the same bundled thumbnails the helper serves; credits are in
`core/homeassistant/components/grow_light/photos/CREDITS.md`.

Built on 12 December 2026: the "Light today" total is a Light today sensor that counts the
minutes the plug has been on in the current on hours (`core/homeassistant/components/grow_light/sensor.py`,
`controller.py`), and the status sensor keeps the last ten changes with their cause in its
`recent_changes` attribute. The grow light card shows "Light today 8 h 10 min of 14 h" with a bar
and lists the recent changes
(`frontend/src/panels/lovelace/cards/grow-light/grow-light-common.ts`). The 24-hour bar with the
paused stretch is not built: it needs the plug's history drawn as a timeline. The crop card and the crops overview are layouts for a
future page; the built helper shows their values as entities. Everything else on the boards is the helper's own
entities (Schedule switch, Status sensor, Next change sensor) and its setup and options steps.

Every board has the same two Tweaks: the accent colour and a motion switch. Reduced motion stops
the pulse on the "On" state whatever the switch says.
