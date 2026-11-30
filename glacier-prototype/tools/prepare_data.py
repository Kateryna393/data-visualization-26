#!/usr/bin/env python3
"""
prepare_data.py - turns the original datasets in ../data into small,
browser-ready files in ../data-web.

The originals are only ever READ. Nothing in ../data is written, moved or
renamed. The script records an MD5 of every source file in the manifest so
you can check that they are unchanged.

Needs: Python 3.9+, numpy, matplotlib (only matplotlib.path, for ring tests).
Run:   python3 tools/prepare_data.py          (from glacier-prototype/)

Coordinate system for every output: CH1903+ / LV95 (EPSG:2056), metres.
  * SGI 2023, swissBOUNDARIES3D and the GLAMOS thickness files are already LV95.
  * DHM200.asc is LV03 (corner 479900 / 61900). It is shifted to LV95 by
    +2'000'000 m E / +1'000'000 m N. The true LV03->LV95 transformation
    differs from this offset by < 2 m, i.e. 1 % of one 200 m DHM cell.
"""
import os, sys, json, struct, glob, math, hashlib, time
import numpy as np
from matplotlib.path import Path

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'data')
OUT = os.path.join(ROOT, 'data-web')

# processing parameters (all written to the manifest)
P = dict(
    glacier_simplify_m=5.0,      # Douglas-Peucker tolerance for SGI outlines
    border_simplify_m=25.0,      # tolerance for the national border
    thickness_cell_m=50,         # grid that measured points are binned into
    interp_radius_m=250,         # IDW only this close to a measured cell
    interp_power=2.0,
    terrain_margin_cells=3,
)
LV03_TO_LV95 = (2_000_000.0, 1_000_000.0)


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


# ---------------------------------------------------------------- readers
def read_shp(path):
    """Minimal ESRI Shapefile reader (point / polyline / polygon, incl. Z/M)."""
    with open(path, 'rb') as f:
        b = f.read()
    assert struct.unpack('>i', b[0:4])[0] == 9994, 'not a shapefile'
    stype = struct.unpack('<i', b[32:36])[0]
    pos, recs = 100, []
    while pos + 8 <= len(b):
        _, clen = struct.unpack('>ii', b[pos:pos + 8])
        pos += 8
        end = pos + clen * 2
        st = struct.unpack('<i', b[pos:pos + 4])[0]
        if st == 0:
            recs.append(None)
        elif st in (1, 11, 21):
            recs.append(('point', struct.unpack('<dd', b[pos + 4:pos + 20])))
        elif st in (3, 13, 23, 5, 15, 25):
            nparts, npts = struct.unpack('<ii', b[pos + 36:pos + 44])
            parts = np.frombuffer(b, '<i4', nparts, pos + 44)
            p0 = pos + 44 + 4 * nparts
            pts = np.frombuffer(b, '<f8', npts * 2, p0).reshape(-1, 2).copy()
            bounds = list(parts) + [npts]
            recs.append(('poly', [pts[bounds[i]:bounds[i + 1]] for i in range(nparts)]))
        else:
            raise ValueError('shape type %d not supported' % st)
        pos = end
    return stype, recs


def read_dbf(path, enc='utf-8'):
    with open(path, 'rb') as f:
        b = f.read()
    n, hl, rl = struct.unpack('<IHH', b[4:12])
    fields, p = [], 32
    while b[p] != 0x0D:
        name = b[p:p + 11].split(b'\0')[0].decode('ascii')
        fields.append((name, chr(b[p + 11]), b[p + 16], b[p + 17]))
        p += 32
    rows = []
    for i in range(n):
        r = b[hl + i * rl: hl + (i + 1) * rl]
        if r[:1] == b'*':
            rows.append(None)
            continue
        o, row = 1, {}
        for name, t, L, d in fields:
            s = r[o:o + L].decode(enc, 'replace').strip()
            o += L
            if t in 'NF':
                try:
                    v = float(s) if s else None
                except ValueError:
                    v = None
                if v is not None and d == 0 and v.is_integer():
                    v = int(v)
            elif t == 'L':
                v = s.upper() in ('T', 'Y')
            else:
                v = s or None
            row[name] = v
        rows.append(row)
    return fields, rows


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- geometry
def signed_area(r):
    x, y = r[:, 0], r[:, 1]
    return 0.5 * float(np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]))


def close(r):
    return r if np.array_equal(r[0], r[-1]) else np.vstack([r, r[:1]])


def group_rings(rings):
    """Shapefile: outer rings clockwise, holes counter-clockwise."""
    outers, holes = [], []
    for r in rings:
        r = close(r)
        if len(r) < 4:
            continue
        (outers if signed_area(r) < 0 else holes).append(r)
    polys = [[o] for o in outers]
    for h in holes:
        for poly in polys:
            if Path(poly[0]).contains_point(h[len(h) // 2]):
                poly.append(h)
                break
        else:
            polys.append([h[::-1]])
    return polys


def dp(pts, tol):
    """Douglas-Peucker on a closed ring (iterative)."""
    n = len(pts)
    if n < 6:
        return pts
    keep = np.zeros(n, bool)
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        seg, p, q = pts[a + 1:b], pts[a], pts[b]
        d = q - p
        L = math.hypot(d[0], d[1])
        if L == 0:
            dist = np.hypot(seg[:, 0] - p[0], seg[:, 1] - p[1])
        else:
            dist = np.abs(d[0] * (seg[:, 1] - p[1]) - d[1] * (seg[:, 0] - p[0])) / L
        i = int(np.argmax(dist))
        if dist[i] > tol:
            k = a + 1 + i
            keep[k] = True
            stack += [(a, k), (k, b)]
    out = pts[keep]
    return out if len(out) >= 4 else pts


def simplify_polys(polys, tol, min_area=0.0):
    out = []
    for poly in polys:
        rings = []
        for k, r in enumerate(poly):
            s = np.round(dp(r, tol))
            if abs(signed_area(s)) <= min_area:
                if k == 0:
                    break
                continue
            # GeoJSON (RFC 7946): outer CCW, holes CW
            s = s[::-1]
            rings.append(s)
        if rings:
            out.append(rings)
    return out


def raster_evenodd(rings, xs, ys):
    """Even-odd scanline fill. xs ascending cell-centre x; ys row-centre y."""
    E = np.concatenate([np.stack([r[:-1], r[1:]], 1) for r in rings])
    x1, y1, x2, y2 = E[:, 0, 0], E[:, 0, 1], E[:, 1, 0], E[:, 1, 1]
    M = np.zeros((len(ys), len(xs)), bool)
    for j, y in enumerate(ys):
        c = ((y1 <= y) & (y2 > y)) | ((y2 <= y) & (y1 > y))
        if not c.any():
            continue
        xi = x1[c] + (y - y1[c]) * (x2[c] - x1[c]) / (y2[c] - y1[c])
        xi.sort()
        idx = np.searchsorted(xs, xi)
        for a, b in zip(idx[0::2], idx[1::2]):
            M[j, a:b] = True
    return M


def ring_list(feature_polys):
    return [r for poly in feature_polys for r in poly]


def to_coords(polys):
    return [[[[int(x), int(y)] for x, y in r] for r in poly] for poly in polys]


# ---------------------------------------------------------------- steps
def step_boundary():
    shp = os.path.join(SRC, 'boundaries', 'swissBOUNDARIES3D_1_5_TLM_LANDESGEBIET.shp')
    _, recs = read_shp(shp)
    _, rows = read_dbf(shp[:-4] + '.dbf')
    swiss, other = [], []
    for rec, row in zip(recs, rows):
        if rec is None or row is None:
            continue
        name = row.get('NAME') or ''
        polys = group_rings(rec[1])
        log('  boundary record:', name, '| rings', len(rec[1]))
        (swiss if name == 'Schweiz' else other).extend(polys)
    full = swiss  # Switzerland only (Liechtenstein excluded)
    simple = simplify_polys(full, P['border_simplify_m'], min_area=20000)
    gj = {'type': 'FeatureCollection', 'name': 'switzerland_border',
          'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:EPSG::2056'}},
          'features': [{'type': 'Feature', 'properties': {'name': 'Schweiz / Suisse / Svizzera / Svizra',
                                                          'source': 'swisstopo swissBOUNDARIES3D 1.5'},
                        'geometry': {'type': 'MultiPolygon', 'coordinates': to_coords(simple)}}]}
    write_json('boundary.geojson', gj)
    return full


def step_terrain(border_polys):
    path = os.path.join(SRC, 'terrain', 'DHM200.asc')
    hdr = {}
    with open(path) as f:
        for _ in range(6):
            k, v = f.readline().split()
            hdr[k.upper()] = float(v)
        data = np.array(f.read().split(), dtype=np.float32)
    nx, ny, cs = int(hdr['NCOLS']), int(hdr['NROWS']), hdr['CELLSIZE']
    z = data.reshape(ny, nx)
    nod = hdr['NODATA_VALUE']
    x0 = hdr['XLLCORNER'] + LV03_TO_LV95[0] + cs / 2      # centre of column 0
    ytop = hdr['YLLCORNER'] + LV03_TO_LV95[1] + cs * ny - cs / 2  # centre of row 0
    xs = x0 + cs * np.arange(nx)
    ys = ytop - cs * np.arange(ny)
    rings = ring_list(border_polys)
    allpts = np.vstack(rings)
    bx0, by0 = allpts.min(0)
    bx1, by1 = allpts.max(0)
    m = P['terrain_margin_cells']
    i0 = max(0, int(np.searchsorted(xs, bx0)) - m)
    i1 = min(nx, int(np.searchsorted(xs, bx1)) + m)
    j0 = max(0, int(np.searchsorted(-ys, -by1)) - m)
    j1 = min(ny, int(np.searchsorted(-ys, -by0)) + m)
    zc = z[j0:j1, i0:i1]
    xc, yc = xs[i0:i1], ys[j0:j1]
    mask = raster_evenodd(rings, xc, yc)
    valid = mask & (zc != nod)
    out = np.full(zc.shape, -32768, np.int16)
    out[valid] = np.round(zc[valid]).astype(np.int16)
    out.astype('<i2').tofile(os.path.join(OUT, 'terrain_200m_i16.bin'))
    meta = dict(file='terrain_200m_i16.bin', dtype='int16-le', order='row-major, north to south',
                nx=int(out.shape[1]), ny=int(out.shape[0]), cell_m=cs,
                x_first_centre=float(xc[0]), y_first_centre=float(yc[0]),
                nodata=-32768, z_min=int(out[valid].min()), z_max=int(out[valid].max()),
                masked_to='Swiss national border (swissBOUNDARIES3D)',
                source='swisstopo DHM200 (LV03 -> LV95 by +2,000,000 / +1,000,000)')
    log('  terrain', meta['nx'], 'x', meta['ny'], 'z', meta['z_min'], '..', meta['z_max'])
    return meta


def step_glaciers():
    shp = os.path.join(SRC, 'glaciers', 'SGI_2023_glaciers.shp')
    _, recs = read_shp(shp)
    _, rows = read_dbf(shp[:-4] + '.dbf')
    _, lrecs = read_shp(os.path.join(SRC, 'glaciers', 'SGI_2023_locations.shp'))
    _, lrows = read_dbf(os.path.join(SRC, 'glaciers', 'SGI_2023_locations.dbf'))
    loc = {}
    for rec, row in zip(lrecs, lrows):
        if rec and row:
            loc[row['sgi-id']] = rec[1]
    glaciers = []
    for rec, row in zip(recs, rows):
        if rec is None or row is None:
            continue
        polys = group_rings(rec[1])
        if not polys:
            continue
        glaciers.append(dict(row=row, polys=polys))
    # biggest first: makes the list and the label order meaningful
    glaciers.sort(key=lambda g: -(g['row'].get('area_km2') or 0))
    log('  glaciers', len(glaciers), '| vertices', sum(len(r) for g in glaciers for p in g['polys'] for r in p))
    for i, g in enumerate(glaciers):
        g['idx'] = i
        g['sgi'] = g['row']['sgi-id']
        g['loc'] = loc.get(g['sgi'])
    return glaciers


def parse_thickness_file(path):
    src = os.path.basename(path).rsplit('_', 1)[-1][:-4]
    cols = None
    out = {}
    with open(path, encoding='utf-8', errors='replace') as f:
        for line in f:
            if line.startswith('#'):
                if 'point_id' in line and 'thickness' in line:
                    cols = [c.strip() for c in line.lstrip('# ').rstrip('\n').split('\t')]
                continue
            p = line.rstrip('\n').split('\t')
            if len(p) < 9:
                continue
            try:
                x, y, t = float(p[3]), float(p[4]), float(p[8])
            except ValueError:
                continue
            if not (np.isfinite(t) and t >= 0 and np.isfinite(x)):
                continue
            try:
                lo, hi = float(p[9]), float(p[10])
                unc = (hi - lo) / 2 if np.isfinite(hi - lo) else np.nan
            except (ValueError, IndexError):
                unc = np.nan
            sgi = p[2].strip().replace('/', '-')
            year = p[0][:4]
            d = out.setdefault(sgi, dict(x=[], y=[], t=[], u=[], years=set()))
            d['x'].append(x); d['y'].append(y); d['t'].append(t); d['u'].append(unc)
            if year.isdigit() and not year.startswith('9999') and year != '0000':
                d['years'].add(int(year))
    return src, out


def step_thickness(glaciers):
    C = P['thickness_cell_m']
    files = sorted(glob.glob(os.path.join(SRC, 'ice_thickness', '*', '*.txt')))
    by_sgi = {}
    for k, fp in enumerate(files):
        src, d = parse_thickness_file(fp)
        for sgi, v in d.items():
            g = by_sgi.setdefault(sgi, dict(x=[], y=[], t=[], u=[], years=set(), sources=set(), files=[]))
            for key in 'xytu':
                g[key] += v[key]
            g['years'] |= v['years']
            g['sources'].add(src)
            g['files'].append(os.path.basename(fp))
        if k % 40 == 0:
            log('  thickness files read', k + 1, '/', len(files))
    npts = sum(len(v['t']) for v in by_sgi.values())
    log('  thickness: files', len(files), '| sgi ids', len(by_sgi), '| points', npts)

    sgi_index = {g['sgi']: g for g in glaciers}
    # bbox index for the spatial fallback
    bbs = np.array([[*np.vstack(ring_list(g['polys'])).min(0), *np.vstack(ring_list(g['polys'])).max(0)]
                    for g in glaciers])
    paths = {}

    def contains(g, pts):
        if g['idx'] not in paths:
            paths[g['idx']] = [Path(r) for poly in g['polys'] for r in poly]
        inside = np.zeros(len(pts), bool)
        for pth in paths[g['idx']]:
            inside ^= pth.contains_points(pts)
        return inside

    matched, unmatched, by_location = 0, [], 0
    assigned = {}
    for sgi, v in by_sgi.items():
        g = sgi_index.get(sgi)
        if g is None:
            pts = np.c_[v['x'], v['y']]
            med = np.median(pts, 0)
            cand = np.where((bbs[:, 0] <= med[0]) & (bbs[:, 2] >= med[0]) &
                            (bbs[:, 1] <= med[1]) & (bbs[:, 3] >= med[1]))[0]
            best, bestn = None, 0
            for ci in cand:
                n = int(contains(glaciers[ci], pts).sum())
                if n > bestn:
                    best, bestn = glaciers[ci], n
            if best is None:
                unmatched.append(sgi)
                continue
            g = best
            by_location += 1
        else:
            matched += 1
        a = assigned.setdefault(g['idx'], dict(x=[], y=[], t=[], u=[], years=set(), sources=set(), files=[], ids=set()))
        for key in 'xytu':
            a[key] += v[key]
        a['years'] |= v['years']
        a['sources'] |= v['sources']
        a['files'] += v['files']
        a['ids'].add(sgi)
    log('  matched by SGI id', matched, '| by location', by_location, '| unmatched', len(unmatched))

    cells = []  # ix, iy, t_dm, info
    gx0, gy0 = 2_480_000, 1_070_000  # grid origin (LV95), multiple of C
    R, pw = P['interp_radius_m'], P['interp_power']
    stats = {}
    for gi, a in assigned.items():
        g = glaciers[gi]
        x, y, t, u = (np.asarray(a[k], float) for k in 'xytu')
        ix = np.floor((x - gx0) / C).astype(np.int64)
        iy = np.floor((y - gy0) / C).astype(np.int64)
        key = ix * 100000 + iy
        uk, inv = np.unique(key, return_inverse=True)
        cnt = np.bincount(inv)
        tm = np.bincount(inv, t) / cnt
        mix, miy = uk // 100000, uk % 100000
        mcx, mcy = gx0 + (mix + .5) * C, gy0 + (miy + .5) * C
        # outline raster on the same grid
        rings = ring_list(g['polys'])
        allp = np.vstack(rings)
        i0, j0 = int(np.floor((allp[:, 0].min() - gx0) / C)), int(np.floor((allp[:, 1].min() - gy0) / C))
        i1, j1 = int(np.ceil((allp[:, 0].max() - gx0) / C)), int(np.ceil((allp[:, 1].max() - gy0) / C))
        xs = gx0 + (np.arange(i0, i1 + 1) + .5) * C
        ys = gy0 + (np.arange(j0, j1 + 1) + .5) * C
        M = raster_evenodd(rings, xs, ys)
        inside_n = int(M.sum())
        # which measured cells lie inside the 2023 outline
        li, lj = mix - i0, miy - j0
        ok = (li >= 0) & (li < M.shape[1]) & (lj >= 0) & (lj < M.shape[0])
        m_inside = np.zeros(len(uk), bool)
        m_inside[ok] = M[lj[ok], li[ok]]
        Mi = M.copy()
        Mi[lj[ok & m_inside], li[ok & m_inside]] = False  # remaining (unmeasured) cells
        uj, ui = np.nonzero(Mi)
        qx, qy = xs[ui], ys[uj]
        est = np.full(len(qx), np.nan, np.float32)
        mxy = np.c_[mcx, mcy].astype(np.float64)
        for s in range(0, len(qx), 1500):
            dx = qx[s:s + 1500, None] - mxy[None, :, 0]
            dy = qy[s:s + 1500, None] - mxy[None, :, 1]
            d = np.hypot(dx, dy)
            w = np.where(d <= R, 1.0 / np.maximum(d, C * .5) ** pw, 0.0)
            ws = w.sum(1)
            has = ws > 0
            est[s:s + 1500][has] = (w[has] @ tm) / ws[has]
        hasest = np.isfinite(est)
        n_meas_in = int(m_inside.sum())
        n_interp = int(hasest.sum())
        for k in range(len(uk)):
            cells.append((int(mix[k]), int(miy[k]), int(round(tm[k] * 10)), (gi << 2) | (0 if m_inside[k] else 1)))
        for k in np.nonzero(hasest)[0]:
            cells.append((int(i0 + ui[k]), int(j0 + uj[k]), int(round(float(est[k]) * 10)), (gi << 2) | 2))
        un = u[np.isfinite(u)]
        stats[gi] = dict(
            th_points=int(len(t)), th_cells=int(len(uk)),
            th_mean=round(float(t.mean()), 1), th_median=round(float(np.median(t)), 1),
            th_max=round(float(t.max()), 1),
            th_unc=round(float(un.mean()), 1) if len(un) else None,
            th_years=sorted(a['years']), th_sources=sorted(a['sources']),
            th_ids=sorted(a['ids']), th_files=sorted(set(a['files'])),
            cov_measured=round(n_meas_in / inside_n, 4) if inside_n else 0,
            cov_interp=round(n_interp / inside_n, 4) if inside_n else 0,
            cov_none=round(1 - (n_meas_in + n_interp) / inside_n, 4) if inside_n else 1,
            th_cells_outside_2023=int((~m_inside).sum()))
    arr = np.array(cells, dtype=np.int32)
    assert arr[:, :3].max() < 32768 and arr[:, 3].max() < 32768
    arr.astype('<i2').tofile(os.path.join(OUT, 'thickness_cells_i16.bin'))
    tmax = float(arr[:, 2].max()) / 10
    meas = arr[(arr[:, 3] & 3) != 2, 2] / 10
    meta = dict(file='thickness_cells_i16.bin', dtype='int16-le', record='[ix, iy, thickness_dm, info]',
                info='glacier_index << 2 | kind ; kind 0 = measured (inside SGI 2023 outline), '
                     '1 = measured but outside the 2023 outline (ice since lost / survey older), '
                     '2 = interpolated estimate (IDW from measured cells within interp_radius_m)',
                grid_origin_lv95=[gx0, gy0], cell_m=C, cells=int(len(arr)),
                thickness_max_m=tmax, measured_p99_m=float(np.percentile(meas, 99)),
                points_total=int(npts), glaciers_with_measurements=len(assigned),
                unmatched_ids=sorted(unmatched))
    log('  thickness cells', len(arr), '| glaciers with data', len(assigned), '| max', tmax)
    return stats, meta


def step_glacier_geojson(glaciers, stats):
    feats = []
    keep = ['name', 'area_km2', 'length_km', 'masl_min', 'masl_med', 'masl_mean', 'masl_max',
            'slope_deg', 'aspect_deg', 'year_acq', 'year_rel']
    nv = 0
    for g in glaciers:
        polys = simplify_polys(g['polys'], P['glacier_simplify_m'], min_area=25)
        if not polys:
            polys = simplify_polys(g['polys'], 0.5)
        nv += sum(len(r) for p in polys for r in p)
        props = {'idx': g['idx'], 'sgi': g['sgi']}
        for k in keep:
            v = g['row'].get(k)
            props[k] = round(v, 3) if isinstance(v, float) else v
        if g['loc']:
            props['label'] = [round(g['loc'][0]), round(g['loc'][1])]
        s = stats.get(g['idx'])
        props['thickness'] = s  # None = no thickness measurement for this glacier
        feats.append({'type': 'Feature', 'properties': props,
                      'geometry': {'type': 'MultiPolygon', 'coordinates': to_coords(polys)}})
    gj = {'type': 'FeatureCollection', 'name': 'sgi_2023_glaciers',
          'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:EPSG::2056'}},
          'features': feats}
    write_json('glaciers_sgi2023.geojson', gj)
    log('  glacier geojson vertices', nv)


def step_massbalance():
    path = os.path.join(SRC, 'mass_balance', 'massbalance_swisswide_2026_r2026.csv')
    lines = open(path, encoding='utf-8', errors='replace').read().splitlines()
    h = next(i for i, l in enumerate(lines) if l.startswith('catchment,year'))
    cite = ' '.join(l.strip() for l in lines[:h] if l.strip())
    out = {}
    num = lambda s: None if s.strip() in ('', 'None', 'NaN') else float(s)
    for l in lines[h + 2:]:
        p = l.split(',')
        if len(p) < 6:
            continue
        out.setdefault(p[0], []).append([int(p[1]), num(p[2]), num(p[3]), num(p[4]), num(p[5])])
    write_json('massbalance_swisswide.json', {
        'columns': ['year', 'area_km2', 'massbalance_m_we_a', 'volume_km3', 'volume_change_pct'],
        'note': 'None in the source is written as null.', 'citation': cite, 'catchments': out})
    log('  mass balance catchments', len(out))


def write_json(name, obj):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    log('  wrote', name, round(os.path.getsize(os.path.join(OUT, name)) / 1e6, 2), 'MB')


def main():
    os.makedirs(OUT, exist_ok=True)
    sources = sorted(p for p in glob.glob(os.path.join(SRC, '**', '*'), recursive=True) if os.path.isfile(p))
    before = {os.path.relpath(p, ROOT): md5(p) for p in sources}
    log('boundary');   border = step_boundary()
    log('terrain');    terrain = step_terrain(border)
    log('glaciers');   glaciers = step_glaciers()
    log('thickness');  stats, thick = step_thickness(glaciers)
    log('geojson');    step_glacier_geojson(glaciers, stats)
    log('massbalance'); step_massbalance()
    after = {os.path.relpath(p, ROOT): md5(p) for p in sources}
    assert before == after, 'a source file changed during processing!'
    write_json('manifest.json', dict(
        generated=time.strftime('%Y-%m-%d %H:%M'), crs='EPSG:2056 (CH1903+ / LV95), metres',
        params=P, terrain=terrain, thickness=thick,
        files=dict(border='boundary.geojson', glaciers='glaciers_sgi2023.geojson',
                   massbalance='massbalance_swisswide.json'),
        sources_md5=before))
    log('done - originals unchanged (md5 verified)')


if __name__ == '__main__':
    main()
