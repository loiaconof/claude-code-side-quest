// Side Quest, 2026-12-14: the WAD file class for a build with no disk, in
// place of w_file_stdc.c. It keeps that file's class name, `stdc_wad_file`,
// so w_file.c picks it up unchanged.
//
// The one file it opens is the IWAD the hooks module wrote into memory. It is
// mapped: the engine reads its lumps where they lie, with no copy.

#include <string.h>

#include "w_file.h"
#include "w_file_mem.h"
#include "z_zone.h"

static const char *held_name = NULL;
static byte *held_bytes = NULL;
static unsigned int held_length = 0;

extern wad_file_class_t stdc_wad_file;

void SQ_MemFileSet(const char *name, byte *bytes, unsigned int length)
{
    held_name = name;
    held_bytes = bytes;
    held_length = length;
}

boolean SQ_MemFileExists(const char *path)
{
    size_t path_length, name_length;

    if (held_name == NULL || path == NULL)
    {
        return false;
    }

    path_length = strlen(path);
    name_length = strlen(held_name);

    if (path_length < name_length || strcmp(path + path_length - name_length, held_name) != 0)
    {
        return false;
    }

    return path_length == name_length || path[path_length - name_length - 1] == '/';
}

static wad_file_t *W_Mem_OpenFile(char *path)
{
    wad_file_t *result;

    if (!SQ_MemFileExists(path))
    {
        return NULL;
    }

    result = Z_Malloc(sizeof(wad_file_t), PU_STATIC, 0);
    result->file_class = &stdc_wad_file;
    result->mapped = held_bytes;
    result->length = held_length;

    return result;
}

static void W_Mem_CloseFile(wad_file_t *wad)
{
    Z_Free(wad);
}

static size_t W_Mem_Read(wad_file_t *wad, unsigned int offset, void *buffer, size_t buffer_len)
{
    if (offset >= wad->length)
    {
        return 0;
    }
    if (buffer_len > wad->length - offset)
    {
        buffer_len = wad->length - offset;
    }

    memcpy(buffer, wad->mapped + offset, buffer_len);

    return buffer_len;
}

wad_file_class_t stdc_wad_file =
{
    W_Mem_OpenFile,
    W_Mem_CloseFile,
    W_Mem_Read,
};
