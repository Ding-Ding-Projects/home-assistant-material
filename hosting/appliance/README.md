# Single-application operating system and add-on catalog

## Build the appliance

The Windows and Linux/WSL build entrypoints both build from the exact committed
OS source. Set `HAOS_APPLIANCE_IMAGE` and select a board to build the standalone
variant.

On Windows, from PowerShell:

```powershell
$env:HAOS_APPLIANCE_IMAGE = 'ghcr.io/ding-ding-projects/home-assistant-material:2026.11.1.53'
.\build-installer.bat --standalone rpi5-64
```

On Linux or WSL, with a running Docker engine:

```sh
HAOS_APPLIANCE_IMAGE=ghcr.io/ding-ding-projects/home-assistant-material:2026.11.1.53 \
  ./build.sh os --standalone rpi5-64
```

Use `ova` for virtual machines, `generic-x86-64` for generic UEFI x86-64, or
`rpi3-64`, `rpi4-64`, and `rpi5-64` for the matching Raspberry Pi. Use a fully
qualified image with a version tag or `@sha256:<digest>`. Standalone builds
reject `:latest`.

Each successful standalone invocation writes flashable `haos-standalone_*`
images, `SHA256SUMS`, and `build-info.txt` to a unique board-and-source
directory under `dist/os/standalone`. The host checks the build identity and
every output checksum before the result is moved into place. These flashable
images are for fresh installations. Standalone builds publish no over-the-air
update bundle.

The ordinary invocation without `--standalone` selects Supervisor and ignores
`HAOS_APPLIANCE_IMAGE`. Windows writes images to `dist\os`. Linux and WSL
keep a unique build-identity and checksum receipt directory under
`dist/os/supervisor`. They also make the verified images available under the
traditional `operating-system/output/images` path. An existing identical image
is retained after a checksum check. If a same-named image differs, or the
traditional path is unsafe or unavailable, the command exits unsuccessfully
and prints the retained per-run result path. Prior files remain available and
the per-run checksum receipt identifies which images came from this invocation.

For direct Buildroot work on a native Linux filesystem, use a case-sensitive
checkout with a path free of spaces and the build toolchain installed. If
using `O=`, pass a fresh relative directory from `operating-system/`. The
Makefile prefixes it with the source directory, so an absolute value does
not select the intended location. For a WSL checkout under `/mnt/c`, use the
Docker entrypoint above. It builds from a Linux work volume with a fixed path
and its own fresh default output directory. For Ubuntu WSL, run the command
inside the distribution with its local Docker engine running. The OS build
uses the host's nonzero user and group IDs in the build container. If Ubuntu
starts as UID 0 or GID 0, the builder substitutes 1000 for that ID inside
the container.

The standalone variant preloads only the chosen application for the board
architecture and masks the Supervisor boot service.
LAN port 8123 reaches the application after boot.
Keep it on a trusted LAN and complete the application's own first-run sign-in.
Custom images must accept persistent data at `/config`, listen on container
port 8123, provide a successful `/manifest.json` readiness endpoint, and
implement their own authentication.

## Update or restore an application generation

From the appliance console run `material-appliance update REGISTRY/NAME:TAG` or
pass the same fully qualified name with a pinned `@sha256:<digest>`.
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
