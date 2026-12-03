#!/usr/bin/env python3
"""Download swissALTI3D 2 m tiles for one area (standard library only).

Source: swisstopo open data, STAC API data.geo.admin.ch, collection ch.swisstopo.swissalti3d
(cloud-optimized GeoTIFF, LV95 / EPSG:2056, 1 x 1 km tiles). (c) swisstopo.
For each tile the newest survey year is taken. Files are stored unchanged.

Writes data/terrain/swissalti3d_2m/<original file name>.tif and _tiles.json (tile -> year, url).
Already complete files are skipped, so the script can be re-run.

Run in glacier-prototype/:  python3 tools/download_alti3d.py [W,S,E,N in WGS84]
Default area: the Aletsch pilot, 7.90,46.38,8.12,46.58.
"""
import concurrent.futures as cf, json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'terrain', 'swissalti3d_2m')
API = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items'
UA = {'User-Agent': 'glacier-prototype-terrain-prep'}


def list_tiles(bbox):
    url, tiles = f'{API}?bbox={bbox}&limit=100', {}
    while url:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r:
            d = json.load(r)
        for f in d['features']:
            _, yr, t = f['id'].split('_')
            href = [a['href'] for a in f['assets'].values() if a['href'].endswith('_2_2056_5728.tif')]
            if href and (t not in tiles or yr > tiles[t][0]):
                tiles[t] = (yr, href[0])
        url = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return tiles


def fetch(href):
    dst = os.path.join(OUT, href.rsplit('/', 1)[1])
    req = urllib.request.Request(href, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        size = int(r.headers.get('Content-Length', 0))
        if os.path.exists(dst) and os.path.getsize(dst) == size:
            return 0
        data = r.read()
    if size and len(data) != size:
        raise IOError(f'incomplete {href}')
    with open(dst + '.part', 'wb') as f:
        f.write(data)
    os.replace(dst + '.part', dst)
    return len(data)


def main():
    bbox = sys.argv[1] if len(sys.argv) > 1 else '7.90,46.38,8.12,46.58'
    os.makedirs(OUT, exist_ok=True)
    tiles = list_tiles(bbox)
    with open(os.path.join(OUT, '_tiles.json'), 'w') as f:
        json.dump({'bbox_wgs84': bbox, 'source': 'swisstopo swissALTI3D 2 m, data.geo.admin.ch', 'tiles': tiles}, f, indent=1)
    print(len(tiles), 'tiles', flush=True)
    done = got = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for n in ex.map(fetch, [h for _, h in tiles.values()]):
            done += 1; got += n
            if done % 25 == 0 or done == len(tiles):
                print(f'{done}/{len(tiles)}  {got / 1e6:.0f} MB', flush=True)


if __name__ == '__main__':
    main()
