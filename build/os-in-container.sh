#!/usr/bin/env bash
# Build from the pinned archive unpacked into the isolated Linux work volume.
set -euo pipefail

defconfig=$1
mode=$2
reference=$3
source=$4
cd /work/operating-system
case "$defconfig" in
    ova|generic_x86_64|rpi3_64|rpi4_64|rpi5_64) ;;
    *) echo "Unsupported board" >&2; exit 2 ;;
esac
board=${defconfig//_/-}

case "$mode" in
    supervisor) unset HAOS_APPLIANCE_IMAGE ;;
    standalone)
        if ! sh material-appliance/validate-image.sh "$reference" --build; then
            echo "A fully qualified version-tagged or SHA-256-pinned application image is required." >&2
            exit 2
        fi
        export HAOS_APPLIANCE_IMAGE="$reference"
        ;;
    *) echo "Unsupported appliance mode" >&2; exit 2 ;;
esac

# Both the work volume and the host output directory are unique to this run.
[[ ! -e output ]]
make "$defconfig"

shopt -s nullglob
images=(output/images/haos_"${board}"-*)
(( ${#images[@]} )) || { echo "No images built for $board." >&2; exit 5; }
if [[ "$mode" == supervisor ]]; then
    cp -- "${images[@]}" /out/
    exit
fi

# Only carry flashable media across. The native RAUC bundle still targets the
# upstream compatibility ID and must not be distributed as a standalone update.
outputs=()
for image in "${images[@]}"; do
    case "$image" in
        *.img|*.img.xz|*.img.zip|*.ova|*.vdi|*.vdi.zip|*.vmdk|*.vmdk.zip|*.vhdx|*.vhdx.zip|*.qcow2|*.qcow2.zip)
            [[ -s "$image" ]]
            name=${image##*/}
            name=haos-standalone_${name#haos_}
            cp -- "$image" "/out/$name"
            outputs+=("$name")
            ;;
    esac
done
(( ${#outputs[@]} )) || { echo "No flashable standalone image built for $board." >&2; exit 5; }
cd /out
printf 'source=%s\nboard=%s\nmode=%s\nimage=%s\n' "$source" "$board" "$mode" "$reference" > build-info.txt
sha256sum -- "${outputs[@]}" > SHA256SUMS
