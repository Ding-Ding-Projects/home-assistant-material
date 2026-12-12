# Integration packages: Marketplace boards

Design boards for installing `.hapkg` packages in the Marketplace and for their automatic updates.

| Board | Size | What it shows |
| --- | --- | --- |
| `PackageDrop.dc.html` | 390 x 844, interactive | Marketplace page on a phone: drop overlay, the found dialog (title, version, source, checksums verified, two-step confirm) and the wrong-file error. Tweaks: `accent`, `motion`, `stage` (idle, dragging, found, wrong-file). |
| `PackageDropWide.dc.html` | 1280 wide page | The same flow on a desktop. Same Tweaks. |
| `PackageUpdates.dc.html` | 390 x 844, interactive | Packages installed from a file, each with version, source and an "Update automatically" switch, in the states up to date, update available, updating, restart needed and update failed. Tweaks: `accent`, `motion`. |

The boards come from the shared "Integration packages" design canvas, which also holds the website and per-integration boards (those are kept in Ding-Ding-Projects/home-assistant-integrations under `design/canvases/integration-packages/`). The boards reference `support.js`, which belongs to the canvas and is not copied here.

## State

Built, and compared with these boards in the code; a check in a real browser is still to do.

- **Dropping or choosing a package file** (`PackageDrop.dc.html`, `PackageDropWide.dc.html`): the drop overlay and file picker in `frontend/src/panels/marketplace/components/ha-marketplace-package-drop.ts`; the "Have a package file?" card on the Marketplace page in `frontend/src/panels/marketplace/components/ha-marketplace-discover.ts`, shown to administrators and opening the same picker as the menu entry in `frontend/src/panels/marketplace/dashboards/ha-marketplace-dashboard.ts`; the found dialog (title, version, source, checksums verified) in `frontend/src/panels/marketplace/components/ha-marketplace-archive-found.ts`; a wrong file opens a dialog that says what was expected, with Try another file. The file is read and sent by `frontend/src/data/marketplace/archive-detect.ts`, `archive-package.ts`, `archive-upload.ts` and `archive-zip.ts`, and installed by `core/homeassistant/components/marketplace/upload_package.py` and `upload_archive.py`.
- **Updates for packages** (`PackageUpdates.dc.html`): the list in `frontend/src/panels/marketplace/components/ha-marketplace-installed-packages.ts`, with the intro line (checked every 6 hours, and when the last check was), a status pill for up to date, update available, updating, restart needed and update failed, the version and source on each row, the "Update automatically" switch, "Update to {version}", a Restart button when one is needed, and the footnote that an older version is never installed. The status, the source name and the last check are worked out in `frontend/src/data/marketplace/packages.ts` (tests in `frontend/test/data/marketplace/packages.test.ts`). The server side is `core/homeassistant/components/marketplace/package_updates.py`, run every 6 hours from `base.py`, and listed by `websocket/packages.py` (tests in `core/tests/components/marketplace/test_package_updates.py`).

Where the code differs from the boards, on purpose:

- Trust is confirmed with the project's second confirmation dialog, not a checkbox in the found dialog.
- After an install, the result page says "Added from a file" instead of a toast, so the next step stays on screen.
- A `.zip` file is accepted as well as `.hapkg`.

Still not built: nothing else on these boards. The time of the last check is kept in memory, so after a restart the intro line says only "every 6 hours" until the next check runs.
