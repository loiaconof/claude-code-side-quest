# Freedoom in Side Quest: credits and licenses

Freedoom is Side Quest's third game: the Doom engine, built as WebAssembly, playing Freedoom's free levels in the terminal. Nothing in it is id Software's game data. "Doom" is a trademark of id Software; Side Quest is not affiliated with it, and calls the game Freedoom.

## The engine: `engine.wasm`

- **Doom**, © 1993-1996 id Software, Inc. Its source code was released under the GNU General Public License.
- **Chocolate Doom**, © 2005-2014 Simon Howard and contributors, GNU GPL version 2 or later.
- **doomgeneric**, by ozkl and contributors, GNU GPL version 2: Chocolate Doom made to run anywhere. <https://github.com/ozkl/doomgeneric>
- **miniz** 3.1.2, © 2013-2014 RAD Game Tools and Valve Software, © 2010-2014 Rich Geldreich and Tenacious Software LLC, MIT license: its `tinfl` inflates the IWAD. <https://github.com/richgel999/miniz>

The source code of `engine.wasm` is in this repository: `vendor/doomgeneric/` and `vendor/miniz/`, with their licenses, and the changes Side Quest made to them, each marked `Side Quest` and dated in the file it changes (`vendor/README.md` lists them). `tools/doom/build.sh` builds it.

## The game data: `freedoom1.wad.z`

- **Freedoom: Phase 1** 0.13.0, © 2001-2024 Contributors to the Freedoom project, under the license in [FREEDOOM-COPYING.txt](FREEDOOM-COPYING.txt). <https://freedoom.github.io>

`freedoom1.wad.z` is `freedoom1.wad` from the Freedoom 0.13.0 release with its sounds and music taken out, compressed with zlib. `tools/doom/wad.py` makes it from the release, after checking the release's SHA-256.

## Side Quest

Side Quest itself, the code around the engine, is under the GNU GPL version 2 or later, as the engine it ships: see the [LICENSE](../../../LICENSE) at the repository's root.
