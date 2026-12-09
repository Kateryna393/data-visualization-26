#!/usr/bin/env python3
"""Swiss Glacier Inventories 1850, 1931, 1973, 2010, 2016 (+ 2023) -> outlines for the map (standard library only).

Reads  data/glaciers/inventory_sgi1850_r1992/extracted/SGI_1850.shp           Maisch et al. (2000), LV95
       data/glaciers/inventory_sgi1931_r2022/extracted/SGI_1931.shp           Mannerfelt et al. (2022), LV03
       data/glaciers/inventory_sgi1973_r1976/extracted/SGI_1973.shp           Müller et al. (1976), LV95
       data/glaciers/inventory_sgi2010_r2010/extracted/SGI_2010.shp           Fischer et al. (2014), LV95
       data/glaciers/inventory_sgi2016_r2020/extracted/SGI_2016_glaciers.shp  Linsbauer et al. (2021), LV95
       data/glaciers/SGI_2023_glaciers.shp                                    SGI 2023, LV95
       all downloaded unchanged from doi.glamos.ch (CC BY 4.0)
Writes data-web/sgi_history.json   {inventories: [{year, label, source, n, area_km2, rings: [[x0, y0, dx, dy, ...], ...]}]}

Each ring is the outline of one glacier polygon part (outer rings and holes alike; drawn with the even-odd rule).
Geometry is only simplified (Douglas-Peucker, 12 m) and rounded to 1 m, stored as the first point and then
1 m deltas; nothing is added. SGI 1931 is in LV03 and is shifted to LV95 by +2,000,000 m E / +1,000,000 m N
(the same shift as DHM200 in prepare_data.py; the true transformation differs by about 1 m or less here).

Run in glacier-prototype/:  python3 tools/prepare_sgi_history.py
"""
import json, math, os, struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GL = os.path.join(ROOT, 'data', 'glaciers')
OUT = os.path.join(ROOT, 'data-web', 'sgi_history.json')
TOL = 12.0

INV = [
    (1850, 'SGI 1850', 'inventory_sgi1850_r1992/extracted/SGI_1850', (0, 0),
     'Maisch et al. (2000), GLAMOS doi:10.18750/inventory.sgi1850.r1992 - maximum extent of the Little Ice Age'),
    (1931, 'SGI 1931', 'inventory_sgi1931_r2022/extracted/SGI_1931', (2_000_000, 1_000_000),
     'Mannerfelt et al. (2022), GLAMOS doi:10.18750/inventory.sgi1931.r2022 - mean year 1931 (terrestrial images)'),
    (1973, 'SGI 1973', 'inventory_sgi1973_r1976/extracted/SGI_1973', (0, 0),
     'Müller et al. (1976), GLAMOS doi:10.18750/inventory.sgi1973.r1976'),
    (2010, 'SGI 2010', 'inventory_sgi2010_r2010/extracted/SGI_2010', (0, 0),
     'Fischer et al. (2014), GLAMOS doi:10.18750/inventory.sgi2010.r2010'),
    (2016, 'SGI 2016', 'inventory_sgi2016_r2020/extracted/SGI_2016_glaciers', (0, 0),
     'Linsbauer et al. (2021), GLAMOS doi:10.18750/inventory.sgi2016.r2020 - aerial images 2013-2018'),
    (2023, 'SGI 2023', 'SGI_2023_glaciers', (0, 0),
     'GLAMOS Swiss Glacier Inventory 2023 (the outlines of the main map)'),
]


def shp(path):
    b = open(path, 'rb').read()
    o, out = 100, []
    while o < len(b):
        clen = struct.unpack('>I', b[o + 4:o + 8])[0] * 2
        c = b[o + 8:o + 8 + clen]
        t = struct.unpack('<i', c[:4])[0]
        if t in (5, 15, 25):
            np_, npt = struct.unpack('<2i', c[36:44])
            parts = list(struct.unpack(f'<{np_}i', c[44:44 + 4 * np_])) + [npt]
            pts = struct.unpack(f'<{2 * npt}d', c[44 + 4 * np_:44 + 4 * np_ + 16 * npt])
            out.append([[(pts[2 * k], pts[2 * k + 1]) for k in range(parts[q], parts[q + 1])] for q in range(np_)])
        else:
            out.append(None)
        o += 8 + clen
    return out


def area(ring):
    return 0.5 * sum(ring[i][0] * ring[i - 1][1] - ring[i - 1][0] * ring[i][1] for i in range(len(ring)))


def dp(pts, tol):
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, z = st.pop()
        (ax, ay), (zx, zy) = pts[a], pts[z]
        dx, dy = zx - ax, zy - ay; L = math.hypot(dx, dy) or 1e-9
        best, bi = -1, -1
        for i in range(a + 1, z):
            d = abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L
            if d > best: best, bi = d, i
        if best > tol:
            keep[bi] = True; st += [(a, bi), (bi, z)]
    return [p for p, k in zip(pts, keep) if k]


def dp_ring(ring, tol):
    if len(ring) < 5: return ring
    k = max(range(len(ring)), key=lambda i: (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2)
    return dp(ring[:k + 1], tol)[:-1] + dp(ring[k:], tol)


def enc(ring):
    r = [(round(x), round(y)) for x, y in ring]
    if len(r) > 1 and r[0] == r[-1]: r = r[:-1]
    out = [r[0][0], r[0][1]]
    for i in range(1, len(r)):
        out += [r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]]
    return out


def main():
    res = []
    for year, label, rel, (ox, oy), src in INV:
        geoms = shp(os.path.join(GL, rel + '.shp'))
        rings, a_tot, n = [], 0.0, 0
        for g in geoms:
            if not g: continue
            n += 1
            for ring in g:
                ring = [(x + ox, y + oy) for x, y in ring]
                a_tot += area(ring)           # shapefile outer rings are clockwise (positive with this formula), holes negative
                s = dp_ring(ring, TOL)
                if len(s) >= 3: rings.append(enc(s))
        res.append({'year': year, 'label': label, 'source': src, 'n': n, 'area_km2': round(a_tot / 1e6, 1), 'rings': rings})
        print(label, n, 'glaciers,', len(rings), 'rings,', round(a_tot / 1e6, 1), 'km2')
    obj = {'crs': 'EPSG:2056 (LV95), metres', 'simplify_m': TOL,
           'encoding': 'each ring: x0, y0, then dx, dy in metres (closed implicitly; even-odd fill)',
           'licence': 'CC BY 4.0, GLAMOS (doi.glamos.ch)', 'inventories': res}
    with open(OUT, 'w') as f:
        json.dump(obj, f, separators=(',', ':'))
    print(OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
