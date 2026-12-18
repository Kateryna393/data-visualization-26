#!/usr/bin/env python3
"""25 m swissALTI3D cells of every glacier -> web relief pyramid 25 / 50 / 100 m (standard library only).

Reads  data/terrain/swissalti3d_25m/<E>-<N>.f32   (tools/fetch_alti3d_glaciers.py; never modified)
Writes data-web/alti3d/index.json                 grid, levels, tiles with their 1 km coverage
       data-web/alti3d/L<k>/<E>_<N>.bin           uint16 little-endian, height in decimetres, 0 = no data,
                                                  row-major north -> south; one file per 8 x 8 km tile
                                                  (E, N = south-west corner in km, LV95, multiples of 8)

Same format and method as tools/prepare_alti3d.py (level 0 = the 25 m cells, levels 1 and 2 =
2 x 2 means of the level below where at least 2 of the 4 cells have data), but built tile by tile
instead of one grid over the whole covered rectangle, so the whole Alps fit in little memory.
index.json "tiles" = [E, N, mask]: mask is 16 hex digits, one bit per 1 km tile with data, row by
row from the north-west corner, so the map knows exactly where the 2 m relief exists.

Run in glacier-prototype/:  python3 tools/prepare_alti3d_all.py
"""
import array, glob, json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'terrain', 'swissalti3d_25m')
OUT = os.path.join(ROOT, 'data-web', 'alti3d')
CELL, PER, TK = 25, 40, 8          # 25 m cells, 40 per 1 km tile, 8 km web tiles
NAN = float('nan')


def load(key):
    a = array.array('f')
    with open(os.path.join(SRC, key + '.f32'), 'rb') as f: a.fromfile(f, PER * PER)
    if sys.byteorder != 'little': a.byteswap()
    return a


def half(P, n):
    q = n // 2; Q = array.array('f', [NAN]) * (q * q)
    for r in range(q):
        for c in range(q):
            s = k = 0
            for v in (P[2 * r * n + 2 * c], P[2 * r * n + 2 * c + 1], P[(2 * r + 1) * n + 2 * c], P[(2 * r + 1) * n + 2 * c + 1]):
                if v == v: s += v; k += 1
            if k >= 2: Q[r * q + c] = s / k
    return Q


def write(path, P):
    buf = array.array('H', bytes(len(P) * 2))
    for i, v in enumerate(P):
        if v == v: buf[i] = max(1, min(65535, int(round(v * 10))))
    if sys.byteorder != 'little': buf.byteswap()
    with open(path, 'wb') as f: buf.tofile(f)


def main():
    keys = sorted(os.path.basename(p)[:-4] for p in glob.glob(os.path.join(SRC, '*.f32')))
    if not keys: sys.exit('no 25 m tiles in ' + SRC + ' (run tools/fetch_alti3d_glaciers.py first)')
    blocks = {}
    for k in keys:
        e, n = map(int, k.split('-'))
        blocks.setdefault((e // TK * TK, n // TK * TK), []).append((e, n, k))
    for lv in range(3): os.makedirs(os.path.join(OUT, f'L{lv}'), exist_ok=True)
    side = TK * PER
    tiles, valid = [], 0
    for b, (bE, bN) in enumerate(sorted(blocks)):
        L0 = array.array('f', [NAN]) * (side * side)
        mask = 0
        for e, n, k in blocks[(bE, bN)]:
            a = load(k)
            c0, r0 = (e - bE) * PER, (bN + TK - 1 - n) * PER
            for i in range(PER):
                L0[(r0 + i) * side + c0:(r0 + i) * side + c0 + PER] = a[i * PER:(i + 1) * PER]
            if any(v == v for v in a): mask |= 1 << ((bN + TK - 1 - n) * TK + (e - bE))
        has = sum(1 for v in L0 if v == v)
        if not has: continue
        L1 = half(L0, side); L2 = half(L1, side // 2)
        name = f'{bE}_{bN}.bin'
        for lv, P in enumerate((L0, L1, L2)): write(os.path.join(OUT, f'L{lv}', name), P)
        tiles.append([bE, bN, f'{mask:016x}']); valid += has
        if (b + 1) % 25 == 0: print(f'{b + 1}/{len(blocks)} web tiles', flush=True)
    meta_old = {}
    try: meta_old = json.load(open(os.path.join(OUT, 'index.json')))
    except Exception: pass
    src = json.load(open(os.path.join(SRC, '_tiles.json')))
    years = sorted({t['year'] for t in src['tiles'].values()})
    es = [t[0] for t in tiles]; ns = [t[1] for t in tiles]
    meta = dict(
        source='swisstopo swissALTI3D 2 m (survey years ' + ', '.join(years) + ')',
        source_tiles=len(keys), crs='LV95 / EPSG:2056', dtype='uint16-le, decimetres, 0 = no data',
        order='row-major, north to south', tile_km=TK,
        levels=[dict(level=k, cell_m=CELL << k, cells_per_tile=side >> k) for k in range(3)],
        coverage_lv95=[min(es) * 1000, min(ns) * 1000, (max(es) + TK) * 1000, (max(ns) + TK) * 1000],
        areas=meta_old.get('areas', []),   # the five first detail areas (Aletsch first: the start view)
        coverage='every glacier of the SGI 2023: its box widened by 1 km; tiles[i][2] = 1 km mask (bit = row * 8 + column from the north-west)',
        tiles=tiles, cells_with_data_l0=valid,
        method='level 0 = area-weighted mean of the 2 m heights per 25 m cell; higher levels = 2 x 2 means')
    with open(os.path.join(OUT, 'index.json'), 'w') as f: json.dump(meta, f, separators=(',', ':'))
    print('alti3d:', len(tiles), 'web tiles,', len(keys), '1 km tiles, coverage', meta['coverage_lv95'])


if __name__ == '__main__':
    main()
