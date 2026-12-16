#!/bin/sh
# Builds Freedoom's engine, hooks/games/doom/engine.wasm, from vendor/doomgeneric
# (GPL-2.0) and vendor/miniz (MIT), as a WebAssembly reactor: no `main`, its
# exports called by hooks/games/doom/engine.ts.
#
# Needs zig (brew install zig), which compiles C to wasm32-wasi with its libc.
# Run from anywhere: sh tools/doom/build.sh

set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
src="$root/vendor/doomgeneric"
out="$root/hooks/games/doom/engine.wasm"

files=""
for file in "$src"/*.c; do
  files="$files $file"
done

# shellcheck disable=SC2086
zig cc -target wasm32-wasi -mexec-model=reactor -O2 \
  -DDOOMGENERIC_RESX=320 -DDOOMGENERIC_RESY=200 -DNORMALUNIX -D_DEFAULT_SOURCE \
  -DMINIZ_NO_STDIO -DMINIZ_NO_ARCHIVE_APIS -DMINIZ_NO_TIME -DMINIZ_NO_ZLIB_COMPATIBLE_NAMES \
  -D_WASI_EMULATED_SIGNAL -lwasi-emulated-signal \
  -Wno-everything \
  -Wl,--gc-sections -Wl,--strip-all -Wl,--max-memory=268435456 \
  -o "$out" $files "$root/vendor/miniz/miniz.c"

# Data, not a program.
chmod 644 "$out"

ls -l "$out"
