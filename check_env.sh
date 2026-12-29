#!/usr/bin/env bash
# Checks what real-roads-game needs, and says how to fix what is missing.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
missing=0
ok() { echo "  ok    $1"; }
bad() { echo "  MISSING  $1"; echo "           $2"; missing=1; }
note() { echo "  note  $1"; }

if command -v node >/dev/null && node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)'; then
  ok "Node $(node -v)"
else
  bad "Node 22 or newer" "Install it from https://nodejs.org or with your version manager."
fi
[ -f dist/player.js ] && [ -f dist/fonts.css ] && ok "built player in dist/" || bad "dist/" "Run: npm install && npm run build"

echo "Only for changing the game, the browser check and the film:"
if [ -d node_modules/three ] && [ -d node_modules/playwright-core ] && [ -d node_modules/esbuild ]; then ok "node packages"; else note "Node packages are not installed. Run: npm install"; fi
if command -v google-chrome >/dev/null || [ -n "$REAL_ROADS_CHROME" ]; then ok "Chrome"; else note "Google Chrome not found. Install it, or set REAL_ROADS_CHROME=/path/to/chromium."; fi
command -v "${FF:-ffmpeg}" >/dev/null && ok "ffmpeg" || note "ffmpeg not found. Only needed to film; set FF=/path/to/ffmpeg."
exit $missing
