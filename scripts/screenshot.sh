#!/usr/bin/env bash
# QA helper: full-page screenshots of the built site with headless Chrome.
# Usage: scripts/screenshot.sh <url> <out.png> [width] [height]
set -euo pipefail
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
URL="$1"; OUT="$2"; W="${3:-1440}"; H="${4:-4000}"
PROFILE="$(mktemp -d)"
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run --user-data-dir="$PROFILE" \
  --window-size="$W,$H" --virtual-time-budget=4000 --screenshot="$OUT" "$URL" >/dev/null 2>&1
rm -rf "$PROFILE"
echo "$OUT"
