#!/usr/bin/env bash
# Checks hosting/setup.sh in a scratch folder: never the repository's own .env.
#   bash hosting/tests/test-setup.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp "$here/../setup.sh" "$here/drive_tui.py" "$work/"
cd "$work"
failures=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; failures=$((failures + 1)); fi; }

printf 'MY_OTHER=keep me\n' > .env
HA_MATERIAL_MODE=plain HA_MATERIAL_PORT=9000 TZ=Europe/London HA_MATERIAL_TAG=2026.12.2 HA_MATERIAL_TUNNEL_TOKEN=s3cret \
  bash -c '. ./setup.sh; host_setup --yes' > out1.txt 2>&1
check "--yes writes every value" 'grep -qx HA_MATERIAL_PORT=9000 .env && grep -qx TZ=Europe/London .env && grep -qx HA_MATERIAL_TAG=2026.12.2 .env'
check "--yes keeps other lines of .env" 'grep -qx "MY_OTHER=keep me" .env'
check ".env is readable by its owner only" '[ "$(stat -c %a .env 2>/dev/null || stat -f %Lp .env)" = 600 ]'
check "the tunnel token is never printed" '! grep -q s3cret out1.txt'

rm -f .env
HA_MATERIAL_PORT=99999 bash -c '. ./setup.sh; host_setup --yes' > out2.txt 2>&1; code=$?
check "--yes refuses a bad port and writes nothing" '[ $code = 1 ] && [ ! -f .env ] && grep -q "1 to 65535" out2.txt'

rm -f .env
printf '2\n<\n1\n9124\n\n\n\n1\n' | bash -c '. ./setup.sh; host_setup' > out3.txt 2>&1
check "line by line, with Back, saves the reviewed values" 'grep -qx HA_MATERIAL_MODE=plain .env && grep -qx HA_MATERIAL_PORT=9124 .env'

rm -f .env
printf '1\n9126\n\n\n\n3\n' | bash -c '. ./setup.sh; host_setup' > out4.txt 2>&1; code=$?
check "Cancel on the review writes nothing" '[ $code = 1 ] && [ ! -f .env ]'

printf 'HA_MATERIAL_PORT=9127\nTZ=Asia/Tokyo\n' > .env
printf '\n\n\n\n\n1\n' | bash -c '. ./setup.sh; host_setup' > out5.txt 2>&1
check "a re-run keeps the saved values" 'grep -qx HA_MATERIAL_PORT=9127 .env && grep -qx TZ=Asia/Tokyo .env'

rm -f .env
python3 -I drive_tui.py > out6.txt 2>&1
check "the arrow-key menu with Back saves the reviewed values" 'grep -qx HA_MATERIAL_MODE=plain .env && grep -qx HA_MATERIAL_PORT=9125 .env && grep -q "EXIT 0" out6.txt'

echo "$failures failed"
[ "$failures" = 0 ]
