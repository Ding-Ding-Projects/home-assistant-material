#!/usr/bin/env bash
# Build from the pinned archive unpacked into the isolated Linux work volume.
set -euo pipefail

defconfig=$1
mode=$2
reference=$3
source=$4
# The pinned source lives in /work, but the native signing hooks still use the
# image's internal /build directory for the per-run development certificate.
sudo chown -- "$(id -u):$(id -g)" /build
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
# Keep raw build diagnostics inside the disposable work volume. Emit a bounded
# summary without echoing arbitrary compiler, configuration, or command text.
diagnostics=$(mktemp /work/build-stderr.XXXXXXXX)
build_status=0
make "$defconfig" 2>"$diagnostics" || build_status=$?
if (( build_status != 0 )); then
    python3 - "$diagnostics" "$build_status" <<'PY' >&2 || true
import re
import sys

path, status = sys.argv[1:]
stamp = re.compile(
    r"\*\*\* \[[^\]\r\n]*?/output/build/([a-zA-Z0-9_.+-]{1,120})/"
    r"(\.stamp_[a-z_]{1,40})\] Error [0-9]+"
)
categories = {
    "root-execution check": "should not run configure as root",
    "filesystem permission": "permission denied",
    "tool or file missing": "no such file or directory",
    "storage exhausted": "no space left on device",
    "compiler or linker unavailable": "c compiler cannot create executables",
    "download or network timeout": "connection timed out",
    "tool process killed": "killed signal",
    "configure failure": "configure: error:",
}
package_step = None
found = set()
with open(path, encoding="utf-8", errors="replace") as log:
    for line in log:
        match = stamp.search(line)
        if match and package_step is None:
            package_step = match.groups()
        text = line.lower()
        for label, marker in categories.items():
            if marker in text:
                found.add(label)

print(f"Buildroot exited {status}.")
if package_step:
    print(f"Failed package: {package_step[0]} ({package_step[1]}).")
else:
    print("No failed package stamp was captured.")
for label in categories:
    if label in found:
        print(f"Diagnostic category: {label}.")
PY
    exit "$build_status"
fi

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
