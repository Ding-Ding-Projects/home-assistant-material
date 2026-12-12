# Canvas 59: video recordings in backups

Four interactive boards on two pages. The boards are self-contained pages with their own Tweaks panel,
so they open in any browser without the canvas runtime.

| Board | Size | What it shows |
| --- | --- | --- |
| `VideoRecordingsPhone.dc.html` | 390 x 844 | Backup data on a phone with the Video recordings switch under Media |
| `VideoRecordingsWide.dc.html` | 1280 x 900, fluid | The same card on a wide window |
| `RecordingsTabPhone.dc.html` | 390 x 844 | The Video recordings tab on a phone, filters in a sheet |
| `RecordingsTabWide.dc.html` | 1280 x 900, fluid | The Video recordings tab on a wide window, filters docked |

## Rules the boards carry

- Video recordings is its own switch, directly under Media. Media is unchanged.
- On, a backup holds only the video files in Media and the folders camera recording saves to
  (in Media or Share), without the rest of those folders. Folders already picked whole (Media,
  Share) stay whole.
- The folders and file kinds it covers are listed under the switch.
- When Camera recordings are left out of every backup in Backup settings, the switch is off and
  locked, and a note says where to turn them back on.
- The estimated backup size counts what each switch adds and leaves out recordings that Backup
  settings leaves out. This also finishes the size estimate drawn on canvas 53.
- Restoring a backup made this way adds the video files back into Media and Share and deletes
  nothing else there.
- Under the switch, Cameras picks whose recordings go in: All, or chosen cameras.
- Recordings that a camera saves in the configuration folder (for example config/recordings) follow
  the Video recordings switch too. Off, the backup leaves them all out; All takes them; Custom takes
  only the chosen cameras' folders. Those cameras are listed with "Saved with the Home Assistant
  settings". Restoring a backup keeps the recordings it left out instead of wiping them.
- Stages: `video-only`, `custom-cameras`, `both-on`, `nothing-picked`, `left-out`, `before`.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`. Turning
`motion` off, or a reduced-motion preference, stops every animation. The values can also be given
in the address, for example `?stage=left-out&theme=light`.

## Motion

The card rises in, the switch thumb springs, the size pops when it changes, the toast rises.

## Video recordings tab

- A tab beside Backups lists every recording and video file the backups can take, grouped by
  device: each camera from camera recording, and other video files in Media.
- Tiles show the number of recordings, the total size and the number of cameras.
- The search field has the pattern builder. Matches are highlighted.
- A chip per device filters the list. Filters opens the advanced filters: devices (with their own
  search and pattern builder), date from and to, size at least and at most, kind (recording,
  event clip, video file), where (Media, Share, configuration folder), and only recordings not in
  any backup yet. On a wide window the filters are docked on the left; on a phone they open as a
  sheet.
- Selecting rows shows a bar with the count, the size and Back up selected, which makes a backup
  of only those files to the automatic backup locations.
- Recordings kept in the configuration folder are listed with the others and follow the Video
  recordings switch in Backup data, like every other camera.
- Stages: `normal`, `one-device`, `regex`, `filters-open`, `selected`, `backing-up`, `empty`.
