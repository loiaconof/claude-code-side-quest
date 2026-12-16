#!/bin/sh
# Builds the stand-in for Freedoom's engine that tests/doom.test.tsx compiles
# in place of the real one (tests/fixtures/doom-stand-in.c), and writes it as
# base64 into tests/fixtures/doom-stand-in.ts.
#
# Needs zig (brew install zig). Run from anywhere: sh tools/doom/stand-in.sh

set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
source="$root/tests/fixtures/doom-stand-in.c"
out="$root/tests/fixtures/doom-stand-in.ts"
wasm=$(mktemp)

zig cc -target wasm32-freestanding -nostdlib -Oz \
  -Wl,--no-entry -Wl,--strip-all -Wl,--export-memory \
  -o "$wasm" "$source"

{
  echo '// Written by tools/doom/stand-in.sh from doom-stand-in.c: do not edit by hand.'
  echo
  echo '/** The stand-in engine, as the base64 `wasm.compile` takes. */'
  printf "export const DOOM_STAND_IN = '%s'\n" "$(base64 < "$wasm" | tr -d '\n')"
} > "$out"

rm -f "$wasm"
ls -l "$out"
