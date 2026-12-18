"""Run with python3 verify.py; standard-library-only PNG and determinism check."""
import binascii
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

ROOT = Path(__file__).resolve().parent


def check_png(data):
    assert len(data) <= 1048576
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    pos, chunks, compressed = 8, [], bytearray()
    while pos < len(data):
        size, = struct.unpack_from('>I', data, pos)
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + size]
        crc, = struct.unpack_from('>I', data, pos + 8 + size)
        assert binascii.crc32(kind + body) & 0xffffffff == crc
        chunks.append(kind)
        if kind == b'IHDR':
            assert struct.unpack('>IIBBBBB', body) == (1024, 1024, 8, 2, 0, 0, 0)
        if kind == b'IDAT':
            compressed.extend(body)
        pos += size + 12
    assert chunks == [b'IHDR', b'IDAT', b'IEND'] and pos == len(data)
    decoder = zlib.decompressobj()
    raw = decoder.decompress(compressed) + decoder.flush()
    assert decoder.eof and not decoder.unused_data
    stride = 1024 * 3
    assert len(raw) == (stride + 1) * 1024
    previous, colors = bytearray(stride), set()
    for y in range(1024):
        offset = y * (stride + 1)
        assert raw[offset] == 4
        row = bytearray(raw[offset + 1:offset + 1 + stride])
        for x in range(stride):
            a, b, c = row[x - 3] if x >= 3 else 0, previous[x], previous[x - 3] if x >= 3 else 0
            p = a + b - c
            distances = [abs(p - v) for v in (a, b, c)]
            predictor = (a, b, c)[distances.index(min(distances))]
            row[x] = (row[x] + predictor) & 255
        colors.update(tuple(row[x:x + 3]) for x in range(0, stride, 48))
        previous = row
    assert len(colors) > 1000, 'Image should not be blank'


png = (ROOT / 'out/entry.png').read_bytes()
check_png(png)
corrupt = bytearray(png)
corrupt[50] ^= 1
try:
    check_png(corrupt)
except AssertionError:
    pass
else:
    raise AssertionError('CRC checker accepted corrupted image')
caption = (ROOT / 'out/entry.txt').read_bytes()
assert len(caption.decode().splitlines()) == 1
with tempfile.TemporaryDirectory(prefix='verify output ', dir=ROOT) as target:
    subprocess.run(['node', str(ROOT / 'main.ts')], cwd='/', env={**os.environ, 'MAKEFUN_OUTPUT_DIR': target}, check=True)
    assert (Path(target) / 'entry.png').read_bytes() == png
    assert (Path(target) / 'entry.txt').read_bytes() == caption
    assert sorted(p.name for p in Path(target).iterdir()) == ['entry.png', 'entry.txt']
assert json.loads((ROOT / '.makefun/owner.json').read_text()) == {'wallet': '87bZzCYxv3u2WZuWACP8RCbwvBX1hq1Ja7aRiHqW6Hpt'}
assert 'MIT License' in (ROOT / 'LICENSE').read_text()
assert not (ROOT / 'README.md').exists()
print(f'PASS: {len(png)} bytes; 1024x1024; CRC, inflate, Paeth decode, corruption rejection, deterministic bytes')
print('SHA-256:', hashlib.sha256(png).hexdigest())
