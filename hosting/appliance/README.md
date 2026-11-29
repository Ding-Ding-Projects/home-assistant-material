# Single-application operating system and add-on catalog

## Build the appliance

The Windows installer entrypoint builds a standalone operating system image
from committed source. In PowerShell, select a version tag or a pinned SHA-256
digest and the target board:

```powershell
$env:HAOS_APPLIANCE_IMAGE = 'ghcr.io/ding-ding-projects/home-assistant-material:2026.11.1.53'
.\build-installer.bat --standalone rpi5-64
```

Use `ova` for virtual machines, `generic-x86-64` for generic UEFI x86-64, or
`rpi3-64`, `rpi4-64`, and `rpi5-64` for the matching Raspberry Pi. References
need a registry hostname and an explicit version tag or @sha256:<digest>.
The standalone build rejects :latest.
Each successful standalone run writes `haos-standalone_*` flashable images,
`SHA256SUMS` and `build-info.txt` under `dist\os\standalone` in a unique
board-and-source directory after the host independently verifies their checksums and build identity. The ordinary invocation without `--standalone`
builds the Supervisor image in `dist\os` and ignores the image selection.
The standalone output is for a fresh installation. It includes no published
over-the-air update bundle.

In the existing native Linux builder, use a fresh output directory and set the
same validated image reference for the board build. For example, from
`operating-system/`:

```sh
image=ghcr.io/ding-ding-projects/home-assistant-material:2026.11.1.53
sh material-appliance/validate-image.sh "$image" --build &&
  output=$(mktemp -d standalone-generic.XXXXXXXX) &&
  HAOS_APPLIANCE_IMAGE="$image" make generic_x86_64 O="$output"
```

Direct Make builds use the normal upstream filenames in the selected output
directory. Use a new output directory for every board, mode and image. The
standalone variant preloads only the chosen application for the board
architecture and masks the Supervisor boot service.
LAN port 8123 reaches the application after boot.
Keep it on a trusted LAN and complete the application's own first-run sign-in.
Custom images must accept persistent data at `/config`, listen on container
port 8123, provide a successful `/manifest.json` readiness endpoint, and
implement their own authentication.

## Update or restore an application generation

From the appliance console run material-appliance update REGISTRY/NAME:TAG or
pass the same fully qualified name with a pinned @sha256:<digest>.
The updater pulls the image first, stops the old application, copies its
quiescent configuration into a new generation and verifies the new service. A
successful readiness probe commits the switch. A failed change restores the
previous image and data, verifies health and exits unsuccessfully. If interrupted,
the next service start selects the last committed generation. Use
`material-appliance rollback` to select the previous image and its matching
data snapshot. Writes made after an update remain in the newer generation.
Allow storage for a complete data copy and schedule a maintenance window.
These commands manage the application; OS updates remain a separate operation.

## Export the add-on catalog

In the Supervisor store, add the source repository URL:
`https://github.com/Ding-Ding-Projects/home-assistant-material`. Supervisor reads
the root catalog and discovers Home Assistant Material under `addons/`. The
Supervisor tests assemble their fixture manifests only in temporary folders.
To stage a separate, minimal copy of the catalog, run
`python hosting/appliance/export-catalog.py OUTPUT` with a new destination.
The exporter performs no publication.
