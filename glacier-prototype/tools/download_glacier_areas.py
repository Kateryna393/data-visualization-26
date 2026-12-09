#!/usr/bin/env python3
"""Download swissALTI3D 2 m and SWISSIMAGE (2 m version) tiles for the detail areas of the big glaciers.

Uses the listing and download functions of tools/download_alti3d.py and tools/download_swissimage.py
(same sources: swisstopo open data, STAC API data.geo.admin.ch, newest survey / flight year per tile;
files stored unchanged). Only the 1 x 1 km tiles of each LV95 rectangle below are kept, so the
area is exactly the glacier outline (SGI 2023) plus about 1 km around it.

Writes, per area, data/terrain/swissalti3d_2m/_tiles_<area>.json and
data/aerial/swissimage_2m/_tiles_<area>.json (tile -> year, url). The Aletsch pilot list
_tiles.json is not touched. Already complete files are skipped, so it can be re-run.

Run in glacier-prototype/:  python3 tools/download_glacier_areas.py [area ...]
"""
import concurrent.futures as cf, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import download_alti3d as DA          # noqa: E402
import download_swissimage as DS      # noqa: E402

# LV95 tile ranges in km (south-west corners, inclusive): SGI 2023 outline bounding box +- ~1 km
AREAS = {
    'gorner':   (2623, 1084, 2635, 1093),   # Gornergletscher B56-07, 35.4 km2
    'fiescher': (2646, 1144, 2658, 1157),   # Fieschergletscher B40-07, 28.5 km2
    'unteraar': (2650, 1152, 2663, 1163),   # Unteraargletscher A54g-11, 20.4 km2
    'rhone':    (2670, 1158, 2676, 1168),   # Rhonegletscher B43-03, 13.6 km2
}


def lv95_to_wgs84(E, N):
    """swisstopo approximate formulas (accuracy ~1 m, enough for a search box)."""
    y, x = (E - 2600000) / 1e6, (N - 1200000) / 1e6
    lam = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    phi = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    return lam * 100 / 36, phi * 100 / 36


def bbox_of(r):
    e0, n0, e1, n1 = r
    pts = [lv95_to_wgs84(e * 1000, n * 1000) for e in (e0, e1 + 1) for n in (n0, n1 + 1)]
    return '%.5f,%.5f,%.5f,%.5f' % (min(p[0] for p in pts) - 0.005, min(p[1] for p in pts) - 0.005,
                                    max(p[0] for p in pts) + 0.005, max(p[1] for p in pts) + 0.005)


def run(mod, label, area, r):
    want = {f'{e}-{n}' for e in range(r[0], r[2] + 1) for n in range(r[1], r[3] + 1)}
    bbox = bbox_of(r)
    tiles = {t: v for t, v in mod.list_tiles(bbox).items() if t in want}
    os.makedirs(mod.OUT, exist_ok=True)
    with open(os.path.join(mod.OUT, f'_tiles_{area}.json'), 'w') as f:
        json.dump({'area': area, 'tiles_lv95_km': list(r), 'bbox_wgs84': bbox, 'source': label, 'tiles': tiles}, f, indent=1)
    print(f'{area} {label}: {len(tiles)} of {len(want)} tiles', flush=True)
    done = got = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for n in ex.map(mod.fetch, [h for _, h in tiles.values()]):
            done += 1; got += n
            if done % 50 == 0 or done == len(tiles):
                print(f'  {done}/{len(tiles)}  {got / 1e6:.0f} MB new', flush=True)


def main():
    names = sys.argv[1:] or list(AREAS)
    for a in names:
        run(DA, 'swisstopo swissALTI3D 2 m, data.geo.admin.ch', a, AREAS[a])
        run(DS, 'swisstopo SWISSIMAGE 10 cm, 2 m version, data.geo.admin.ch', a, AREAS[a])


if __name__ == '__main__':
    main()
