#!/usr/bin/env python3
"""Makes Freedoom's IWAD for the mod: hooks/games/doom/freedoom1.wad.z.

Downloads Freedoom 0.13.0, checks the zip against the SHA-256 in the
project's signed CHECKSUM file, and takes freedoom1.wad (Phase 1, four
episodes). The engine is built without sound, so the lumps of sound effects
(DS*, DP*) and music (D_*, GENMIDI, DMXGUS*) are dropped; everything else
stays, demos too. The result is one zlib stream, which the engine inflates
(hooks/games/doom/engine.ts).

It also writes hooks/games/doom/wad.ts, the length of the inflated IWAD and
its SHA-256, and copies Freedoom's COPYING.txt next to it.

Run from anywhere: python3 tools/doom/wad.py
"""

import hashlib
import io
import pathlib
import re
import struct
import sys
import urllib.request
import zipfile
import zlib

VERSION = '0.13.0'
URL = f'https://github.com/freedoom/freedoom/releases/download/v{VERSION}/freedoom-{VERSION}.zip'
SHA256 = '3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59'

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'hooks' / 'games' / 'doom'

SILENT = re.compile(r'^(DS.*|DP.*|D_.*|GENMIDI|DMXGUS.*)$')


def lumps(wad: bytes):
    """The IWAD's directory: (name, bytes) in order."""
    kind, count, offset = struct.unpack_from('<4sii', wad, 0)
    if kind != b'IWAD':
        sys.exit(f'not an IWAD: {kind!r}')
    for index in range(count):
        position, size, name = struct.unpack_from('<ii8s', wad, offset + 16 * index)
        yield name.rstrip(b'\0').decode('ascii'), wad[position:position + size]


def silent(wad: bytes) -> bytes:
    """The IWAD without its sound and music lumps, outside any marker section."""
    kept = []
    section = None
    for name, data in lumps(wad):
        if name.endswith('_START'):
            section = name
        elif name.endswith('_END'):
            section = None
        elif section is None and SILENT.match(name):
            continue
        kept.append((name, data))

    body = io.BytesIO()
    directory = io.BytesIO()
    position = 12
    for name, data in kept:
        directory.write(struct.pack('<ii8s', position, len(data), name.encode('ascii')))
        body.write(data)
        position += len(data)

    return struct.pack('<4sii', b'IWAD', len(kept), position) + body.getvalue() + directory.getvalue()


def main():
    print(f'downloading {URL}')
    with urllib.request.urlopen(URL) as response:
        archive = response.read()
    digest = hashlib.sha256(archive).hexdigest()
    if digest != SHA256:
        sys.exit(f'SHA-256 mismatch: {digest}')

    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        wad = files.read(f'freedoom-{VERSION}/freedoom1.wad')
        copying = files.read(f'freedoom-{VERSION}/COPYING.txt')

    made = silent(wad)
    packed = zlib.compress(made, 9)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'freedoom1.wad.z').write_bytes(packed)
    (OUT / 'FREEDOOM-COPYING.txt').write_bytes(copying)
    (OUT / 'wad.ts').write_text(
        '// Written by tools/doom/wad.py: do not change by hand.\n'
        '//\n'
        f'// freedoom1.wad.z is Freedoom {VERSION}\'s freedoom1.wad without its sound and\n'
        '// music lumps, one zlib stream. Inflated, it is WAD_LENGTH bytes.\n'
        '\n'
        f"export const FREEDOOM_VERSION = '{VERSION}'\n"
        f'export const WAD_LENGTH = {len(made)}\n'
        f"export const WAD_SHA256 = '{hashlib.sha256(made).hexdigest()}'\n"
    )

    print(f'freedoom1.wad        {len(wad) / 1e6:6.2f} MB')
    print(f'without sound        {len(made) / 1e6:6.2f} MB')
    print(f'freedoom1.wad.z      {len(packed) / 1e6:6.2f} MB')


if __name__ == '__main__':
    main()
