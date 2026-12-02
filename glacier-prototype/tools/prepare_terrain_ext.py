#!/usr/bin/env python3
"""Extended relief for the main 3D map (standard library only, no numpy).

swisstopo DHM200 is delivered as a rectangle that also covers a strip of the
neighbouring countries (about 17,000 km2 of real heights outside Switzerland).
tools/prepare_data.py masks the relief to the national border; this script keeps
everything DHM200 contains, cropped to the cells that have data, on the same
200 m grid (cell centres shifted LV03 -> LV95 by +2,000,000 / +1,000,000 m,
exactly like prepare_data.py).

Reads  data/terrain/DHM200.asc (never modified, MD5 checked before and after)
Writes data-web/terrain_ext_200m_i16.bin   int16 little-endian, row-major north -> south,
                                           -32768 = no data
       data-web/terrain_ext.json           grid description

Run in glacier-prototype/:  python3 tools/prepare_terrain_ext.py
"""
import array, hashlib, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'terrain', 'DHM200.asc')
OUT = os.path.join(ROOT, 'data-web')
LV03_TO_LV95 = (2_000_000, 1_000_000)
NODATA_OUT = -32768


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def main():
    before = md5(SRC)
    with open(SRC) as f:
        hdr = {}
        for _ in range(6):
            k, v = f.readline().split()
            hdr[k.upper()] = float(v)
        nx, ny, cs = int(hdr['NCOLS']), int(hdr['NROWS']), hdr['CELLSIZE']
        nod = hdr['NODATA_VALUE']
        vals = array.array('h')
        for tok in f.read().split():
            v = float(tok)
            vals.append(NODATA_OUT if v == nod else int(round(v)))
    assert len(vals) == nx * ny, (len(vals), nx, ny)

    # crop to the cells that have data
    c0, c1, r0, r1 = nx, -1, ny, -1
    for r in range(ny):
        row = vals[r * nx:(r + 1) * nx]
        idx = [i for i, v in enumerate(row) if v != NODATA_OUT]
        if idx:
            r0, r1 = min(r0, r), max(r1, r)
            c0, c1 = min(c0, idx[0]), max(c1, idx[-1])
    out = array.array('h')
    for r in range(r0, r1 + 1):
        out.extend(vals[r * nx + c0:r * nx + c1 + 1])
    onx, ony = c1 - c0 + 1, r1 - r0 + 1
    if sys.byteorder != 'little':
        out.byteswap()
    with open(os.path.join(OUT, 'terrain_ext_200m_i16.bin'), 'wb') as f:
        out.tofile(f)

    x_first = hdr['XLLCORNER'] + LV03_TO_LV95[0] + cs / 2 + c0 * cs
    y_first = hdr['YLLCORNER'] + LV03_TO_LV95[1] + cs * ny - cs / 2 - r0 * cs
    valid = [v for v in out if v != NODATA_OUT]
    meta = dict(file='terrain_ext_200m_i16.bin', dtype='int16-le', order='row-major, north to south',
                nx=onx, ny=ony, cell_m=cs, x_first_centre=x_first, y_first_centre=y_first,
                nodata=NODATA_OUT, z_min=min(valid), z_max=max(valid), cells_with_data=len(valid),
                area_km2=round(len(valid) * cs * cs / 1e6),
                masked_to='none: everything DHM200 contains, including the strip outside Switzerland',
                source='swisstopo DHM200 (LV03 -> LV95 by +2,000,000 / +1,000,000)',
                source_md5=before)
    with open(os.path.join(OUT, 'terrain_ext.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    assert md5(SRC) == before, 'source file changed'
    print('extended terrain', onx, 'x', ony, 'cells,', meta['area_km2'], 'km2 with data,',
          'z', meta['z_min'], '..', meta['z_max'])


if __name__ == '__main__':
    main()
