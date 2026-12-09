#!/usr/bin/env python3
"""swissTLMRegio 2026 -> lakes, rivers and place names for the map (standard library only).

Reads  data/tlmregio/swisstlmregio_2026_2056.shp.zip   swisstopo swissTLMRegio 2026, LV95 (EPSG:2056),
       (the extracted layers next to it)               downloaded unchanged from data.geo.admin.ch
Writes data-web/geo/lakes.json    lake polygons (layer Lake), >= 0.05 km2, touching Switzerland
       data-web/geo/rivers.json   rivers (layer FlowingWater, OBJVAL Fluss, KLASSE <= 5 = the large ones)
       data-web/geo/places.json   towns (layer BuiltupP, the largest by population PPL inside Switzerland)
                                  and the names of the large lakes (layer NamedLocation_PLY, OBJVAL GSee)

Geometry is only simplified (Douglas-Peucker, 25 m for lakes, 60 m for rivers) and rounded to 1 m;
nothing is added. Inside / outside Switzerland: the LANDESGEBIET polygon of the same product (ICC CH).

Run in glacier-prototype/:  python3 tools/prepare_tlmregio.py
"""
import json, math, os, struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'tlmregio')
P = os.path.join(SRC, 'swissTLMRegio_Product_LV95')
OUT = os.path.join(ROOT, 'data-web', 'geo')
TOWNS = 16


def dbf(path):
    b = open(path, 'rb').read()
    n, hl, rl = struct.unpack('<IHH', b[4:12])
    fl = [(b[i:i + 11].split(b'\0')[0].decode('latin1'), b[i + 16]) for i in range(32, hl - 1, 32)]
    out = []
    for r in range(n):
        o, d = hl + r * rl + 1, {}
        for nm, ln in fl:
            d[nm] = b[o:o + ln].decode('utf-8', 'replace').strip(); o += ln
        out.append(d)
    return out


def shp(path):
    """-> list of geometries: point (x, y) or list of parts [[(x, y), ...], ...]."""
    b = open(path, 'rb').read()
    o, out = 100, []
    while o < len(b):
        clen = struct.unpack('>I', b[o + 4:o + 8])[0] * 2
        c = b[o + 8:o + 8 + clen]
        t = struct.unpack('<i', c[:4])[0]
        if t in (1, 11, 21):
            out.append(struct.unpack('<2d', c[4:20]))
        elif t in (3, 5, 13, 15, 23, 25):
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
    """closed ring: split at the vertex farthest from the first one, simplify both halves"""
    if len(ring) < 5: return ring
    k = max(range(len(ring)), key=lambda i: (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2)
    return dp(ring[:k + 1], tol)[:-1] + dp(ring[k:], tol)


def inside(pt, rings):
    x, y, c = pt[0], pt[1], False
    for ring in rings:
        for i in range(len(ring)):
            (x1, y1), (x2, y2) = ring[i - 1], ring[i]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c


def rnd(ring): return [[round(x), round(y)] for x, y in ring]


def main():
    B = os.path.join(SRC, 'swissTLMRegio_Boundaries_LV95', 'swissTLMRegio_LANDESGEBIET_LV95')
    ch = [g for g, a in zip(shp(B + '.shp'), dbf(B + '.dbf')) if a['ICC'] == 'CH']
    chr_ = [ring for g in ch for ring in g]
    xs = [p[0] for r in chr_ for p in r]; ys = [p[1] for r in chr_ for p in r]
    bb = (min(xs), min(ys), max(xs), max(ys))
    near = lambda x, y: bb[0] - 2000 < x < bb[2] + 2000 and bb[1] - 2000 < y < bb[3] + 2000

    # lakes: polygons touching Switzerland (any vertex inside the border), >= 0.05 km2
    lakes = []
    for g in shp(os.path.join(P, 'Hydrography', 'swissTLMRegio_Lake.shp')):
        if not g: continue
        A = sum(area(r) for r in g)
        if abs(A) < 5e4: continue
        if not any(near(*p) for r in g for p in r[::5]): continue
        if not any(inside(p, chr_) for r in g for p in r[::max(1, len(r) // 40)]): continue
        lakes.append({'a': round(abs(A) / 1e6, 3), 'rings': [rnd(dp_ring(r, 25)) for r in g]})
    lakes.sort(key=lambda l: -l['a'])

    # rivers: the large classes, inside or along Switzerland
    rivers = []
    FW = os.path.join(P, 'Hydrography', 'swissTLMRegio_FlowingWater')
    for g, a in zip(shp(FW + '.shp'), dbf(FW + '.dbf')):
        if not g or a['OBJVAL'] != 'Fluss' or not a['KLASSE'].isdigit() or int(a['KLASSE']) > 5: continue
        for part in g:
            if not any(inside(p, chr_) for p in part[::max(1, len(part) // 6)]): continue
            rivers.append({'n': a['NAMN'] or '', 'k': int(a['KLASSE']), 'l': rnd(dp(part, 60))})

    # towns: the main places (NamedLocation OBJVAL HOrtschaft1-3) inside Switzerland, the largest by population
    # (BuiltupP PPL; quarters of a town carry the town's population, so only the main-place names are used)
    NL = os.path.join(P, 'Names', 'swissTLMRegio_NamedLocation')
    main_names = {a['NAMN1'] for a in dbf(NL + '.dbf') if a['OBJVAL'].startswith('HOrtschaft')}
    BP = os.path.join(P, 'Miscellaneous', 'swissTLMRegio_BuiltupP')
    towns, seen = [], set()
    for g, a in sorted(zip(shp(BP + '.shp'), dbf(BP + '.dbf')), key=lambda ga: -int(ga[1]['PPL']) if ga[1]['PPL'].lstrip('-').isdigit() else 0):
        try: ppl = int(a['PPL'])
        except ValueError: continue
        if not g or ppl <= 0 or a['NAMN1'] not in main_names or a['NAMN1'] in seen: continue
        if near(*g) and inside(g, chr_):
            seen.add(a['NAMN1'])
            towns.append({'n': a['NAMN1'], 'p': ppl, 'x': round(g[0]), 'y': round(g[1])})
    towns = towns[:TOWNS]

    # lake names: name polygons (GSee) of the large lakes, label at the inside point nearest the polygon centre
    NP = os.path.join(P, 'Names', 'swissTLMRegio_NamedLocation_PLY')
    lnames = []
    for g, a in zip(shp(NP + '.shp'), dbf(NP + '.dbf')):
        if not g or a['OBJVAL'] != 'GSee': continue
        r = max(g, key=lambda r: abs(area(r)))
        A = abs(area(r))
        if A < 8e6: continue
        cx = sum(p[0] for p in r) / len(r); cy = sum(p[1] for p in r) / len(r)
        if not inside((cx, cy), [r]):
            cx, cy = min(r, key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)
        if not inside((cx, cy), chr_) and not any(inside(p, chr_) for p in r[::max(1, len(r) // 30)]): continue
        lnames.append({'n': a['NAMN1'], 'a': round(A / 1e6, 1), 'x': round(cx), 'y': round(cy)})
    lnames.sort(key=lambda l: -l['a'])

    os.makedirs(OUT, exist_ok=True)
    src = 'swisstopo swissTLMRegio 2026 (data.geo.admin.ch), LV95'
    for name, obj in (('lakes.json', {'source': src, 'layer': 'Hydrography/Lake', 'lakes': lakes}),
                      ('rivers.json', {'source': src, 'layer': 'Hydrography/FlowingWater, Fluss, KLASSE <= 5', 'rivers': rivers}),
                      ('places.json', {'source': src, 'towns_layer': 'Miscellaneous/BuiltupP (PPL = population)', 'towns': towns,
                                       'lakes_layer': 'Names/NamedLocation_PLY, GSee', 'lake_names': lnames})):
        with open(os.path.join(OUT, name), 'w') as f:
            json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        print(name, round(os.path.getsize(os.path.join(OUT, name)) / 1e3), 'kB')
    print(len(lakes), 'lakes,', len(rivers), 'river parts,', len(towns), 'towns:', ', '.join(t['n'] for t in towns))
    print('lake names:', ', '.join(f"{l['n']} ({l['a']})" for l in lnames))


if __name__ == '__main__':
    main()
