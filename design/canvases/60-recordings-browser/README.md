# Canvas 60: recordings browser

Eight interactive boards on four pages. Each board is a self-contained page with its own Tweaks
panel, so it opens in any browser without the canvas runtime.

| Board | Size | What it shows |
| --- | --- | --- |
| `BrowserWide.dc.html` | 1440 x 960, fluid | The Recordings page in the grid view, filters docked |
| `BrowserPhone.dc.html` | 390 x 844 | The same page on a phone, two cards a row, filters in a sheet |
| `PlayerWide.dc.html` | 1440 x 960, fluid | A recording playing in the panel beside the grid |
| `PlayerPhone.dc.html` | 390 x 844 | The player taking the whole screen on a phone |
| `TimelineWide.dc.html` | 1440 x 960, fluid | One lane a camera for the chosen day, with events marked |
| `DeleteConfirm.dc.html` | 390 x 844 | Deleting three chosen recordings behind the two keys and slider |
| `DestinationPreviews.dc.html` | 1440 x 960, fluid | Previews of recordings kept only at the destination, from stills kept on this system |
| `TimelineRange.dc.html` | 1440 x 960, fluid | The timeline across every day of the dates picked, one column a day, with zoom |

## Where it lives

- Settings > System > Recordings (`/config/recordings`), beside Camera recording.
- A Browse recordings button on the Camera recording page, and a link from the Video
  recordings tab of Backups. Both keep working as before.

## Rules the boards carry

- Every recording, event clip and event picture of every camera of every recording place, from
  the server's own index, so a recording kept only at the destination is listed too.
- Date chips: Today, Yesterday, Last 7 days, Last 30 days and Pick dates. The page asks for at
  most 92 days at a time.
- Camera chips filter to one camera; the Filters pane picks several, with its own search and
  pattern builder.
- The search field has the pattern builder and highlights matches. It searches the camera's
  name, the entity ID, the time, the kind and the place.
- Filters: dates, time of day, cameras, kind, where it is kept (on this system, at the
  destination only), length at least and at most, size at least and at most, only with events.
- Views: Grid (cards with a preview), List (rows) and Timeline (a lane per camera). The view is
  remembered.
- The timeline has two spans, One day and Every day, and remembers the one picked. One day shows
  the chosen day from midnight to midnight with day chips. Every day puts every day of the dates
  picked side by side, one column a day, up to 92 days. Zoom goes Fit, 1 day and 6 h; at 1 day and
  closer, each column shows 6:00, 12:00 and 18:00 and the timeline scrolls sideways. Picking a
  day's name opens that day on its own. A day with nothing recorded stays an empty column.
- A preview is a small still, made on this system and kept there, and it loads when its card
  scrolls into view. A still is made before a recording's local copy is removed, so a file kept
  only at the destination still has its preview and nothing is fetched to show it. An older file
  kept only at the destination that has no still gets one made once: the server fetches that one
  file, takes the still and removes the copy, one file at a time. While it is made the card says
  so; if it can't be made the card says so and offers Try again. The cloud mark stays.
- Tiles: recordings, total size, on this system, at the destination only.
- Player: play and pause, scrub bar with event marks and the time under the pointer, back and
  forward 10 seconds, previous and next recording, speed 0.25x to 16x, next frame, picture in
  picture, full screen, and Play on into the next recording. Keys: space or K, J and L, the
  arrow keys, comma and full stop, F and M.
- Details under the player: camera, start, length, size, where it is kept, events and the file
  name. Download, Back up and Delete act on the recording playing.
- Selecting shows a bar with the count, the size and how many are kept only at the
  destination, with Download, Back up and Delete. Select day picks a whole day.
- Delete uses the two-key confirmation. It removes the files from this system and from the
  destination. Backups that already hold them keep their copies.
- Back up takes only files in Media or Share; recordings kept in the configuration folder are
  already in backups with the Home Assistant settings, and the bar says so.
- Stages: `grid`, `list`, `timeline`, `playing`, `far-away`, `speed-menu`, `regex`,
  `filters-open`, `selected`, `delete-confirm`, `deleting`, `empty`, `loading`.
  `DestinationPreviews`: `previews`, `preview-fetching`, `preview-failed`, `previews-list`,
  `far-away`. `TimelineRange`: `range-fit`, `range-zoomed`, `range-six-hours`, `one-day`,
  `range-empty-days`.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`. Turning
`motion` off, or a reduced-motion preference, stops every animation. The values can also be given
in the address, for example `?stage=timeline&theme=light`.

## Motion

Cards rise in one after another, the player slides in, the speed label pops when it changes, the
switch thumb springs, the selection bar rises, and the two keys turn before the slider fills.

## Not drawn

No frames were rendered for these boards: the machine that drew them had no browser.

## Built

Built on 12 December 2026 in `frontend/src/panels/config/recordings/` with the server commands
`camera_recording/library` and `camera_recording/delete`. The demo lists sample recordings for three
cameras and plays one short sample clip for each of them.

Differences from the boards:

- The time of day filter picks a first and a last hour; a window such as 22 to 6 runs over midnight.
- The arrow keys move 5 seconds; up and down change the speed; Escape closes the player.
- At most 25 files download at once; the page says so when more are chosen.

Destination previews and the timeline across days were built on 12 December 2026 from the
DestinationPreviews and TimelineRange boards. Differences from those boards:

- A still of a recording kept here loads a few at a time; stills from the destination load one at a
  time, so the player keeps its connections.
- List rows show the still at 80 px wide (64 px on a phone) with no words on it.
- Zooming or switching to Every day scrolls to the newest day.
