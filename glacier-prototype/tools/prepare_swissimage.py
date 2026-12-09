#!/usr/bin/env python3
"""SWISSIMAGE (2 m) -> one grayscale orthophoto texture for the 3D map (standard library + macOS sips).

Reads  data/aerial/swissimage_2m/*.tif   swisstopo SWISSIMAGE 10 cm, 2 m version: 1 x 1 km cloud-optimized
                                         GeoTIFF, RGB as JPEG (YCbCr) in 256 px blocks. Never modified.
Writes data-web/swissimage/aletsch_gray.jpg   grayscale, north up, CELL m per pixel
       data-web/swissimage/index.json         bounds (LV95), cell size, flight years, method

Decoding without extra packages: every 256 px block of the TIFF is a JPEG stream that shares its
quantisation and Huffman tables (TIFF tag 347). Tables + block = an ordinary JPEG, which the
built-in macOS tool `sips` decodes to BMP. Luminance Y = 0.299 R + 0.587 G + 0.114 B.

The tiles come from different flight years. Their brightness is evened out per year with one
linear correction (half way to the overall mean and spread), so the joins between flights are
softer; nothing else is changed. Then 3 x 3 pixels (2 m) are averaged into one 6 m pixel.

Run in glacier-prototype/:  python3 tools/prepare_swissimage.py            (Aletsch pilot, all tiles)
                            python3 tools/prepare_swissimage.py gorner rhone (detail areas)
With area names, only the tiles listed in data/aerial/swissimage_2m/_tiles_<area>.json are used
(tools/download_glacier_areas.py); each area gets its own <area>_gray.jpg, its own brightness
correction, and an entry in index.json "areas". The Aletsch image and its keys are left as they are.
"""
import array, glob, json, math, multiprocessing as mp, os, shutil, struct, subprocess, sys, tempfile, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'aerial', 'swissimage_2m')
OUT = os.path.join(ROOT, 'data-web', 'swissimage')
CELL = 6          # metres per output pixel (3 x 3 source pixels)
K = CELL // 2
TYPES = {1: ('B', 1), 2: ('c', 1), 3: ('H', 2), 4: ('I', 4), 7: ('B', 1), 12: ('d', 8), 16: ('Q', 8)}


def tags_of(b):
    bo = '<' if b[:2] == b'II' else '>'
    off = struct.unpack(bo + 'I', b[4:8])[0]
    n = struct.unpack(bo + 'H', b[off:off + 2])[0]
    tags = {}
    for i in range(n):
        e = b[off + 2 + 12 * i: off + 14 + 12 * i]
        tag, typ, cnt = struct.unpack(bo + 'HHI', e[:8])
        f, sz = TYPES.get(typ, ('B', 1))
        raw = e[8:12] if sz * cnt <= 4 else b[struct.unpack(bo + 'I', e[8:12])[0]:][:sz * cnt]
        tags[tag] = raw[:cnt] if typ in (1, 2, 7) else struct.unpack(bo + f * cnt, raw[:sz * cnt])
    return tags


def read_bmp(path):
    b = open(path, 'rb').read()
    off, w, h, bpp = struct.unpack('<I', b[10:14])[0], *struct.unpack('<ii', b[18:26]), struct.unpack('<H', b[28:30])[0]
    bp = bpp // 8
    stride = (w * bp + 3) & ~3
    top_down = h < 0
    h = abs(h)
    y = bytearray(w * h)
    for r in range(h):
        src = r if top_down else h - 1 - r
        row = b[off + src * stride: off + src * stride + w * bp]
        Bc, G, R = row[0::bp], row[1::bp], row[2::bp]
        y[r * w:(r + 1) * w] = bytes((299 * R[i] + 587 * G[i] + 114 * B_ + 500) // 1000 for i, B_ in enumerate(Bc))
    return w, h, y


def decode_tile(path):
    """-> (E_west, N_north, year, 500 x 500 luminance bytes)."""
    b = open(path, 'rb').read()
    t = tags_of(b)
    W, H = t[256][0], t[257][0]
    assert t[259][0] == 7, 'expected JPEG compression'
    tw, th = t[322][0], t[323][0]
    jt = bytes(t[347])
    tx = (W + tw - 1) // tw
    tmp = tempfile.mkdtemp(prefix='si_')
    try:
        names = []
        for k, (o, c) in enumerate(zip(t[324], t[325])):
            p = os.path.join(tmp, f'b{k}.jpg')
            with open(p, 'wb') as f:
                f.write(jt[:-2] + b[o + 2:o + c])
            names.append(p)
        subprocess.run(['sips', '-s', 'format', 'bmp', *names, '--out', tmp], check=True, capture_output=True)
        img = bytearray(W * H)
        for k in range(len(names)):
            w, h, y = read_bmp(os.path.join(tmp, f'b{k}.bmp'))
            bx, by = (k % tx) * tw, (k // tx) * th
            cw = min(tw, W - bx)
            for r in range(min(th, H - by)):
                img[(by + r) * W + bx:(by + r) * W + bx + cw] = y[r * w:r * w + cw]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    tp = t[33922]
    year = os.path.basename(path).split('_')[1]
    return int(round(tp[3])), int(round(tp[4])), year, bytes(img)


def write_png_gray(path, w, h, pix):
    raw = b''.join(b'\x00' + bytes(pix[r * w:(r + 1) * w]) for r in range(h))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))


def main():
    if not shutil.which('sips'):
        sys.exit('needs the macOS tool sips')
    files = sorted(glob.glob(os.path.join(SRC, '*_2_2056.tif')))
    if not files:
        sys.exit('no SWISSIMAGE tiles in ' + SRC + ' (run tools/download_swissimage.py first)')
    if len(sys.argv) > 1:
        for area in sys.argv[1:]:
            keys = set(json.load(open(os.path.join(SRC, f'_tiles_{area}.json')))['tiles'])
            build([f for f in files if os.path.basename(f).split('_')[2] in keys], area)
        return
    build(files, None)


def build(files, area):
    name = (area or 'aletsch') + '_gray.jpg'
    sizes = {f: os.path.getsize(f) for f in files}
    tiles = []
    with mp.Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
        for k, r in enumerate(pool.imap_unordered(decode_tile, files, chunksize=2)):
            tiles.append(r)
            if (k + 1) % 50 == 0 or k + 1 == len(files):
                print(f'{k + 1}/{len(files)} tiles decoded', flush=True)
    assert all(os.path.getsize(f) == s for f, s in sizes.items()), 'source changed'

    # brightness per flight year -> half way to the overall mean and spread
    st = {}
    for e, n, yr, img in tiles:
        s = st.setdefault(yr, [0, 0.0, 0.0])
        s[0] += len(img); s[1] += sum(img); s[2] += sum(v * v for v in img)
    N = sum(s[0] for s in st.values()); M = sum(s[1] for s in st.values()) / N
    SD = math.sqrt(sum(s[2] for s in st.values()) / N - M * M)
    corr = {}
    for yr, (n_, s1, s2) in st.items():
        m = s1 / n_; sd = math.sqrt(max(1e-6, s2 / n_ - m * m))
        a = 1 + 0.5 * (SD / sd - 1)            # y' = a (y - m) + m + 0.5 (M - m)
        corr[yr] = (a, m + 0.5 * (M - m) - a * m)
        print(f'  {yr}: {n_ // 250000} tiles, mean {m:.1f}, sd {sd:.1f} -> a {corr[yr][0]:.3f}, b {corr[yr][1]:.1f}')

    W = min(t[0] for t in tiles); E = max(t[0] for t in tiles) + 1000
    Nn = max(t[1] for t in tiles); S = min(t[1] for t in tiles) - 1000
    nx, ny = (E - W) // CELL + (1 if (E - W) % CELL else 0), (Nn - S) // CELL + (1 if (Nn - S) % CELL else 0)
    acc = array.array('f', bytes(nx * ny * 4)); cnt = array.array('H', bytes(nx * ny * 2))
    for e, n, yr, img in tiles:
        gx0, gy0 = (e - W) // 2, (Nn - n) // 2          # 2 m pixel offset of this tile
        for r in range(500):
            cy = (gy0 + r) // K
            row = img[r * 500:(r + 1) * 500]
            base = cy * nx
            for c in range(500):
                i = base + (gx0 + c) // K
                acc[i] += row[c]; cnt[i] += 1
    # the brightness correction is linear, so it is applied to the 6 m means
    lum = bytearray(nx * ny)
    # year of every output pixel (for the correction): the tile it lies in
    ymap = {}
    for e, n, yr, _ in tiles:
        ymap[((e - W) // 1000, (Nn - n) // 1000)] = yr
    for cy in range(ny):
        ty = (cy * CELL) // 1000
        for cx in range(nx):
            i = cy * nx + cx
            if not cnt[i]:
                lum[i] = 128; continue
            yr = ymap.get(((cx * CELL) // 1000, ty))
            a, b0 = corr.get(yr, (1.0, 0.0))
            v = a * acc[i] / cnt[i] + b0
            lum[i] = 0 if v < 0 else 255 if v > 255 else int(v + 0.5)
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, '_' + name.replace('.jpg', '.png'))
    write_png_gray(png, nx, ny, lum)
    jpg = os.path.join(OUT, name)
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '88', png, '--out', jpg], check=True, capture_output=True)
    os.remove(png)
    years = sorted(st)
    meta = dict(file=name, source='swisstopo SWISSIMAGE 10 cm, 2 m version (flight years ' + ', '.join(years) + ')',
                source_tiles=len(files), crs='LV95 / EPSG:2056', cell_m=CELL, width=nx, height=ny,
                bounds_lv95=[W, Nn - ny * CELL, W + nx * CELL, Nn], order='north up',
                method='luminance 0.299 R + 0.587 G + 0.114 B; per flight year a linear brightness correction half way '
                       'to the overall mean and spread; mean of 3 x 3 pixels (2 m) per 6 m pixel; JPEG quality 88',
                years=years)
    ip = os.path.join(OUT, 'index.json')
    if area:
        idx = json.load(open(ip))
        meta['area'] = area
        idx['areas'] = [a for a in idx.get('areas', []) if a.get('area') != area] + [meta]
        meta = idx
    with open(ip, 'w') as f:
        json.dump(meta, f, indent=1)
    print('swissimage', nx, 'x', ny, 'px at', CELL, 'm ->', jpg, round(os.path.getsize(jpg) / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
