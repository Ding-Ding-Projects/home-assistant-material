#!/bin/sh
# Accept a fully qualified OCI image with an explicit tag or SHA-256 digest.
set -eu
[ "$#" -ge 1 ] && [ "${#1}" -le 255 ] || exit 2
case "$#:${2-}" in
    1:) ;;
    2:--build)
        case "$1" in *:[Ll][Aa][Tt][Ee][Ss][Tt]) exit 2 ;; esac
        ;;
    *) exit 2 ;;
esac
case "$1" in
    *[!a-zA-Z0-9._:/@-]*) exit 2 ;;
esac
printf '%s\n' "$1" | LC_ALL=C grep -Eq '^[a-z0-9]+([.-][a-z0-9]+)+(:[0-9]+)?/([a-z0-9]+([._-][a-z0-9]+)*/)*[a-z0-9]+([._-][a-z0-9]+)*(:[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}|@sha256:[0-9a-f]{64})$'
