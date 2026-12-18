#!/usr/bin/env python3
"""swissALTI3D for every glacier: download, reduce to 25 m on the fly, keep only the 25 m cells (standard library only).

Which tiles: every 1 x 1 km swissALTI3D tile that touches the box of a glacier of the SGI 2023
(data-web/glaciers_sgi2023.geojson) widened by 1 km on every side.

Source: swisstopo open data, STAC API data.geo.admin.ch, collection ch.swisstopo.swissalti3d,
2 m cloud-optimized GeoTIFF (LV95). For each tile the newest survey year is taken. (c) swisstopo.

To save disk space (5 GB of 2 m GeoTIFFs for all glaciers) the 2 m file is read in memory only:
it is reduced at once to 40 x 40 cells of 25 m, each the area-weighted mean of the 2 m heights in
the cell (tools/prepare_alti3d.py, tile_to_cells, the same method as for the five pilot areas), and
only that is written:

  data/terrain/swissalti3d_25m/<E>-<N>.f32    1600 float32 little-endian, row-major north -> south,
                                               NaN = no data (E, N = km of the tile's south-west corner)
  data/terrain/swissalti3d_25m/_tiles.json    per tile: survey year, source url, bytes of the 2 m file

The 2 m tiles already in data/terrain/swissalti3d_2m/ are reduced from disk (no download, never modified).
Re-running skips tiles that are done.

Run in glacier-prototype/:  python3 tools/fetch_alti3d_glaciers.py
"""
import concurrent.futures as cf, json, math, os, sys, tempfile, time, urllib.request, array

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prepare_alti3d as P   # noqa: E402  (read_tiff, tile_to_cells)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'terrain', 'swissalti3d_2m')
OUT = os.path.join(ROOT, 'data', 'terrain', 'swissalti3d_25m')
API = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items'
UA = {'User-Agent': 'glacier-prototype-terrain-prep'}
MARGIN_KM = 1


def needed_tiles():
    d = json.load(open(os.path.join(ROOT, 'data-web', 'glaciers_sgi2023.geojson')))
    out = set()

    def walk(c, acc):
        if isinstance(c[0], (int, float)): acc.append(c)
        else:
            for x in c: walk(x, acc)
    for f in d['features']:
        pts = []; walk(f['geometry']['coordinates'], pts)
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        for i in range(int(min(xs) // 1000) - MARGIN_KM, int(max(xs) // 1000) + MARGIN_KM + 1):
            for j in range(int(min(ys) // 1000) - MARGIN_KM, int(max(ys) // 1000) + MARGIN_KM + 1):
                out.add((i, j))
    return out


def lv95_to_wgs(E, N):   # swisstopo approximate formulas (about 1 m), enough for a search box
    y, x = (E - 2600000) / 1e6, (N - 1200000) / 1e6
    lam = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    phi = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    return lam * 100 / 36, phi * 100 / 36


def stac_block(bk):
    """All items in one 8 x 8 km block -> {'E-N': (year, href)} (newest year per tile)."""
    E0, N0 = bk[0] * 8000, bk[1] * 8000
    w, s = lv95_to_wgs(E0 + 300, N0 + 300)
    e, n = lv95_to_wgs(E0 + 7700, N0 + 7700)
    url, tiles = f'{API}?bbox={min(w, e):.5f},{min(s, n):.5f},{max(w, e):.5f},{max(s, n):.5f}&limit=100', {}
    while url:
        for attempt in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                    d = json.load(r)
                break
            except Exception:
                if attempt == 3: raise
                time.sleep(2 + 3 * attempt)
        for f in d['features']:
            _, yr, t = f['id'].split('_')
            href = [a['href'] for a in f['assets'].values() if a['href'].endswith('_2_2056_5728.tif')]
            if href and (t not in tiles or yr > tiles[t][0]):
                tiles[t] = (yr, href[0])
        url = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return tiles


def save_cells(key, cells):
    a = array.array('f', cells)
    if sys.byteorder != 'little': a.byteswap()
    tmp = os.path.join(OUT, key + '.f32.part')
    with open(tmp, 'wb') as f: a.tofile(f)
    os.replace(tmp, os.path.join(OUT, key + '.f32'))


def reduce_local(path):
    e, n, cells = P.tile_to_cells(path)
    key = f'{e // 1000}-{n // 1000 - 1}'
    save_cells(key, cells)
    return key


def fetch_reduce(job):
    key, href = job
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(href, headers=UA), timeout=120) as r:
                size = int(r.headers.get('Content-Length', 0)); data = r.read()
            if size and len(data) != size: raise IOError('incomplete')
            break
        except Exception:
            if attempt == 3: return key, 0, 'failed'
            time.sleep(2 + 3 * attempt)
    # read_tiff wants a path: a temporary file in memory-backed temp dir, removed right after
    fd, tmp = tempfile.mkstemp(suffix='.tif')
    try:
        os.write(fd, data); os.close(fd)
        e, n, cells = P.tile_to_cells(tmp)
    finally:
        os.remove(tmp)
    got = f'{e // 1000}-{n // 1000 - 1}'
    if got != key: return key, len(data), f'position mismatch {got}'
    save_cells(key, cells)
    return key, len(data), None


def main():
    os.makedirs(OUT, exist_ok=True)
    need = needed_tiles()
    print(len(need), 'tiles needed (1 km, glacier boxes + 1 km)', flush=True)
    meta_p = os.path.join(OUT, '_tiles.json')
    meta = json.load(open(meta_p)) if os.path.exists(meta_p) else {'tiles': {}}
    done = {f[:-4] for f in os.listdir(OUT) if f.endswith('.f32')}

    # 1) tiles already on disk at 2 m
    local = {}
    for f in os.listdir(RAW):
        if f.endswith('_2_2056_5728.tif'):
            _, yr, t = f.split('_')[:3]
            if t not in local or yr > local[t][0]: local[t] = (yr, os.path.join(RAW, f))
    todo = [(t, p) for t, (yr, p) in local.items() if t not in done]
    if todo:
        with cf.ProcessPoolExecutor(max(1, (os.cpu_count() or 2) - 2)) as ex:
            for k in ex.map(reduce_local, [p for _, p in todo], chunksize=8): done.add(k)
    for t, (yr, p) in local.items():
        meta['tiles'][t] = {'year': yr, 'from': 'data/terrain/swissalti3d_2m/' + os.path.basename(p)}
    print(len(local), 'tiles reduced from the 2 m files on disk', flush=True)

    # 2) the rest from swisstopo
    keys = {f'{i}-{j}' for i, j in need} - done
    blocks = sorted({(int(k.split('-')[0]) // 8, int(k.split('-')[1]) // 8) for k in keys})
    print(len(keys), 'tiles to download in', len(blocks), 'blocks of 8 km', flush=True)
    found = {}
    with cf.ThreadPoolExecutor(6) as ex:
        for k, res in enumerate(ex.map(stac_block, blocks)):
            found.update(res)
            if (k + 1) % 20 == 0: print(f'  search {k + 1}/{len(blocks)} blocks', flush=True)
    jobs = [(k, found[k][1]) for k in sorted(keys) if k in found]
    missing = sorted(keys - set(found))
    print(len(jobs), 'tiles found,', len(missing), 'without swissALTI3D tile', flush=True)
    got = n = 0; errors = []
    t0 = time.time()
    with cf.ProcessPoolExecutor(max(1, (os.cpu_count() or 2) - 2)) as ex:
        for key, nb, err in ex.map(fetch_reduce, jobs, chunksize=2):
            n += 1; got += nb
            if err: errors.append((key, err))
            else: meta['tiles'][key] = {'year': found[key][0], 'url': found[key][1], 'bytes_2m': nb}
            if n % 100 == 0 or n == len(jobs):
                print(f'  {n}/{len(jobs)} tiles, {got / 1e6:.0f} MB read, {time.time() - t0:.0f} s', flush=True)
                with open(meta_p, 'w') as f: json.dump(meta, f)
    meta.update(source='swisstopo swissALTI3D 2 m, data.geo.admin.ch (STAC ch.swisstopo.swissalti3d)',
                method='per 1 km tile, area-weighted mean of the 2 m heights per 25 m cell (40 x 40); 2 m files not kept',
                margin_km=MARGIN_KM, missing=missing, errors=errors)
    with open(meta_p, 'w') as f: json.dump(meta, f)
    print('done:', len(meta['tiles']), 'tiles cached,', len(errors), 'errors', flush=True)


if __name__ == '__main__':
    main()
