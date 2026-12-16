# Vendored code

C sources other projects wrote, built into Freedoom's engine, `hooks/games/doom/engine.wasm`, by `tools/doom/build.sh`. Each folder keeps its project's license. The credits for the game are in `hooks/games/doom/CREDITS.md`.

## doomgeneric

From <https://github.com/ozkl/doomgeneric>, commit `e257a09527062bfb986b6e5e0780839b6cbd5b71`: the `.c` files the upstream Makefile builds (`SRC_DOOM`), but for `doomgeneric_xlib.c` and `w_file_stdc.c`, and every `.h` file. GNU GPL version 2 (`doomgeneric/LICENSE`); most files say "version 2, or (at your option) any later version".

Side Quest added three files:

- `doomgeneric_sidequest.c`: the platform for Side Quest. It waits on no loop: the mod's clock calls its exports, which run the engine one tick at a time, take keys and read the frame.
- `w_file_mem.c` and `w_file_mem.h`: the IWAD read from memory, in place of `w_file_stdc.c`, which read it from a disk.

and changed six, each change marked in the file with `Side Quest` and its date:

| File | Change |
| --- | --- |
| `d_main.c` | `G_CheckDemoStatus` is called at exit through a wrapper, not a cast: WebAssembly refuses a call through a pointer of another type. |
| `m_menu.c` | Save Game says the game cannot be saved: failing to write a file would end it. |
| `m_misc.c` | `M_FileExists` finds the IWAD held in memory. |
| `s_sound.c` | `S_ChangeMusic` does nothing when built without sound: the IWAD has no music lumps. |
| `i_system.c` | No zenity error box under WebAssembly, which has no shell; `I_Quit` ends the engine. |
| `i_video.c` | The frame is left in its palette for the mod to color (`SQ_Palette`), not converted to 32 bits. |

## miniz

miniz 3.1.2, from <https://github.com/richgel999/miniz>: `miniz.c` and `miniz.h`, the single-file release, unchanged. MIT license (`miniz/LICENSE`). Only its `tinfl` inflate is used.
