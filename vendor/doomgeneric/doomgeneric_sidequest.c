// Side Quest, 2026-12-14: doomgeneric's platform for Side Quest, a Claude
// Code mod. The engine is built as a WebAssembly reactor (see
// tools/doom/build.sh) and driven from the mod's hooks module
// (hooks/games/doom/engine.ts), which calls the exports below.
//
// No loop waits here. The mod calls `sq_tick` on its own clock, about 35
// times a second, with the time in milliseconds; the engine reads a clock of
// its own, which that time moves on, and so do its sleeps. A wait inside a
// tick (the engine waiting for its next tic) costs no real time.
//
// Keys come in through `sq_key`, presses and releases, queued for DG_GetKey.
// The frame is I_VideoBuffer, 320 by 200 pixels, each an index in the
// palette (`sq_palette`, 256 colors as 0x00RRGGBB): the mod reads both after
// each tick that drew one (`sq_frames`). DG_ScreenBuffer is left unpainted
// (i_video.c).

#include <stdint.h>
#include <stdlib.h>

#include "d_items.h"
#include "doomgeneric.h"
#include "doomkeys.h"
#include "doomstat.h"
#include "g_game.h"
#include "i_video.h"
#include "m_menu.h"
#include "r_main.h"
#include "w_file_mem.h"
#include "../miniz/miniz.h"

#define EXPORT(name) __attribute__((export_name(name)))
#define IMPORT(name) __attribute__((import_module("env"), import_name(name)))

// Lets the mod throw past its deadline: the throw unwinds a tick that never ends.
IMPORT("check") void sq_check(void);

// The palette, from i_video.c.
const struct color *SQ_Palette(void);

static uint32_t now_ms = 1;
static uint32_t frames = 0;

#define KEY_QUEUE 64
static uint16_t key_queue[KEY_QUEUE];
static unsigned int key_write = 0;
static unsigned int key_read = 0;

static const char wad_name[] = "freedoom1.wad";

void DG_Init(void)
{
    // The view with no status bar: its numbers are written in the cabinet's border instead.
    screenblocks = 11;
    // Low detail: each column drawn two pixels wide, half the work. A view up
    // to 80 columns wide, two pixels a column, shows at most 160 across, so
    // in the pane beside the chat nothing of it is lost. A wider view asks
    // for every column (sq_detail).
    detailLevel = 1;
}

void DG_DrawFrame(void)
{
    frames++;
}

void DG_SleepMs(uint32_t ms)
{
    now_ms += ms;
    sq_check();
}

uint32_t DG_GetTicksMs(void)
{
    return now_ms;
}

int DG_GetKey(int *pressed, unsigned char *key)
{
    uint16_t data;

    if (key_read == key_write)
    {
        return 0;
    }

    data = key_queue[key_read];
    key_read = (key_read + 1) % KEY_QUEUE;
    *pressed = data >> 8;
    *key = data & 0xff;

    return 1;
}

void DG_SetWindowTitle(const char *title)
{
    (void) title;
}

// Room for `size` bytes in the engine's memory, for the mod to write into.
EXPORT("sq_alloc") void *sq_alloc(uint32_t size)
{
    return malloc(size);
}

EXPORT("sq_free") void sq_free(void *pointer)
{
    free(pointer);
}

// Inflates the zlib stream at `source` into `length` new bytes; 0 unless it
// comes to exactly that many.
EXPORT("sq_inflate") uint8_t *sq_inflate(const uint8_t *source, uint32_t source_length, uint32_t length)
{
    uint8_t *bytes = malloc(length);
    size_t made;

    if (bytes == NULL)
    {
        return NULL;
    }

    made = tinfl_decompress_mem_to_mem(bytes, length, source, source_length, TINFL_FLAG_PARSE_ZLIB_HEADER);
    if (made != length)
    {
        free(bytes);
        return NULL;
    }

    return bytes;
}

// Starts the engine on the IWAD at `wad`, at `skill` (0 to 4), straight into
// episode 1, map 1; the engine keeps the bytes.
EXPORT("sq_start") void sq_start(uint8_t *wad, uint32_t length, int skill)
{
    static char skill_text[2];
    static char *argv[] = { "doom", "-iwad", (char *) wad_name, "-mb", "32", "-skill", skill_text, "-warp", "1", "1" };

    skill_text[0] = (char) ('1' + (skill < 0 ? 0 : skill > 4 ? 4 : skill));
    skill_text[1] = '\0';
    SQ_MemFileSet(wad_name, wad, length);
    doomgeneric_Create(sizeof(argv) / sizeof(argv[0]), argv);
}

// One tick: the clock moves on to `ms` (never back), and the engine runs the
// tics due and draws a frame.
EXPORT("sq_tick") void sq_tick(uint32_t ms)
{
    if (ms > now_ms)
    {
        now_ms = ms;
    }

    doomgeneric_Tick();
}

// The engine's clock, which its waits may have moved past the mod's.
EXPORT("sq_now") uint32_t sq_now(void)
{
    return now_ms;
}

// A key pressed (1) or let go (0), as a doomkeys.h code; dropped when the queue is full.
EXPORT("sq_key") void sq_key(int pressed, int key)
{
    unsigned int next = (key_write + 1) % KEY_QUEUE;

    if (next == key_read)
    {
        return;
    }

    key_queue[key_write] = (uint16_t) (((pressed ? 1 : 0) << 8) | (key & 0xff));
    key_write = next;
}

// The frame: 320 by 200 bytes, each an index in the palette.
EXPORT("sq_pixels") uint8_t *sq_pixels(void)
{
    return I_VideoBuffer;
}

// The palette the frame was drawn with: 256 colors as 0x00RRGGBB. It changes
// as the player is hurt, picks things up or wears the radiation suit.
EXPORT("sq_palette") uint32_t *sq_palette(void)
{
    static uint32_t palette[256];
    const struct color *colors = SQ_Palette();
    int index;

    for (index = 0; index < 256; index++)
    {
        palette[index] = ((uint32_t) colors[index].r << 16) | ((uint32_t) colors[index].g << 8) | colors[index].b;
    }

    return palette;
}

EXPORT("sq_frames") uint32_t sq_frames(void)
{
    return frames;
}

// What the cabinet's border shows, while a level is played.

EXPORT("sq_in_level") int sq_in_level(void)
{
    return gamestate == GS_LEVEL;
}

EXPORT("sq_episode") int sq_episode(void)
{
    return gameepisode;
}

EXPORT("sq_map") int sq_map(void)
{
    return gamemap;
}

EXPORT("sq_health") int sq_health(void)
{
    return players[consoleplayer].health;
}

EXPORT("sq_armor") int sq_armor(void)
{
    return players[consoleplayer].armorpoints;
}

// The ready weapon's ammo, or -1 for one that needs none (fist, chainsaw).
EXPORT("sq_ammo") int sq_ammo(void)
{
    player_t *player = &players[consoleplayer];
    ammotype_t type = weaponinfo[player->readyweapon].ammo;

    return type == am_noammo ? -1 : player->ammo[type];
}

// Every column drawn (1), or each one two pixels wide (0): from the next frame on.
EXPORT("sq_detail") void sq_detail(int high)
{
    detailLevel = high ? 0 : 1;
    R_SetViewSize(screenblocks, detailLevel);
}

EXPORT("sq_menu") int sq_menu(void)
{
    return menuactive;
}
