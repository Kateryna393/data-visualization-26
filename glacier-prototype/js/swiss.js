/* =========================================================================
   Switzerland model: approximate outline, glacier locations, procedural
   relief. The relief is NOT a real elevation model — it is a stylised
   stand-in (Alps in the south, Jura in the north-west, Plateau between)
   until a real DEM / boundary file is added to data/.
   ========================================================================= */

window.GL = window.GL || {};

(function () {
  const W = (GL.swiss = {});

  /* Approximate national border (lon, lat), traced by hand — replace with
     swisstopo swissBOUNDARIES3D for an accurate outline. */
  W.outline = [
    [5.956,46.132],[5.99,46.20],[6.10,46.25],[6.15,46.30],[6.12,46.40],[6.07,46.46],[6.13,46.56],[6.23,46.63],[6.43,46.76],[6.46,46.85],
    [6.44,46.93],[6.56,46.98],[6.70,47.04],[6.74,47.07],[6.86,47.16],[6.96,47.24],[7.00,47.30],[6.94,47.35],[6.88,47.37],[6.94,47.43],
    [7.00,47.49],[7.08,47.50],[7.17,47.49],[7.20,47.44],[7.38,47.43],[7.45,47.47],[7.52,47.46],[7.56,47.52],[7.59,47.59],[7.69,47.57],
    [7.80,47.56],[7.95,47.55],[8.10,47.56],[8.23,47.61],[8.41,47.58],[8.48,47.64],[8.42,47.67],[8.41,47.71],[8.50,47.78],[8.58,47.80],
    [8.68,47.79],[8.73,47.71],[8.80,47.73],[8.88,47.66],[9.03,47.68],[9.18,47.66],[9.38,47.57],[9.49,47.48],[9.56,47.50],[9.65,47.44],
    [9.61,47.36],[9.53,47.27],[9.48,47.19],[9.50,47.06],[9.61,47.06],[9.75,47.03],[9.87,47.00],[10.00,46.94],[10.10,46.86],[10.24,46.92],
    [10.38,46.99],[10.49,46.94],[10.47,46.86],[10.45,46.75],[10.49,46.62],[10.45,46.54],[10.30,46.55],[10.24,46.62],[10.16,46.50],[10.05,46.47],
    [10.13,46.23],[10.05,46.22],[9.98,46.32],[9.71,46.30],[9.55,46.31],[9.46,46.48],[9.28,46.50],[9.25,46.30],[9.11,46.15],[9.05,46.05],
    [9.08,45.92],[9.02,45.82],[8.92,45.84],[8.86,45.93],[8.80,46.00],[8.72,46.10],[8.60,46.13],[8.45,46.20],[8.44,46.30],[8.47,46.40],
    [8.38,46.45],[8.25,46.37],[8.11,46.27],[8.15,46.20],[8.03,46.15],[7.87,45.93],[7.66,45.98],[7.38,45.90],[7.17,45.87],[7.04,45.92],
    [6.88,46.05],[6.79,46.13],[6.83,46.25],[6.80,46.39],[6.62,46.44],[6.45,46.42],[6.24,46.30],[6.22,46.22],[6.18,46.17],[6.03,46.14],[5.956,46.132]
  ];

  /* Glacier locations (approximate). Values attached to them are DEMO. */
  W.glaciers = [
    ["Grosser Aletsch", 8.02, 46.45, 1.00, 0.20], ["Gorner", 7.80, 45.96, 0.62, 0.15], ["Fiescher", 8.17, 46.49, 0.42, 0.10],
    ["Unteraar", 8.23, 46.57, 0.36, 0.11], ["Rhone", 8.38, 46.62, 0.26, 0.10], ["Oberaletsch", 7.98, 46.41, 0.22, 0.08],
    ["Corbassière", 7.29, 45.97, 0.22, 0.08], ["Otemma", 7.42, 45.94, 0.18, 0.08], ["Findel", 7.87, 46.01, 0.20, 0.07],
    ["Morteratsch", 9.93, 46.41, 0.24, 0.08], ["Trift", 8.36, 46.67, 0.18, 0.07], ["Plaine Morte", 7.51, 46.38, 0.12, 0.07],
    ["Gauli", 8.18, 46.62, 0.17, 0.07], ["Zinal", 7.63, 46.06, 0.17, 0.07], ["Ferpècle", 7.57, 46.02, 0.15, 0.06],
    ["Tschierva", 9.88, 46.39, 0.10, 0.05], ["Silvretta", 10.08, 46.85, 0.08, 0.05], ["Clariden", 8.88, 46.84, 0.09, 0.05],
    ["Allalin", 7.93, 46.05, 0.12, 0.05], ["Basòdino", 8.48, 46.42, 0.06, 0.04]
  ].map(([name, lon, lat, size, r], i) => ({ id: i, name, lon, lat, size, r, named: true }));

  /* ---------- projection (degrees → world units, z up) ---------- */
  const LON0 = 8.23, LAT0 = 46.8, K = 100, COS = Math.cos((LAT0 * Math.PI) / 180);
  W.toXY = (lon, lat) => [(lon - LON0) * K * COS, (lat - LAT0) * K];
  W.toLonLat = (x, y) => [x / (K * COS) + LON0, y / K + LAT0];
  W.bbox = { lon0: 5.9, lon1: 10.55, lat0: 45.78, lat1: 47.86 };
  W.Z = 26; // vertical exaggeration (world units for height 1)

  /* ---------- seeded noise ---------- */
  function makeNoise(seed) {
    const perm = new Uint8Array(512);
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const g = (h, x, y) => ((h & 1 ? -x : x) + (h & 2 ? -y : y));
    const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
      const u = f(x), v = f(y), a = perm[X] + Y, b = perm[X + 1] + Y;
      const l1 = g(perm[a], x, y) + u * (g(perm[b], x - 1, y) - g(perm[a], x, y));
      const l2 = g(perm[a + 1], x, y - 1) + u * (g(perm[b + 1], x - 1, y - 1) - g(perm[a + 1], x, y - 1));
      return l1 + v * (l2 - l1);
    };
  }
  const nA = makeNoise(11), nB = makeNoise(29), nC = makeNoise(53);
  W.noise = { nA, nB, nC, makeNoise };
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function ridged(x, y, oct, n = nA) {
    let a = 0.5, f = 1, s = 0;
    for (let o = 0; o < oct; o++) { s += a * Math.pow(1 - Math.abs(n(x * f, y * f)), 2); a *= 0.5; f *= 2.03; }
    return s;
  }
  function fbm(x, y, oct, n = nB) { let a = 0.5, f = 1, s = 0; for (let o = 0; o < oct; o++) { s += a * n(x * f, y * f); a *= 0.5; f *= 2.1; } return s; }

  /* Main valleys (approximate polylines) — carved into the relief so the
     Alps read as Switzerland: Rhône, Rhine, Ticino, Engadin, Reuss, Aare. */
  W.valleys = [
    { w: 0.055, d: 0.55, pts: [[6.92, 46.39], [7.07, 46.12], [7.36, 46.23], [7.65, 46.30], [7.99, 46.31], [8.15, 46.42], [8.37, 46.56]] },
    { w: 0.05, d: 0.5, pts: [[9.56, 47.48], [9.53, 47.27], [9.52, 46.95], [9.40, 46.82], [9.10, 46.75], [8.75, 46.66]] },
    { w: 0.04, d: 0.45, pts: [[8.95, 46.16], [8.98, 46.30], [8.85, 46.42], [8.65, 46.53]] },
    { w: 0.035, d: 0.35, pts: [[9.75, 46.40], [9.95, 46.56], [10.20, 46.75], [10.49, 46.94]] },
    { w: 0.035, d: 0.45, pts: [[8.62, 46.95], [8.63, 46.78], [8.59, 46.64]] },
    { w: 0.035, d: 0.4, pts: [[7.62, 46.74], [7.86, 46.69], [8.20, 46.72], [8.30, 46.62]] }
  ];
  /* Main lakes (rough hand-traced shapes, for orientation only) */
  W.lakes = [
    { name: "Lake Geneva", pts: [[6.15, 46.20], [6.17, 46.27], [6.26, 46.35], [6.38, 46.42], [6.52, 46.50], [6.63, 46.515], [6.78, 46.47], [6.92, 46.42], [6.85, 46.385], [6.75, 46.40], [6.60, 46.40], [6.48, 46.375], [6.34, 46.37], [6.25, 46.30], [6.18, 46.22]] },
    { name: "Lake Neuchâtel", pts: [[6.64, 46.79], [6.80, 46.90], [6.95, 47.00], [7.05, 47.035], [7.07, 46.99], [6.93, 46.92], [6.78, 46.83], [6.66, 46.77]] },
    { name: "Lake Zurich", pts: [[8.54, 47.36], [8.60, 47.30], [8.70, 47.245], [8.82, 47.225], [8.94, 47.22], [8.92, 47.20], [8.80, 47.205], [8.68, 47.225], [8.57, 47.285], [8.52, 47.35]] },
    { name: "Lake Lucerne", pts: [[8.30, 47.05], [8.40, 47.005], [8.50, 46.995], [8.60, 46.975], [8.625, 46.90], [8.60, 46.875], [8.58, 46.955], [8.45, 46.965], [8.36, 46.99], [8.28, 47.025]] },
    { name: "Lake Thun", pts: [[7.62, 46.765], [7.70, 46.705], [7.80, 46.685], [7.775, 46.66], [7.67, 46.68], [7.60, 46.745]] },
    { name: "Lake Brienz", pts: [[7.86, 46.695], [7.96, 46.735], [8.06, 46.765], [8.04, 46.74], [7.94, 46.705], [7.87, 46.675]] },
    { name: "Lake Lugano", pts: [[8.92, 46.02], [8.98, 46.005], [9.05, 46.025], [9.00, 45.975], [8.95, 45.965], [8.90, 45.985]] }
  ];
  W.lakes.forEach((l) => { const xs = l.pts.map((p) => p[0]), ys = l.pts.map((p) => p[1]); l.bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  W.inLake = (lon, lat) => W.lakes.some((l) => lon >= l.bb[0] && lon <= l.bb[2] && lat >= l.bb[1] && lat <= l.bb[3] && d3.polygonContains(l.pts, [lon, lat]));
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (ax + t * dx), (py - (ay + t * dy)) * 1.4);
  }
  function valleyCut(lon, lat) {
    let cut = 0;
    for (const v of W.valleys) {
      let d = Infinity;
      for (let i = 0; i < v.pts.length - 1; i++) d = Math.min(d, segDist(lon, lat, v.pts[i][0], v.pts[i][1], v.pts[i + 1][0], v.pts[i + 1][1]));
      cut = Math.max(cut, v.d * Math.exp(-(d * d) / (v.w * v.w)));
    }
    return cut;
  }

  /* stylised relief, 0..1 */
  W.height = function (lon, lat, detail = 5) {
    const alpsLine = 46.86 + 0.32 * ss(8.4, 9.9, lon) - 0.05 * ss(6.6, 7.2, lon);
    const alps = ss(-0.12, 0.42, alpsLine - lat);
    // Jura: band along a line from (6.0, 46.35) to (8.3, 47.55)
    const jx = lon - 6.0, jy = lat - 46.35, L = Math.hypot(2.3, 1.2);
    const along = (jx * 2.3 + jy * 1.2) / L, across = (-jx * 1.2 + jy * 2.3) / L;
    const jura = Math.exp(-((across - 0.1) ** 2) / 0.012) * ss(-0.2, 0.2, along) * (1 - ss(2.2, 2.7, along)) * (0.55 + 0.45 * Math.sin(across * 70 + nC(lon * 3, lat * 3) * 2));
    const plateau = 0.10 + 0.06 * (fbm(lon * 3, lat * 3, 3) + 0.5);
    const r = ridged(lon * 3.2, lat * 3.2, detail);
    let peaks = 0;
    for (const g of W.glaciers) peaks += g.size * 0.35 * Math.exp(-((lon - g.lon) ** 2 + ((lat - g.lat) * 1.4) ** 2) / 0.02);
    let h = plateau + 0.16 * jura + alps * (0.18 + 0.62 * Math.pow(r, 1.25)) + peaks * alps;
    h = plateau * 0.6 + (h - plateau * 0.6) * (1 - valleyCut(lon, lat));
    if (W.lakes && W.inLake(lon, lat)) h = Math.min(h, 0.06);
    return Math.max(0, Math.min(1, h));
  };
  W.ridged = ridged; W.fbm = fbm; W.ss = ss;

  /* inside test */
  W.inside = (lon, lat) => d3.polygonContains(W.outline, [lon, lat]);

  /* additional small unnamed glaciers in the high Alps (procedural, for texture) */
  W.addMinorGlaciers = function (n) {
    let seed = 991;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = [];
    let tries = 0;
    while (out.length < n && tries++ < 5000) {
      const lon = 6.9 + r() * 3.5, lat = 45.9 + r() * 1.1;
      if (!W.inside(lon, lat)) continue;
      const h = W.height(lon, lat, 3);
      if (h < 0.42) continue;
      if (W.glaciers.some((g) => Math.hypot(g.lon - lon, (g.lat - lat) * 1.4) < g.r * 0.9)) continue;
      out.push({ id: W.glaciers.length + out.length, name: null, lon, lat, size: 0.02 + r() * 0.05, r: 0.025 + r() * 0.03, named: false });
    }
    W.glaciers = W.glaciers.concat(out);
  };
})();
