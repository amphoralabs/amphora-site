#!/usr/bin/env bash
# Render a 1200x630 share image from social/card.html with headless Chrome.
# Usage (from the repo root): social/render.sh <out.png> [title] [kicker]
# Example: social/render.sh blog/2026-12-22-config-json-runs-code/card.png "When config.json runs code" "Blog"
set -euo pipefail
out=$1
title=${2:-}
kicker=${3:-}
chrome=$(command -v google-chrome || command -v chromium || command -v chromium-browser)
port=8766
python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
server=$!
trap 'kill "$server"' EXIT
sleep 1
query=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.urlencode({k: v for k, v in (("title", sys.argv[1]), ("kicker", sys.argv[2])) if v}))' "$title" "$kicker")
"$chrome" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 \
  --virtual-time-budget=2000 --screenshot="$out" "http://127.0.0.1:$port/social/card.html?$query" 2>/dev/null
echo "wrote $out"
