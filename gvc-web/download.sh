#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="https://w8.snokido.com/games/unity-webgl/gta-vice-city"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
REF="https://www.snokido.com/"

mkdir -p "$DIR/assets/js" "$DIR/assets/fonts" "$DIR/assets/menu" "$DIR/assets/modules" "$DIR/vcsky"

fetch_file() {
  local rel="$1"
  local url="$2"
  local dest="$DIR/$rel"
  echo "Downloading $rel..."
  curl -fL --retry 3 --max-time 180 -A "$UA" -e "$REF" -o "$dest" "$url"
}

fetch_file "index.html" "$BASE/index.html"
if grep -q "Play on Snokido" "$DIR/index.html"; then
  echo "ERROR: Downloaded index.html is Snokido blocker page!" >&2
  exit 1
fi

fetch_file "favicon.ico" "$BASE/favicon.ico"

# Core UI / menu assets
fetch_file "assets/app-r2.js" "$BASE/assets/app-r2.js?v=vice-menu4"
fetch_file "assets/app-r2.css" "$BASE/assets/app-r2.css"
fetch_file "assets/fonts/zalando-sans-expanded-r2.css" "$BASE/assets/fonts/zalando-sans-expanded-r2.css"
while IFS= read -r font_file; do
  [ -n "$font_file" ] && fetch_file "assets/fonts/$font_file" "$BASE/assets/fonts/$font_file"
done < <(grep -oE 'url\([^)]+\.woff2\)' "$DIR/assets/fonts/zalando-sans-expanded-r2.css" | sed -E 's/^url\((.*)\)$/\1/' | sort -u)
fetch_file "assets/theme.css" "$BASE/assets/theme.css"
fetch_file "assets/vice-city-menu.css" "$BASE/assets/vice-city-menu.css?v=5"
fetch_file "assets/menu/tommy.webp" "$BASE/assets/menu/tommy.webp"
fetch_file "assets/menu/vice-city-logo.png" "$BASE/assets/menu/vice-city-logo.png"

# Runtime JS wrappers
fetch_file "assets/js/GamepadEmulator.js" "$BASE/assets/js/GamepadEmulator.js"
fetch_file "assets/js/idbfs.js" "$BASE/assets/js/idbfs.js"
fetch_file "assets/js/game.js" "$BASE/assets/js/game.js"
fetch_file "assets/js/index.js" "$BASE/assets/js/index.js?v=1.0.6"

# Emscripten engine modules (loaded dynamically by assets/js/index.js)
MODULES=(
  runtime.js
  packages.js
  loader.js
  fs.js
  audio.js
  graphics.js
  events.js
  fetch.js
  asm_consts.js
  main.js
)
for mod in "${MODULES[@]}"; do
  fetch_file "assets/modules/$mod" "$BASE/assets/modules/$mod?v=1.0.6" &
done
wait

# WASM binary (~7.3 MB)
fetch_file "vcsky/vc-sky-en-v6.wasm" "$BASE/vcsky/vc-sky-en-v6.wasm"

# Data chunks (~129.1 MB total across 7 chunks, each <= 20 MiB for Cloudflare Pages)
for i in 00 01 02 03 04 05 06; do
  fetch_file "vcsky/vc-sky-en-v6.data.$i" "$BASE/vcsky/vc-sky-en-v6.data.$i" &
done
wait

DATA_BYTES=$(wc -c < "$DIR"/vcsky/vc-sky-en-v6.data.00)
TOTAL_DATA=$(cat "$DIR"/vcsky/vc-sky-en-v6.data.0* | wc -c | tr -d ' ')
echo "Verified vc-sky data total bytes: $TOTAL_DATA (expected 135355111)"
if [ "$TOTAL_DATA" != "135355111" ]; then
  echo "ERROR: Data chunk size mismatch!" >&2
  exit 1
fi

echo "Done! All GTA Vice City files ready in: $DIR"
ls -lh "$DIR/vcsky"
