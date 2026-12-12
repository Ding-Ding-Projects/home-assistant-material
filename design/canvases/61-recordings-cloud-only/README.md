# Canvas 61: recordings only in the cloud

Two interactive boards on one page. The boards are self-contained pages with their own Tweaks panel,
so they open in any browser without the canvas runtime.

| Board | Size | What it shows |
| --- | --- | --- |
| `CloudOnlyPhone.dc.html` | 390 x 844 | Where recordings go on a phone, with the This system switch working |
| `CloudOnlyWide.dc.html` | 1280 x 900, fluid | The same card on a wide window |

## Rules the boards carry

- The This system switch on Where recordings go is no longer locked. It is on by default, which
  keeps every recording here as before.
- Turning it off asks first. The dialog says: once an hour, each recording found in a cloud place
  with the same size and checksum is removed from this system; recordings that are not sent stay
  here; a failed check or a cloud place that does not answer stops that batch; removed recordings
  can be watched in the cloud drive and last as long as it keeps them.
- Off, one batch runs each hour. A recording is removed here only when a cloud place that is on
  and running holds it, the size there matches the file here, and a checksum the cloud place
  reports matches the same checksum worked out here. A cloud place that reports no checksum never
  allows a removal.
- With no cloud place on and working, nothing is removed and an amber note on the card says so.
- A This system panel shows the rule, the next batch (or the progress of the running one), the
  last batch (removed count and space freed, or the problem that stopped it) and how many
  recordings are kept here because they are not sent.
- Turning it on again stops the batches. Nothing already removed comes back.
- Stages: `before`, `on`, `confirm`, `cloud-only`, `no-cloud`, `batch-failed`, `removing`.

## Tweaks

`accent` (default `#98CBFF`), `motion` (default on), `theme` (dark or light) and `stage`. Turning
`motion` off, or a reduced-motion preference, stops every animation. The values can also be given
in the address, for example `?stage=no-cloud&theme=light`.

## Motion

The card and the panel rise in, the switch thumb springs, the summary pops when it changes, the
toast rises.

## Built in code

- Core: `core/homeassistant/components/camera_recording/uploader.py` (the hourly batch, which checks
  every recording first and removes only afterwards), `cloud.py` and `registry_place.py` (each
  cloud place reports size and checksum: SHA-256, SHA-1 or QuickXorHash on OneDrive; SHA-256,
  SHA-1 or MD5 on Google Drive; SHA-256 read back from the container registry), `manager.py`
  (`async_remove_local`, which removes a file only when its size is still the size that was
  checked) and `cloud_websocket.py` (`camera_recording/cloud/this_system`, which needs a
  confirmation to turn keeping off). An event whose clip was removed this way now says the clip
  is kept only in the cloud.
- Interface: `frontend/src/panels/config/camera-recording/ha-camera-recording-places.ts`.
- Checks: `core/tests/components/camera_recording/test_cloud_only.py` and
  `frontend/test/data/camera_recording_cloud_only.test.ts`.
