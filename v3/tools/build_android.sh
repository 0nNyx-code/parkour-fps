#!/usr/bin/env bash
# PARKOUR//ZERO v3 — Android helper: prepares raylib (headers + static lib) and
# optionally verifies the native link. Pass --gradle to run a full Gradle build
# (needs ANDROID_HOME / ANDROID_SDK_ROOT + JDK 17+).
set -euo pipefail
V3="$(cd "$(dirname "$0")/.." && pwd)"
NDK="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-/opt/data/tc/ndk}}"
API="${PZ_ANDROID_API:-24}"
ARCH="${PZ_ANDROID_ARCH:-arm64}"
RAYLIB_SRC="${RAYLIB_SRC:-/workspace/vendor/raylib}"
RAYLIB_COMMIT="${RAYLIB_COMMIT:-0a77048}"
DEST="$V3/android/native/raylib"
TMPLIB="${RAYLIB_LIB:-/workspace/vendor/libraylib_android_arm64.a}"
DO_GRADLE=0
[ "${1:-}" = "--gradle" ] && DO_GRADLE=1

echo "[android] NDK=$NDK API=$API ARCH=$ARCH"

# 1) raylib static lib
if [ ! -f "$TMPLIB" ] || [ "${PZ_REBUILD_RAYLIB:-0}" = "1" ]; then
  if [ ! -d "$RAYLIB_SRC/src" ]; then
    RAYLIB_SRC="/tmp/raylib-src"
    echo "[android] fetching raylib $RAYLIB_COMMIT"
    rm -rf "$RAYLIB_SRC"
    mkdir -p "$RAYLIB_SRC"
    curl -fsSL "https://github.com/raysan5/raylib/archive/${RAYLIB_COMMIT}.tar.gz" | tar -xz -C "$RAYLIB_SRC" --strip-components=1
  fi
  echo "[android] building raylib static (ES3, $ARCH, API $API)…"
  PATH="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH" make -C "$RAYLIB_SRC/src" -j2 \
    PLATFORM=PLATFORM_ANDROID ANDROID_NDK="$NDK" ANDROID_API_VERSION="$API" ANDROID_ARCH="$ARCH" \
    GRAPHICS=GRAPHICS_API_OPENGL_ES3 RAYLIB_LIBTYPE=STATIC > /tmp/pz_raylib_android.log 2>&1 || { tail -20 /tmp/pz_raylib_android.log; exit 1; }
  mkdir -p "$(dirname "$TMPLIB")"
  cp -f "$RAYLIB_SRC/src/libraylib.a" "$TMPLIB"
fi
mkdir -p "$DEST/include" "$DEST/lib"
cp -f "$RAYLIB_SRC/src/raylib.h" "$RAYLIB_SRC/src/rlgl.h" "$RAYLIB_SRC/src/raymath.h" "$DEST/include/"
cp -f "$TMPLIB" "$DEST/lib/libraylib.a"
echo "[android] raylib ready: $(ls -la "$DEST/lib/libraylib.a" | awk '{print $5}') bytes"

# 2) quick native compile + link check (same flags CMake uses)
if [ "${PZ_SKIP_LINKCHECK:-0}" != "1" ]; then
  CC="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android${API}-clang++"
  echo "[android] compiling libmain.so (link check)…"
  mkdir -p "$V3/build/android"
  "$CC" -O2 -std=c++20 -shared -fPIC -Wl,--wrap=fopen -u ANativeActivity_onCreate \
    -DPLATFORM_ANDROID -DGRAPHICS_API_OPENGL_ES3 -Wno-deprecated-declarations \
    -I"$V3/src" -I"$DEST/include" -I"$DEST/include" \
    "$V3/src/gfx.cpp" "$V3/src/world.cpp" "$V3/src/render.cpp" "$V3/src/levels.cpp" \
    "$V3/src/player.cpp" "$V3/src/fx.cpp" "$V3/src/audio.cpp" "$V3/src/ui.cpp" "$V3/src/main.cpp" \
    "$DEST/lib/libraylib.a" -llog -landroid -lEGL -lGLESv3 -lOpenSLES -lm -ldl \
    -o "$V3/build/android/libmain.so" 2> >(grep -E "error|undefined" >&2 || true)
  echo "[android] libmain.so OK: $(ls -la "$V3/build/android/libmain.so" | awk '{print $5}') bytes ($(file -b "$V3/build/android/libmain.so" | cut -c1-40))"
fi

if [ "$DO_GRADLE" = "1" ]; then
  echo "[android] gradle assembleDebug…"
  export ANDROID_NDK_HOME="${ANDROID_NDK_HOME:-$NDK}"
  cd "$V3/android"
  if command -v gradle >/dev/null 2>&1; then gradle --no-daemon assembleDebug; else ./gradlew --no-daemon assembleDebug; fi
  ls -la "$V3/android/build/outputs/apk/debug/" 2>/dev/null || true
fi
echo "[android] done"
