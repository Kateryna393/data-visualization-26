#!/usr/bin/env python3
"""swissALTI3D (2 m) -> web relief pyramid 25 / 50 / 100 m (standard library only).

Reads  data/terrain/swissalti3d_2m/*.tif   swisstopo swissALTI3D, 1 x 1 km cloud-optimized GeoTIFF,
                                           float32, LZW, LV95 (EPSG:2056). Never modified.
Writes data-web/alti3d/index.json          grid, levels, tile list
       data-web/alti3d/L<k>/<E>_<N>.bin    uint16 little-endian, height in decimetres, 0 = no data,
                                           row-major north -> south; one file per 8 x 8 km tile
                                           (E, N = south-west corner in km, LV95)

Level 0 is the area-weighted mean of the 2 m heights over each 25 m cell (each 2 m pixel
counts with the share of its area that lies in the cell). Levels 1 and 2 are 2 x 2 means of
the level below. Averaging only removes detail; nothing is added or smoothed beyond that.

Run in glacier-prototype/:  python3 tools/prepare_alti3d.py

All tiles in the folder are used (the Aletsch pilot and the glacier detail areas of
tools/download_glacier_areas.py). index.json "areas" lists every downloaded rectangle
(from _tiles.json and _tiles_<area>.json), so the map blends the 2 m relief in only there.
"""
import array, glob, hashlib, json, multiprocessing as mp, os, struct, sys, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'terrain', 'swissalti3d_2m')
OUT = os.path.join(ROOT, 'data-web', 'alti3d')
CELL = 25            # metres, level 0
LEVELS = 3           # 25, 50, 100 m
TILE_KM = 8
NODATA = -9999.0
PX = 500             # 2 m pixels per 1 km source tile
PER = 1000 // CELL   # output cells per source tile (40)


# ---------------------------------------------------------------- GeoTIFF reading
def lzw_decode(data):
    """TIFF LZW (MSB first, 9-12 bit codes, early change)."""
    out = bytearray()
    table = [bytes([i]) for i in range(256)] + [b'', b'']
    bits, pos, n = 9, 0, len(data) * 8
    prev = None
    while pos + bits <= n:
        b = pos >> 3
        chunk = int.from_bytes(data[b:b + 3].ljust(3, b'\0'), 'big')
        code = (chunk >> (24 - (pos & 7) - bits)) & ((1 << bits) - 1)
        pos += bits
        if code == 256:                       # clear
            table = table[:258]; bits = 9; prev = None
            continue
        if code == 257:                       # end of information
            break
        if prev is None:
            ent = table[code]
        else:
            ent = table[code] if code < len(table) else prev + prev[:1]
            table.append(prev + ent[:1])
        out += ent
        prev = ent
        nt = len(table)                       # early change: widen one code before the table fills
        bits = 9 if nt < 511 else 10 if nt < 1023 else 11 if nt < 2047 else 12
    return bytes(out)


TYPES = {1: ('B', 1), 2: ('c', 1), 3: ('H', 2), 4: ('I', 4), 11: ('f', 4), 12: ('d', 8), 16: ('Q', 8)}


def read_tiff(path):
    """Full-resolution band of a swissALTI3D tile -> (array('f') 500 x 500 row-major, E_west, N_north)."""
    b = open(path, 'rb').read()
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
    W, Hh = tags[256][0], tags[257][0]
    assert tags[258][0] == 32 and tags[339][0] == 3, 'expected float32'
    comp, pred = tags[259][0], tags.get(317, (1,))[0]
    assert comp in (1, 5, 8), f'compression {comp}'
    tw, th = tags[322][0], tags[323][0]
    offs, cnts = tags[324], tags[325]
    tx = (W + tw - 1) // tw
    img = array.array('f', bytes(W * Hh * 4))
    for k, (o, c) in enumerate(zip(offs, cnts)):
        raw = b[o:o + c]
        raw = lzw_decode(raw) if comp == 5 else zlib.decompress(raw) if comp == 8 else raw
        if pred == 3:
            raise ValueError('floating-point predictor not supported')
        blk = array.array('f'); blk.frombytes(raw[:tw * th * 4])
        if bo == '>': blk.byteswap()
        if pred == 2:
            raise ValueError('horizontal predictor not expected for float data')
        bx, by = (k % tx) * tw, (k // tx) * th
        w = min(tw, W - bx)
        for r in range(min(th, Hh - by)):
            s = (by + r) * W + bx
            img[s:s + w] = blk[r * tw:r * tw + w]
    tp = tags[33922]
    return img, tp[3], tp[4]


# ---------------------------------------------------------------- 2 m -> 25 m
# weights of the 2 m pixels for each 25 m cell along one axis (12.5 pixels per cell)
SPAN = []
for j in range(PER):
    a, z = j * PX / PER, (j + 1) * PX / PER
    ws = []
    for p in range(int(a), int(-(-z // 1))):
        w = min(z, p + 1) - max(a, p)
        if w > 1e-9: ws.append((p, w))
    SPAN.append(ws)


def tile_to_cells(path):
    img, e, n = read_tiff(path)
    # 1) along rows: 500 rows x 40 columns of (sum, weight)
    rs = [[0.0] * PER for _ in range(PX)]; rw = [[0.0] * PER for _ in range(PX)]
    for r in range(PX):
        row = img[r * PX:(r + 1) * PX]
        sr, wr = rs[r], rw[r]
        for j, ws in enumerate(SPAN):
            s = w = 0.0
            for p, f in ws:
                v = row[p]
                if v > NODATA + 1:
                    s += v * f; w += f
            sr[j] = s; wr[j] = w
    # 2) along columns
    out = [0.0] * (PER * PER)
    for i, ws in enumerate(SPAN):
        for j in range(PER):
            s = w = 0.0
            for p, f in ws:
                s += rs[p][j] * f; w += rw[p][j] * f
            out[i * PER + j] = s / w if w > 0.5 * 12.5 * 12.5 else float('nan')
    return int(round(e)), int(round(n)), out


def md5(path):
    return hashlib.md5(open(path, 'rb').read()).hexdigest()


def main():
    files = sorted(glob.glob(os.path.join(SRC, '*_2_2056_5728.tif')))
    if not files:
        sys.exit('no swissALTI3D tiles in ' + SRC + ' (run tools/download_alti3d.py first)')
    before = {f: md5(f) for f in files[:5]}
    with mp.Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
        res = []
        for k, r in enumerate(pool.imap_unordered(tile_to_cells, files, chunksize=4)):
            res.append(r)
            if (k + 1) % 50 == 0 or k + 1 == len(files):
                print(f'{k + 1}/{len(files)} tiles', flush=True)
    for f, h in before.items():
        assert md5(f) == h, 'source changed: ' + f

    # level 0 grid over the covered rectangle (whole tiles)
    eW = min(r[0] for r in res); eE = max(r[0] for r in res) + 1000
    nN = max(r[1] for r in res); nS = min(r[1] for r in res) - 1000
    # snap the grid to TILE_KM so tiles of every area line up
    T = TILE_KM * 1000
    gW, gS = (eW // T) * T, (nS // T) * T
    gE, gN = -(-eE // T) * T, -(-nN // T) * T
    nx, ny = (gE - gW) // CELL, (gN - gS) // CELL
    L = array.array('f', [float('nan')]) * (nx * ny)
    for e, n, cells in res:
        c0, r0 = (e - gW) // CELL, (gN - n) // CELL
        for i in range(PER):
            L[(r0 + i) * nx + c0:(r0 + i) * nx + c0 + PER] = array.array('f', cells[i * PER:(i + 1) * PER])

    levels = [(CELL, nx, ny, L)]
    for k in range(1, LEVELS):
        cs, px, py, P = levels[-1]
        qx, qy = px // 2, py // 2
        Q = array.array('f', [float('nan')]) * (qx * qy)
        for r in range(qy):
            for c in range(qx):
                vs = [P[(2 * r + a) * px + 2 * c + b] for a in (0, 1) for b in (0, 1)]
                vs = [v for v in vs if v == v]
                if len(vs) >= 2: Q[r * qx + c] = sum(vs) / len(vs)
        levels.append((cs * 2, qx, qy, Q))

    os.makedirs(OUT, exist_ok=True)
    tiles, valid = [], 0
    for k, (cs, px, py, P) in enumerate(levels):
        d = os.path.join(OUT, f'L{k}'); os.makedirs(d, exist_ok=True)
        per = T // cs
        for tr in range(py // per):
            for tc in range(px // per):
                buf = array.array('H', bytes(per * per * 2)); has = 0
                for r in range(per):
                    for c in range(per):
                        v = P[(tr * per + r) * px + tc * per + c]
                        if v == v:
                            buf[r * per + c] = max(1, min(65535, int(round(v * 10)))); has += 1
                if not has: continue
                e_km, n_km = (gW + tc * T) // 1000, (gN - (tr + 1) * T) // 1000
                if sys.byteorder != 'little': buf.byteswap()
                with open(os.path.join(d, f'{e_km}_{n_km}.bin'), 'wb') as f:
                    buf.tofile(f)
                if k == 0:
                    tiles.append([e_km, n_km]); valid += has
    have = {os.path.basename(f).split('_')[2] for f in files}
    areas = []
    for tj in sorted(glob.glob(os.path.join(SRC, '_tiles*.json'))):
        ks = [k for k in json.load(open(tj))['tiles'] if k in have]
        if not ks: continue
        es, ns = [int(k.split('-')[0]) for k in ks], [int(k.split('-')[1]) for k in ks]
        nm = os.path.basename(tj)[7:-5] or 'aletsch'
        areas.append(dict(area=nm.lstrip('_'), lv95=[min(es) * 1000, min(ns) * 1000, (max(es) + 1) * 1000, (max(ns) + 1) * 1000], tiles=len(ks)))
    meta = dict(
        source='swisstopo swissALTI3D 2 m (survey years ' + ', '.join(sorted({os.path.basename(f).split('_')[1] for f in files})) + ')',
        source_tiles=len(files), crs='LV95 / EPSG:2056', dtype='uint16-le, decimetres, 0 = no data',
        order='row-major, north to south', tile_km=TILE_KM,
        levels=[dict(level=k, cell_m=cs, cells_per_tile=T // cs) for k, (cs, *_rest) in enumerate(levels)],
        coverage_lv95=[eW, nS, eE, nN], areas=areas, tiles=tiles, cells_with_data_l0=valid,
        method='level 0 = area-weighted mean of the 2 m heights per 25 m cell; higher levels = 2 x 2 means')
    with open(os.path.join(OUT, 'index.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    print('alti3d', nx, 'x', ny, 'cells at', CELL, 'm,', len(tiles), 'tiles per level, coverage', meta['coverage_lv95'])


if __name__ == '__main__':
    main()
