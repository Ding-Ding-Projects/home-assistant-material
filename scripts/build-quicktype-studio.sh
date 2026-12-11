#!/usr/bin/env bash
# Builds quicktype Studio's web edition at a pinned commit and copies it to OUT.
# The Deploy Assistant (Types and JSON tab) and the project site both embed it.
#   scripts/build-quicktype-studio.sh deploy-assistant/src/renderer/quicktype
#   scripts/build-quicktype-studio.sh docs/site/quicktype
# QUICKTYPE_SRC may point at an existing checkout of that commit to skip the clone.
set -euo pipefail

REPO="${QUICKTYPE_REPO:-https://github.com/Ding-Ding-Projects/quicktype.git}"
COMMIT="7c9fb264047670ad74806dc897b3fe993c25b742"
OUT="${1:?usage: build-quicktype-studio.sh OUT_DIR}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [ -n "${QUICKTYPE_SRC:-}" ]; then
  src="$QUICKTYPE_SRC"
else
  src="$work/quicktype"
  git init -q "$src"
  git -C "$src" remote add origin "$REPO"
  git -C "$src" fetch -q --depth 1 origin "$COMMIT"
  git -C "$src" checkout -q FETCH_HEAD
fi

have="$(git -C "$src" rev-parse HEAD)"
if [ "$have" != "$COMMIT" ]; then
  echo "quicktype checkout is at $have, expected $COMMIT" >&2
  exit 1
fi

( cd "$src" && npm ci --ignore-scripts --no-audit --no-fund && npm run build --workspaces --if-present )
( cd "$src/studio" && npm ci --ignore-scripts --no-audit --no-fund && npm run build:web )

test -f "$src/studio/dist/web/index.html" || { echo "Studio's web build has no index.html" >&2; exit 1; }
find "$OUT" -mindepth 1 -delete
cp -R "$src/studio/dist/web/." "$OUT/"
printf '%s\n' "$COMMIT" > "$OUT/QUICKTYPE_COMMIT"
echo "quicktype Studio ($COMMIT) copied to $OUT"
