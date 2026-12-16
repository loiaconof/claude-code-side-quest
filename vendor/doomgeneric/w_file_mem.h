// Side Quest, 2026-12-14: an IWAD held in memory, for a build with no disk.
//
// The hooks module hands the engine the IWAD's bytes before it starts (see
// doomgeneric_sidequest.c), under one name; opening that name maps those bytes.

#ifndef __W_FILE_MEM__
#define __W_FILE_MEM__

#include "doomtype.h"

// Holds `length` bytes at `bytes` as the file called `name`; the engine keeps them.
void SQ_MemFileSet(const char *name, byte *bytes, unsigned int length);

// Whether `path` names the file held in memory, alone or at the end of a path.
boolean SQ_MemFileExists(const char *path);

#endif
