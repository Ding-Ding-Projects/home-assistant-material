#!/usr/bin/env bash
# Host side of the committed-source OS build for Linux and WSL.
set -euo pipefail

fail() { echo "$*" >&2; exit 5; }
phase() { printf '\n[%s/4] %s\n' "$1" "$2"; }

board=$1
mode=$2
case "$board" in
    ova|generic-x86-64|rpi3-64|rpi4-64|rpi5-64) ;;
    *) fail "Unsupported board." ;;
esac
defconfig=${board//-/_}
source=$(git rev-parse --verify 'HEAD^{commit}')
[[ "$source" =~ ^[0-9a-f]{40}$ ]] || fail "A committed source checkout is required."
reference=-
case "$mode" in
    supervisor) ;;
    standalone)
        reference=${HAOS_APPLIANCE_IMAGE:-}
        if ! git show "$source:operating-system/material-appliance/validate-image.sh" |
            sh -s -- "$reference" --build; then
            echo "Set HAOS_APPLIANCE_IMAGE to a fully qualified version-tagged or SHA-256-pinned image." >&2
            exit 2
        fi
        ;;
    *) fail "Unsupported appliance mode." ;;
esac

hash_file() {
    local result
    if command -v sha256sum >/dev/null 2>&1; then
        result=$(sha256sum < "$1") || return
    else
        result=$(shasum -a 256 < "$1") || return
    fi
    printf '%s\n' "${result%% *}"
}

result_root="$(pwd -P)/dist/os/$mode"
cache="$(pwd -P)/.cache/haos"
mkdir -p -- "$result_root" "$cache"
stage=$(mktemp -d "$result_root/.build-$board-${source:0:12}.XXXXXXXX")
inputs=$(mktemp -d "$result_root/.inputs.XXXXXXXX")
cleanup_inputs() {
    local result=$?
    rm -f -- "$inputs/source.tar" "$inputs/builder.tar" "$inputs/builder.id"
    rmdir -- "$inputs"
    if (( result != 0 )); then
        if [[ -n "${destination:-}" && -d "$destination" && ! -d "$stage" ]]; then
            printf 'The verified per-run result remains in %s\n' "$destination" >&2
        elif [[ -d "$stage" && ! -L "$stage" ]]; then
            printf 'Unpublished output remains in %s\n' "$stage" >&2
        fi
    fi
}
trap cleanup_inputs EXIT

git archive --format=tar --output="$inputs/source.tar" "$source" operating-system build/os-in-container.sh
git archive --format=tar --output="$inputs/builder.tar" "$source:operating-system" Dockerfile scripts/entry.sh
archive_hash=$(hash_file "$inputs/source.tar")
[[ "$archive_hash" =~ ^[0-9a-f]{64}$ ]] || fail "Missing or invalid source archive checksum."

phase 2 "Building the operating system build container from $source"
docker build --iidfile "$inputs/builder.id" - < "$inputs/builder.tar"
builder=$(cat "$inputs/builder.id")
[[ "$builder" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "Missing or invalid build container ID."

# The upstream build shell requires nonzero user and group IDs. Replace
# zero IDs from WSL while retaining each nonzero host ID.
builder_uid=$(id -u)
builder_gid=$(id -g)
if [[ "$builder_uid" == 0 ]]; then
    builder_uid=1000
fi
if [[ "$builder_gid" == 0 ]]; then
    builder_gid=1000
fi
chmod a+r "$inputs/source.tar"
phase 3 "Building the $board image in $mode mode (builder uid:gid $builder_uid:$builder_gid)"
docker run --rm --privileged -e BUILDER_UID="$builder_uid" -e BUILDER_GID="$builder_gid" \
    --tmpfs "/build:rw,noexec,nosuid,nodev,mode=0700,size=16m,uid=$builder_uid,gid=$builder_gid" \
    -v "$inputs/source.tar:/source.tar:ro" -v /work -v "$cache:/cache" -v "$stage:/out" \
    "$builder" bash -c '
        set -euo pipefail
        printf "%s  /source.tar\n" "$1" | sha256sum --check --status
        sudo chown "$(id -u):$(id -g)" /work /out
        tar -xf /source.tar -C /work
        exec bash /work/build/os-in-container.sh "$2" "$3" "$4" "$5"
    ' build-os "$archive_hash" "$defconfig" "$mode" "$reference" "$source"

phase 4 "Verifying and publishing local output"
[[ -d "$stage" && ! -L "$stage" ]] || fail "Invalid output staging directory."
shopt -s nullglob dotglob
files=("$stage"/*)
for item in "${files[@]}"; do
    [[ -f "$item" && ! -L "$item" && -s "$item" ]] || fail "Non-regular or empty output: ${item##*/}"
done

if [[ "$mode" == standalone ]]; then
    sums="$stage/SHA256SUMS"
    receipt="$stage/build-info.txt"
    [[ -f "$sums" && -f "$receipt" ]] || fail "Missing standalone checksums or build identity."
    (( $(wc -c < "$sums") <= 16384 && $(wc -c < "$receipt") <= 1024 )) ||
        fail "Oversized standalone build receipts."
    cmp -s "$receipt" <(printf 'source=%s\nboard=%s\nmode=standalone\nimage=%s\n' "$source" "$board" "$reference") ||
        fail "The standalone build identity does not match the request."

    checksum_line="^([0-9a-f]{64})  (haos-standalone_${board}-[A-Za-z0-9][A-Za-z0-9._-]*\.(img(\.(xz|zip))?|ova|(vdi|vmdk|vhdx|qcow2)(\.zip)?))$"
    seen=$'\n'
    count=0
    while IFS= read -r line || [[ -n "$line" ]]; do
        [[ "$line" =~ $checksum_line ]] || fail "Invalid board image name or checksum line."
        hash=${BASH_REMATCH[1]}
        name=${BASH_REMATCH[2]}
        [[ "$seen" != *$'\n'"$name"$'\n'* && -f "$stage/$name" ]] ||
            fail "Duplicate checksum entry or missing output: $name"
        [[ "$(hash_file "$stage/$name")" == "$hash" ]] || fail "Checksum mismatch: $name"
        seen+="$name"$'\n'
        (( count += 1 ))
    done < "$sums"
    (( count > 0 && ${#files[@]} == count + 2 )) || fail "Missing or unexpected standalone outputs."
else
    (( ${#files[@]} > 0 )) || fail "Missing Supervisor images."
    names=()
    hashes=()
    supervisor_name="^haos_${board}-[A-Za-z0-9][A-Za-z0-9._-]*$"
    for item in "${files[@]}"; do
        name=${item##*/}
        [[ "$name" =~ $supervisor_name ]] || fail "Unexpected Supervisor output: $name"
        hash=$(hash_file "$item")
        names+=("$name")
        hashes+=("$hash")
        printf '%s  %s\n' "$hash" "$name"
    done > "$stage/SHA256SUMS"
    printf 'source=%s\nboard=%s\nmode=supervisor\n' "$source" "$board" > "$stage/build-info.txt"
fi

destination="$result_root/${stage##*/.build-}"
[[ ! -e "$destination" && ! -L "$destination" ]] || fail "The selected result directory already exists."
mv -- "$stage" "$destination"
printf 'Output: %s\n' "$destination"
cat "$destination/SHA256SUMS"
[[ "$mode" == supervisor ]] || exit 0

# Preserve the traditional path without linking the per-run originals to later
# edits. Stage independent copies on the destination filesystem, then install
# each by creating a new directory entry without overwriting anything.
publish_supervisor() (
    local os="$(pwd -P)/operating-system" directory
    for directory in "$os" "$os/output" "$os/output/images"; do
        if [[ ! -e "$directory" && ! -L "$directory" ]]; then
            mkdir -- "$directory" || [[ -d "$directory" && ! -L "$directory" ]]
        fi
        [[ -d "$directory" && ! -L "$directory" ]] || fail "Unsafe Supervisor output directory: $directory"
    done
    cd -P -- "$os/output/images"
    [[ "$PWD" == "$os/output/images" ]] || fail "Supervisor output path resolves through a link."

    local i name hash
    for i in "${!names[@]}"; do
        name=${names[i]}
        hash=${hashes[i]}
        if [[ -e "$name" || -L "$name" ]]; then
            [[ -f "$name" && ! -L "$name" && "$(hash_file "$name")" == "$hash" ]] ||
                fail "Existing Supervisor output differs or is unsafe: $PWD/$name"
        fi
    done

    copies=$(mktemp -d .publish.XXXXXXXX)
    trap 'for copy_name in "${names[@]}"; do rm -f -- "$copies/$copy_name"; done; rmdir -- "$copies"' EXIT
    for i in "${!names[@]}"; do
        name=${names[i]}
        hash=${hashes[i]}
        if [[ ! -e "$name" && ! -L "$name" ]]; then
            cp -- "$destination/$name" "$copies/$name"
            [[ "$(hash_file "$copies/$name")" == "$hash" ]] || fail "Copied Supervisor checksum mismatch: $name"
            if ! ln -- "$copies/$name" .; then
                [[ -f "$name" && ! -L "$name" && "$(hash_file "$name")" == "$hash" ]] ||
                    fail "Could not publish Supervisor output without overwriting $PWD/$name."
            fi
        fi
        [[ -f "$name" && ! -L "$name" && "$(hash_file "$name")" == "$hash" ]] ||
            fail "Supervisor output changed or is unsafe: $PWD/$name"
    done
    printf 'Supervisor compatibility output: %s\n' "$PWD"
)
# Keep error-on-first-failure active inside the publication subshell. The outer
# EXIT path can identify the retained result if compatibility publication fails.
publish_supervisor
