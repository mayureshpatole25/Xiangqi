#!/bin/sh
# WORK and OUT are relative to this directory unless absolute.
set -eu
cd "$(dirname "$0")"
: "${WORK:=$PWD/dist/work}"
: "${OUT:=$PWD/dist/Xiangqi}"
mkdir -p "$WORK" "$OUT"
case "${1:-all}" in
  assets) exec node assets.mjs "$OUT" ;;
  js) exec node assets.mjs "$OUT" js ;;
  zip) exec python3 package.py "$OUT" ;;
esac
venv="${LEAF_VENV:-$PWD/dist/toolchain}"
site=$(echo "$venv"/lib/python*/site-packages)
zig="${ZIG:-$site/ziglang/zig}"
v=2026-06-04
q="$WORK/quickjs-$v"
if [ ! -f "$q/quickjs.c" ]; then
  curl -fsSL "https://bellard.org/quickjs/quickjs-$v.tar.xz" -o "$WORK/quickjs.tar.xz"
  echo "b376e839b322978313d929fd20663b11ba58b75df5a46c126dd19ea2fa70ad2a  $WORK/quickjs.tar.xz" | shasum -a 256 -c -
  tar -xJf "$WORK/quickjs.tar.xz" -C "$WORK"
fi
compile() {
  if [ "$platform" = mac ]; then
    clang -I"$venv/SDL-release-2.26.5/include" "$@"
  else
    "$zig" cc -target aarch64-linux-gnu.2.31 -I"$venv/usr/include/SDL2" -I"$venv/usr/include/aarch64-linux-gnu" "$@"
  fi
}
objects() {
  for part in quickjs dtoa libregexp libunicode cutils; do
    f="$WORK/qjs-$platform-$part.o"
    if [ ! -f "$f" ] || [ "$q/$part.c" -nt "$f" ]; then
      compile -O2 -g0 -D_GNU_SOURCE "-DCONFIG_VERSION=\"$v\"" -c "$q/$part.c" -o "$f"
    fi
  done
}
build() {
  platform="$1"
  objects
  if [ "$platform" = mac ]; then
    lib="$site/pygame/.dylibs"
    compile -O2 -I"$q" main.c "$WORK"/qjs-mac-*.o "$lib/libSDL2-2.0.0.dylib" -Wl,-rpath,"$lib" -o "$WORK/xiangqi-preview"
  else
    compile -O2 -g0 -s -I"$q" main.c "$WORK"/qjs-arm-*.o "$venv/usr/lib/aarch64-linux-gnu/libSDL2.so" -ldl -lm -lpthread -o "$OUT/xiangqi"
  fi
}
case "${1:-all}" in
  objects) platform=mac; objects; platform=arm; objects ;;
  mac|arm) build "$1" ;;
  all)
    node assets.mjs "$OUT"
    build arm
    cp mux_launch.sh mux_lang.ini "$OUT/"
    cp "$q/LICENSE" "$OUT/QuickJS-LICENSE.txt"
    chmod +x "$OUT/mux_launch.sh" "$OUT/xiangqi"
    ;;
  *) exit 1 ;;
esac
