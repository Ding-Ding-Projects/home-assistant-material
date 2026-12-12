# Canvas 60: recordings browser

Six interactive boards on three pages. Each board is a self-contained page with its own Tweaks
panel, so it opens in any browser without the canvas runtime.

| Board | Size | What it shows |
| --- | --- | --- |
| `BrowserWide.dc.html` | 1440 x 960, fluid | The Recordings page in the grid view, filters docked |
| `BrowserPhone.dc.html` | 390 x 844 | The same page on a phone, two cards a row, filters in a sheet |
| `PlayerWide.dc.html` | 1440 x 960, fluid | A recording playing in the panel beside the grid |
| `PlayerPhone.dc.html` | 390 x 844 | The player taking the whole screen on a phone |
| `TimelineWide.dc.html` | 1440 x 960, fluid | One lane a camera for the chosen day, with events marked |
| `DeleteConfirm.dc.html` | 390 x 844 | Deleting three chosen recordings behind the two keys and slider |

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
- Views: Grid (cards with a preview), List (rows) and Timeline (a lane per camera for one day).
  The view is remembered.
- A preview loads only for a file kept on this system and only when its card scrolls into view.
  A file kept only at the destination shows a cloud mark and a Show preview button, because a
  preview fetches the file back.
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
