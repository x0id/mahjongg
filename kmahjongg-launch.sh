#!/bin/bash
# Starts Docker Desktop + XQuartz if needed, then runs KMahjongg in a container.
# Absolute paths throughout: apps launched from Finder get a minimal PATH.

IMAGE=dk/kmahjongg
DOCKER=/usr/local/bin/docker
XHOST=/opt/X11/bin/xhost
DATA="$HOME/Library/Application Support/KMahjongg-Docker"
LOG="$HOME/Library/Logs/kmahjongg-docker.log"

exec >>"$LOG" 2>&1
echo "=== $(date)"

fail() {
  /usr/bin/osascript -e "display alert \"KMahjongg\" message \"$1\" as critical" >/dev/null
  exit 1
}

# Already running? Just bring XQuartz forward.
if "$DOCKER" ps -q --filter name=^kmahjongg$ 2>/dev/null | grep -q .; then
  /usr/bin/open -a XQuartz
  exit 0
fi

# Docker Desktop
if ! "$DOCKER" info >/dev/null 2>&1; then
  /usr/bin/open -g -a Docker
  for _ in $(seq 1 60); do "$DOCKER" info >/dev/null 2>&1 && break; sleep 2; done
  "$DOCKER" info >/dev/null 2>&1 || fail "Docker Desktop did not start."
fi

# XQuartz (must have 'Allow connections from network clients' enabled)
/usr/bin/open -g -a XQuartz
for _ in $(seq 1 30); do DISPLAY=:0 "$XHOST" >/dev/null 2>&1 && break; sleep 1; done
DISPLAY=:0 "$XHOST" + 127.0.0.1 >/dev/null 2>&1 || fail "Could not reach XQuartz on display :0."

mkdir -p "$DATA/config" "$DATA/local-share" "$DATA/local-state"

"$DOCKER" run --rm --name kmahjongg \
  -e DISPLAY=host.docker.internal:0 \
  -v "$DATA/config:/home/gamer/.config" \
  -v "$DATA/local-share:/home/gamer/.local/share" \
  -v "$DATA/local-state:/home/gamer/.local/state" \
  "$IMAGE" || fail "Container exited with an error. See $LOG"
