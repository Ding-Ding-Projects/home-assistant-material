# Interactive setup for host.sh: asks for every value it cannot choose itself,
# chooses the rest (a free port, this computer's time zone), shows a review
# screen and writes .env next to compose.yaml with permissions only you can
# read. Sourced by host.sh; run it with ./host.sh --setup.
#
# With a terminal it is a menu you move with the arrow keys, with Back (Left or
# Esc) on every step. Without one it asks line by line. With --yes it asks
# nothing and takes the values from the environment and the existing .env:
#   HA_MATERIAL_MODE=plain|full  HA_MATERIAL_PORT  TZ  HA_MATERIAL_TAG
#   HA_MATERIAL_TUNNEL_TOKEN (optional; plain mode only)
# A re-run keeps every existing value unless it is changed. Other lines of .env
# are kept as they are. The tunnel token is never printed.

SETUP_ENV_FILE="${SETUP_ENV_FILE:-.env}"
SETUP_KEYS="HA_MATERIAL_MODE HA_MATERIAL_PORT TZ HA_MATERIAL_TAG HA_MATERIAL_TUNNEL_TOKEN"

setup_env_get() {
  [ -f "$SETUP_ENV_FILE" ] || return 0
  sed -n "s/^$1=//p" "$SETUP_ENV_FILE" | tail -n 1
}

setup_port_free() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ! ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$port\$"
  else
    ! (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null
  fi
}

setup_free_port() {
  local port="$1"
  while ! setup_port_free "$port" && [ "$port" -lt 65535 ]; do port=$((port + 1)); done
  printf '%s' "$port"
}

setup_detect_tz() {
  local tz=""
  if [ -n "${TZ:-}" ]; then tz="$TZ"
  elif command -v timedatectl >/dev/null 2>&1; then tz="$(timedatectl show -p Timezone --value 2>/dev/null)"
  fi
  if [ -z "$tz" ] && [ -L /etc/localtime ]; then
    tz="$(readlink /etc/localtime | sed -n 's|.*/zoneinfo/||p')"
  fi
  [ -z "$tz" ] && [ -f /etc/timezone ] && tz="$(head -n 1 /etc/timezone)"
  printf '%s' "${tz:-UTC}"
}

# Each returns an error message on standard output, or nothing when the value is good.
setup_check_port() {
  local value="$1" current="$2"
  [[ "$value" =~ ^[0-9]+$ ]] && [ "$value" -ge 1 ] && [ "$value" -le 65535 ] || { echo "A port is a number from 1 to 65535."; return; }
  # The port this setup already uses may be busy because the instance is running.
  [ "$value" = "$current" ] || setup_port_free "$value" || echo "Port $value is in use on this computer. Choose another."
}
setup_check_tz() {
  [ "$1" = UTC ] && return
  [[ "$1" =~ ^[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2}$ ]] || { echo "Write a time zone like Europe/London or America/Toronto."; return; }
  if [ -d /usr/share/zoneinfo ] && [ ! -f "/usr/share/zoneinfo/$1" ]; then echo "$1 is not a time zone this computer knows."; fi
}
setup_check_tag() {
  [[ "$1" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || echo "An image tag is letters, digits, dots, dashes and underscores."
}

SETUP_UI=0
[ -t 0 ] && [ -t 1 ] && [ "${TERM:-dumb}" != dumb ] && SETUP_UI=1

# setup_menu TITLE DEFAULT-INDEX OPTION... -> SETUP_PICK; returns 1 for Back.
setup_menu() {
  local title="$1" sel="$2"; shift 2
  local options=("$@") count=$# i key rest answer
  if [ "$SETUP_UI" != 1 ]; then
    while true; do
      printf '\n%s\n' "$title"
      for i in "${!options[@]}"; do
        printf '  %d) %s%s\n' $((i + 1)) "${options[$i]}" "$([ "$i" = "$sel" ] && printf ' (default)')"
      done
      printf 'Choose 1 to %d, Enter for the default, b to go back: ' "$count"
      read -r answer || return 2
      [ "$answer" = b ] && return 1
      [ -z "$answer" ] && { SETUP_PICK=$sel; return 0; }
      if [[ "$answer" =~ ^[0-9]+$ ]] && [ "$answer" -ge 1 ] && [ "$answer" -le "$count" ]; then SETUP_PICK=$((answer - 1)); return 0; fi
      echo "  That is not one of the choices."
    done
  fi
  printf '\n\033[1m%s\033[0m\n' "$title"
  while true; do
    for i in "${!options[@]}"; do
      if [ "$i" = "$sel" ]; then printf '\033[K  \033[7m > %s \033[0m\n' "${options[$i]}"
      else printf '\033[K    %s\n' "${options[$i]}"; fi
    done
    printf '\033[K\033[2mUp and Down to move, Enter to choose, Left or Esc to go back\033[0m'
    IFS= read -rsn1 key || return 2
    rest=""
    # An arrow key sends Esc and two more characters; bash 3.2 (macOS) takes whole seconds only.
    [ "$key" = $'\e' ] && IFS= read -rsn2 -t "$([ "${BASH_VERSINFO[0]}" -ge 4 ] && echo 0.05 || echo 1)" rest
    case "$key$rest" in
      $'\e[A') sel=$(( (sel + count - 1) % count )) ;;
      $'\e[B') sel=$(( (sel + 1) % count )) ;;
      $'\e[D'|$'\e') printf '\n'; return 1 ;;
      '') printf '\n'; SETUP_PICK=$sel; return 0 ;;
    esac
    printf '\r\033[%dA' "$count"
  done
}

# setup_ask LABEL DEFAULT CHECK [secret] -> SETUP_VALUE; returns 1 for Back.
setup_ask() {
  local label="$1" default="$2" check="$3" secret="${4:-}" value problem
  while true; do
    if [ -n "$secret" ]; then
      printf '\n%s\n  %s\n  Enter keeps it, - clears it, < goes back: ' "$label" "$([ -n "$default" ] && echo 'It is set.' || echo 'It is not set.')"
      IFS= read -rs value || return 2; printf '\n'
      [ "$value" = "<" ] && return 1
      [ -z "$value" ] && value="$default"
      [ "$value" = "-" ] && value=""
    else
      printf '\n%s\n  [%s] Enter keeps it, < goes back: ' "$label" "$default"
      IFS= read -r value || return 2
      [ "$value" = "<" ] && return 1
      [ -z "$value" ] && value="$default"
    fi
    problem=""
    [ -n "$check" ] && problem="$($check "$value" "$default")"
    if [ -z "$problem" ]; then SETUP_VALUE="$value"; return 0; fi
    printf '  %s\n' "$problem"
  done
}

setup_write() {
  local tmp key value
  tmp="$(mktemp "${SETUP_ENV_FILE}.XXXXXX")" || return 1
  chmod 600 "$tmp"
  if [ -f "$SETUP_ENV_FILE" ]; then
    grep -Ev "^($(echo "$SETUP_KEYS" | tr ' ' '|'))=" "$SETUP_ENV_FILE" > "$tmp" || true
  else
    printf '# Written by ./host.sh --setup. Run it again to change a value.\n' > "$tmp"
  fi
  for key in $SETUP_KEYS; do
    value="${!key-}"
    [ -n "$value" ] && printf '%s=%s\n' "$key" "$value" >> "$tmp"
  done
  mv -f "$tmp" "$SETUP_ENV_FILE"
  chmod 600 "$SETUP_ENV_FILE"
}

# Runs the setup. Sets the values in this shell and writes .env. Returns 1 when cancelled.
host_setup() {
  local assume_yes="${1:-}" step=0 rc
  HA_MATERIAL_MODE="${HA_MATERIAL_MODE:-$(setup_env_get HA_MATERIAL_MODE)}"; HA_MATERIAL_MODE="${HA_MATERIAL_MODE:-plain}"
  local saved_port; saved_port="$(setup_env_get HA_MATERIAL_PORT)"
  HA_MATERIAL_PORT="${HA_MATERIAL_PORT:-$saved_port}"
  [ -z "$HA_MATERIAL_PORT" ] && HA_MATERIAL_PORT="$(setup_free_port 8123)"
  # TZ is usually set in every shell, so the saved one comes first.
  local saved_tz; saved_tz="$(setup_env_get TZ)"
  TZ="${saved_tz:-$(setup_detect_tz)}"
  HA_MATERIAL_TAG="${HA_MATERIAL_TAG:-$(setup_env_get HA_MATERIAL_TAG)}"; HA_MATERIAL_TAG="${HA_MATERIAL_TAG:-latest}"
  HA_MATERIAL_TUNNEL_TOKEN="${HA_MATERIAL_TUNNEL_TOKEN-$(setup_env_get HA_MATERIAL_TUNNEL_TOKEN)}"

  if [ "$assume_yes" = --yes ]; then
    local problem
    for problem in "$(setup_check_port "$HA_MATERIAL_PORT" "$saved_port")" "$(setup_check_tz "$TZ")" "$(setup_check_tag "$HA_MATERIAL_TAG")"; do
      [ -n "$problem" ] && { printf 'Setup stopped: %s\n' "$problem" >&2; return 1; }
    done
    [ "$HA_MATERIAL_MODE" = plain ] || [ "$HA_MATERIAL_MODE" = full ] || { echo "Setup stopped: HA_MATERIAL_MODE is plain or full." >&2; return 1; }
    [ "$HA_MATERIAL_MODE" = full ] && HA_MATERIAL_TUNNEL_TOKEN=""
    setup_write && echo "Saved $SETUP_ENV_FILE."
    return
  fi

  echo "Setting up Home Assistant Material. Nothing is written until you confirm on the last step."
  while true; do
    case "$step" in
      0) setup_menu "Hosting mode" "$([ "$HA_MATERIAL_MODE" = full ] && echo 1 || echo 0)" \
           "Plain: one container, uses this computer's Docker" \
           "Full: its own Docker engine inside, for apps, the app store and real updates"
         rc=$?; [ $rc = 2 ] && return 1
         if [ $rc = 1 ]; then echo "Setup cancelled. Nothing was written."; return 1; fi
         HA_MATERIAL_MODE=$([ "$SETUP_PICK" = 1 ] && echo full || echo plain); step=1 ;;
      1) setup_ask "Port on this computer (a free one is suggested)" "$HA_MATERIAL_PORT" setup_check_port
         rc=$?; [ $rc = 2 ] && return 1; [ $rc = 1 ] && { step=0; continue; }
         HA_MATERIAL_PORT="$SETUP_VALUE"; step=2 ;;
      2) setup_ask "Time zone (found on this computer)" "$TZ" setup_check_tz
         rc=$?; [ $rc = 2 ] && return 1; [ $rc = 1 ] && { step=1; continue; }
         TZ="$SETUP_VALUE"; step=3 ;;
      3) setup_ask "Image tag (latest follows new releases)" "$HA_MATERIAL_TAG" setup_check_tag
         rc=$?; [ $rc = 2 ] && return 1; [ $rc = 1 ] && { step=2; continue; }
         HA_MATERIAL_TAG="$SETUP_VALUE"; step=4 ;;
      4) if [ "$HA_MATERIAL_MODE" = full ]; then HA_MATERIAL_TUNNEL_TOKEN=""; step=5; continue; fi
         setup_ask "Cloud host tunnel token (optional; it reaches this instance from outside without opening a router port)" "$HA_MATERIAL_TUNNEL_TOKEN" "" secret
         rc=$?; [ $rc = 2 ] && return 1; [ $rc = 1 ] && { step=3; continue; }
         HA_MATERIAL_TUNNEL_TOKEN="$SETUP_VALUE"; step=5 ;;
      5) printf '\nReview\n  Mode:       %s\n  Port:       %s\n  Time zone:  %s\n  Image tag:  %s\n  Cloud host: %s\n  Written to: %s (only you can read it)\n' \
           "$HA_MATERIAL_MODE" "$HA_MATERIAL_PORT" "$TZ" "$HA_MATERIAL_TAG" \
           "$([ -n "$HA_MATERIAL_TUNNEL_TOKEN" ] && echo 'token set' || echo 'off')" "$(pwd)/$SETUP_ENV_FILE"
         setup_menu "Save these values?" 0 "Save" "Go back and change something" "Cancel without saving"
         rc=$?; [ $rc = 2 ] && return 1
         if [ $rc = 1 ] || [ "$SETUP_PICK" = 1 ]; then step=$([ "$HA_MATERIAL_MODE" = full ] && echo 3 || echo 4); continue; fi
         if [ "$SETUP_PICK" = 2 ]; then echo "Setup cancelled. Nothing was written."; return 1; fi
         setup_write || { echo "Could not write $SETUP_ENV_FILE." >&2; return 1; }
         echo "Saved $SETUP_ENV_FILE."
         return 0 ;;
    esac
  done
}
