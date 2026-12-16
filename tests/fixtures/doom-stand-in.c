// A stand-in for Freedoom's engine, for tests: the exports
// hooks/games/doom/engine.ts calls, with none of Doom behind them. The test
// kit reads no files for a plugin, so the real engine never gets its IWAD
// there; tests/doom.test.tsx compiles this in its place.
//
// It "plays" E1M1 at full health: each tick moves its clock and draws a frame,
// the pixels all one palette index, flipping between two colors frame by
// frame. Fire spends a bullet. At ten seconds of its clock it quits, as a
// player choosing Quit Game would.
//
// Build: sh tools/doom/stand-in.sh, which writes tests/fixtures/doom-stand-in.ts.

#include <stdint.h>

#define EXPORT(name) __attribute__((export_name(name)))

__attribute__((import_module("wasi_snapshot_preview1"), import_name("proc_exit")))
void proc_exit(uint32_t code);

enum { WIDTH = 320, HEIGHT = 200, QUIT_MS = 10000, KEY_FIRE = 0xa3 };

static uint8_t heap[4096];
static uint32_t heap_used;
static uint8_t pixels[WIDTH * HEIGHT];
static uint32_t palette[256];
static uint32_t now_ms = 1;
static uint32_t frames;
static int ammo = 50;

EXPORT("_initialize") void initialize(void)
{
    palette[0] = 0x112233;
    palette[1] = 0x445566;
}

EXPORT("sq_alloc") void *sq_alloc(uint32_t size)
{
    uint8_t *pointer = heap + heap_used;

    size = (size + 7) & ~7u;
    if (heap_used + size > sizeof heap)
    {
        return 0;
    }
    heap_used += size;

    return pointer;
}

EXPORT("sq_free") void sq_free(void *pointer)
{
    (void) pointer;
}

// The IWAD is never read: any bytes inflate to "it".
EXPORT("sq_inflate") uint8_t *sq_inflate(const uint8_t *source, uint32_t source_length, uint32_t length)
{
    (void) source;
    (void) source_length;
    (void) length;

    return heap;
}

EXPORT("sq_start") void sq_start(uint8_t *wad, uint32_t length, int skill)
{
    (void) wad;
    (void) length;
    (void) skill;
}

EXPORT("sq_tick") void sq_tick(uint32_t ms)
{
    uint32_t index;

    if (ms > now_ms)
    {
        now_ms = ms;
    }
    if (now_ms >= QUIT_MS)
    {
        proc_exit(0);
    }
    frames++;
    for (index = 0; index < WIDTH * HEIGHT; index++)
    {
        pixels[index] = (uint8_t) (frames & 1);
    }
}

EXPORT("sq_now") uint32_t sq_now(void)
{
    return now_ms;
}

EXPORT("sq_key") void sq_key(int pressed, int key)
{
    if (pressed && key == KEY_FIRE && ammo > 0)
    {
        ammo--;
    }
}

EXPORT("sq_pixels") uint8_t *sq_pixels(void)
{
    return pixels;
}

EXPORT("sq_palette") uint32_t *sq_palette(void)
{
    return palette;
}

EXPORT("sq_frames") uint32_t sq_frames(void)
{
    return frames;
}

EXPORT("sq_in_level") int sq_in_level(void)
{
    return 1;
}

EXPORT("sq_episode") int sq_episode(void)
{
    return 1;
}

EXPORT("sq_map") int sq_map(void)
{
    return 1;
}

EXPORT("sq_health") int sq_health(void)
{
    return 100;
}

EXPORT("sq_armor") int sq_armor(void)
{
    return 0;
}

EXPORT("sq_ammo") int sq_ammo(void)
{
    return ammo;
}

EXPORT("sq_detail") void sq_detail(int high)
{
    (void)high;
}

EXPORT("sq_menu") int sq_menu(void)
{
    return 0;
}
