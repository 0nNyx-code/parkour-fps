#!/usr/bin/env bash
# Build PARKOUR//ZERO v3 for the browser (WebGL2 / GLES3) using Emscripten + raylib static lib
set -u
# Emscripten: local SDK, CI image, or system package
for e in /opt/data/tc/emsdk/emsdk_env.sh /usr/share/emscripten/emsdk_env.sh "${EMSDK:-/nonexistent}/emsdk_env.sh"; do
  [ -f "$e" ] && source "$e" >/dev/null 2>&1 && break
done
command -v em++ >/dev/null 2>&1 || { echo "em++ not found — install Emscripten"; exit 1; }
V3="$(cd "$(dirname "$0")/.." && pwd)"
RAY="${RAYLIB_SRC:-/workspace/vendor/raylib}/src"
LIB="${RAYLIB_LIB:-/workspace/vendor/libraylib_web.a}"
OUT="${1:-$V3/web}"
MODE="${2:-game}"
cd "$V3"
python3 tools/embed_shaders.py || exit 1
SRC="src/gfx.cpp src/world.cpp src/render.cpp"
if [ "$MODE" = "test" ]; then SRC="$SRC src/test_main.cpp"; else
  SRC="$SRC src/levels.cpp src/player.cpp src/fx.cpp src/audio.cpp src/ui.cpp src/main.cpp"
fi
mkdir -p "$OUT"
em++ -O2 -std=c++20 -DGRAPHICS_API_OPENGL_ES3 -DPLATFORM_WEB \
  -I"$RAY" -I"$RAY/external" -Isrc \
  $SRC "$LIB" -o "$OUT/index.html" \
  --shell-file web/shell.html \
  --preload-file assets@assets \
  -sUSE_GLFW=3 -sASYNCIFY -sFORCE_FILESYSTEM=1 \
  -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 \
  -sTOTAL_MEMORY=134217728 -sALLOW_MEMORY_GROWTH=1 \
  -sEXPORTED_RUNTIME_METHODS=ccall,setCanvasSize -sMINIFY_HTML=0 \
  -Wno-deprecated-declarations 2>&1 | tail -20
RC=${PIPESTATUS[0]}
if [ "$RC" = "0" ]; then
  for f in manifest.webmanifest sw.js icon-192.png icon-512.png robots.txt; do [ -f "web/$f" ] && cp -f "web/$f" "$OUT/$f"; done
fi
echo "web build rc=$RC -> $OUT"
exit $RC
