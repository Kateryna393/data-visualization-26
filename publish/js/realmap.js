// Real-data glacier map (Three.js) - light cinematic version: white rock, ice-blue glaciers.
// Every input comes from ../data-web, produced by tools/prepare_data.py from
// the original swisstopo / GLAMOS files. Coordinates: LV95 (EPSG:2056).
// Scene units: 1 unit = 1 km; x = east, -z = north, y = elevation x VE.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/orbit-controls.js';
import { EffectComposer } from 'three/addons/postprocessing/effect-composer.js';
import { RenderPass } from 'three/addons/postprocessing/render-pass.js';
import { ShaderPass } from 'three/addons/postprocessing/shader-pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/unreal-bloom-pass.js';

const VE = 2.0;                       // vertical exaggeration (relief and ice alike): enough to read the form, close to natural proportions
// low raking light from the west (about 22 degrees high): long shadows to the east carve the
// ridges and valleys; the camera looks from the south-south-west, so the light comes from the side
const SUN = new THREE.Vector3(-0.90, 0.40, 0.14).normalize();
const SUN_GLSL = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
const DATA = 'data-web/';
// theme: dark grey (default) or light; set on <body> by the inline script in index.html
// (?theme=light / ?theme=dark, remembered in localStorage)
const DARK = document.body.classList.contains('dark');
// BLOCK (?theme=block, the default): black page, matte grey relief,
// near-white ice, white type on thin lines. Built on the dark theme.
const BLK = DARK && document.body.classList.contains('block');
// block look: black, greys and white, with ONE accent - signal orange - for loss and warmth only
// editorial palette: page #17191C, terrain ~#62666D, remaining ice #A4C9DE, ice loss #E8739A (pink), text #F2F1ED
const ACC = '#ee6a3a', ACC_RGB = [0.933, 0.416, 0.227];   // ice loss in the DATA (charts, figures, triangle): orange #EE6A3A, the same as on the map (ex170; #FF5E26 in ex169; terracotta #D88968 in ex158; was Iceberg Cyan #25B8D9)
const ICE_HEX = '#7d98ab', INKC = '#e5e4e2';   // light ink: the chart sits on the dark lower band
// white theme (default): a light relief in the tradition of Swiss cartography (Imhof): pale paper,
// warm lit slopes and cool blue-grey shadows, contrast growing with altitude; the glaciers in clear blue
const WHITE = !DARK && document.body.classList.contains('white');
// IDEA B (?theme=points): sculptural white relief emerging from a deep black sky with a fine Swiss border line,
// paired with physically retreating valley-tongue glaciers in optical blue glass and liquid crimson-pink melt flow.
const POINTS = !DARK && !WHITE && document.body.classList.contains('points');
const ICE_UNIT = 0.0001;           // km³ of ice per dot (= 100 000 m³)
// embed mode (story.html): the map is a live background, driven by the page around it;
// no dock, no own input, a lower camera with more sky
const EMBED = new URLSearchParams(location.search).has('embed');
// the opening (hero) plays every time the page is opened; scrolling leaves it at once. Not in embeds, not when coming
// back from a block page (?glacier=), not with reduced motion, and not with ?intro=0. Decided at once so the interface
// is hidden from the first frame (no flash).
const INTRO_WILL = (() => {
  const q = new URLSearchParams(location.search);
  if (!BLK || EMBED || q.has('glacier') || q.get('intro') === '0') return false;
  return !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
})();
if (INTRO_WILL) document.body.classList.add('intro');
if (EMBED) document.body.classList.add('embed');
const BG = POINTS ? new THREE.Color(0.420, 0.428, 0.445) : BLK ? new THREE.Color(0.051, 0.055, 0.059) : DARK ? new THREE.Color(0.150, 0.158, 0.170) : WHITE ? new THREE.Color(0.935, 0.936, 0.932) : new THREE.Color(0.815, 0.826, 0.840);
// Sky: in POINTS mode slate above, a long soft fall into a pale silver mist at the horizon, with a
// faint diffuse glow of light low in the sky behind the mountains (decoration);
// t = screen height (0 bottom, 1 top).
const SKY_GLSL = /* glsl */`
  vec3 skyAt(float t) {
    // OBSIDIAN CHROME (the user's palette): Onyx #0A0A0A at the bottom (behind the chart) -> Blue Slate #536878 ->
    // Alabaster Grey #E5E4E2 at the top, soft transitions as in the palette image
    vec3 a = vec3(0.067, 0.165, 0.271);   // #112A45 Arctic Navy (Greenland palette)
    vec3 b = vec3(0.325, 0.408, 0.471);   // #536878 blue slate
    vec3 c = vec3(0.898, 0.894, 0.886);   // #E5E4E2 alabaster grey
    return t < 0.46 ? mix(a, b, smoothstep(0.0, 0.46, t)) : mix(b, c, smoothstep(0.46, 0.92, t));
  }
  float skH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float skN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skH(i), skH(i + vec2(1.0, 0.0)), f.x), mix(skH(i + vec2(0.0, 1.0)), skH(i + vec2(1.0, 1.0)), f.x), f.y); }
  float skF(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * skN(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
  vec3 skyFull(vec2 fc, float H, float t) {
    vec3 c = skyAt(fc.y / H);
    vec2 gq = vec2((fc.x / max(H, 1.0)) - 0.55, (fc.y / max(H, 1.0)) - 0.28);
    c += vec3(0.898, 0.894, 0.886) * exp(-dot(gq, gq) * 6.0) * 0.03;   // a faint alabaster light in the sky
    return c;
  }`;
const $ = (id) => document.getElementById(id);

// thickness colour ramp (m) - pale thin ice -> deep blue thick ice
const RAMP = [[0, '#9ecae1'], [150, '#74add1'], [300, '#4575b4'], [450, '#2c5aa0'], [600, '#16386e']];   // five stops spread evenly over 0-600 m
const RAMP_MAX = 600;
const rampRGB = RAMP.map(([v, c]) => [v, new THREE.Color(c)]);
function rampColor(t, out = new THREE.Color()) {
  if (t <= rampRGB[0][0]) return out.copy(rampRGB[0][1]);
  for (let i = 1; i < rampRGB.length; i++) {
    if (t <= rampRGB[i][0]) {
      const [a, ca] = rampRGB[i - 1], [b, cb] = rampRGB[i];
      return out.copy(ca).lerp(cb, (t - a) / (b - a));
    }
  }
  return out.copy(rampRGB[rampRGB.length - 1][1]);
}
const css = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;

// ------------------------------------------------------------------ state
const S = {
  layers: { measured: true, interp: true, nodata: true, lost: true },
  mode3d: true, selected: null, hover: null, fly: null, detail: null,
  mode: 'model',            // 'model' = ice through time, 'meas' = measured snapshot
  year: 2026, target: 2026, playing: false, shownYear: null,
  compare: false, cmp: 1915,    // comparison year: the shell shows the ice lost since then
  climate: false,           // Climate mode: the map is tinted by the Swiss-mean summer temperature anomaly
  paused: false,            // embed: nothing is drawn while the story page covers the map
};
const Y0 = 1915, Y1 = 2026;
let ICE, iceCells, MB, Hice;   // ice model meta, Int16 cells, mass balance, ice grid on the 200 m terrain
let T, E0, N0, H;          // terrain meta, scene origin (LV95), Int16 heights
let G = [];                 // glaciers
let cells;                  // Int16Array thickness cells
let thMeta;
let CLIMATE = [];            // optional temperature series (data-web/climate.json lists them)
const TSER = () => CLIMATE.find((c) => c.id === 'ch_summer');
function tempAt(y) {
  const t = TSER(); if (!t) return null;
  const r = t.values.find((v) => v[0] === y);
  return r && r[1] != null ? r : null;
}
const CLIM_STOPS = BLK
  // ex168: a climate scale of its own, apart from the terracotta of ice loss: cold grey-blue #6a9bc3 / #9cb8cc,
  // a quiet neutral #b8c2c9 at 0, deep crimson #a61c2e and dark ruby #7d1322 for hot summers; no orange or peach
  ? [[-2.5, [0.416, 0.608, 0.765]], [-1, [0.612, 0.722, 0.800]], [0, [0.722, 0.761, 0.788]], [3, [0.651, 0.110, 0.180]], [5, [0.490, 0.075, 0.133]]]
  : [[-2, [0.20, 0.42, 0.74]], [-1, [0.43, 0.63, 0.83]], [0, [0.56, 0.58, 0.61]],
  [1.5, [0.91, 0.64, 0.42]], [3, [0.87, 0.41, 0.25]], [5, [0.70, 0.15, 0.14]]];
function climRGB(a) {
  const S0 = CLIM_STOPS;
  if (a <= S0[0][0]) return S0[0][1];
  for (let i = 1; i < S0.length; i++) if (a <= S0[i][0]) {
    const [x0, c0] = S0[i - 1], [x1, c1] = S0[i], k = (a - x0) / (x1 - x0);
    return c0.map((v, j) => v + (c1[j] - v) * k);
  }
  return S0[S0.length - 1][1];
}

// ------------------------------------------------------------------ loading
const loadBar = $('load-bar'), loadTxt = $('load-txt');
// loading bar as a timeline 1915 -> 2026: the fill, the glowing knob and the year above it follow the share loaded
// (decoration only: the year here is the loading progress, not data)
function setLoad(p) {
  p = Math.max(0, Math.min(1, p));
  loadBar.style.width = (p * 100) + '%';
  const k = $('load-knob'); if (k) k.style.left = (p * 100) + '%';
  const y = $('load-year'); if (y) y.textContent = Math.round(1915 + p * 111);
}
async function load() {
  const steps = [
    ['manifest.json', 'json', 'Reading manifest…'],
    ['terrain_ext.json', 'json', 'Reading relief grid…'],
    ['terrain_ext_200m_i16.bin', 'buf', 'Loading DHM200 relief…'],
    ['terrain_200m_i16.bin', 'buf', 'Loading national border mask…'],
    ['boundary.geojson', 'json', 'Loading national border…'],
    ['glaciers_sgi2023.geojson', 'json', 'Loading SGI 2023 outlines…'],
    ['thickness_cells_i16.bin', 'buf', 'Loading GLAMOS thickness…'],
    ['massbalance_swisswide.json', 'json', 'Loading mass balance…'],
    ['ice_model.json', 'json', 'Loading ice model…'],
    ['ice_model_100m_i16.bin', 'buf', 'Loading ice model…'],
  ];
  const out = [];
  for (let i = 0; i < steps.length; i++) {
    const [f, kind, txt] = steps[i];
    loadTxt.textContent = txt;
    const r = await fetch(DATA + f);
    if (!r.ok) throw new Error(f + ' ' + r.status);
    out.push(kind === 'json' ? await r.json() : await r.arrayBuffer());
    setLoad((i + 1) / steps.length * 0.7);   // the data files: 0 -> 70 %
  }
  return out;
}

// ------------------------------------------------------------------ coordinates
const sx = (E) => (E - E0) / 1000;
const sz = (N) => (N0 - N) / 1000;
const lvE = (x) => x * 1000 + E0;
const lvN = (z) => N0 - z * 1000;

function hRaw(c, r) {
  if (c < 0 || r < 0 || c >= T.nx || r >= T.ny) return NaN;
  const v = H[r * T.nx + c];
  return v === -32768 ? NaN : v;
}
const crw = (t) => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
function hBic(fc, fr) {
  const c = Math.floor(fc), r = Math.floor(fr), wx = crw(fc - c), wy = crw(fr - r);
  let s = 0;
  for (let j = 0; j < 4; j++) {
    let row = 0;
    for (let i = 0; i < 4; i++) {
      const v = hRaw(c - 1 + i, r - 1 + j);
      if (isNaN(v)) return NaN;
      row += v * wx[i];
    }
    s += row * wy[j];
  }
  return s;
}
function heightAt(E, N) {
  const fc = (E - T.x_first_centre) / T.cell_m, fr = (T.y_first_centre - N) / T.cell_m;
  const hb = hBic(fc, fr);
  if (!isNaN(hb)) return hb;
  const c = Math.floor(fc), r = Math.floor(fr), dx = fc - c, dy = fr - r;
  const a = hRaw(c, r), b = hRaw(c + 1, r), d = hRaw(c, r + 1), e = hRaw(c + 1, r + 1);
  let s = 0, w = 0;
  if (!isNaN(a)) { s += a * (1 - dx) * (1 - dy); w += (1 - dx) * (1 - dy); }
  if (!isNaN(b)) { s += b * dx * (1 - dy); w += dx * (1 - dy); }
  if (!isNaN(d)) { s += d * (1 - dx) * dy; w += (1 - dx) * dy; }
  if (!isNaN(e)) { s += e * dx * dy; w += dx * dy; }
  return w > 1e-6 ? s / w : NaN;
}
const ySc = (m) => m / 1000 * VE;
function heightNear(E, N) {
  let h = heightAt(E, N);
  if (!isNaN(h)) return h;
  for (let r = 1; r <= 3 && isNaN(h); r++) {
    let best = NaN;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const v = heightAt(E + di * T.cell_m, N + dj * T.cell_m);
      if (!isNaN(v) && !(v <= best)) best = v;
    }
    h = best;
  }
  return h;
}
function surfaceY(E, N, fallback = 0) {
  const h = heightNear(E, N);
  return isNaN(h) ? fallback : ySc(h);
}

// ------------------------------------------------------------------ geography (block look): lakes, rivers, towns
// swisstopo swissTLMRegio 2026, prepared by tools/prepare_tlmregio.py (data-web/geo/). Lakes lie flat at the
// level of their shore in the DHM200, rivers follow the relief, towns and lake names are white type on the black.
const GEO = { labels: [], el: null, show: false };
async function buildGeography() {
  let lakes, rivers, places;
  try {
    [lakes, rivers, places] = await Promise.all(['lakes', 'rivers', 'places'].map((n) => fetch(`${DATA}geo/${n}.json`).then((r) => r.json())));
  } catch (e) { console.warn('geography not loaded', e); return; }
  const lakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.44, 0.50, 0.54), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const shoreMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.30, 0.32, 0.35), transparent: true, opacity: 0.0 });
  const lakeGroup = new THREE.Group();
  for (const L of lakes.lakes) {
    const outer = L.rings[0];
    const hs = outer.map(([E, N]) => heightAt(E, N)).filter((h) => !Number.isNaN(h)).sort((a, b) => a - b);
    if (!hs.length) continue;
    const level = hs[Math.floor(hs.length * 0.15)];   // the shore of a lake: its flat surface in the DHM200
    const y = ySc(level) + 0.012;
    const v2 = (ring) => ring.slice(0, ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? -1 : undefined).map(([E, N]) => new THREE.Vector2(sx(E), sz(N)));
    const contour = v2(outer), holes = L.rings.slice(1).map(v2);
    if (contour.length < 3) continue;
    const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    const all = contour.concat(...holes);
    const pos = new Float32Array(all.length * 3);
    all.forEach((p, i) => { pos[i * 3] = p.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = p.y; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(tris.flat());
    lakeGroup.add(new THREE.Mesh(g, lakeMat));
    if (L.a >= 1) {
      const sg = new THREE.BufferGeometry().setFromPoints(contour.map((p) => new THREE.Vector3(p.x, y + 0.002, p.y)));
      lakeGroup.add(new THREE.LineLoop(sg, shoreMat));
    }
  }
  scene.add(lakeGroup);
  // rivers: draped on the relief, points every <= 400 m
  const rv = [[], []];
  for (const R of rivers.rivers) {
    const big = R.k <= 4 ? 0 : 1, out = rv[big];
    for (let i = 1; i < R.l.length; i++) {
      const [E1, N1] = R.l[i - 1], [E2, N2] = R.l[i];
      const n = Math.max(1, Math.ceil(Math.hypot(E2 - E1, N2 - N1) / 400));
      for (let k = 0; k < n; k++) {
        const a = k / n, b = (k + 1) / n;
        const Ea = E1 + (E2 - E1) * a, Na = N1 + (N2 - N1) * a, Eb = E1 + (E2 - E1) * b, Nb = N1 + (N2 - N1) * b;
        const ha = heightNear(Ea, Na), hb = heightNear(Eb, Nb);
        if (Number.isNaN(ha) || Number.isNaN(hb)) continue;
        out.push(sx(Ea), ySc(ha) + 0.02, sz(Na), sx(Eb), ySc(hb) + 0.02, sz(Nb));
      }
    }
  }
  rv.forEach((arr, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(0.48, 0.55, 0.60), transparent: true, opacity: i ? 0.25 : 0.45 })));
  });
  // labels
  GEO.el = document.createElement('div');
  GEO.el.className = 'geo-labels';
  GEO.el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(GEO.el);
  const add = (o) => {
    const el = document.createElement('div');
    el.className = 'geo-lab ' + o.kind;
    el.innerHTML = o.kind === 'town' ? `<i></i><span>${o.n}</span>` : `<span>${o.n}</span>`;
    GEO.el.appendChild(el);
    const h = heightNear(o.x, o.y);
    GEO.labels.push(Object.assign(o, { el, y3: Number.isNaN(h) ? 0.3 : ySc(h) + 0.03, w: o.n.length * (o.kind === 'town' ? 6.6 : 6.2) + 14 }));
  };
  places.towns.forEach((t, i) => add({ kind: 'town', n: t.n, x: t.x, y: t.y, rank: i }));
  places.lake_names.forEach((l, i) => add({ kind: 'lake', n: l.n, x: l.x, y: l.y, rank: i + 0.5 }));
  GEO.labels.sort((a, b) => a.rank - b.rank);
}
const gv = new THREE.Vector3();
function drawGeoLabels() {
  if (GEO.el) GEO.el.style.display = GEO.show ? '' : 'none';
  if (!GEO.show) return;
  const W = canvas.clientWidth, Hh = canvas.clientHeight, d = controls.getDistance();
  const blocks = ['bk-head', 'bk-read', 'dock', 'v-timeline', 'tri-card'].map((id) => $(id)).filter((e) => e && !e.hidden && e.getClientRects().length).map((e) => e.getBoundingClientRect());
  const placed = [];
  const showTowns = d > 70, showLakes = d > 45;
  for (const L of GEO.labels) {
    let vis = L.kind === 'town' ? showTowns : showLakes;
    if (vis) {
      gv.set(sx(L.x), L.y3, sz(L.y)).project(camera);
      vis = gv.z < 1 && Math.abs(gv.x) < 1 && Math.abs(gv.y) < 1;
      if (vis) {
        const px = (gv.x * 0.5 + 0.5) * W, py = (-gv.y * 0.5 + 0.5) * Hh;
        const r = L.kind === 'town' ? { l: px - 4, t: py - 8, w: L.w, h: 16 } : { l: px - L.w / 2, t: py - 8, w: L.w, h: 16 };
        if (placed.some((q) => r.l < q.l + q.w && r.l + r.w > q.l && r.t < q.t + q.h && r.t + r.h > q.t)) vis = false;
        else if (blocks.some((b) => r.l < b.right && r.l + r.w > b.left && r.t < b.bottom && r.t + r.h > b.top)) vis = false;
        else { placed.push(r); L.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; }
      }
    }
    L.el.style.opacity = vis ? 1 : 0;
  }
}

// ------------------------------------------------------------------ swissALTI3D (finer relief where available)
const A = { meta: null, lv: [], gW: 0, gN: 0, K: 8 };
const ALTI_RES = [25, 50, 100];
const ALTI_VER = 'all-glaciers-1';   // ex202b: bump when data-web/alti3d is rebuilt, so browsers fetch the new tiles
async function altiLoadIndex() {
  try {
    const r = await fetch(DATA + 'alti3d/index.json?v=' + ALTI_VER, { cache: 'no-cache' });   // ex202b: never the old index from the browser cache
    if (!r.ok) return;
    const m = await r.json();
    A.meta = m; A.K = m.tile_km;
    A.gW = Math.min(...m.tiles.map((t) => t[0])) * 1000;
    A.gN = (Math.max(...m.tiles.map((t) => t[1])) + m.tile_km) * 1000;
    A.lv = m.levels.map((l) => ({ cs: l.cell_m, per: l.cells_per_tile, tiles: new Map(), pending: new Map() }));
    // ex202: the 2 m relief now covers every glacier (tools/prepare_alti3d_all.py); each tile carries a mask of
    // the 1 km squares with data, so the map knows exactly where it is (not five rectangles any more)
    if (m.tiles.some((t) => typeof t[2] === 'string')) {
      const [w, s, e, n] = m.coverage_lv95;
      A.cW = w / 1000; A.cS = s / 1000; A.cNx = (e - w) / 1000; A.cNy = (n - s) / 1000;
      A.cov = new Uint8Array(A.cNx * A.cNy);
      for (const [te, tn, hex] of m.tiles) {
        const bits = BigInt('0x' + hex);
        for (let b = 0; b < 64; b++) if ((bits >> BigInt(b)) & 1n) {
          const ce = te + (b % 8), cn = tn + 7 - Math.floor(b / 8);
          A.cov[(cn - A.cS) * A.cNx + (ce - A.cW)] = 1;
        }
      }
    }
  } catch (e) { A.meta = null; }
}
function altiLoadTiles(k, E0w, N0w, E1w, N1w) {
  if (!A.meta) return Promise.resolve();
  const L = A.lv[k], jobs = [];
  for (const [e, n] of A.meta.tiles) {
    if (e * 1000 > E1w || (e + A.K) * 1000 < E0w || n * 1000 > N1w || (n + A.K) * 1000 < N0w) continue;
    const key = e + '_' + n;
    if (L.tiles.has(key)) continue;
    if (!L.pending.has(key)) {
      L.pending.set(key, fetch(`${DATA}alti3d/l${k}/${key}.bin?v=${ALTI_VER}`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => { if (b) L.tiles.set(key, new Uint16Array(b)); L.pending.delete(key); })
        .catch(() => L.pending.delete(key)));
    }
    jobs.push(L.pending.get(key));
  }
  return Promise.all(jobs);
}
function altiHas(k, E0w, N0w, E1w, N1w) {
  const L = A.lv[k];
  if (!A.meta || !L) return true;
  for (const [e, n] of A.meta.tiles) {
    if (e * 1000 > E1w || (e + A.K) * 1000 < E0w || n * 1000 > N1w || (n + A.K) * 1000 < N0w) continue;
    if (!L.tiles.has(e + '_' + n)) return false;
  }
  return true;
}
function altiCell(L, ci, ri) {
  if (ci < 0 || ri < 0) return NaN;
  const tc = Math.floor(ci / L.per), tr = Math.floor(ri / L.per);
  const t = L.tiles.get((A.gW / 1000 + tc * A.K) + '_' + (A.gN / 1000 - (tr + 1) * A.K));
  if (!t) return NaN;
  const v = t[(ri - tr * L.per) * L.per + ci - tc * L.per];
  return v ? v / 10 : NaN;
}
function altiAt(k, E, N) {
  const L = A.lv[k];
  if (!L) return NaN;
  const fc = (E - A.gW) / L.cs - 0.5, fr = (A.gN - N) / L.cs - 0.5;
  const c = Math.floor(fc), r = Math.floor(fr), dx = fc - c, dy = fr - r;
  const a = altiCell(L, c, r), b = altiCell(L, c + 1, r), d = altiCell(L, c, r + 1), e = altiCell(L, c + 1, r + 1);
  return (a * (1 - dx) + b * dx) * (1 - dy) + (d * (1 - dx) + e * dx) * dy;
}
// the 2 m relief exists only in the detail areas (Aletsch pilot + the big glaciers): full weight
// 2 km inside an area, fading to the DHM200 at its edge
function altiAreas() { return A.meta ? (A.meta.areas && A.meta.areas.length ? A.meta.areas.map((a) => a.lv95) : [A.meta.coverage_lv95]) : []; }
function altiKm(ce, cn) {
  const i = ce - A.cW, j = cn - A.cS;
  return i >= 0 && j >= 0 && i < A.cNx && j < A.cNy && A.cov[j * A.cNx + i] === 1;
}
// is there 2 m relief anywhere in this box?
function altiCovers(E0, N0, E1, N1) {
  if (!A.cov) return altiAreas().some((cov) => !(E1 < cov[0] + 150 || E0 > cov[2] - 150 || N1 < cov[1] + 150 || N0 > cov[3] - 150));
  for (let cn = Math.floor(N0 / 1000); cn <= Math.floor(N1 / 1000); cn++)
    for (let ce = Math.floor(E0 / 1000); ce <= Math.floor(E1 / 1000); ce++) if (altiKm(ce, cn)) return true;
  return false;
}
function altiW(E, N) {
  if (A.cov) {
    // full weight 800 m inside the covered 1 km squares, fading to the DHM200 towards their edge
    const ce = Math.floor(E / 1000), cn = Math.floor(N / 1000);
    if (!altiKm(ce, cn)) return 0;
    let d = 1e9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((di || dj) && !altiKm(ce + di, cn + dj)) {
        const x0 = (ce + di) * 1000, y0 = (cn + dj) * 1000;
        const dx = Math.max(x0 - E, 0, E - x0 - 1000), dy = Math.max(y0 - N, 0, N - y0 - 1000);
        d = Math.min(d, Math.hypot(dx, dy));
      }
    }
    return smoothstep(100, 800, d);
  }
  let k = 0;
  for (const [w, s, e, n] of altiAreas()) k = Math.max(k, smoothstep(150, 2000, Math.min(E - w, e - E, N - s, n - N)));
  return k;
}
let PHOTO = null;
async function loadPhoto() {
  try {
    const r = await fetch(DATA + 'swissimage/index.json');
    if (!r.ok) return;
    PHOTO = await r.json();
    const tex = await new THREE.TextureLoader().loadAsync(DATA + 'swissimage/' + PHOTO.file);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    photoU.value = tex; photoOn.value = 1;
    photoTex.set(PHOTO.file, tex); photoCur = PHOTO.file;
  } catch (e) { PHOTO = null; console.warn('orthophoto not loaded', e); }
}
function setPhotoBounds() {
  if (!PHOTO) return;
  const [w, s, e, n] = PHOTO.bounds_lv95;
  photoB.value.set(sx(w), sz(n), sx(e), sz(s));
}
// all orthophotos: the Aletsch pilot (top level of index.json) + index.json "areas"
function photoAreas() { return PHOTO ? [{ file: PHOTO.file, bounds_lv95: PHOTO.bounds_lv95 }, ...(PHOTO.areas || [])] : []; }
function photoFor(bb) {      // the photo that holds the whole box (else the one holding its centre)
  const [bw, bs, be, bn] = bb, cx = (bw + be) / 2, cy = (bs + bn) / 2, P = photoAreas();
  return P.find(({ bounds_lv95: [w, s, e, n] }) => bw >= w && be <= e && bs >= s && bn <= n)
    || P.find(({ bounds_lv95: [w, s, e, n] }) => cx >= w && cx <= e && cy >= s && cy <= n) || null;
}
const photoTex = new Map();
let photoCur = null;
function usePhotoFor(bb) {
  const a = photoFor(bb);
  if (!a || a.file === photoCur) return;
  photoCur = a.file;
  const apply = (tex) => {
    if (photoCur !== a.file) return;
    const [w, s, e, n] = a.bounds_lv95;
    photoU.value = tex; photoB.value.set(sx(w), sz(n), sx(e), sz(s)); photoOn.value = 1; changed();
  };
  if (photoTex.has(a.file)) return apply(photoTex.get(a.file));
  new THREE.TextureLoader().loadAsync(DATA + 'swissimage/' + a.file).then((tex) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    photoTex.set(a.file, tex); apply(tex);
  }).catch((e) => console.warn('orthophoto not loaded', a.file, e));
}
function hDetail(E, N, k) {
  let h = heightAt(E, N);
  if (k >= 0) {
    const w = altiW(E, N);
    if (w > 0) {
      const a = altiAt(k, E, N);
      if (!isNaN(a)) h = isNaN(h) ? a : h + (a - h) * w;
    }
  }
  return h;
}
function blendAltiIntoDHM(f) {
  if (!A.meta || !A.lv[2] || !A.lv[2].tiles.size) return;
  const [w, s, e, n] = A.meta.coverage_lv95, cs = T.cell_m;
  const c0 = Math.max(0, Math.floor((w - T.x_first_centre) / cs)), c1 = Math.min(T.nx - 1, Math.ceil((e - T.x_first_centre) / cs));
  const r0 = Math.max(0, Math.floor((T.y_first_centre - n) / cs)), r1 = Math.min(T.ny - 1, Math.ceil((T.y_first_centre - s) / cs));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const i = r * T.nx + c, E = T.x_first_centre + c * cs, N = T.y_first_centre - r * cs;
    const k = altiW(E, N);
    if (k <= 0 || isNaN(f[i])) continue;
    const a = altiAt(2, E, N);
    if (!isNaN(a)) f[i] += (a - f[i]) * k;
  }
}

// ------------------------------------------------------------------ renderer
const canvas = $('scene');
const PR_MAX = 1.5;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
renderer.setPixelRatio(Math.min(PR_MAX, window.devicePixelRatio));
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene();
scene.background = null;
const FOV = 26, TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const TAN34 = Math.tan(THREE.MathUtils.degToRad(17)), DK = TAN / TAN34;
let aspect = 1;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 6000);
const controls = new OrbitControls(camera, canvas);
const vDist = () => controls.getDistance() * DK;
// the PAGE never zooms - pinch on a trackpad or touch screen, ctrl/cmd + wheel, ctrl/cmd + plus/minus/0, Safari's
// gesture events - only the map does: the wheel/pinch still reaches the map's controls on the canvas first
(function lockPageZoom() {
  window.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) e.preventDefault(); });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.target !== canvas) e.preventDefault(); }, { passive: false });
})();
function setView(target, eye) {
  controls.target.copy(target);
  camera.position.copy(eye);
}
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const viewHU = { value: 1 };
const grainPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSky: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uStreak: { value: 0.4 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D uSky; uniform float uTime; uniform vec2 uRes; uniform float uStreak; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 at(vec2 uv) { vec4 s = texture2D(tDiffuse, uv); return s.rgb + texture2D(uSky, uv).rgb * (1.0 - s.a); }
    float vn(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(vec2(i, 1.3)), h(vec2(i + 1.0, 1.3)), f); }
    vec3 spec(float x) { x = clamp(x, 0.0, 1.0);
      return x < 0.5 ? mix(vec3(1.0, 0.52, 0.18), vec3(1.0, 0.22, 0.08), x * 2.0) : mix(vec3(1.0, 0.22, 0.08), vec3(0.85, 0.12, 0.06), x * 2.0 - 1.0); }
    void main() {
      vec4 s = texture2D(tDiffuse, vUv);
      vec3 col = s.rgb + texture2D(uSky, vUv).rgb * (1.0 - s.a);
      ${POINTS ? `
      // DEPTH OF FIELD: sharp mid-band, subtle softening near top/bottom
      float dofT = smoothstep(0.22, 0.48, vUv.y - 0.50) * 0.85 + smoothstep(0.18, 0.52, 0.40 - vUv.y) * 0.65;
      if (dofT > 0.01) {
        vec2 rad = vec2(uRes.y / uRes.x, 1.0) * 0.013 * dofT;
        vec3 acc = col; float wsum = 1.0;
        for (int i = 0; i < 16; i++) {
          float fi = float(i) + 0.5, r = sqrt(fi / 16.0), th = fi * 2.39996;
          acc += at(vUv + vec2(cos(th), sin(th)) * r * rad); wsum += 1.0;
        }
        col = acc / wsum;
      }
      // FINE STIPPLE GRAIN over white relief
      float lS = dot(col, vec3(0.299, 0.587, 0.114));
      vec2 cell = floor(vUv * uRes / 2.0);
      float thr = h(cell * 0.731 + 3.1);
      float midS = smoothstep(0.35, 0.75, lS) * (1.0 - 0.75 * dofT) * s.a;
      col += (step(thr, lS * 1.06) - 0.5) * 0.055 * midS;
      ` : ''}
      vec2 sq = (vUv - vec2(0.08, 0.95)) * vec2(uRes.x / uRes.y, 1.0);
      float glow = exp(-dot(sq, sq) * 2.6);
      ${WHITE || POINTS || BLK ? '' : `col = mix(col, col * vec3(1.04, 1.01, 0.96) + vec3(${DARK ? '0.040, 0.028, 0.012' : '0.075, 0.055, 0.025'}), glow);`}
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec2 px = floor(vUv * uRes);
      float t = floor(uTime * 12.0);
      float n = (h(px + t * 17.13) + h(px * 1.7 + t * 5.71) - 1.0);
      col += n * ${POINTS ? '0.005' : WHITE ? '0.012' : '0.038'} * (1.0 - 0.7 * abs(l * 2.0 - 1.0));
      vec2 q = vUv - 0.5;
      col *= 1.0 - ${POINTS ? '0.06' : WHITE ? '0.03' : '0.10'} * smoothstep(0.35, 0.85, length(q * vec2(1.0, 1.25)));
      gl_FragColor = vec4(col, 1.0);
    }`,
});
// block look: a soft glow around the ice only (threshold above the brightest relief, below the ice)
const bloomPass = BLK && !EMBED ? new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.70, 0.55, 0.97) : null;
if (bloomPass) composer.addPass(bloomPass);
composer.addPass(grainPass);
controls.enableDamping = true;
if (EMBED) { controls.enabled = false; controls.maxPolarAngle = 1.5; }
controls.dampingFactor = 0.08;
controls.screenSpacePanning = false;
controls.minDistance = 2.5 / DK;
controls.maxDistance = 900 / DK;
controls.maxPolarAngle = 1.30;
const polarLimit = (d) => 1.30 - 0.22 * Math.min(1, Math.max(0, (d - 80) / 320));
controls.zoomToCursor = true;
controls.rotateSpeed = 0.6;

// ------------------------------------------------------------------ shaders
const terrainVS = /* glsl */`
  attribute float aIce; attribute float aSh; attribute float aAO; attribute float aEdge; uniform float uCarve; uniform float uIceX;
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO; varying float vEdge;
  void main() {
    vec3 p = position;
    p.y -= aIce * uIceX * uCarve;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz; vN = normal; vH = p.y; vIce = aIce * uCarve; vSh = aSh; vAO = aAO; vEdge = aEdge;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ROCK_GLSL = /* glsl */`
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec4 islAt(sampler2D t, vec4 g, vec2 sz, vec3 W) {
    return texture2D(t, vec2(((W.x - g.x) / g.z + 0.5) / sz.x, ((W.z - g.y) / g.z + 0.5) / sz.y));
  }`;
const terrainFS = /* glsl */`
  uniform sampler2D uTex; uniform vec4 uB;
  uniform sampler2D uH0; uniform sampler2D uH1; uniform float uHy; uniform float uHc; uniform float uHOn; uniform float uFar; uniform float uDK;
  uniform vec4 uHB; uniform float uHvOn;   // hovered glacier: its surroundings (box around its 1850-2023 reach, scene units) and how far the focus is on
  float hCov(vec3 a, vec3 b, float k) { return k < 0.5 ? a.r : k < 1.5 ? a.g : k < 2.5 ? a.b : k < 3.5 ? b.r : k < 4.5 ? b.g : b.b; }
  float hPos(vec3 a, vec3 b, float p) { float k = floor(p); return mix(hCov(a, b, k), hCov(a, b, min(k + 1.0, 5.0)), p - k); }
  uniform sampler2D uIsl; uniform sampler2D uNrm; uniform vec4 uIG; uniform vec2 uIS; uniform float uFine;
  uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE; uniform float uTime; uniform float uScan; uniform float uViewH;
  uniform sampler2D uPhoto; uniform vec4 uPB; uniform float uPOn;
  uniform sampler2D uCH; uniform sampler2D uCHW; uniform vec4 uCB;
  uniform sampler2D uSky; uniform vec2 uSkyRes;
  uniform vec3 uClim; uniform float uClimOn;
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO; varying float vEdge;
  ${ROCK_GLSL}
  ${SKY_GLSL}
  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec4 isl = islAt(uIsl, uIG, uIS, vW);
    vec2 cu = vec2((vW.x - uCB.x) / (uCB.z - uCB.x), 1.0 - (vW.z - uCB.y) / (uCB.w - uCB.y));
    vec3 chT = texture2D(uCHW, cu).rgb;
    float inCHs = smoothstep(0.25, 0.60, chT.b);
    float edge = max(isl.a, min(isl.r, isl.g) * inCHs);
    if (edge < 0.004) discard;
    vec3 fogc = texture2D(uSky, gl_FragCoord.xy / uSkyRes).rgb;
    vec3 nT = normalize(islAt(uNrm, uIG, uIS, vW).xyz * 2.0 - 1.0);
    vec3 n = uFine > 0.5 ? normalize(mix(nT, normalize(vN), vEdge)) : nT;
    if (vIce > 0.0005) n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.3));
    vec3 L = ${SUN_GLSL};
    float elev = (vH + vIce) / uVE * 1000.0;
    float g1 = vnoise(vW.xz * 7.0), g2 = vnoise(vW.xz * 29.0), g3 = vnoise(vW.xz * 120.0);
    float grain = g1 * 0.5 + g2 * 0.32 + g3 * 0.18;
    float slope = 1.0 - n.y;
    float hi = smoothstep(1900.0, 3000.0, elev + (grain - 0.5) * 600.0);
    float gentle = 1.0 - smoothstep(0.14, 0.32, slope + (grain - 0.5) * 0.18);
    vec3 rock = vec3(0.46, 0.51, 0.55) * (0.75 + 0.5 * g2);
    vec3 low = vec3(0.28, 0.34, 0.38) * (0.85 + 0.3 * g1);
    vec3 bright = vec3(0.84, 0.87, 0.90) * (0.95 + 0.07 * g3);
    vec3 albedo = mix(mix(low, rock, smoothstep(0.22, 0.55, slope)), bright, gentle * hi);
    float dif = max(dot(n, L), 0.0) * vSh;
    float skyl = (0.5 + 0.5 * n.y) * vAO;
    vec3 rad = albedo * (3.2 * dif + 0.34 * skyl);
    vec3 col = pow(aces(rad * 0.80), vec3(1.0 / 2.2));
    ${WHITE ? `
    float hiW = smoothstep(600.0, 3200.0, elev);
    vec3 paper = mix(vec3(0.905, 0.900, 0.888), vec3(0.985, 0.984, 0.980), hiW);
    float lit = clamp(0.80 * dif + 0.32 * skyl - 0.08, 0.0, 1.0);
    float shadeK = mix(0.45, 1.0, hiW);
    vec3 shadowC = vec3(0.58, 0.635, 0.72), litC = vec3(1.0, 0.985, 0.955);
    col = paper * mix(mix(vec3(1.0), shadowC, shadeK), litC, smoothstep(0.05, 0.95, lit));
    float rockW = smoothstep(0.38, 0.62, slope) * smoothstep(1800.0, 2600.0, elev);
    col = mix(col, col * vec3(0.80, 0.80, 0.81), rockW);` : ''}
    ${POINTS ? `
    // Sculptural pure-white plaster relief emerging from a black sky with crisp shadows
    float hiP = smoothstep(300.0, 3200.0, elev);
    vec3 plaster = mix(vec3(0.93, 0.94, 0.955), vec3(1.0, 1.0, 1.0), hiP);
    float litP = clamp(0.96 * dif + 0.34 * skyl - 0.03, 0.0, 1.0);
    vec3 shadowP = vec3(0.34, 0.37, 0.42);
    vec3 litColP = vec3(1.0, 1.0, 1.0);
    col = plaster * mix(shadowP, litColP, smoothstep(0.02, 0.86, litP));
    float ridgeP = smoothstep(0.34, 0.70, slope) * smoothstep(1600.0, 3000.0, elev);
    col = mix(col, col * vec3(0.84, 0.86, 0.89), ridgeP * 0.60);` : ''}
    float phW = 0.0;   // weight of the SWISSIMAGE aerial photo at this point (close-up only)
    if (uPOn > 0.5 && ${WHITE || POINTS ? 'false' : 'true'}) {
      vec2 pu = vec2((vW.x - uPB.x) / (uPB.z - uPB.x), (vW.z - uPB.y) / (uPB.w - uPB.y));
      if (pu.x > 0.0 && pu.x < 1.0 && pu.y > 0.0 && pu.y < 1.0) {
        vec2 pm = vec2(min(pu.x, 1.0 - pu.x) * (uPB.z - uPB.x), min(pu.y, 1.0 - pu.y) * (uPB.w - uPB.y));
        float pw = smoothstep(0.2, 2.6, min(pm.x, pm.y));
        pw *= 1.0 - smoothstep(55.0, 95.0, length(cameraPosition - vW));
        float ph = texture2D(uPhoto, vec2(pu.x, 1.0 - pu.y)).r;
        ph = clamp((ph - 0.5) * 1.22 + 0.55, 0.0, 1.0);
        float lit = 0.30 + 0.85 * dif + 0.20 * skyl;
        vec3 pc = vec3(ph) * mix(1.0, lit, 0.68);
        col = mix(col, pc, pw);
        phW = pw;
      }
    }
    ${WHITE || POINTS ? '' : 'col = 0.045 + 0.90 * col;'}
    ${DARK ? `col = pow(col, vec3(1.06)) * 0.94;` : ''}
    // bedrock seen through the ice: muted blue where the modelled ice is thick
    float ice = smoothstep(0.0, 0.8, vIce);
    col = mix(col, ${POINTS ? 'vec3(0.60, 0.78, 0.94)' : WHITE ? 'vec3(0.55, 0.72, 0.88)' : 'vec3(0.24, 0.42, 0.60)'}, ice * ${POINTS ? '0.45' : WHITE ? '0.70' : '0.55'});
    ${DARK ? 'col += vec3(0.05, 0.15, 0.30) * ice;' : ''}
    vec2 uv = vec2((vW.x - uB.x) / (uB.z - uB.x), (uB.w - vW.z) / (uB.w - uB.y));
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 && ${POINTS ? 'false' : 'true'}) {
      vec4 g = texture2D(uTex, uv);
      col = mix(col, g.rgb * ${WHITE ? '(0.70 + 0.55 * dif)' : '(0.80 + 0.28 * dif)'}, g.a * ${WHITE ? '1.0' : '0.85'});
    }
    float chS = texture2D(uCH, cu).r, chW = chT.g;
    float inCH = smoothstep(0.15, 0.85, mix(chS, chW, 0.35));
    float lumO = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 outside = ${POINTS ? 'mix(vec3(lumO) * 0.25, fogc, 0.82)' : WHITE ? 'mix(vec3(lumO), fogc, 0.50)' : `mix(mix(vec3(lumO), col, 0.35) * ${DARK ? '0.62 + 0.02' : '0.80 + 0.17'}, fogc, ${DARK ? '0.45' : '0.38'})`};
    col = mix(outside, col, inCH);
    ${POINTS ? `
    // Crisp white/silver contour tracing the national border of Switzerland against black sky
    float fwP = max(fwidth(chS), 1e-4);
    float dlP = abs(chS - 0.5) / fwP;
    col = mix(col, vec3(0.85, 0.88, 0.92), 0.55 * (1.0 - smoothstep(0.6, 1.6, dlP)));` : `
    col *= 1.0 - ${WHITE ? '0.05' : '0.13'} * (1.0 - inCH) * smoothstep(0.12, 0.45, chW);
    float fw = max(fwidth(chS), 1e-4);
    float dl = abs(chS - 0.5) / fw;
    ${BLK ? '' : DARK ? `col = mix(col, vec3(0.910, 0.451, 0.604), 0.55 * (1.0 - smoothstep(0.7, 1.9, dl)));   // border contour in the accent
    col += 0.03 * (1.0 - smoothstep(1.6, 4.0, dl)) * step(0.5, chS);`
           : `col *= 1.0 - ${WHITE ? '0.38' : '0.50'} * (1.0 - smoothstep(0.7, 1.9, dl));
    col += 0.05 * (1.0 - smoothstep(1.6, 4.0, dl)) * step(0.5, chS);`}
    `}
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    ${WHITE || POINTS ? '' : 'col *= mix(vec3(0.90, 0.95, 1.06), vec3(1.035, 1.0, 0.945), smoothstep(0.22, 0.80, lum));'}
    if (uClimOn > 0.001) {
      vec3 lw = vec3(0.299, 0.587, 0.114);
      float l = dot(col, lw);
      vec3 tc = mix(vec3(l), uClim * (l / max(dot(uClim, lw), 1e-3)), 0.5);
      col = mix(col, tc, uClimOn * mix(0.10, 0.45, inCH) * (1.0 - ice));
    }
    float d = length(cameraPosition - vW);
    col = mix(col, fogc, ${POINTS ? '0.28' : '0.52'} * smoothstep(uFogR.x, uFogR.y, d));
    col = mix(col, fogc, ${POINTS ? '0.14' : '0.25'} * (1.0 - smoothstep(700.0, 1900.0, elev)));
    ${DARK && !BLK ? `float sm = skF(vW.xz * 0.05 + vec2(uTime * 0.020, uTime * 0.007));
    sm = smoothstep(0.40, 0.64, sm + 0.25 * skF(vW.xz * 0.16 - vec2(uTime * 0.03, 0.0)) - 0.12);
    col = mix(col, fogc + vec3(0.17, 0.172, 0.18), sm * 0.90 * (1.0 - smoothstep(0.15, 0.98, edge)));` : ''}
    ${BLK ? `// block look, DARK ROCK with a realistic texture (no longer a plaster cast). The base is dark grey rock lit by
    // the sun and the sky; on it a drawn surface (not data): mottled stone (noise at three scales), streaks along the
    // fall line on steep faces (gullies and strata), lighter scree on the gentle slopes below the faces, a hint of
    // brown-grey and of alpine meadow lower down. Where the SWISSIMAGE aerial photo exists (five glacier areas,
    // close-up) the real photo takes over. Below the glow threshold.
    float lP = dot(col, vec3(0.299, 0.587, 0.114));
    float litB = clamp(0.95 * dif + 0.32 * skyl, 0.0, 1.15);
    float kB = smoothstep(0.02, 0.92, litB);
    float hiB = smoothstep(500.0, 3000.0, elev);
    // fall-line streaks: noise stretched down the slope
    vec2 dn = length(n.xz) > 1e-3 ? normalize(n.xz) : vec2(1.0, 0.0);
    vec2 sp = vec2(dot(vW.xz, vec2(-dn.y, dn.x)), dot(vW.xz, dn));
    float stk = vnoise(vec2(sp.x * 85.0, sp.y * 9.0)) * 0.65 + vnoise(vec2(sp.x * 260.0, sp.y * 26.0)) * 0.35;
    float steep = smoothstep(0.30, 0.62, slope);
    float scree = (1.0 - steep) * smoothstep(0.12, 0.28, slope) * smoothstep(1500.0, 2600.0, elev);
    float meadow = (1.0 - smoothstep(0.18, 0.40, slope)) * (1.0 - smoothstep(1300.0, 2300.0, elev)) * smoothstep(400.0, 900.0, elev);
    // LIGHT GREY palette (from the reference picture): pale cool-grey stone, a smoother pale plateau,
    // light scree; shadows a mid grey on the plateau and a deep grey in the Alps
    vec3 stone = mix(vec3(0.800, 0.806, 0.812), vec3(0.760, 0.766, 0.775), smoothstep(0.35, 0.75, g1));   // light cool grey
    stone = mix(stone, vec3(0.830, 0.834, 0.838), meadow * 0.55);                                         // pale lowland
    stone = mix(stone, vec3(0.870, 0.873, 0.877), scree * 0.60);                                          // light scree
    float tex = (0.90 + 0.20 * grain) * mix(1.0, 0.82 + 0.36 * stk, steep);                              // mottling + streaks
    vec3 ltC = stone * tex * mix(1.06, 0.90, hiB);   // the high Alps a shade darker, so the white ice stands out
    vec3 shC = mix(vec3(0.470, 0.478, 0.490), vec3(0.165, 0.172, 0.188), hiB) * (0.90 + 0.20 * grain);
    vec3 rk = mix(shC, ltC, kB) * mix(0.82, 1.0, vAO);
    // the aerial photo where it exists: its own light and texture, cooled slightly into the palette
    vec3 ph = vec3(lP) * vec3(1.04, 1.05, 1.07);
    col = mix(rk, ph, phW * 0.90);
    // real glacier extents through time: coverage of the six SGI inventories (uH0 = 1850, 1931, 1973;
    // uH1 = 2010, 2016, 2023), crossfaded between the two inventories around the year
    if (uHOn > 0.5 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec3 hA = texture2D(uH0, uv).rgb, hB = texture2D(uH1, uv).rgb;
      float cy = hPos(hA, hB, uHy), cc = hPos(hA, hB, uHc), cNow = hB.b;
      float lostA = clamp(cc - cy, 0.0, 1.0) * (1.0 - uDK);   // ice at the comparison year, gone at the year (dots take over from afar)
      float pastA = clamp(cy - cNow, 0.0, 1.0) * (1.0 - uDK);   // the year's ice beyond today's (2023) outline
      // hovering a glacier: only its own melt stays in full colour, the melt of the other glaciers fades back
      float hvIn = smoothstep(0.0, 0.3, min(min(vW.x - uHB.x, uHB.z - vW.x), min(vW.z - uHB.y, uHB.w - vW.z)));
      lostA *= 1.0 - 0.82 * uHvOn * (1.0 - hvIn); pastA *= 1.0 - 0.6 * uHvOn * (1.0 - hvIn);
      vec3 litK = vec3(mix(0.70, 1.04, kB));
      // lost area: orange #EE6A3A (ex170; #FF5E26 in ex169; terracotta #D88968 in ex158; ex156: was Iceberg Cyan #25B8D9) - nearly flat (only a hint of the relief's light), nearly opaque
      // close up the lost area keeps the light and texture of the bare ground the ice left (meltwater-cyan over rock);
      // from afar it stays a clear, nearly flat cyan, as in the legend
      vec3 lostC = vec3(0.933, 0.416, 0.227) * mix(mix(0.66, 1.06, kB) * (0.90 + 0.18 * grain), mix(0.90, 1.02, kB), uFar);
      col = mix(col, lostC, lostA * mix(0.80, 0.92, uFar));
      col = mix(col, vec3(0.956, 0.965, 0.976) * litK, pastA * 0.96);
      // the outline of the year: a thin dark line where the year's coverage crosses one half
      float fwY = max(fwidth(cy), 1e-3);
      col = mix(col, vec3(0.22, 0.25, 0.28), 0.42 * (1.0 - uDK) * (1.0 - smoothstep(0.0, 1.0, abs(cy - 0.5) / fwY)) * step(0.02, cy));   // a finer, softer line, like a moraine edge
    }
    col = min(col, vec3(0.92));   // below the glow threshold
    col = mix(col, fogc, 0.45 * smoothstep(uFogR.x, uFogR.y, d));     // atmosphere with distance
    col = mix(col, fogc, 0.16 * (1.0 - smoothstep(500.0, 1500.0, elev)));   // a faint haze over the lowland
    float kIn = mix(0.34, 1.0, smoothstep(0.12, 0.95, chW));   // a wider, gentler step at the national border
    // fade to the sky behind before the model is cut (the cut is at chT.b ~ 0.25): the edge of the map melts
    // into the gradient instead of ending in a hard silhouette
    float kOut = smoothstep(0.27, 0.92, chT.b);
    kOut *= kOut * (3.0 - 2.0 * kOut);
    col = mix(fogc, col, kIn * kOut);` : ''}
    col = mix(fogc, col, smoothstep(0.0, 1.0, edge));
    gl_FragColor = vec4(col, 1.0);
  }`;

const shellFS = /* glsl */`
  uniform sampler2D uMask; uniform vec4 uB; uniform vec4 uCut; uniform float uOn;
  uniform vec3 uFog; uniform vec2 uFogR;
  varying vec3 vW; varying vec3 vN; varying float vH;
  void main() {
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    vec2 uv = vec2((vW.x - uB.x) / (uB.z - uB.x), (uB.w - vW.z) / (uB.w - uB.y));
    float m = texture2D(uMask, uv).r;
    if (m < 0.03) discard;
    vec3 v = normalize(cameraPosition - vW);
    vec3 nn = length(vN) > 0.1 ? normalize(vN) : vec3(0.0, 1.0, 0.0);
    float fr = pow(1.0 - abs(dot(nn, v)), 3.0);
    float a = m * min(0.30, 0.08 + 0.4 * fr) * uOn;
    float d = length(cameraPosition - vW);
    a *= 1.0 - smoothstep(uFogR.x, uFogR.y, d);
    gl_FragColor = vec4(vec3(0.30, 0.56, 0.82) * a, a);
  }`;
const shellVS = /* glsl */`
  uniform float uLift;
  varying vec3 vW; varying vec3 vN; varying float vH;
  void main() {
    vec3 p = position + vec3(0.0, uLift, 0.0);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz; vN = normal; vH = position.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const ptsVS = /* glsl */`
  attribute vec3 color; attribute float kind;
  uniform float uScale; uniform float uShowM; uniform float uShowL;
  varying vec3 vC; varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float on = kind < 0.5 ? uShowM : uShowL;
    gl_PointSize = on * clamp(uScale * 0.055 / -mv.z, 2.0, 10.0);
    vC = color; vA = kind < 0.5 ? 1.0 : 0.55;
    gl_Position = projectionMatrix * mv;
  }`;
const ptsFS = /* glsl */`
  uniform vec3 uFog; uniform vec2 uFogR;
  varying vec3 vC; varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.15, r) * vA;
    gl_FragColor = vec4(vC * a, a);
  }`;

// Liquid particle melt flow (advected down-slope + turbulent wave drift on lost/retreating ice)
const meltVS = /* glsl */`
  attribute float aH;
  attribute float aCat;
  attribute float aGl;
  attribute float aDh;
  attribute float aSeed;
  attribute vec2 aSlope;
  uniform float uR[12];
  uniform float uG[12];
  uniform float uOn;
  uniform float uVE;
  uniform float uTime;
  uniform float uScale;
  uniform sampler2D uGF;
  uniform float uNG;
  varying float vAlpha;
  varying float vHeat;
  void main() {
    int c = int(aCat + 0.5);
    float hMeters = aH / uVE * 1000.0;
    vec4 gf = aGl > -0.5 ? texture2D(uGF, vec2((aGl + 0.5) / uNG, 0.5)) : vec4(0.0);
    float baseM = aGl > -0.5 ? max(0.0, hMeters - gf.g * aDh) : hMeters * uG[c];
    float curM  = aGl > -0.5 ? max(0.0, hMeters - gf.r * aDh) : hMeters * uR[c];
    float gap = max(0.0, baseM - curM);
    float m = clamp((gap - 2.0) / 45.0, 0.0, 1.0);
    // Phased liquid flow per particle
    float phase = fract(aSeed + uTime * (0.14 + 0.10 * m));
    float flow = m * smoothstep(0.0, 0.25, phase) * (1.0 - smoothstep(0.55, 1.0, phase));
    vec3 p = position;
    p.y = (position.y - aH) + (baseM / 1000.0) * uVE + 0.008;
    vec2 sl = length(aSlope) > 1e-4 ? normalize(aSlope) : vec2(0.0, 1.0);
    vec2 perp = vec2(-sl.y, sl.x);
    float swirl = sin(p.x * 2.3 + p.z * 2.1 + uTime * 1.9 + aSeed * 12.56);
    p.xz += sl * flow * 0.42 + perp * swirl * flow * 0.14;
    p.y -= flow * 0.09;
    if (uOn < 0.01 || m <= 0.005 || hMeters < 1.0) p.y -= 500.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float sz = (1.6 + 3.4 * m) * (1.0 - 0.45 * phase);
    gl_PointSize = clamp(sz * uScale * 0.012 / max(1.0, -mv.z), 1.2, 6.5);
    vAlpha = uOn * m * (1.0 - 0.72 * phase) * 0.78;
    vHeat = flow;
  }`;
const meltFS = /* glsl */`
  varying float vAlpha;
  varying float vHeat;
  void main() {
    if (vAlpha < 0.01) discard;
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q);
    if (r > 0.5) discard;
    float core = smoothstep(0.5, 0.08, r);
    // melt particles in the loss colour, from pink #E8739A to a pale rose
    vec3 c0 = vec3(0.910, 0.451, 0.604);
    vec3 c1 = vec3(1.00, 0.80, 0.87);
    vec3 col = mix(c0, c1, clamp(vHeat * 1.4, 0.0, 1.0));
    float a = core * vAlpha;
    gl_FragColor = vec4(col * a, a);
  }`;

// ------------------------------------------------------------------ smoothing, border distance
function blurField(src, nx, ny) {
  const K = [1, 4, 6, 4, 1], tmp = new Float32Array(nx * ny), out = new Float32Array(nx * ny);
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c; if (isNaN(src[i])) { tmp[i] = NaN; continue; }
    let s = 0, w = 0;
    for (let k = -2; k <= 2; k++) { const cc = c + k; if (cc < 0 || cc >= nx) continue; const v = src[i + k]; if (!isNaN(v)) { s += v * K[k + 2]; w += K[k + 2]; } }
    tmp[i] = s / w;
  }
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c; if (isNaN(tmp[i])) { out[i] = NaN; continue; }
    let s = 0, w = 0;
    for (let k = -2; k <= 2; k++) { const rr = r + k; if (rr < 0 || rr >= ny) continue; const v = tmp[i + k * nx]; if (!isNaN(v)) { s += v * K[k + 2]; w += K[k + 2]; } }
    out[i] = s / w;
  }
  return out;
}
function smoothTerrain(raw) {
  const n = T.nx * T.ny, f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = raw[i] === -32768 ? NaN : raw[i];
  blendAltiIntoDHM(f);
  const a = blurField(f, T.nx, T.ny);
  return a;
}

// ------------------------------------------------------------------ edge of the landscape
let ISL, CHM, HF, islTex, nrmTex;
function chamfer(seed, nx, ny) {
  const d = new Float32Array(nx * ny);
  for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : 1e6;
  const at = (c, r) => (c < 0 || r < 0 || c >= nx || r >= ny ? 1e6 : d[r * nx + c]);
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(c - 1, r) + 3, at(c, r - 1) + 3, at(c - 1, r - 1) + 4, at(c + 1, r - 1) + 4);
  }
  for (let r = ny - 1; r >= 0; r--) for (let c = nx - 1; c >= 0; c--) {
    const i = r * nx + c; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(c + 1, r) + 3, at(c, r + 1) + 3, at(c + 1, r + 1) + 4, at(c - 1, r + 1) + 4);
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}
function boxBlur(src, nx, ny, rad, passes) {
  let a = src, b = new Float32Array(nx * ny);
  const w = 2 * rad + 1;
  for (let p = 0; p < passes; p++) {
    const o2 = new Float32Array(nx * ny);
    for (let r = 0; r < ny; r++) {
      const o = r * nx; let acc = 0;
      for (let k = -rad; k <= rad; k++) acc += a[o + Math.min(nx - 1, Math.max(0, k))];
      for (let c = 0; c < nx; c++) {
        b[o + c] = acc / w;
        acc += a[o + Math.min(nx - 1, c + rad + 1)] - a[o + Math.max(0, c - rad)];
      }
    }
    for (let c = 0; c < nx; c++) {
      let acc = 0;
      for (let k = -rad; k <= rad; k++) acc += b[Math.min(ny - 1, Math.max(0, k)) * nx + c];
      for (let r = 0; r < ny; r++) {
        o2[r * nx + c] = acc / w;
        acc += b[Math.min(ny - 1, r + rad + 1) * nx + c] - b[Math.max(0, r - rad) * nx + c];
      }
    }
    a = o2;
  }
  return a;
}
function buildIsland(chRaw, chMeta) {
  const nx = T.nx, ny = T.ny, n = nx * ny;
  const oc = Math.round((chMeta.x_first_centre - T.x_first_centre) / T.cell_m);
  const orr = Math.round((T.y_first_centre - chMeta.y_first_centre) / T.cell_m);
  CHM = new Uint8Array(n);
  for (let r = 0; r < chMeta.ny; r++) for (let c = 0; c < chMeta.nx; c++) {
    if (chRaw[r * chMeta.nx + c] !== -32768) CHM[(r + orr) * nx + c + oc] = 1;
  }
  const noData = new Uint8Array(n);
  for (let i = 0; i < n; i++) noData[i] = isNaN(H[i]) ? 1 : 0;
  const dNo = chamfer(noData, nx, ny);
  let f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = Math.min(1, Math.max(0, (dNo[i] - 5) / 14));
  f = boxBlur(f, nx, ny, 4, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) f[i] = 0; f[i] = f[i] * f[i] * (3 - 2 * f[i]); }
  ISL = f;
  HF = H;
  let soft = new Float32Array(n);
  for (let i = 0; i < n; i++) soft[i] = Math.min(1, Math.max(0, (dNo[i] - 4) / 105));
  soft = boxBlur(soft, nx, ny, 22, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) soft[i] = 0; const v = soft[i]; soft[i] = v * v * (3 - 2 * v); }
  let mid = new Float32Array(n);
  for (let i = 0; i < n; i++) mid[i] = Math.min(1, Math.max(0, (dNo[i] - 5) / 30));
  mid = boxBlur(mid, nx, ny, 6, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) mid[i] = 0; const v = mid[i]; mid[i] = v * v * (3 - 2 * v); }
  const chw = boxBlur(Float32Array.from(CHM), nx, ny, 10, 3);
  const px = new Uint8Array(n * 4), nm = new Uint8Array(n * 4);
  const cs = T.cell_m;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c;
    px[i * 4] = Math.round(ISL[i] * 255);
    px[i * 4 + 1] = Math.round(mid[i] * 255);
    px[i * 4 + 2] = Math.round(Math.max(chw[i], CHM[i] ? 0.85 : 0) * 255);
    px[i * 4 + 3] = Math.round(soft[i] * 255);
    const h = H[i], hc = isNaN(h) ? 0 : h;
    const g = (cc, rr) => { const v = (cc < 0 || rr < 0 || cc >= nx || rr >= ny) ? NaN : H[rr * nx + cc]; return isNaN(v) ? hc : v; };
    const gx = (g(c + 1, r) - g(c - 1, r)) / (2 * cs) * VE, gn = (g(c, r - 1) - g(c, r + 1)) / (2 * cs) * VE;
    const l = Math.hypot(gx, 1, gn);
    nm[i * 4] = Math.round((-gx / l * 0.5 + 0.5) * 255);
    nm[i * 4 + 1] = Math.round((1 / l * 0.5 + 0.5) * 255);
    nm[i * 4 + 2] = Math.round((gn / l * 0.5 + 0.5) * 255);
    nm[i * 4 + 3] = 255;
  }
  islTex = new THREE.DataTexture(px, nx, ny, THREE.RGBAFormat);
  islTex.magFilter = islTex.minFilter = THREE.LinearFilter;
  islTex.needsUpdate = true;
  nrmTex = new THREE.DataTexture(nm, nx, ny, THREE.RGBAFormat);
  nrmTex.magFilter = nrmTex.minFilter = THREE.LinearFilter;
  nrmTex.needsUpdate = true;
}
const isl = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? 0 : ISL[r * T.nx + c]);
const hF = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? NaN : HF[r * T.nx + c]);
function hF2(cf, rf) {
  const c = Math.floor(cf), r = Math.floor(rf), dx = cf - c, dy = rf - r;
  return (hF(c, r) * (1 - dx) + hF(c + 1, r) * dx) * (1 - dy) + (hF(c, r + 1) * (1 - dx) + hF(c + 1, r + 1) * dx) * dy;
}
const AO_K = [1, 2, 4, 8, 16, 32], AO_DIR = [...Array(8)].map((_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
function aoAt(c, r, h) {
  const y0 = ySc(h);
  let occ = 0;
  for (const [dc, dr] of AO_DIR) {
    let m = 0;
    for (const k of AO_K) {
      const v = hRaw(Math.round(c + dc * k), Math.round(r + dr * k));
      if (isNaN(v)) continue;
      const t = (ySc(v) - y0) / (k * T.cell_m / 1000);
      if (t > m) m = t;
    }
    occ += m / Math.hypot(1, m);
  }
  return 1 - 0.9 * occ / 8;
}

// ------------------------------------------------------------------ cast shadows
const SUN_H = Math.hypot(SUN.x, SUN.z), SUN_SLOPE = SUN.y / SUN_H;
const SUN_DC = SUN.x / SUN_H, SUN_DR = SUN.z / SUN_H;
function shadowAt(c, r, h) {
  const y0 = ySc(h), top = ySc(T.z_max);
  let worst = -1;
  for (let k = 1; k <= 160; k++) {
    const d = k * T.cell_m / 1000;
    const ry = y0 + d * SUN_SLOPE;
    if (ry > top) break;
    const v = hRaw(Math.round(c + SUN_DC * k), Math.round(r + SUN_DR * k));
    if (isNaN(v)) continue;
    const a = (ySc(v) - ry) / d;
    if (a > worst) worst = a;
  }
  return 1 - smoothstep(-0.05, 0.10, worst);
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ terrain mesh
let LSH, LAO, LW, LH;
function buildLightFields() {
  LW = Math.ceil(T.nx / 2); LH = Math.ceil(T.ny / 2);
  LSH = new Float32Array(LW * LH).fill(1); LAO = new Float32Array(LW * LH).fill(1);
  for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) {
    const c = i * 2, r = j * 2;
    if (isl(c, r) <= 0 && isl(c + 2, r) <= 0 && isl(c, r + 2) <= 0 && isl(c - 2, r) <= 0 && isl(c, r - 2) <= 0) continue;
    const h = hRaw(c, r); if (isNaN(h)) continue;
    LSH[j * LW + i] = shadowAt(c, r, h);
    LAO[j * LW + i] = aoAt(c, r, h);
  }
}
function lightAt(F, cf, rf) {
  const x = Math.max(0, Math.min(LW - 1.001, cf / 2)), y = Math.max(0, Math.min(LH - 1.001, rf / 2));
  const i = Math.floor(x), j = Math.floor(y), dx = x - i, dy = y - j, k = j * LW + i;
  return F[k] * (1 - dx) * (1 - dy) + F[k + 1] * dx * (1 - dy) + F[k + LW] * (1 - dx) * dy + F[k + LW + 1] * dx * dy;
}
function buildTerrain(c0, r0, c1, r1, step, fine = false) {
  const cols = Math.floor((c1 - c0) / step) + 1, rows = Math.floor((r1 - r0) / step) + 1, n = cols * rows;
  const pos = new Float32Array(n * 3), nor = fine ? new Float32Array(n * 3) : null;
  const valid = new Uint8Array(n), inside = new Uint8Array(n);
  const ice = new Float32Array(n), sh = new Float32Array(n), ao = new Float32Array(n);
  const cs = T.cell_m;
  const iceAt = (cf, rf) => {
    if (!Hice) return 0;
    const c = Math.floor(cf), r = Math.floor(rf), dx = cf - c, dy = rf - r;
    const g = (cc, rr) => (cc < 0 || rr < 0 || cc >= T.nx || rr >= T.ny ? 0 : Hice[rr * T.nx + cc]);
    return g(c, r) * (1 - dx) * (1 - dy) + g(c + 1, r) * dx * (1 - dy) + g(c, r + 1) * (1 - dx) * dy + g(c + 1, r + 1) * dx * dy;
  };
  for (let j = 0; j < rows; j++) {
    const rf = r0 + j * step;
    for (let i = 0; i < cols; i++) {
      const cf = c0 + i * step, k = j * cols + i;
      let h = fine ? hBic(cf, rf) : hF(cf, rf);
      if (fine && isNaN(h)) h = hF(Math.round(cf), Math.round(rf));
      valid[k] = isNaN(h) ? 0 : 1;
      inside[k] = isl(Math.round(cf), Math.round(rf)) > 0.02 ? 1 : 0;
      ice[k] = ySc(fine ? iceAt(cf, rf) : (Hice ? Hice[rf * T.nx + cf] : 0));
      if (isNaN(h)) h = 0;
      const E = T.x_first_centre + cf * cs, N = T.y_first_centre - rf * cs;
      pos[k * 3] = sx(E); pos[k * 3 + 1] = ySc(h); pos[k * 3 + 2] = sz(N);
      if (fine) {
        const d = 0.5;
        const hx1 = hBic(cf + d, rf), hx0 = hBic(cf - d, rf), hn1 = hBic(cf, rf - d), hn0 = hBic(cf, rf + d);
        const gx = ((isNaN(hx1) ? h : hx1) - (isNaN(hx0) ? h : hx0)) / (2 * d * cs) * VE;
        const gn = ((isNaN(hn1) ? h : hn1) - (isNaN(hn0) ? h : hn0)) / (2 * d * cs) * VE;
        const l = Math.hypot(gx, 1, gn);
        nor[k * 3] = -gx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = gn / l;
        sh[k] = valid[k] ? shadowAt(cf, rf, h) : 1;
        ao[k] = valid[k] ? aoAt(cf, rf, h) : 1;
      } else {
        sh[k] = lightAt(LSH, cf, rf);
        ao[k] = lightAt(LAO, cf, rf);
      }
    }
  }
  let idx = new Uint32Array((cols - 1) * (rows - 1) * 6), m = 0;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;
    const q = valid[a] + valid[b] + valid[c] + valid[d];
    if (q === 4) { idx[m++] = a; idx[m++] = c; idx[m++] = b; idx[m++] = b; idx[m++] = c; idx[m++] = d; }
    else if (q === 3) {
      if (!valid[a]) { idx[m++] = b; idx[m++] = c; idx[m++] = d; }
      else if (!valid[b]) { idx[m++] = a; idx[m++] = c; idx[m++] = d; }
      else if (!valid[c]) { idx[m++] = a; idx[m++] = d; idx[m++] = b; }
      else { idx[m++] = a; idx[m++] = c; idx[m++] = b; }
    }
  }
  idx = idx.slice(0, m);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (fine) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aIce', new THREE.BufferAttribute(ice, 1));
  g.setAttribute('aSh', new THREE.BufferAttribute(sh, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

const fogU = { value: BG.clone() }, fogR = { value: new THREE.Vector2(400, 900) };
const photoU = { value: null }, photoB = { value: new THREE.Vector4() }, photoOn = { value: 0 };
const chU = { value: null }, chwU = { value: null }, chB = { value: new THREE.Vector4() };
function buildBorderTex(border) {
  const E0b = T.x_first_centre - T.cell_m / 2, N1b = T.y_first_centre + T.cell_m / 2;
  const wM = T.nx * T.cell_m, hM = T.ny * T.cell_m;
  const W = Math.min(4096, renderer.capabilities.maxTextureSize), Hh = Math.round(W * hM / wM), mpp = wM / W;
  const c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, Hh);
  x.fillStyle = '#fff'; x.beginPath();
  const feats = border.features || [border];
  for (const f of feats) {
    const gm = f.geometry, polys = gm.type === 'Polygon' ? [gm.coordinates] : gm.coordinates;
    for (const poly of polys) for (const ring of poly) {
      ring.forEach(([E, N], i) => { const px = (E - E0b) / mpp, py = (N1b - N) / mpp; if (i) x.lineTo(px, py); else x.moveTo(px, py); });
      x.closePath();
    }
  }
  x.fill('evenodd');
  const blurred = (px) => {
    const w = document.createElement('canvas'); w.width = W; w.height = Hh;
    const wx = w.getContext('2d', { willReadFrequently: true });
    wx.fillStyle = '#000'; wx.fillRect(0, 0, W, Hh);
    wx.filter = `blur(${px}px)`; wx.drawImage(c, 0, 0);
    return wx.getImageData(0, 0, W, Hh).data;
  };
  const g = blurred(22), bb = blurred(44);
  const w = document.createElement('canvas'); w.width = W; w.height = Hh;
  const wx = w.getContext('2d'), id = wx.createImageData(W, Hh);
  for (let i = 0; i < id.data.length; i += 4) { id.data[i] = 0; id.data[i + 1] = g[i]; id.data[i + 2] = bb[i]; id.data[i + 3] = 255; }
  wx.putImageData(id, 0, 0);
  const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t; };
  chU.value = mk(c); chwU.value = mk(w);
  chB.value.set(sx(E0b), sz(N1b), sx(E0b + wM), sz(N1b - hM));
}
const islGeo = { value: new THREE.Vector4() }, islSize = { value: new THREE.Vector2() };
const timeU = { value: 0 }, scanU = { value: 0 };
const farU = { value: 0 };   // 0 close up .. 1 at the Swiss overview: today's ice turns slate blue so it reads on the grey relief
const carveU = { value: 1 }, iceXU = { value: 1 }, iceOnU = { value: 1 };
const ratioU = { value: new Array(12).fill(1) };
const climU = { value: new THREE.Color(0.56, 0.58, 0.61) }, climOnU = { value: 0 };
const skyRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
const skyTexU = { value: skyRT.texture }, skyResU = { value: new THREE.Vector2(1, 1) };
const skyScene = new THREE.Scene(), skyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
{
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uRes: skyResU, uTime: timeU }, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform vec2 uRes; uniform float uTime; varying vec2 vUv;
      ${SKY_GLSL}
      void main() {
        vec3 c = skyFull(vUv * uRes, uRes.y, uTime);
        ${BLK ? `// block look: the sky of SKY_GLSL (skyFull) as it is, only dithered against banding
        c += (skH(vUv * uRes) - 0.5) / 255.0;` : ''}
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  m.frustumCulled = false; skyScene.add(m);
}
grainPass.uniforms.uSky.value = skyRT.texture;

const hovBoxU = { value: new THREE.Vector4(0, 0, 0, 0) }, hovOnU = { value: 0 };   // hovered glacier: box around it (scene units) and focus 0..1
function terrainMaterial(tex, bounds, offset = false, fine = false) {
  return new THREE.ShaderMaterial({
    vertexShader: terrainVS, fragmentShader: terrainFS, colorWrite: true, depthWrite: true,
    uniforms: { uTex: { value: tex }, uB: { value: bounds }, uFog: fogU, uFogR: fogR, uVE: { value: VE }, uTime: timeU, uScan: scanU, uViewH: viewHU,
      uPhoto: photoU, uPB: photoB, uPOn: photoOn, uCH: chU, uCHW: chwU, uCB: chB,
      uCarve: carveU, uIceX: iceXU, uIsl: { value: islTex }, uNrm: { value: nrmTex }, uIG: islGeo, uIS: islSize, uFine: { value: fine ? 1 : 0 }, uClim: climU, uClimOn: climOnU, uSky: skyTexU, uSkyRes: skyResU,
      uH0: { value: NOHIST }, uH1: { value: NOHIST }, uHy: histYU, uHc: histCU, uHOn: histOnU, uFar: farU, uDK: dotsKU, uHB: hovBoxU, uHvOn: hovOnU },
    polygonOffset: offset, polygonOffsetFactor: offset ? -2 : 0, polygonOffsetUnits: offset ? -4 : 0,
  });
}
function shellMaterial(mask, bounds, cut) {
  return new THREE.ShaderMaterial({
    vertexShader: shellVS, fragmentShader: shellFS, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uMask: { value: mask }, uB: { value: bounds }, uCut: { value: cut }, uOn: shellOn,
      uLift: { value: 0.05 }, uFog: fogU, uFogR: fogR },
  });
}
const shellOn = { value: 1 };

// ------------------------------------------------------------------ glacier painting
function hatchPattern(ctx, sp) {
  const c = document.createElement('canvas');
  c.width = c.height = sp;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(42,139,201,0.42)';
  x.lineWidth = Math.max(1, sp / 7);
  x.beginPath(); x.moveTo(0, sp); x.lineTo(sp, 0); x.moveTo(-sp, sp); x.lineTo(sp, -sp); x.moveTo(0, 2 * sp); x.lineTo(2 * sp, 0); x.stroke();
  return ctx.createPattern(c, 'repeat');
}
function pathFor(ctx, g, X, Y) {
  ctx.beginPath();
  for (const poly of g.coords) for (const ring of poly) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]));
    }
    ctx.closePath();
  }
}
// ------------------------------------------------------------------ real glacier extents through time
// GLAMOS Swiss Glacier Inventories 1850, 1931, 1973, 2010, 2016, 2023 (data-web/sgi_history.json,
// tools/prepare_sgi_history.py). For a year the map shows the outlines of the nearest inventory: real
// outlines only, no outline is interpolated between inventories.
let HIST = null, histYear = 2026;
// shared uniforms: position of the year and of the comparison year between the inventories (0 = 1850 .. 5 = 2023,
// fractional between two inventories), and whether the layer is on
const histYU = { value: 5 }, histCU = { value: 5 }, histOnU = { value: 0 };
const NOHIST = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); NOHIST.needsUpdate = true;
async function loadHistory() {
  try {
    const r = await fetch(DATA + 'sgi_history.json');
    if (!r.ok) return;
    const j = await r.json();
    HIST = j.inventories.map((inv) => ({
      year: inv.year, label: inv.label, area: inv.area_km2,
      rings: inv.rings.map((e) => {
        const n = e.length / 2, p = new Float64Array(e.length);
        let x = e[0], y = e[1], x0 = x, x1 = x, y0 = y, y1 = y;
        p[0] = x; p[1] = y;
        for (let k = 1; k < n; k++) {
          x += e[2 * k]; y += e[2 * k + 1]; p[2 * k] = x; p[2 * k + 1] = y;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        return { p, bb: [x0, y0, x1, y1] };
      }),
    }));
    // paint the coverage once for the overview and the open close-up; from now on a year change is two uniforms
    if (overview.terrain) setHistTex(overview.terrain.material, overview.win, OV_SHARP());
    if (S.detail) setHistTex(S.detail.mat, S.detail.win, 2048);
    histOnU.value = 1;
    setHistory(histYear, true);
  } catch (_) { HIST = null; }
}
// position of a year among the inventories: k + t between inventory k and k + 1 (clamped to 1850 .. 2023)
function histPos(y) {
  const n = HIST.length;
  if (y <= HIST[0].year) return 0;
  for (let k = 0; k < n - 1; k++) if (y <= HIST[k + 1].year) return k + (y - HIST[k].year) / (HIST[k + 1].year - HIST[k].year);
  return n - 1;
}
function histPath(ctx, inv, win, X, Y) {
  ctx.beginPath();
  for (const r of inv.rings) {
    if (r.bb[2] < win.E0 || r.bb[0] > win.E1 || r.bb[3] < win.N0 || r.bb[1] > win.N1) continue;
    const p = r.p;
    ctx.moveTo(X(p[0]), Y(p[1]));
    for (let k = 2; k < p.length; k += 2) ctx.lineTo(X(p[k]), Y(p[k + 1]));
    ctx.closePath();
  }
}
// coverage of the six inventories over a window, painted ONCE: two RGB canvases, one inventory per channel
// (1850, 1931, 1973 | 2010, 2016, 2023), antialiased, so the shader can mix any two inventories per pixel
// ex198: a slight blur of a painted outline canvas, so that the shaders (which cut the ice at about half the mask
// value and blend the outlines through time) draw smooth curves instead of the stairs of the 85 m (whole
// Switzerland) or 15-30 m (close-up) pixels. Only the edge softens; the outlines themselves are the same SGI data.
function softEdge(cv, px) {
  if (!(px > 0)) return;
  const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height;
  const tx = t.getContext('2d');
  if (!('filter' in tx)) return;
  tx.filter = `blur(${px}px)`; tx.drawImage(cv, 0, 0);
  const x = cv.getContext('2d'); x.save(); x.globalCompositeOperation = 'copy'; x.drawImage(t, 0, 0); x.restore();
}
function paintHistTex(win, W) {
  const Hh = Math.round(W * (win.N1 - win.N0) / (win.E1 - win.E0));
  const mpp = (win.E1 - win.E0) / W;
  const X = (E) => (E - win.E0) / mpp, Y = (N) => (win.N1 - N) / mpp;
  const out = [];
  for (let c = 0; c < 2; c++) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, Hh);
    x.globalCompositeOperation = 'lighter';
    for (let ch = 0; ch < 3; ch++) {
      histPath(x, HIST[c * 3 + ch], win, X, Y);
      x.fillStyle = ['#ff0000', '#00ff00', '#0000ff'][ch];
      x.fill('evenodd');
    }
    softEdge(cv, 1.1);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    out.push(t);
  }
  return out;
}
function setHistTex(mat, win, W) {
  if (!HIST || !mat || !mat.uniforms.uH0) return;
  const [a, b] = paintHistTex(win, W);
  if (mat.uniforms.uH0.value !== NOHIST) mat.uniforms.uH0.value.dispose();
  if (mat.uniforms.uH1.value !== NOHIST) mat.uniforms.uH1.value.dispose();
  mat.uniforms.uH0.value = a; mat.uniforms.uH1.value = b;
}
// the year moves smoothly: between two inventories the shader crossfades their real outlines (nothing is
// interpolated as geometry); the note under the year names the inventories in view
function setHistory(y, force = false) {
  histYear = y;
  if (!HIST || !BLK) return;
  histYU.value = histPos(y);
  histCU.value = histPos(cmpYear());
  const yr = Math.round(y);
  if (force || yr !== setHistory.last) { setHistory.last = yr; renderHistNote(y); }
}
function renderHistNote(y) {
  const el = $('hist-note');
  if (!el || !HIST) return;
  const p = histPos(y), c = histPos(cmpYear());
  const k = Math.floor(p + 1e-6), t = p - k;
  el.hidden = false;
  const yr = Math.round(y), last = HIST.length - 1;
  // ice that was there in the chosen year but is gone by 2023 (white); only before the last inventory
  $('hn-past').hidden = p > last - 0.02;
  $('hist-ice').textContent = `Ice in ${yr}, gone today`;
  $('hist-src').textContent = t < 0.02 || k >= last ? HIST[k].label : `SGI ${HIST[k].year}–${HIST[k + 1].year}, blended`;
  // ice of the comparison year that is gone in the chosen year (loss colour)
  $('hn-lost').hidden = !(c < p - 0.02);
  $('hist-lost').textContent = `Lost ${Math.round(cmpYear())} → ${yr}`;
}

function paintWindow(win, W, Hh, opts) {
  const mpp = (win.E1 - win.E0) / W;
  const X = (E) => (E - win.E0) / mpp, Y = (N) => (win.N1 - N) / mpp;
  const color = document.createElement('canvas'); color.width = W; color.height = Hh;
  const mask = document.createElement('canvas'); mask.width = opts.maskW; mask.height = Math.round(opts.maskW * Hh / W);
  const ctx = color.getContext('2d'), mctx = mask.getContext('2d');
  const inWin = (g) => g.bb[2] > win.E0 && g.bb[0] < win.E1 && g.bb[3] > win.N0 && g.bb[1] < win.N1;
  const list = G.filter(inWin);
  const hatch = hatchPattern(ctx, opts.hatch);
  if (BLK) {   // block look: the real outlines through time (SGI inventories); the 2023 mask clips the ice body
    const ms0 = mask.width / W; mctx.fillStyle = '#fff';
    for (const g of list) { pathFor(mctx, g, (E) => X(E) * ms0, (N) => Y(N) * ms0); mctx.fill('evenodd'); }
    softEdge(mask, opts.soft ?? 1.1);   // ex198: smooth the pixel stairs of the outline
    return { color, mask };
  }
  if (S.mode === 'model') {
    for (const g of list) { pathFor(ctx, g, X, Y); ctx.fillStyle = WHITE ? 'rgba(120,172,222,0.85)' : 'rgba(103,188,235,0.10)'; ctx.fill('evenodd'); }
    const ms0 = mask.width / W; mctx.fillStyle = '#fff';
    for (const g of list) { pathFor(mctx, g, (E) => X(E) * ms0, (N) => Y(N) * ms0); mctx.fill('evenodd'); }
    return { color, mask };
  }
  for (const g of list) {
    pathFor(ctx, g, X, Y);
    ctx.fillStyle = S.layers.nodata ? 'rgba(103,188,235,0.25)' : 'rgba(103,188,235,0.08)';
    ctx.fill('evenodd');
    if (S.layers.nodata) { ctx.fillStyle = hatch; ctx.fill('evenodd'); }
  }
  const fld = document.createElement('canvas'); fld.width = W; fld.height = Hh;
  const f = fld.getContext('2d');
  const C = thMeta.cell_m, [gx0, gy0] = thMeta.grid_origin_lv95;
  const col = new THREE.Color();
  const csz = Math.max(1, C / mpp + 0.6);
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 0 && !S.layers.interp) continue;
    if (pass === 1 && !S.layers.measured) continue;
    for (let k = 0; k < cells.length; k += 4) {
      const kind = cells[k + 3] & 3;
      if (pass === 0 ? kind !== 2 : kind !== 0) continue;
      const E = gx0 + cells[k] * C, N = gy0 + (cells[k + 1] + 1) * C;
      if (E < win.E0 - C || E > win.E1 || N < win.N0 || N > win.N1 + C) continue;
      rampColor(cells[k + 2] / 10, col);
      f.fillStyle = css(col, pass === 0 ? 0.62 : 1);
      f.fillRect(X(E), Y(N), csz, csz);
    }
    if (pass === 0 && opts.blur) {
      const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = Hh;
      const t = tmp.getContext('2d'); t.filter = `blur(${opts.blur}px)`; t.drawImage(fld, 0, 0);
      f.clearRect(0, 0, W, Hh); f.drawImage(tmp, 0, 0);
    }
  }
  const clip = document.createElement('canvas'); clip.width = W; clip.height = Hh;
  const cx = clip.getContext('2d'); cx.fillStyle = '#fff';
  for (const g of list) { pathFor(cx, g, X, Y); cx.fill('evenodd'); }
  f.globalCompositeOperation = 'destination-in';
  f.drawImage(clip, 0, 0);
  ctx.drawImage(fld, 0, 0);
  ctx.lineWidth = opts.line;
  ctx.strokeStyle = 'rgba(31,111,168,0.85)';
  for (const g of list) { pathFor(ctx, g, X, Y); ctx.stroke(); }
  const ms = mask.width / W;
  mctx.fillStyle = '#fff';
  for (const g of list) { pathFor(mctx, g, (E) => X(E) * ms, (N) => Y(N) * ms); mctx.fill('evenodd'); }
  return { color, mask };
}
function canvasTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
const boundsOf = (win) => new THREE.Vector4(sx(win.E0), sz(win.N1), sx(win.E1), sz(win.N0));

// ------------------------------------------------------------------ build scene
let overview = {}, ptsMesh, meltPtsMesh = null, outlineLines, borderLines;

function buildOverview(border) {
  const e0 = Math.min(...G.map((g) => g.bb[0])) - 800, e1 = Math.max(...G.map((g) => g.bb[2])) + 800;
  const n0 = Math.min(...G.map((g) => g.bb[1])) - 800, n1 = Math.max(...G.map((g) => g.bb[3])) + 800;
  const W = Math.min(4096, renderer.capabilities.maxTextureSize);
  const Hh = Math.round(W * (n1 - n0) / (e1 - e0));
  overview.win = { E0: e0, E1: e1, N0: n0, N1: n0 + Hh * (e1 - e0) / W };
  overview.W = W; overview.H = Hh;
  paintOverview();
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const geo = buildTerrain(0, 0, T.nx - 1, T.ny - 1, small ? 2 : 1);
  overview.terrain = new THREE.Mesh(geo, terrainMaterial(overview.tex, boundsOf(overview.win)));
  scene.add(overview.terrain);

  const shellGeo = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) shellGeo.setAttribute(k, geo.attributes[k]);
  const pos = geo.attributes.position.array, ix = geo.index.array, keep = [];
  const b = boundsOf(overview.win);
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3;
    const x = pos[a], z = pos[a + 2];
    if (x < b.x || x > b.z || z < b.y || z > b.w) continue;
    const u = (x - b.x) / (b.z - b.x), v = (z - b.y) / (b.w - b.y);
    const m = overview.coarse[Math.min(overview.coarseH - 1, Math.floor(v * overview.coarseH)) * overview.coarseW + Math.min(overview.coarseW - 1, Math.floor(u * overview.coarseW))];
    if (m) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  }
  shellGeo.setIndex(new THREE.Uint32BufferAttribute(keep, 1));
  overview.cut = DCUT;
  overview.shell = new THREE.Mesh(shellGeo, shellMaterial(overview.maskTex, b, overview.cut));
  overview.shell.renderOrder = 2;
  scene.add(overview.shell);
  shellGeo.computeBoundingSphere(); shellGeo.computeBoundingBox(); geo.computeBoundingBox();
  const drop = function () { this.array = null; };
  for (const a of Object.values(geo.attributes)) a.onUpload(drop);
  geo.index.onUpload(drop); shellGeo.index.onUpload(drop);

  buildPoints();
}

// sharper outlines for every glacier on the whole-country view (block look): the ice mask and the outline-history
// textures are painted at 4096 px across Switzerland (about 85 m a pixel) instead of 2048 (170 m); 2048 on small screens
function OV_SHARP() { return Math.min(BLK && innerWidth > 900 ? 4096 : 2048, renderer.capabilities.maxTextureSize); }
function paintOverview() {
  const { color, mask } = paintWindow(overview.win, overview.W, overview.H, { maskW: OV_SHARP(), hatch: 5, line: 1, blur: 0 });
  if (overview.tex) { overview.tex.image = color; overview.tex.needsUpdate = true; }
  else overview.tex = canvasTex(color);
  if (!overview.maskTex) {
    overview.maskTex = canvasTex(mask);
    const cw = 512, ch = Math.round(cw * mask.height / mask.width);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d'); x.drawImage(mask, 0, 0, cw, ch);
    const d = x.getImageData(0, 0, cw, ch).data, occ = new Uint8Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      if (d[(j * cw + i) * 4] > 0) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const jj = j + dj, ii = i + di;
        if (jj >= 0 && ii >= 0 && jj < ch && ii < cw) occ[jj * cw + ii] = 1;
      }
    }
    overview.coarse = occ; overview.coarseW = cw; overview.coarseH = ch;
  }
}

function densify(ring, maxStep) {
  const out = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const [a, b] = ring[i], [c, d] = ring[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / maxStep));
    for (let k = 0; k < n; k++) out.push([a + (c - a) * k / n, b + (d - b) * k / n]);
  }
  out.push(ring[ring.length - 1]);
  return out;
}
function lines(arr, color, opacity) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
}

function buildPoints() {
  const C = thMeta.cell_m, [gx0, gy0] = thMeta.grid_origin_lv95;
  const p = [], c = [], k = [];
  const col = new THREE.Color(), lost = new THREE.Color(0xe8739a);
  for (let i = 0; i < cells.length; i += 4) {
    const kind = cells[i + 3] & 3;
    if (kind === 2) continue;
    const E = gx0 + (cells[i] + 0.5) * C, N = gy0 + (cells[i + 1] + 0.5) * C;
    const y = surfaceY(E, N, NaN);
    if (isNaN(y)) continue;
    p.push(sx(E), y + 0.055, sz(N));
    if (kind === 0) rampColor(cells[i + 2] / 10, col); else col.copy(lost);
    c.push(col.r, col.g, col.b);
    k.push(kind);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(k, 1));
  ptsMesh = new THREE.Points(g, new THREE.ShaderMaterial({
    vertexShader: ptsVS, fragmentShader: ptsFS, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uScale: { value: 800 }, uShowM: { value: 1 }, uShowL: { value: 1 }, uFog: fogU, uFogR: fogR },
  }));
  ptsMesh.renderOrder = 3;
  scene.add(ptsMesh);
}


// ------------------------------------------------------------------ ice volume
const iceVS = /* glsl */`
  attribute float aH;      // reference (2023) ice thickness, scene units, true vertical scale
  attribute float aCat;    // catchment index
  attribute vec2 aGS;      // slope of the 2023 ice surface (dy/dx, dy/dz)
  attribute vec2 aGH;      // slope of the thickness field
  attribute float aGl;     // glacier index (SGI 2023 / ice model), -1 = none
  attribute float aDh;     // Huss et al. (2010) normalised thickness change of this cell (0 top .. 1 tongue)
  uniform float uR[12]; uniform float uOn; uniform float uVE;
  uniform sampler2D uGF; uniform float uNG;   // per glacier: r = metres of thinning per unit aDh (year), g = (base year), b = ELA proxy
  uniform float uSelG;                        // ice-model index of the selected glacier, -1 = none
  uniform float uHovG;                        // ice-model index of the hovered glacier, -1 = none
  varying vec3 vW; varying vec3 vN; varying float vT; varying float vEla; varying vec2 vGr; varying float vSel; varying float vHov;
  void main() {
    vSel = aGl > -0.5 && abs(aGl - uSelG) < 0.5 ? 1.0 : 0.0;
    vHov = aGl > -0.5 && abs(aGl - uHovG) < 0.5 ? 1.0 : 0.0;
    float r = uR[int(aCat + 0.5)];
    vec3 p = position;
    float hMeters = aH / uVE * 1000.0;
    vec4 gf = aGl > -0.5 ? texture2D(uGF, vec2((aGl + 0.5) / uNG, 0.5)) : vec4(0.0);
    float newMeters = aGl > -0.5 ? max(0.0, hMeters - gf.r * aDh) : hMeters * r;
    ${BLK ? '// block look: the larger past ice is the real SGI extent painted on the relief; the ice body never rises\n    // above its 2023 surface, so it does not float above the painted ice of earlier years\n    newMeters = min(newMeters, hMeters);' : ''}
    vEla = aGl > -0.5 ? gf.b : 2900.0;
    float newH = (newMeters / 1000.0) * uVE;
    p.y = (position.y - aH) + newH + 0.002;
    float k = aH > 1e-5 ? newH / aH : 0.0;
    vec2 g = aGS + (k - 1.0) * aGH;
    vN = normalize(vec3(-g.x, 1.0, -g.y));
    vGr = g / uVE;
    vT = newMeters;
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const iceFS = /* glsl */`
  uniform float uOn; uniform float uTime; uniform vec3 uFog; uniform vec2 uFogR; uniform vec4 uCut; uniform float uVE;
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uUseMask; uniform float uAK; uniform float uSelK; uniform float uFar; uniform float uDK; uniform float uHvOn;
  varying vec3 vW; varying vec3 vN; varying float vT; varying float vEla; varying vec2 vGr; varying float vSel; varying float vHov;
  float crH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float crN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(crH(i), crH(i + vec2(1.0, 0.0)), f.x), mix(crH(i + vec2(0.0, 1.0)), crH(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main() {
    if (vT < 0.5) discard;
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    float om = 1.0, omE = 1.0;   // omE: the raw mask value, for a crisp edge in the block look
    if (uUseMask > 0.5) {
      om = texture2D(uMask, vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y))).r;
      if (om < 0.08) discard;
      omE = om;
      om = smoothstep(0.08, 0.6, om);
    }
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    vec3 L = ${SUN_GLSL};
    ${POINTS ? `
    // Translucent ice-blue glass over white relief with liquid-like wave shimmer
    float abP = 1.0 - exp(-vT / 150.0);
    vec3 thinP = vec3(0.76, 0.90, 0.98);
    vec3 midP  = vec3(0.42, 0.72, 0.92);
    vec3 deepP = vec3(0.14, 0.44, 0.74);
    vec3 icol = abP < 0.5 ? mix(thinP, midP, abP * 2.0) : mix(midP, deepP, abP * 2.0 - 1.0);
    float liqW = 0.5 + 0.5 * sin(vW.x * 3.8 + vW.z * 3.4 - uTime * 2.1 + crN(vW.xz * 9.0) * 3.0);
    icol = mix(icol, icol * 1.12, liqW * 0.25);
    float difP = max(dot(n, L), 0.0);
    icol *= 0.85 + 0.25 * difP;
    float frP = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    icol = mix(icol, vec3(0.95, 0.98, 1.0), frP * 0.40);
    float elevP = vW.y * 1000.0 / uVE;
    float accP = smoothstep(-60.0, 60.0, elevP - vEla);
    vec3 firnP = vec3(0.97, 0.98, 1.0) * (0.86 + 0.18 * difP);
    float slP = length(vGr);
    vec2 fdP = slP > 1e-4 ? vGr / slP : vec2(1.0, 0.0);
    vec2 acP = vec2(-fdP.y, fdP.x);
    float phP = dot(vW.xz, fdP) / 0.055 + 1.6 * crN(vW.xz * 18.0);
    float dP = min(fract(phP), 1.0 - fract(phP));
    float fwC = fwidth(phP);
    float lineP = (1.0 - smoothstep(0.10, 0.10 + 1.2 * fwC, dP)) * smoothstep(0.55, 0.62, crN(vec2(dot(vW.xz, acP) * 22.0, floor(phP) * 3.7)));
    float crevP = lineP * smoothstep(0.10, 0.28, slP) * (1.0 - smoothstep(0.35, 0.9, fwC)) * smoothstep(8.0, 30.0, vT);
    icol = mix(icol, firnP, accP * 0.85);
    icol = mix(icol, vec3(0.16, 0.34, 0.56), crevP * 0.85);
    float aP = clamp(0.42 + 0.34 * abP + 0.14 * frP, 0.0, 0.84);
    aP = mix(aP, 0.93, accP * 0.85);
    float fP = (1.0 - 0.25 * smoothstep(uFogR.x, uFogR.y, length(cameraPosition - vW))) * uOn * om;
    gl_FragColor = vec4(icol * aP * fP, aP * fP);
    return;` : ''}
    ${BLK ? `
    // block look: the ice lit from within - a bright ice-blue white, brightest where it is thick and along
    // its grazing edges (fresnel); it is the only part of the scene above the bloom threshold, so it glows
    // natural glacier surface, from the model's own fields: firn / snow above the glacier's snow line (vEla, the
    // per-glacier ELA proxy), bare blue-grey ice below it, flow bands and crevasses along the real ice-surface slope,
    // debris on the low tongues, and thin dirty ice along the margins
    float difB = max(dot(n, L), 0.0);
    float tkB = smoothstep(0.0, 220.0, vT);   // modelled / measured thickness: thick ice turns a deeper ice blue
    float elB = vW.y / uVE * 1000.0;
    float accB = smoothstep(-90.0, 110.0, elB - vEla + 120.0 * (crN(vW.xz * 7.0) - 0.5));   // a ragged snow line
    vec3 iceB  = mix(vec3(0.600, 0.740, 0.810), vec3(0.910, 0.955, 0.975), difB);   // bare ice: near-white with a faint ice-blue tint, a soft blue in its shade
    vec3 firnB = mix(vec3(0.780, 0.850, 0.900), vec3(0.975, 0.982, 0.988), difB);   // firn and snow: white, a cool light blue in its shade
    float slB = length(vGr);
    vec2 fdB = slB > 1e-4 ? vGr / slB : vec2(1.0, 0.0), acB = vec2(-fdB.y, fdB.x);
    float qB = dot(vW.xz, acB) * 40.0;
    float bandK = 1.0 - smoothstep(0.35, 1.0, fwidth(qB));   // fade the fine bands out from afar (no shimmer)
    iceB *= 1.0 + (crN(vec2(qB, dot(vW.xz, fdB) * 3.0)) - 0.5) * 0.14 * bandK;   // flow bands / dirt streaks along the flow
    float phB = dot(vW.xz, fdB) / 0.045 + 1.6 * crN(vW.xz * 18.0);
    float fwP = fwidth(phB);
    float crB = (1.0 - smoothstep(0.08, 0.08 + 1.2 * fwP, min(fract(phB), 1.0 - fract(phB))))
              * smoothstep(0.55, 0.62, crN(vec2(qB * 0.55, floor(phB) * 3.7)))
              * smoothstep(0.12, 0.30, slB) * (1.0 - smoothstep(0.35, 0.9, fwP)) * smoothstep(10.0, 35.0, vT);
    vec3 icolB = mix(iceB, firnB, accB);
    icolB *= 0.97 + 0.05 * crN(vW.xz * 4.0);   // mottling, as on real ice and firn
    icolB = mix(icolB, vec3(0.120, 0.420, 0.540), crB * 0.45);   // crevasses on the steep icefalls: thin deep-blue cracks across the flow
    icolB = mix(icolB, vec3(0.560, 0.550, 0.535) * (0.80 + 0.25 * difB), smoothstep(2500.0, 1800.0, elB) * 0.16 * (1.0 - accB));   // low tongues: a little debris grey
    icolB *= mix(vec3(1.0), vec3(0.88, 0.96, 0.99), tkB * 0.45 * (1.0 - 0.7 * accB));   // thick bare ice: a glacial blue
    float frB = pow(1.0 - max(dot(n, normalize(cameraPosition - vW)), 0.0), 3.0);
    icolB = min(icolB + vec3(0.03) * frB, vec3(0.985));
    icolB = mix(icolB, vec3(0.560, 0.640, 0.680) * (0.75 + 0.30 * difB), (1.0 - smoothstep(0.32, 0.85, omE)) * 0.45);   // the margins: thin, slightly greyer ice
    // the selected glacier: its ice turns near-white (the text colour), the other glaciers keep the ice blue
    vec3 selC = icolB * vec3(0.93, 0.97, 1.02);   // selected glacier: its real ice colour, a touch cooler (orange stays for loss only)
    icolB = mix(icolB, selC, vSel * uSelK);
    // seen from afar (the whole country) today's ice is a clear ice blue (the legend's 'Ice today'), so the glaciers stand out
    // from the light grey relief; close up it fades back to its real white
    vec3 slateB = vec3(0.860, 0.905, 0.945) * (0.90 + 0.20 * max(dot(n, L), 0.0));   // pale blue-grey ice from afar
    icolB = mix(icolB, slateB, uFar);
    // the hovered glacier: its ice lights up near-white, so it stands out even on the whole-country view
    icolB *= mix(1.0, 0.72, uHvOn * (1.0 - vHov));   // the other glaciers step back, so the hovered one stands alone
    icolB = mix(icolB, vec3(1.0, 1.0, 1.0) * (0.92 + 0.10 * max(dot(n, L), 0.0)), vHov * 0.88);
    float dB = length(cameraPosition - vW);
    float fB = (1.0 - 0.25 * smoothstep(uFogR.x, uFogR.y, dB)) * uOn * smoothstep(0.30, 0.50, omE) * (1.0 - uDK);   // a crisp edge, not a soft fade   // gives way to the dots from afar
    gl_FragColor = vec4(icolB * fB, fB);
    return;` : ''}
    ${WHITE ? `
    float elevI = vW.y / uVE * 1000.0;
    float tk = smoothstep(0.0, 320.0, vT);
    vec3 icol = mix(vec3(0.80, 0.91, 0.985), vec3(0.36, 0.64, 0.92), tk);
    float difI = max(dot(n, L), 0.0);
    icol *= 0.86 + 0.22 * difI;
    icol = mix(icol, vec3(0.06, 0.32, 0.68), (1.0 - smoothstep(1.0, 8.0, vT)) * 0.85);
    float dI = length(cameraPosition - vW);
    float fI = (1.0 - 0.15 * smoothstep(uFogR.x, uFogR.y, dI)) * uOn * om;
    gl_FragColor = vec4(icol * 0.97 * fI, 0.97 * fI);
    return;` : ''}
    float ab = 1.0 - exp(-vT / 160.0);
    vec3 thin = vec3(0.62, 0.81, 0.91), mid = vec3(0.27, 0.51, 0.76), deep = vec3(0.09, 0.24, 0.47);
    vec3 body = ab < 0.5 ? mix(thin, mid, ab * 2.0) : mix(mid, deep, ab * 2.0 - 1.0);
    float dif = max(dot(n, L), 0.0);
    vec3 col = body * (0.70 + 0.40 * dif);
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    col = mix(col, vec3(0.88, 0.93, 0.97), fr * 0.45);
    float fw = max(fwidth(vT), 1e-3);
    float cl = (1.0 - smoothstep(0.6, 1.6, abs(mod(vT + 25.0, 50.0) - 25.0) / fw)) * smoothstep(15.0, 45.0, vT);
    col = mix(col, vec3(0.93, 0.96, 0.99), cl * 0.32);
    float spec = pow(max(dot(n, normalize(L + v)), 0.0), 60.0) * 0.25;
    float a = clamp((0.50 + 0.38 * ab + 0.14 * fr) * uAK + 0.12 * cl, 0.0, 0.92);
    vec3 rgb = col * a + vec3(1.0) * spec;
    ${DARK ? 'rgb += vec3(0.18, 0.46, 0.86) * (0.32 + 0.40 * ab + 0.70 * fr + 0.25 * cl) * 0.55;' : ''}
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.45 * smoothstep(uFogR.x, uFogR.y, d)) * uOn * om;
    gl_FragColor = vec4(rgb * f, a * f);
  }`;

const ghostVS = /* glsl */`
  attribute float aH; attribute float aCat; attribute vec2 aGS; attribute vec2 aGH; attribute float aGl; attribute float aDh;
  uniform float uR[12]; uniform float uG[12]; uniform float uOn; uniform float uVE; uniform float uTime;
  uniform sampler2D uGF; uniform float uNG;
  varying vec3 vW; varying vec3 vN; varying float vGap;
  void main() {
    int c = int(aCat + 0.5);
    vec3 p = position;
    float hMeters = aH / uVE * 1000.0;
    vec4 gf = aGl > -0.5 ? texture2D(uGF, vec2((aGl + 0.5) / uNG, 0.5)) : vec4(0.0);
    float baseM = aGl > -0.5 ? max(0.0, hMeters - gf.g * aDh) : hMeters * uG[c];
    float curM  = aGl > -0.5 ? max(0.0, hMeters - gf.r * aDh) : hMeters * uR[c];
    float gap = max(0.0, baseM - curM);
    float baseH = (baseM / 1000.0) * uVE;
    p.y = (position.y - aH) + baseH + 0.004;
    ${POINTS ? `
    // Subtle liquid ripple along the retreating melt boundary
    float mAmt = clamp((gap - 2.0) / 40.0, 0.0, 1.0);
    float wave = sin(p.x * 2.6 + p.z * 2.2 - uTime * 1.6) * 0.012 * mAmt;
    p.y += wave;
    ` : ''}
    float k = aH > 1e-5 ? baseH / aH : 0.0;
    vec2 g = aGS + (k - 1.0) * aGH;
    vN = normalize(vec3(-g.x, 1.0, -g.y));
    vGap = baseM - curM;
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ghostFS = /* glsl */`
  uniform float uOn; uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE; uniform vec4 uCut; uniform float uTime;
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uUseMask;
  varying vec3 vW; varying vec3 vN; varying float vGap;
  void main() {
    if (vGap < 2.0) discard;
    ${BLK ? 'discard;   // block look: lost ice is the real lost area on the relief, not a modelled shell in the air' : ''}
    ${POINTS ? `
    // Liquid crimson-pink melt boundary where the glacier has retreated and lost ice
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    if (uUseMask > 0.5 && texture2D(uMask, vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y))).r < 0.08) discard;
    vec3 nG = normalize(vN), vG = normalize(cameraPosition - vW);
    if (!gl_FrontFacing) nG = -nG;
    float frG = pow(1.0 - abs(dot(nG, vG)), 2.0);
    float kG = smoothstep(2.0, 48.0, vGap);
    float fwR = max(fwidth(vGap), 1e-3);
    float pulse = 0.92;
    float redRim = (1.0 - smoothstep(0.6, 2.2, abs(vGap - 8.0) / fwR)) * smoothstep(2.0, 10.0, vGap);
    // LOSS colour (crimson-pink), kept apart from the orange-red of the temperature scale
    vec3 baseRed = vec3(0.92, 0.14, 0.44);
    vec3 brightRed = vec3(1.0, 0.45, 0.68);
    vec3 colR = mix(baseRed, brightRed, clamp(redRim * 0.85 + frG * 0.40, 0.0, 1.0));
    float aG = (0.12 + 0.24 * frG + 0.55 * redRim) * kG * pulse * uOn * (1.0 - 0.35 * smoothstep(uFogR.x, uFogR.y, length(cameraPosition - vW)));
    gl_FragColor = vec4(colR * aG, aG);
    return;` : ''}
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    if (uUseMask > 0.5 && texture2D(uMask, vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y))).r < 0.08) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    if (!gl_FrontFacing) n = -n;
    float fr = pow(1.0 - abs(dot(n, v)), 2.5);
    float k = smoothstep(2.0, 50.0, vGap);
    float a = (0.05 + 0.22 * fr) * k;
    vec3 col = vec3(0.95, 0.66, 0.77);   // shell of the lost ice: a light shade of the pink
    float fw = max(fwidth(vGap), 1e-3);
    float edge = 1.0 - smoothstep(0.5, 1.5, abs(vGap - 10.0) / fw);
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.75 * smoothstep(uFogR.x, uFogR.y, d)) * uOn;
    a = ${WHITE ? '(a * 0.35) * f' : '(a + 0.55 * edge) * f'};
    gl_FragColor = vec4(col * a, a);
  }`;

const mouseU = { value: new THREE.Vector3() }, mouseOnU = { value: 0 }, mouseRU = { value: 2 };
const dotF = { value: new Array(12).fill(0) }, dotFG = { value: new Array(12).fill(0) }, dotN = { value: new Array(12).fill(1) };
let iceDots = null, lostDots = null, formerDots = null, DOT_VMAX = null;
S.lostIce = true;
function updateDotFractions(y) {
  if (!DOT_VMAX) return;
  ICE.catchments.forEach((name, c) => {
    const vm = DOT_VMAX[c];
    dotF.value[c] = vm > 0 ? volAt(name, y) / vm : 0;
    dotFG.value[c] = vm > 0 ? volAt(name, cmpYear()) / vm : 0;
  });
}
let iceMesh, ghostMesh;
const ghostU = { value: new Array(12).fill(1) };
const DCUT = new THREE.Vector4(1e9, 1e9, -1e9, -1e9), NOCUT = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);
let ICEH = null, ICEC = null;
const iceKey = (i, j) => i * 100000 + j;
function iceTh(E, N) {
  if (!ICEH) return 0;
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const fi = (E - gx0) / C - 0.5, fj = (N - gy0) / C - 0.5;
  const i = Math.floor(fi), j = Math.floor(fj), dx = fi - i, dy = fj - j;
  const g = (a, b) => ICEH.get(iceKey(a, b)) || 0;
  return (g(i, j) * (1 - dx) + g(i + 1, j) * dx) * (1 - dy) + (g(i, j + 1) * (1 - dx) + g(i + 1, j + 1) * dx) * dy;
}
function iceCatAt(E, N) {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const i = Math.floor((E - gx0) / C), j = Math.floor((N - gy0) / C);
  for (let r = 0; r <= 2; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
    const c = ICEC.get(iceKey(i + di, j + dj));
    if (c !== undefined) return c;
  }
  return 0;
}
const NOMASK = { uMask: { value: null }, uMB: { value: new THREE.Vector4() }, uUseMask: { value: 0 }, uAK: { value: 1 } };
function iceMaterial(cut, m = NOMASK) {
  return new THREE.ShaderMaterial({
    vertexShader: iceVS, fragmentShader: iceFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: WHITE || POINTS, polygonOffsetFactor: WHITE || POINTS ? -4 : 0, polygonOffsetUnits: WHITE || POINTS ? -40 : 0,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uOn: iceOnU, uVE: { value: VE }, uTime: timeU, uFog: fogU, uFogR: fogR, uCut: { value: cut }, uGF: glfU, uNG: glnU, uSelG: selGU, uSelK: selKU, uFar: farU, uHovG: hovGU, uDK: dotsKU, uHvOn: hovOnU, ...m },
  });
}
function ghostMaterial(cut, m = NOMASK) {
  return new THREE.ShaderMaterial({
    vertexShader: ghostVS, fragmentShader: ghostFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uG: ghostU, uOn: iceOnU, uVE: { value: VE }, uTime: timeU, uFog: fogU, uFogR: fogR, uCut: { value: cut }, uGF: glfU, uNG: glnU, uSelG: selGU, uSelK: selKU, ...m },
  });
}

const glfU = { value: null }, glnU = { value: 1 };
const selGU = { value: -1 }, selKU = { value: 0 };   // selected glacier (ice-model index) and its fade 0..1
const hovGU = { value: -1 };   // hovered glacier (ice-model index), block look: its ice lights up
// ------------------------------------------------------------------ glacier markers for the far view (block look)
// From afar the glaciers are round markers (after the markers of the Prototype_interface version): one per glacier
// at its label point, diameter 8 px + 3.7 px x sqrt(SGI 2023 area, km2), as soft gradient blobs; largest first, many at
// once (only the dense centres keep apart), clear of the editorial pieces; smaller glaciers join as you zoom in. Hover shows the name, a click opens the glacier.
// Zooming in, the markers fade out and the real ice (white) and the lost-area tint fade in.
const dotsKU = { value: 0 };   // 0 close up .. 1 far: markers in, ice mesh and loss tint out
const markerEls = new Map();
let markerList = null;
function updateGlDots() {
  if (!BLK || EMBED) return;
  dotsKU.value = farU.value * farU.value * (3 - 2 * farU.value);
  const box = $('gl-markers');
  if (box) { box.style.opacity = dotsKU.value.toFixed(3); box.classList.toggle('off', dotsKU.value < 0.25); }
}
function updateMarkers(W, Hh, blocks, dist) {
  const box = $('gl-markers');
  if (!box || !G.length) return;
  if (dotsKU.value < 0.005) { for (const el of markerEls.values()) el.hidden = true; return; }
  if (!markerList) markerList = G.filter((g) => g.label && g.p && g.p.area_km2 > 0).sort((a, b) => b.p.area_km2 - a.p.area_km2);
  // Filtered results can include small glaciers omitted from the overview.
  const minArea = GX.filterActive ? 0 : dist > 250 ? 0.15 : dist > 120 ? 0.08 : 0.03;
  const placed = [], used = new Set();
  const ov = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  for (const g of markerList) {
    if (g.p.area_km2 < minArea) break;
    if (g === S.selected || (GX.filterActive && !GX.buttons.has(g))) continue;
    v3.set(sx(g.label[0]), g.labelY + 0.14, sz(g.label[1])).project(camera);
    if (v3.z < -1 || v3.z > 1 || Math.abs(v3.x) > 1 || Math.abs(v3.y) > 1) continue;
    const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * Hh;
    if (x < 18 || x > W - 18 || y < 74 || y > Hh - 18) continue;
    // crisp dots: area ∝ today's ice (SGI 2023); dots never touch (2 px gap), only the thin 1931 rings may cross
    const d = 4 + 2.4 * Math.sqrt(g.p.area_km2), r = d * 0.5 + 2;
    const b = { left: x - r, right: x + r, top: y - r, bottom: y + r };
    if (blocks.some((o) => ov(b, o)) || placed.some((o) => ov(b, o))) continue;
    placed.push(b); used.add(g);
    if (used.size > 700) break;
    let el = markerEls.get(g);
    if (!el) {
      const name = g.p.name || `Glacier ${g.p.sgi}`;
      el = document.createElement('button');
      el.type = 'button'; el.className = 'gl-marker';
      el.setAttribute('aria-label', `Explore ${name}`);
      el.innerHTML = `<span class="gl-marker-name" aria-hidden="true"></span>`;
      el.firstChild.textContent = name;
      el.style.setProperty('--marker-size', `${d.toFixed(1)}px`);
      el.addEventListener('click', () => focusGlacier(g));
      box.appendChild(el); markerEls.set(g, el);
    }
    // a thin ring: the same glacier in SGI 1931 (GLAMOS), on the same scale - the gap between ring and dot is the ice lost
    if (GREC && el.dataset.ring == null) {
      const a0 = GREC[g.p.sgi]?.area?.[1931];
      el.dataset.ring = a0 > g.p.area_km2 ? (4 + 2.4 * Math.sqrt(a0)).toFixed(1) : '';
      if (el.dataset.ring) { el.style.setProperty('--ring-size', `${el.dataset.ring}px`); el.classList.add('has-ring'); }
    }
    el.hidden = false;
    el.classList.toggle('hot', g === S.hover);   // ex187: a glacier hovered in the list lights its dot too
    el.style.left = x.toFixed(1) + 'px'; el.style.top = y.toFixed(1) + 'px';
  }
  for (const [g, el] of markerEls) if (!used.has(g)) el.hidden = true;
}
const GLF = { n: 0, K: 64, F: null, V0: null, D: null, cat: null, data: null, key: '' };
let ICEG = null, ICED = null;
function hussDh(hr, area) {
  const [a, b, c, gm] = area > 20 ? [-0.02, 0.12, 0, 6] : area > 5 ? [-0.05, 0.19, 0.01, 4] : [-0.30, 0.60, 0.09, 2];
  const x = hr + a;
  return Math.max(0.01, Math.min(1, Math.sign(x) * Math.pow(Math.abs(x), gm) + b * x + c));
}
function buildMeltModel(Hc, Gc) {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95, n = ICE.glaciers.length;
  const byIdx = new Array(n).fill(null);
  for (const g of G) if (g.p && g.p.idx != null && g.p.idx < n) byIdx[g.p.idx] = g.p;
  const cellsOf = Array.from({ length: n }, () => []);
  for (const [k, H] of Hc) {
    const gl = Gc.get(k); if (gl == null || gl < 0 || gl >= n) continue;
    const i = Math.floor(k / 100000), j = k % 100000;
    const z = heightNear(gx0 + (i + 0.5) * C, gy0 + (j + 0.5) * C);
    cellsOf[gl].push([k, H, isNaN(z) ? 0 : z]);
  }
  const K = GLF.K, F = new Float32Array(n * (K + 1)), V0 = new Float64Array(n), D = new Float64Array(n), ela = new Float32Array(n);
  ICED = new Map();
  for (let gi = 0; gi < n; gi++) {
    const cs = cellsOf[gi], p = byIdx[gi];
    ela[gi] = p && p.masl_med != null ? p.masl_med : 2900;
    if (!cs.length) continue;
    let zmin = Infinity, zmax = -Infinity;
    for (const c of cs) { zmin = Math.min(zmin, c[2]); zmax = Math.max(zmax, c[2]); }
    const area = p && p.area_km2 != null ? p.area_km2 : cs.length * 0.01;
    const rows = cs.map(([k, H, z]) => {
      const dh = hussDh(zmax > zmin ? (zmax - z) / (zmax - zmin) : 1, area);
      ICED.set(k, dh);
      return [H / dh, H, dh];
    }).sort((a, b) => a[0] - b[0]);
    let vol = 0, dsum = 0;
    for (const r of rows) { vol += r[1]; dsum += r[2]; }
    V0[gi] = vol; D[gi] = dsum;
    let gone = 0, left = dsum, j = 0;
    for (let q = 0; q <= K; q++) {
      const L = vol * q / K;
      for (;;) {
        const sNext = j < rows.length ? rows[j][0] : Infinity;
        const s = left > 0 ? (L - gone) / left : sNext;
        if (s <= sNext || j >= rows.length) { F[gi * (K + 1) + q] = Math.min(s, rows[rows.length - 1][0]); break; }
        gone += rows[j][1]; left -= rows[j][2]; j++;
      }
    }
  }
  GLF.n = n; GLF.F = F; GLF.V0 = V0; GLF.D = D; GLF.cat = ICE.glaciers.map((m) => (m ? m[0] : 0));
  GLF.data = new Float32Array(n * 4);
  for (let gi = 0; gi < n; gi++) GLF.data[gi * 4 + 2] = ela[gi];
  const t = new THREE.DataTexture(GLF.data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  glfU.value = t; glnU.value = n;
}
function meltS(gi, r) {
  const K = GLF.K;
  if (r >= 1) return GLF.D[gi] > 0 ? -(r - 1) * GLF.V0[gi] / GLF.D[gi] : 0;
  const x = Math.min(1, 1 - r) * K, q = Math.min(K - 1, Math.floor(x)), f = x - q, o = gi * (K + 1);
  return GLF.F[o + q] + (GLF.F[o + q + 1] - GLF.F[o + q]) * f;
}
function updateMelt(y) {
  if (!GLF.F) return;
  const b = cmpYear(), key = y.toFixed(3) + '|' + b;
  if (key === GLF.key) return;
  GLF.key = key;
  const rc = ICE.catchments.map((_, ci) => catRatio(ci, y)), rb = ICE.catchments.map((_, ci) => catRatio(ci, b));
  for (let gi = 0; gi < GLF.n; gi++) {
    const ci = GLF.cat[gi];
    GLF.data[gi * 4] = meltS(gi, rc[ci]); GLF.data[gi * 4 + 1] = meltS(gi, rb[ci]);
  }
  glfU.value.needsUpdate = true;
}
function meltVol(gi, y) {
  let v = 0; const s = meltS(gi, catRatio(GLF.cat[gi], y));
  for (const [k, H] of ICEH) if (ICEG.get(k) === gi) v += Math.max(0, H - s * ICED.get(k));
  return v * 0.01 / 1000;
}
function iceGlAt(E, N) {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const i = Math.floor((E - gx0) / C), j = Math.floor((N - gy0) / C);
  for (let r = 0; r <= 2; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
    const k = iceKey(i + di, j + dj), g = ICEG.get(k);
    if (g !== undefined) return [g, ICED.get(k) ?? 1];
  }
  return [-1, 0];
}
function buildIce() {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const Hc = new Map(), Cc = new Map(), Gc = new Map(), key = (i, j) => i * 100000 + j;
  for (let i = 0; i < iceCells.length; i += 5) {
    const k = key(iceCells[i], iceCells[i + 1]);
    Hc.set(k, iceCells[i + 2] / 10); Cc.set(k, iceCells[i + 4] >> 2); Gc.set(k, iceCells[i + 3]);
  }
  ICEH = Hc; ICEC = Cc; ICEG = Gc;
  buildMeltModel(Hc, Gc);
  const vid = new Map(), pos = [], aH = [], aCat = [], gS = [], gH = [], aGl = [], aDh = [];
  const Hget = (i, j) => Hc.get(key(i, j)) || 0;
  const addV = (i, j) => {
    const k = key(i, j);
    if (vid.has(k)) return;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    const h = heightNear(E, N);
    if (isNaN(h)) { vid.set(k, -1); return; }
    let cat = Cc.get(k);
    if (cat === undefined) for (let di = -1; di <= 1 && cat === undefined; di++) for (let dj = -1; dj <= 1; dj++) { const c2 = Cc.get(key(i + di, j + dj)); if (c2 !== undefined) { cat = c2; break; } }
    const d = C;
    const he = heightNear(E + d, N), hw = heightNear(E - d, N), hn = heightNear(E, N + d), hs = heightNear(E, N - d);
    const dhdE = ((isNaN(he) ? h : he) - (isNaN(hw) ? h : hw)) / (2 * d), dhdN = ((isNaN(hn) ? h : hn) - (isNaN(hs) ? h : hs)) / (2 * d);
    const dHdE = (Hget(i + 1, j) - Hget(i - 1, j)) / (2 * d), dHdN = (Hget(i, j + 1) - Hget(i, j - 1)) / (2 * d);
    vid.set(k, pos.length / 3);
    pos.push(sx(E), ySc(h), sz(N));
    aH.push(ySc(Hget(i, j))); aCat.push(cat || 0);
    const gd = iceGlAt(E, N); aGl.push(gd[0]); aDh.push(gd[1]);
    gS.push(dhdE * VE, -dhdN * VE);
    gH.push(dHdE * VE, -dHdN * VE);
  };
  for (const k of Hc.keys()) {
    const i = Math.floor(k / 100000), j = k % 100000;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) addV(i + di, j + dj);
  }
  const idx = [];
  const done = new Set();
  for (const k of Hc.keys()) {
    const i = Math.floor(k / 100000), j = k % 100000;
    for (let di = -1; di <= 0; di++) for (let dj = -1; dj <= 0; dj++) {
      const a0 = i + di, b0 = j + dj, q = key(a0, b0);
      if (done.has(q)) continue;
      done.add(q);
      const v00 = vid.get(key(a0, b0)), v10 = vid.get(key(a0 + 1, b0)), v01 = vid.get(key(a0, b0 + 1)), v11 = vid.get(key(a0 + 1, b0 + 1));
      if ([v00, v10, v01, v11].some((v) => v === undefined || v < 0)) continue;
      idx.push(v00, v10, v11, v00, v11, v01);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
  g.setAttribute('aCat', new THREE.Float32BufferAttribute(aCat, 1));
  g.setAttribute('aGS', new THREE.Float32BufferAttribute(gS, 2));
  g.setAttribute('aGH', new THREE.Float32BufferAttribute(gH, 2));
  g.setAttribute('aGl', new THREE.Float32BufferAttribute(aGl, 1));
  g.setAttribute('aDh', new THREE.Float32BufferAttribute(aDh, 1));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  iceMesh = new THREE.Mesh(g, iceMaterial(DCUT));
  iceMesh.frustumCulled = false;
  iceMesh.renderOrder = 1;
  ghostMesh = new THREE.Mesh(g, ghostMaterial(DCUT));
  ghostMesh.frustumCulled = false;
  ghostMesh.renderOrder = 2;
  scene.add(iceMesh, ghostMesh);

  Hice = new Float32Array(T.nx * T.ny);
  for (const [k, hm] of Hc) {
    const i = Math.floor(k / 100000), j = k % 100000;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    const c = Math.round((E - T.x_first_centre) / T.cell_m), r = Math.round((T.y_first_centre - N) / T.cell_m);
    if (c >= 0 && r >= 0 && c < T.nx && r < T.ny) Hice[r * T.nx + c] = Math.max(Hice[r * T.nx + c], hm);
  }
  ICE.catchments.forEach((c, i) => { ghostU.value[i] = catRatio(i, Y0); });
}

// ------------------------------------------------------------------ time
function volAt(cat, y) {
  const rows = MB.catchments[cat];
  const i = Math.max(0, Math.min(rows.length - 2, Math.floor(y) - rows[0][0]));
  const a = rows[i], b = rows[i + 1];
  const f = Math.max(0, Math.min(1, y - a[0]));
  return a[3] + (b[3] - a[3]) * f;
}
function rowAt(y) { const r = MB.catchments.Switzerland; return r[Math.max(0, Math.min(r.length - 1, y - r[0][0]))]; }
function updateRatios(y) {
  ICE.catchments.forEach((c, i) => {
    let cat = c;
    const ref = volAt(cat, ICE.ref_year);
    if (!(ref >= 0.01)) cat = 'Switzerland';
    ratioU.value[i] = volAt(cat, y) / volAt(cat, ICE.ref_year);
    ghostU.value[i] = volAt(cat, cmpYear()) / volAt(cat, ICE.ref_year);
  });
  updateMelt(y);
  updateDotFractions(y);
}
function catRatio(ci, y) {
  let cat = ICE.catchments[ci];
  if (!(volAt(cat, ICE.ref_year) >= 0.01)) cat = 'Switzerland';
  return volAt(cat, y) / volAt(cat, ICE.ref_year);
}
// ------------------------------------------------------------------ opening: the ice rewinds from 1915 to 2026 once
// The map opens in 1915 with only the title, the year and the big %; after a short pause time runs to 2026 (eased,
// about 7 s) and the figures, charts and key fade in. Skipped by any click / key / wheel, by the Skip button,
// on a second visit in the same tab session, with reduced motion, in embeds and when coming back from a block page.
const INTRO = { on: false, t0: 0, delay: 1300, dur: 11000 };   // 111 years in 11 s: about ten years a second, readable
// the camera of the opening: close over the Aletsch region (inside the swissALTI3D close-up that loads at start, so the
// past ice and the lost area are drawn), approaching slowly while time runs; at the end it flies back to all of Switzerland
function introCamera() {
  const g = G.find((q) => q.p && q.p.sgi === 'B36-26');
  if (!g) return false;
  const ce = (g.bb[0] + g.bb[2]) / 2, cn = (g.bb[1] + g.bb[3]) / 2;
  const size = Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) / 1000;
  const target = new THREE.Vector3(sx(ce), surfaceY(ce, cn, ySc(g.p.masl_med || 2500)), sz(cn));
  const dist = Math.max(14, size * 3.4) / DK;
  let az = glacierAxis(g); if (az == null) az = HOME_AZ;
  const near = viewFor(target, dist, 1.0, az), far = viewFor(target, dist * 1.35, 0.92, az - 0.25);
  for (const p of [near, far]) p.y = Math.max(p.y, surfaceY(lvE(p.x), lvN(p.z), 0) + 1.2);
  setView(target, far);
  flyTo(target, near, INTRO.delay + INTRO.dur, 0);
  return true;
}
// LV95 -> WGS84, swisstopo's approximate formulas (about 1 m here), for the coordinates in the hero card
function lv95ToWgs(E, N) {
  const y = (E - 2600000) / 1e6, x = (N - 1200000) / 1e6;
  const lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x * x * x;
  return [lat * 100 / 36, lon * 100 / 36];
}
const dms = (v, p, q) => { const d = Math.floor(Math.abs(v)), m = Math.round((Math.abs(v) - d) * 60); return `${d}°${String(m).padStart(2, '0')}′${v >= 0 ? p : q}`; };
// HOW IT WORKS pop-up: on the first visit it comes first and the rewind waits for "Start"; it can be reopened any time
function showHowto(first) {
  const el = $('howto'); if (!el) return;
  $('howto-go').innerHTML = first ? 'Start exploring <span aria-hidden="true">→</span>' : 'Got it';
  el.hidden = false; el.classList.toggle('first', !!first); document.body.classList.add('howto-open');
  $('howto-go').focus({ preventScroll: true });
}
function hideHowto() { const el = $('howto'); if (el) el.hidden = true; document.body.classList.remove('howto-open'); }
function setupHowto() {
  const go = $('howto-go'); if (!go) return;
  go.onclick = () => {
    hideHowto();
    if (INTRO.on && INTRO.waiting) {
      INTRO.waiting = false; INTRO.t0 = performance.now();
      introCamera();
      const card = $('hero-card'); if (card && INTRO.g) card.hidden = false;
    }
  };
  for (const id of ['hc-help', 'ed-howto']) { const b = $(id); if (b) b.onclick = () => showHowto(false); }
  // ex209: "Map controls" next to "How it works": how to move the map, on hover or on click (click again, Esc or a
  // click elsewhere closes it)
  const nav = $('ed-nav'), navB = $('ed-nav-b');
  if (nav && navB) {
    const set = (on) => { nav.classList.toggle('on', on); navB.setAttribute('aria-expanded', on); };
    navB.onclick = (e) => { e.stopPropagation(); set(!nav.classList.contains('on')); };
    document.addEventListener('pointerdown', (e) => { if (!nav.contains(e.target)) set(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  }
}
// HERO: the opening is a close-up of Aletsch melting 1915 -> 2026 with a small live card at the side. When the rewind
// ends the hero stays (2026, close up). "Explore Aletsch" opens the glacier; scrolling (or a key, or "Skip") flies back to
// all of Switzerland and brings in the map interface.
function startIntro() {
  INTRO.on = true; INTRO.rest = false; INTRO.t0 = performance.now();
  INTRO.g = G.find((q) => q.p && q.p.sgi === 'B36-26') || null;
  INTRO.close = introCamera();
  document.body.classList.add('intro');
  setYear(Y0, true); S.shownYear = null;
  // the "How it works" pop-up comes first every time the page opens; the rewind waits for "Start"
  INTRO.waiting = true;
  INTRO.howtoPending = true;   // ex204: shown by init once the first heavy frames are drawn (see below)
  const card = $('hero-card');
  if (card && INTRO.g) {
    const g = INTRO.g, [la, lo] = lv95ToWgs((g.bb[0] + g.bb[2]) / 2, (g.bb[1] + g.bb[3]) / 2);
    $('hc-name').textContent = g.p.name || 'Grosser Aletschgletscher';
    $('hc-coord').textContent = `${dms(la, 'N', 'S')} ${dms(lo, 'E', 'W')}`;
    card.hidden = INTRO.waiting;
    $('hc-tag-t').textContent = g.p.name || 'Grosser Aletschgletscher';
    $('hc-go').onclick = () => endIntro('glacier');
  }
  const skip = $('intro-skip'); if (skip) { skip.hidden = false; skip.onclick = () => endIntro(); }
  // scroll = go on to the map; the wheel must not also zoom the camera
  // while the pop-up is open a stray scroll does nothing (it must be closed with Start / Esc); afterwards scroll = the map
  INTRO.wheel = (e) => { e.preventDefault(); e.stopPropagation(); if (!INTRO.waiting) endIntro(); };
  INTRO.key = (e) => { if (['ArrowDown', 'PageDown', 'Space', 'Escape', 'End'].includes(e.code)) { e.preventDefault(); endIntro(); } };
  INTRO.ty = null;
  INTRO.ts = (e) => { INTRO.ty = e.touches[0].clientY; };
  INTRO.tm = (e) => { if (!INTRO.waiting && INTRO.ty != null && INTRO.ty - e.touches[0].clientY > 40) endIntro(); };
  window.addEventListener('wheel', INTRO.wheel, { passive: false, capture: true });
  window.addEventListener('keydown', INTRO.key, { capture: true });
  window.addEventListener('touchstart', INTRO.ts, { passive: true, capture: true });
  window.addEventListener('touchmove', INTRO.tm, { passive: true, capture: true });
}
function endIntro(to) {
  if (!INTRO.on) return;
  INTRO.on = false;
  window.removeEventListener('wheel', INTRO.wheel, { capture: true });
  window.removeEventListener('keydown', INTRO.key, { capture: true });
  window.removeEventListener('touchstart', INTRO.ts, { capture: true });
  window.removeEventListener('touchmove', INTRO.tm, { capture: true });
  setYear(Y1, true); S.shownYear = null;
  document.body.classList.remove('intro', 'hero-rest');
  hideHowto(); INTRO.waiting = false;
  for (const id of ['intro-skip', 'hero-card', 'hero-scroll', 'hc-tag']) { const el = $(id); if (el) el.hidden = true; }
  if (to === 'glacier' && INTRO.g) focusGlacier(INTRO.g, true);
  else if (INTRO.close && !S.selected) goHome(3200);
  poke();
}
function heroCard(y) {
  const g = INTRO.g; if (!g || !ICE) return;
  // the time line moves smoothly with the animation, not in whole-year steps
  const f = Math.max(0, Math.min(1, (y - Y0) / (Y1 - Y0)));
  const tf = $('hc-tfill'), tk = $('hc-tknob');
  if (tf) tf.style.width = `${(f * 100).toFixed(2)}%`;
  if (tk) tk.style.left = `${(f * 100).toFixed(2)}%`;
  const yr = Math.round(y);
  if (yr === INTRO.cy) return; INTRO.cy = yr;
  const m = ICE.glaciers && ICE.glaciers[g.p.idx];
  $('hc-year').textContent = yr;
  if (m) {
    const v = m[1] * catRatio(m[0], yr), v0 = m[1] * catRatio(m[0], Y0), lost = (1 - v / v0) * 100;   // whole years, as in the glacier panel
    $('hc-vol').textContent = fmt(v, 2) + ' km³';
    $('hc-lost').textContent = lost < 0.5 ? (lost < -0.5 ? '+' + fmt(-lost) + '%' : '0%') : '−' + fmt(lost) + '%';
    const bar = $('hc-bar'); if (bar) bar.style.width = `${Math.max(0, Math.min(100, lost)).toFixed(1)}%`;   // the share of the 1915 ice that is gone
    // the card shows only the loss: one big figure and the years it covers
    const big = $('hc-big'), lbl = $('hc-lbl');
    if (big) big.textContent = lost < 0.5 ? (lost < -0.5 ? '+' + fmt(-lost) + '%' : '0%') : '−' + fmt(lost) + '%';
    if (lbl) lbl.textContent = `Ice lost · ${Y0}–${yr}`;
    const cap = $('hc-cap'); if (cap) cap.textContent = `of Aletsch's ${Y0} ice lost by ${yr}`;
  }
  if (HIST) {
    const p = histPos(yr), k = Math.floor(p + 1e-6), t = p - k;
    $('hc-sgi').textContent = t < 0.02 || k >= HIST.length - 1 ? HIST[k].label : `SGI ${HIST[k].year} → ${HIST[k + 1].year}`;
    const src = $('hc-src'); if (src && !INTRO.rest) src.textContent = `Outline on the map · ${$('hc-sgi').textContent}`;
  }
}
// the glacier's name during the intro: a white name plate on a leader line at Aletsch, as the names on the map
const tagV = new THREE.Vector3();
function introTag() {
  const el = $('hc-tag'), g = INTRO.g;
  if (!el || !g || !g.label) return;
  tagV.set(sx(g.label[0]), g.labelY + 0.1, sz(g.label[1])).project(camera);
  const r = canvas.getBoundingClientRect();
  const ok = !INTRO.waiting && tagV.z < 1 && Math.abs(tagV.x) < 0.95 && Math.abs(tagV.y) < 0.9;
  el.hidden = !ok;
  if (ok) { el.style.left = Math.round(r.left + (tagV.x + 1) / 2 * r.width) + 'px'; el.style.top = Math.round(r.top + (1 - tagV.y) / 2 * r.height) + 'px'; }
}
// the glacier's name outside the intro: the same white name plate on a leader line, on the hovered glacier
// (or, with none hovered, on the selected one), anchored at the glacier's label point, or at the cursor when
// that point is out of view
function glTag() {
  const el = $('gl-tag');
  if (!el) return;
  const g = INTRO.on || document.body.classList.contains('howto-open') ? null : (S.hover || S.selected);
  if (!g || !g.label) { el.hidden = true; el.dataset.g = ''; return; }
  const r = canvas.getBoundingClientRect();
  tagV.set(sx(g.label[0]), g.labelY + 0.1, sz(g.label[1])).project(camera);
  let x, y;
  if (tagV.z < 1 && Math.abs(tagV.x) < 0.92 && Math.abs(tagV.y) < 0.85) { x = r.left + (tagV.x + 1) / 2 * r.width; y = r.top + (1 - tagV.y) / 2 * r.height; }
  else if (g === S.hover && S.hoverXY) [x, y] = S.hoverXY;
  else { el.hidden = true; return; }
  const key = g.p.sgi;
  if (el.dataset.g !== key) { el.dataset.g = key; $('gl-tag-t').textContent = g.p.name || 'Unnamed glacier'; }
  el.classList.toggle('is-sel', g === S.selected && g !== S.hover);
  el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
  el.hidden = false;
}
function introFrame(now) {
  introTag();
  if (INTRO.waiting) { INTRO.t0 = now; S.target = S.year = Y0; heroCard(Y0); return; }
  const t = Math.max(0, Math.min(1, (now - INTRO.t0 - INTRO.delay) / INTRO.dur));
  const k = 0.5 - 0.5 * Math.cos(Math.PI * t);   // gentle sine ease: a soft start and stop, an even pace in between
  S.target = S.year = Y0 + (Y1 - Y0) * k;
  heroCard(S.year);
  if (t >= 1 && !INTRO.rest) {
    INTRO.rest = true;   // the hero rests in 2026, close up, until the visitor scrolls or opens the glacier
    document.body.classList.add('hero-rest');
    // at rest, the card sums up the rewind in one line (same model as the figures above)
    const m = INTRO.g && ICE.glaciers && ICE.glaciers[INTRO.g.p.idx], src = $('hc-src');
    if (m && src) {
      const lost = (1 - catRatio(m[0], Y1) / catRatio(m[0], Y0)) * 100;
      src.textContent = lost > 0 ? `${fmt(lost)}% of its ${Y0} ice is gone` : `No net ice loss since ${Y0}`;
      src.classList.add('is-sum');
    }
    const sc = $('hero-scroll'); if (sc) sc.hidden = false;
  }
}
function setYear(y, immediate = false) {
  S.target = Math.max(Y0, Math.min(Y1, y));
  if (immediate) S.year = S.target;
  syncVertScale();
}
function setPlaying(on) {
  const wasPlaying = S.playing;
  S.playing = on;
  if (on) GX.finishWater?.();
  else if (wasPlaying) GX.scheduleWater?.();
  if (on && S.target >= Y1 - 0.01) { S.target = Y0; S.year = Y0; }
  $('play-icon').setAttribute('d', on ? 'M4 2.5h3v11H4zM9 2.5h3v11H9z' : 'M4 2.5v11l9-5.5z');
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}
const V1915 = () => MB.catchments.Switzerland[0][3];
const cmpYear = () => (S.compare ? S.cmp : Y0);
function renderYear(yr) {
  const r = rowAt(yr), b = cmpYear(), rb = rowAt(b), v0 = rb[3];
  $('year-out').textContent = yr; $('s-year').textContent = yr;
  if ($('year').value != yr && !S.dragging) $('year').value = yr;
  document.querySelectorAll('.cmp-y').forEach((el) => { el.textContent = b; });
  $('s-vol').textContent = fmt(r[3], 1);
  const lost = v0 - r[3];
  if ($('bk-vol')) {   // block look: the readout at the top right
    $('bk-vol').textContent = fmt(r[3], 1);
    $('bk-line').innerHTML = yr === b ? `the comparison year` : `<b>${lost > 0 ? '−' : '+'}${fmt(Math.abs(lost) / v0 * 100)}%</b> since ${b}<br>GLAMOS, all Swiss glaciers`;
    if ($('ed-pct')) renderEditorial(yr, b, r, v0, lost);
  }
  $('s-pct').textContent = Math.abs(lost) < 0.05 ? '0%' : (lost > 0 ? '−' : '+') + fmt(Math.abs(lost) / v0 * 100) + '%';
  $('s-loss').textContent = (lost >= 0 ? '' : '+') + fmt(Math.abs(lost), 1);
  $('s-loss-k').textContent = lost >= 0 ? 'km³ lost' : 'km³ more';
  $('s-area').textContent = fmt(r[1]);
  $('s-area-d').textContent = S.compare && rb[1] != null && r[1] != null ? `${r[1] - rb[1] > 0 ? '+' : '−'}${fmt(Math.abs(r[1] - rb[1]))} km² vs ${b}` : '';
  const water = Math.max(0, lost) * 0.9, yrs = water / 0.931;
  $('s-water').textContent = fmt(water, 1);
  $('s-water-k').textContent = lost > 0.05 ? `≈ ${fmt(yrs)} ${Math.round(yrs) === 1 ? 'year' : 'years'} of Swiss public water supply` : `no ice lost since ${b}`;
  $('s-mb').textContent = r[2] == null ? 'mass balance not given' : `mass balance ${r[2] > 0 ? '+' : r[2] < 0 ? '−' : ''}${fmt(Math.abs(r[2]), 2)} m w.e.`;
  drawCursor(yr);
  renderTemp(yr);
  syncVertScale();
  if (S.selected) renderModelInfo(S.selected, yr);
  if (POINTS) renderDotLegend(yr, b);
}

// ------------------------------------------------------------------ editorial header + water equivalence (block look)
// all figures from GLAMOS Swisswide (MB.catchments.Switzerland: [year, area, mass balance, volume]); water: ice x 0.9,
// one year of Swiss public water supply = 0.931 km3 (SVGW 2022), as everywhere else in the project
function renderEditorial(yr, b, r, v0, lost) {
  const pct = Math.abs(lost) / v0 * 100, same = yr === b;
  $('ed-pct').textContent = same ? '0%' : (lost >= 0 ? '−' : '+') + fmt(pct) + '%';
  const r10 = yr - 10 >= Y0 ? rowAt(yr - 10) : null;
  const rate = r10 ? (r10[3] - r[3]) / 10 : null;
  $('ed-lede').innerHTML = same ? `Switzerland’s glacier ice in ${b}, the comparison year.`
    : `Switzerland’s glaciers ${lost >= 0 ? 'lost' : 'gained'} ${fmt(pct)}% of their ice between ${Math.min(b, yr)} and ${Math.max(b, yr)}.`
      + (rate != null && yr > b ? `<span class="ed-rate">${rate >= 0 ? '−' : '+'}${fmt(Math.abs(rate), 2)} km³ a year over ${yr - 10}–${yr}</span>` : '');
  $('ed-lost').textContent = (lost < 0 ? '+' : '') + fmt(Math.abs(lost), 1);
  $('ed-year').textContent = yr;
  const ice = Math.max(0, lost), water = ice * 0.9, yrs = water / 0.931;
  $('w-ice').textContent = fmt(ice, 1); $('w-water').textContent = fmt(water, 1);
  $('w-years').textContent = fmt(yrs); $('w-years2').textContent = fmt(yrs);
  $('ed-wwater').textContent = fmt(water, 1); $('ed-wyears').textContent = fmt(yrs);
  const n = Math.round(yrs), grid = $('w-grid');
  if (grid.childElementCount !== n) grid.innerHTML = '<i></i>'.repeat(n);
}

// ------------------------------------------------------------------ vertical interactive year scale (1915..2026)
let vScale = null;
function syncVertScale() {
  if (!vScale) return;
  const frac = (Math.max(Y0, Math.min(Y1, S.year)) - Y0) / (Y1 - Y0);
  const pct = (frac * 100).toFixed(2) + '%';
  vScale.fill.style.height = pct;
  vScale.thumb.style.top = pct;
  vScale.val.textContent = Math.round(S.year);
  const lost = V1915() - volAt('Switzerland', S.year);
  vScale.sub.textContent = lost > 0.05 ? `−${lost.toFixed(1)} km³` : '1915 baseline';
}
function buildVerticalTimeline() {
  if (EMBED || vScale || BLK) return;
  const isHudDark = POINTS || DARK;
  const wrap = document.createElement('div');
  wrap.id = 'v-timeline';
  wrap.setAttribute('aria-label', 'Interactive timeline 1915 to 2026');
  Object.assign(wrap.style, {
    position: 'fixed', right: '20px', top: '50%', transform: 'translateY(-50%)',
    zIndex: '18', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px',
    padding: '12px 10px', borderRadius: '14px',
    background: isHudDark ? 'rgba(10, 12, 16, 0.80)' : 'rgba(248, 249, 251, 0.78)',
    backdropFilter: 'blur(12px)',
    border: isHudDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid rgba(20,25,29,0.12)',
    color: isHudDark ? '#f2f4f7' : '#14191d',
    font: '500 11px/1.1 ui-monospace, SFMono-Regular, Menlo, monospace',
    userSelect: 'none', touchAction: 'none',
    boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
  });
  const topLbl = document.createElement('span');
  topLbl.textContent = Y0;
  topLbl.style.opacity = '0.65';
  const val = document.createElement('div');
  val.textContent = Math.round(S.year);
  Object.assign(val.style, { fontSize: '13px', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: POINTS ? '#ff2e79' : 'inherit' });

  const track = document.createElement('div');
  Object.assign(track.style, {
    position: 'relative', width: '18px', height: '210px', cursor: 'ns-resize',
    display: 'flex', justifyContent: 'center',
  });
  const rail = document.createElement('div');
  Object.assign(rail.style, {
    position: 'relative', width: '4px', height: '100%', borderRadius: '99px',
    background: isHudDark ? 'rgba(255,255,255,0.16)' : 'rgba(20,25,29,0.14)', overflow: 'hidden',
  });
  const fill = document.createElement('div');
  Object.assign(fill.style, {
    position: 'absolute', left: '0', top: '0', width: '100%', height: '100%',
    background: POINTS ? 'linear-gradient(180deg, #7cc6ee 0%, #ff6fa6 55%, #ff2e79 100%)' : BLK ? 'linear-gradient(180deg, #e6e6e6 0%, #7a7a7a 55%, #ee6a3a 100%)' : 'linear-gradient(180deg, #4aa6e0 0%, #dc4a3a 100%)',
  });
  rail.appendChild(fill);
  const thumb = document.createElement('div');
  Object.assign(thumb.style, {
    position: 'absolute', left: '50%', top: '100%', width: '12px', height: '12px',
    borderRadius: '50%', transform: 'translate(-50%, -50%)',
    background: POINTS ? '#ff2e79' : BLK ? '#ee6a3a' : '#dc4a3a', border: '2px solid #ffffff',
    boxShadow: '0 1px 6px rgba(0,0,0,0.45)', pointerEvents: 'none',
  });
  track.append(rail, thumb);

  const botLbl = document.createElement('span');
  botLbl.textContent = Y1;
  botLbl.style.opacity = '0.65';
  const sub = document.createElement('div');
  Object.assign(sub.style, { fontSize: '10px', opacity: '0.82', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' });

  wrap.append(topLbl, val, track, botLbl, sub);
  document.body.appendChild(wrap);
  vScale = { wrap, fill, thumb, val, sub };

  const scrub = (clientY) => {
    const r = track.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientY - r.top) / Math.max(1, r.height)));
    setPlaying(false);
    setYear(Y0 + f * (Y1 - Y0), true);
    poke(250);
  };
  let dragging = false;
  track.addEventListener('pointermove', (e) => {
    if (!dragging && e.buttons !== 0 && e.target !== track) return;
    scrub(e.clientY);
  });
  track.addEventListener('pointerdown', (e) => {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    scrub(e.clientY);
  });
  track.addEventListener('pointerup', (e) => {
    dragging = false;
    if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
  });
  syncVertScale();
}

const fmtN = (n) => Math.round(n).toLocaleString('en-US').replace(/,/g, '\u2009');
function renderDotLegend(yr, b) {
  if (!$('pc-n')) return;
  const v = rowAt(yr)[3], vb = rowAt(b)[3];
  $('pc-n').textContent = fmtN(Math.round(v / ICE_UNIT)); $('pc-v').textContent = v.toFixed(1); $('pc-y').textContent = yr;
  $('pc-lost-n').textContent = vb > v ? `${(vb - v).toFixed(1)} km³ lost since ${b}` : `no net loss since ${b}`;
}

let TL = null;
const ROWS = [
  { id: 'ch_summer', label: 'Switzerland · summer temperature (Jun–Aug)', short: 'CH summer temp.', kind: 'stripes', h: 10 },
  { id: 'global_summer', label: 'Global · summer temperature', kind: 'stripes', h: 12 },
  { id: 'mb', label: 'Annual glacier mass balance · m w.e.', kind: 'bars', h: 34 },
  { id: 'vol', label: 'Remaining ice volume · km³', kind: 'line', h: 26 },
];
// chart stripes by anomaly: the same climate scale as the map tint (ex168): grey-blue cold, neutral at 0, crimson to ruby hot
const STRIPE_STOPS = [[-2.5, [0.416, 0.608, 0.765]], [-1, [0.612, 0.722, 0.800]], [0, [0.722, 0.761, 0.788]], [3, [0.651, 0.110, 0.180]], [5, [0.490, 0.075, 0.133]]];
function stripeColor(a, lift = 0) {   // lift: 0..1 towards white (for text in the stripe colour)
  const S0 = STRIPE_STOPS;
  let c = S0[S0.length - 1][1];
  if (a <= S0[0][0]) c = S0[0][1];
  else for (let i = 1; i < S0.length; i++) if (a <= S0[i][0]) {
    const [x0, c0] = S0[i - 1], [x1, c1] = S0[i], k = (a - x0) / (x1 - x0);
    c = c0.map((v, j) => v + (c1[j] - v) * k); break;
  }
  return `rgb(${c.map((v) => Math.round((v + (1 - v) * lift) * 255)).join(',')})`;
}
function summerStripeScale(rows) {
  const temperatures = rows.map(([, , temperature]) => temperature);
  const coldest = Math.min(...temperatures), hottest = Math.max(...temperatures);
  // ex168: the climate scale, coldest → hottest summer of the record: grey-blue #6a9bc3, #9cb8cc, neutral #b8c2c9,
  // deep crimson #a61c2e, dark ruby #7d1322 (no orange or peach, so it never reads as the terracotta of ice loss)
  const stops = [[0, [106, 155, 195]], [0.25, [156, 184, 204]], [0.5, [184, 194, 201]], [0.8, [166, 28, 46]], [1, [125, 19, 34]]];
  return (temperature, lift = 0) => {
    const fraction = coldest === hottest ? 0.5 : (temperature - coldest) / (hottest - coldest);
    let i = 1; while (i < stops.length - 1 && fraction > stops[i][0]) i++;
    const [f0, c0] = stops[i - 1], [f1, c1] = stops[i], k = Math.max(0, Math.min(1, (fraction - f0) / (f1 - f0)));
    const rgb = c0.map((channel, j) => {
      const value = channel + (c1[j] - channel) * k;
      return Math.round(value + (255 - value) * lift);
    });
    return `rgb(${rgb.join(',')})`;
  };
}
const summerRows = (series) => series?.values.filter(([year, , temperature]) =>
  year >= Y0 && year <= Y1 && Number.isFinite(temperature)) ?? [];
const INK = (POINTS || DARK) ? '230,233,236' : '20,25,29';
{
  const btn = $('theme-btn');
  // block look: the one style of the project; no style switch (the older looks stay reachable with ?theme=)
  if (BLK) {
    if (btn) btn.hidden = true;
    if (!EMBED) { $('bk-head').hidden = false; $('bk-read').hidden = false; }
  } else if (btn) {
    const next = WHITE ? 'points' : POINTS ? 'dark' : DARK ? 'light' : 'white';
    btn.textContent = next[0].toUpperCase() + next.slice(1);
    btn.addEventListener('click', () => {
      const u = new URL(location.href); u.searchParams.set('theme', next); location.href = u.toString();
    });
  }
}
if (BLK && !EMBED) {
  S.tlView = 'vol';
  const sw = $('tl-switch'); sw.hidden = false;
  sw.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    S.tlView = b.dataset.v;
    sw.querySelectorAll('button').forEach((o) => o.setAttribute('aria-selected', o === b ? 'true' : 'false'));
    drawTimeline();
  }));
  const panels = { 'ed-water': 'ed-water-p', 'ed-info': 'ed-about' };
  const openPanel = (id) => {
    for (const [btn, pn] of Object.entries(panels)) {
      const on = pn === id && $(pn).hidden;
      $(pn).hidden = !on; $(btn).setAttribute('aria-expanded', on ? 'true' : 'false');
    }
    document.body.classList.toggle('ed-open', Object.values(panels).some((pn) => !$(pn).hidden));
  };
  for (const [btn, pn] of Object.entries(panels)) {
    $(btn).addEventListener('click', () => openPanel(pn));
    $(pn).querySelector('.ed-x').addEventListener('click', () => openPanel(null));
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') openPanel(null); });
  $('ed-labels').addEventListener('click', (e) => {
    GEO.show = !GEO.show; e.currentTarget.setAttribute('aria-pressed', GEO.show ? 'true' : 'false'); drawGeoLabels();
  });
}
function drawTimeline() {
  if (BLK && !EMBED) return drawTimelineEd();
  const svg = $('tl-chart'), W = svg.clientWidth || 800;
  const VIS = ROWS.filter((R) => R.kind !== 'stripes' || CLIMATE.some((c) => c.id === R.id));
  const gap = 15, Hh = VIS.reduce((s, r) => s + r.h + gap, 0) + 4;
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh + 16}`);
  svg.style.height = (Hh + 16) + 'px';
  const rows = MB.catchments.Switzerland;
  const X = (y) => 6 + (y - Y0) / (Y1 - Y0) * (W - 12);
  const bw = Math.max(1, (W - 12) / (Y1 - Y0) - 1.5);
  let out = '', y0 = 0, VY = null, top_ = '';
  for (const R of VIS) {
    const top = y0 + 11;
    out += `<text class="tl-k" x="0" y="${y0 + 7}">${R.short && W < 520 ? R.short : R.label}</text>`;
    if (R.kind === 'stripes') {
      const ser = CLIMATE.find((c) => c.id === R.id);
      if (!ser) {
        out += `<rect x="6" y="${top}" width="${W - 12}" height="${R.h}" fill="none" stroke="rgba(${INK},.18)" stroke-dasharray="2 3"/>
          <text class="tl-na" x="${W / 2}" y="${top + R.h - 3}" text-anchor="middle">${W < 640 ? 'no series yet · nothing invented' : 'no series in the project yet · see data-templates/ (nothing is drawn instead of invented values)'}</text>`;
      } else {
        const summer = R.id === 'ch_summer';
        const values = summer ? summerRows(ser).map(([year, , temperature]) => [year, temperature]) : ser.values;
        const color = summer ? summerStripeScale(summerRows(ser)) : stripeColor;
        for (const [yy, value] of values) if (yy >= Y0 && yy <= Y1 && value != null)
          out += `<rect data-y="${yy}" class="tl-s" x="${(X(yy) - bw / 2 - 0.75).toFixed(1)}" y="${top}" width="${(bw + 1.5).toFixed(1)}" height="${R.h}" fill="${color(value)}"/>`;
        if (R.id === 'ch_summer') top_ += `<text class="tl-src tl-t" id="tl-temp" x="${W}" y="${y0 + 7}" text-anchor="end"></text>`;
      }
    } else if (R.kind === 'bars') {
      const z0 = top + R.h * 0.32, k = R.h * 0.68 / 3.2;
      out += `<line x1="6" x2="${W - 6}" y1="${z0}" y2="${z0}" stroke="rgba(${INK},.2)"/><g id="tl-bars">`;
      for (const r of rows) {
        if (r[2] == null) continue;
        const h = Math.min(R.h * 0.68, Math.abs(r[2]) * k);
        out += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, h).toFixed(1)}" rx="${Math.min(1, bw / 3).toFixed(1)}" fill="${r[2] < 0 ? (POINTS ? '#ff2e79' : BLK ? ACC : '#dc7a52') : (BLK ? '#8c8c8c' : '#5f95c6')}"/>`;
      }
      out += '</g>';
    } else {
      const vmax = V1915() * 1.04, b = top + R.h;
      VY = (v) => b - v / vmax * R.h;
      const line = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r[0]).toFixed(1)},${VY(r[3]).toFixed(1)}`).join('');
      out += `<path d="${line}L${X(Y1)},${b}L${X(Y0)},${b}Z" fill="url(#tl-vol)"/><path d="${line}" fill="none" stroke="${BLK ? '#e6e6e6' : (POINTS || DARK) ? '#7fb3e0' : '#3f78a6'}" stroke-width="1.5" stroke-linejoin="round"/>`;
    }
    y0 += R.h + gap;
  }
  let ax = `<line x1="6" x2="${W - 6}" y1="${Hh}" y2="${Hh}" stroke="rgba(${INK},.25)"/>`;
  for (let y = 1920; y <= 2020; y += W < 520 ? 20 : 10) ax += `<line x1="${X(y)}" x2="${X(y)}" y1="${Hh}" y2="${Hh + 3}" stroke="rgba(${INK},.35)"/><text class="tl-ax" x="${X(y)}" y="${Hh + 13}" text-anchor="middle">${y}</text>`;
  svg.innerHTML = `<defs><linearGradient id="tl-vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BLK ? '#ffffff' : (POINTS || DARK) ? '#6fa6d6' : '#3f78a6'}" stop-opacity="${(POINTS || DARK) ? '.30' : '.26'}"/><stop offset="1" stop-color="#3f78a6" stop-opacity="0"/></linearGradient></defs><rect id="tl-span" y="0" height="${Hh}" fill="${POINTS ? 'rgba(255,46,121,.10)' : 'rgba(255,69,0,.09)'}"/>${out}${ax}
    <line id="tl-cmp" y1="0" y2="${Hh}" stroke="${POINTS ? '#ff2e79' : BLK ? ACC : '#ff4500'}" stroke-width="1" stroke-dasharray="2 2"/>
    <line id="tl-cur" y1="0" y2="${Hh + 3}" stroke="${(POINTS || DARK) ? '#f2f4f7' : '#14191d'}" stroke-width="1"/>
    <circle id="tl-dot" r="4" fill="${POINTS ? '#f2f4f7' : (DARK ? '#e6e9ec' : '#14191d')}" stroke="${(POINTS || DARK) ? '#14181f' : '#f7f5f1'}" stroke-width="2"/>${top_}`;
  TL = { X, VY, W, Hh };
  drawCursor(Math.round(S.year));
  renderTemp(Math.round(S.year));
}
// editorial look: ONE chart at a time (ice volume / mass balance / summer temperature); the chart is the timeline
// which strips of the chart are shown (the chart buttons next to it)
const TLV = { vol: true, mb: true, temp: true };
function drawTimelineEd() {
  // ONE chart, three aligned strips on the same years (no second y-axis): the ice volume, the yearly mass
  // balance that drives it, and the summer temperature as stripes. The years after the chosen one are dimmed in all three.
  // Each strip starts to the right of its stacked label and selected-year value.
  const svg = $('tl-chart'), W = svg.clientWidth || 800, sm = W < 640;
  const LW = sm ? 106 : 158, G = sm ? 8 : 10;                       // left column width, gap between strips
  // the chart buttons (#tl-show) switch strips off; the strips left share the height of all three
  // ex154: on desktop the strips are taller (presentation feedback: a bigger timeline); TL_K must match --dock-h in css/map.css
  const TL_K = innerWidth > 900 ? (innerHeight > 860 ? 1.25 : 1.15) : 1;
  const on = TLV, bV = (sm ? 36 : 48) * TL_K, bM = (sm ? 38 : 42) * TL_K, bT = 36 * TL_K;
  const vis = [on.vol, on.mb, on.temp].filter(Boolean).length;
  const chartSize = vis === 3 ? 'small' : vis === 2 ? 'middle' : 'big';
  const big = chartSize === 'big', showGuides = chartSize !== 'small';
  svg.dataset.chartSize = chartSize;
  const room = bV + bM + bT + 2 * G - (vis - 1) * G;
  const base = (on.vol ? bV : 0) + (on.mb ? bM : 0) + (on.temp ? bT : 0);
  const f = room / base, hT = on.temp ? bT * f : 0;
  const hV = on.vol ? bV * f : 0, hM = on.mb ? bM * f : 0;
  let yy0 = 0;
  const slot = (o, h) => { if (!o) return [yy0, yy0]; const t = yy0; yy0 = t + h + G; return [t, t + h]; };
  const [vT, vB] = slot(on.vol, hV), [mT, mB] = slot(on.mb, hM), [tT] = slot(on.temp, hT);
  const tB = yy0 - G, AX = tB + (sm ? 16 : 24);
  svg.setAttribute('viewBox', `0 0 ${W} ${AX + 2}`);
  svg.style.height = (AX + 2) + 'px';
  // The intro and map share the same figure position across viewport sizes.
  const yearBox = $('year-out').getBoundingClientRect();
  const heroCard = $('hero-card');
  heroCard.style.setProperty('--hero-figure-top', `${yearBox.top}px`);
  heroCard.style.setProperty('--hero-figure-left', `${yearBox.left}px`);
  // the year slider covers only the strips, not the left column
  const yrIn = $('year'); yrIn.style.left = LW + 'px'; yrIn.style.width = (W - LW) + 'px';
  const rows = MB.catchments.Switzerland, PW = W - LW;
  const edge = showGuides ? 6 : 4;
  const X = (y) => LW + edge + (y - Y0) / (Y1 - Y0) * (PW - 2 * edge);
  const bw = Math.max(1, (PW - 8) / (Y1 - Y0) - (sm ? 0.4 : 1.2)), sw = (PW - 8) / (Y1 - Y0) + 0.6;
  let out = '';
  const icons = { vol: 'ice-volume', mb: 'mass-balance', temp: 'summer-temperature' };
  const cell = (chart, top, height, name, id) => {
    const labelY = top + (height - 36) / 2 + 11;
    const valueY = labelY + 21;
    const x = sm ? 0 : 19;
    return `<text class="tl-row" x="0" y="${labelY.toFixed(1)}">${name}</text>
      <text class="tl-lv" id="${id}" x="${x}" y="${valueY.toFixed(1)}"></text>`
      + (sm ? '' : `<g class="tl-ico" id="${id}-i" transform="translate(0,${(valueY - 11).toFixed(1)}) scale(.5)"><use href="#icon-${icons[chart]}" width="24" height="24"/></g>`);
  };

  // Volume uses a zero baseline. Cyan is the shortfall below the 1915 volume.
  const referenceVolume = V1915();
  const maxVolume = Math.max(...rows.map((row) => row[3]));
  const tickStep = 25;
  const upperVolume = showGuides ? Math.ceil(maxVolume / tickStep) * tickStep : maxVolume;
  const Y = (volume) => vB - volume / upperVolume * hV;
  const xStart = X(Y0), xEnd = X(Y1), referenceY = Y(referenceVolume);
  const points = rows.map(([year, , , volume]) => `${X(year).toFixed(2)},${Y(volume).toFixed(2)}`).join('L');
  const curve = `M${points}`;
  if (on.vol) out += cell('vol', vT, hV, 'Ice volume', 'tl-v1')
    + `<defs><clipPath id="tl-vol-loss"><rect x="${xStart}" y="${referenceY}" width="${xEnd - xStart}" height="${vB - referenceY}"/></clipPath></defs>
    <path d="${curve}L${xEnd},${referenceY}L${xStart},${referenceY}Z" clip-path="url(#tl-vol-loss)" fill="${ACC}" fill-opacity=".75"/>
    <path id="tl-volume-area" d="${curve}L${xEnd},${vB}L${xStart},${vB}Z" fill="${ICE_HEX}" fill-opacity=".75"/>`;

  const guide = (label, y, top, bottom) => {
    const labelY = Math.max(top + 9, Math.min(bottom - 2, y + 3));
    return `<text class="tl-value-tick" x="${xStart - 8}" y="${labelY}" text-anchor="end">${label}</text>`;
  };
  let guides = '';
  if (showGuides && on.vol) {
    const step = big ? tickStep : 4 * tickStep;
    const lastTick = Math.floor(upperVolume / step) * step;
    for (let tick = 0; tick <= lastTick; tick += step) {
      guides += guide(`${tick}${tick === lastTick ? ' km³' : ''}`, Y(tick), vT, vB);
    }
    guides += `<path class="tl-volume-curve" d="${curve}"/>`;
  }

  // 02 mass balance: loss bars extend below zero and gain bars above it.
  const mbs = rows.filter((r) => r[2] != null).map((r) => r[2]);
  const lo = Math.min(...mbs), hi = Math.max(0.2, ...mbs), k = hM / (hi - lo), z0 = mT + hi * k;
  if (on.mb) {
    out += cell('mb', mT, hM, 'Mass balance', 'tl-v2');
    for (const r of rows) {
      if (r[2] == null) continue;
      const magnitude = Math.abs(r[2]) * k;
      const h = showGuides ? magnitude : Math.max(0.8, magnitude);
      out += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(2)}" fill="${r[2] < 0 ? 'var(--mass-balance-loss-bar)' : ICE_HEX}"/>`;
    }
    if (showGuides) {
      const topTick = Math.floor(hi), bottomTick = Math.ceil(lo);
      const ticks = big ? Array.from({ length: topTick - bottomTick + 1 }, (_, i) => topTick - i)
        : new Set([topTick, 0, bottomTick]);
      for (const tick of ticks) {
        const label = tick > 0 ? `+${tick}` : tick < 0 ? `−${-tick}` : '0';
        guides += guide(label, z0 - tick * k, mT, mB);
      }
    }
  }

  // 03 summer temperature: one stripe per year, scaled across the observed Swiss summer means.
  const vals = summerRows(TSER()), summerColor = summerStripeScale(vals);
  let temperatureMarker = null;
  const temperatureKeyHeight = on.temp && showGuides && vals.length ? 22 : 0;
  const temperaturePlotTop = tT + temperatureKeyHeight;
  if (on.temp) {
    const plotTop = temperaturePlotTop, plotHeight = hT - temperatureKeyHeight;
    out += cell('temp', plotTop, plotHeight, sm ? 'Summer temp.' : 'Summer temperature', 'tl-v3');
    for (const [yy, , temperature] of vals) {
      out += `<rect data-y="${yy}" x="${(X(yy) - sw / 2).toFixed(1)}" y="${plotTop}" width="${sw.toFixed(1)}" height="${plotHeight}" fill="${summerColor(temperature)}"/>`;
    }
    if (temperatureKeyHeight) {
      const temperatures = vals.map(([, , mean]) => mean);
      const min = Math.min(...temperatures), max = Math.max(...temperatures);
      const keyWidth = Math.min(big ? 150 : 92, Math.max(36, PW - 110));
      const keyX = xStart + 32, keyY = tT + 5, labelY = keyY + 7;
      out += `<g class="tl-temperature-key" role="group" aria-label="Summer temperature scale">
        <defs><linearGradient id="tl-temperature-ramp">
          <stop offset="0%" stop-color="${summerColor(min)}"/>
          <stop offset="50%" stop-color="${summerColor((min + max) / 2)}"/>
          <stop offset="100%" stop-color="${summerColor(max)}"/>
        </linearGradient></defs>
        <text class="tl-value-tick" x="${xStart}" y="${labelY}">${min.toFixed(1)}</text>
        <rect x="${keyX}" y="${keyY}" width="${keyWidth}" height="6" fill="url(#tl-temperature-ramp)"/>
        <text class="tl-value-tick" x="${keyX + keyWidth + 8}" y="${labelY}">${max.toFixed(1)} °C</text>
        ${big ? `<circle id="tl-temperature-marker" cy="${keyY + 3}" r="4" fill="#fff" stroke="#1d2329"/>` : ''}
      </g>`;
      if (big) temperatureMarker = { keyX, keyWidth, min, max };
    }
  }

  let ax = '';
  const axisYears = big && W >= 850
    ? [Y0, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, Y1]
    : [Y0, 1940, 1960, 1980, 2000, Y1];
  for (const y of axisYears) ax += `<text class="tl-ax" x="${X(y)}" y="${AX}" text-anchor="${y === Y0 ? 'start' : y === Y1 ? 'end' : 'middle'}">${y}</text>`;
  svg.innerHTML = `<rect id="tl-span" y="0" height="${tB}" fill="${INKC}" fill-opacity=".06"/>${out}${guides}${ax}
    <line id="tl-cmp" y1="0" y2="${tB}"/><line id="tl-cur" class="${showGuides ? 'tl-detail-cursor' : ''}" y1="0" y2="${tB}"/>
    <circle id="tl-dot" r="4" fill="${INKC}" stroke="#121927" stroke-width="2"/>`;
  // the later years of the volume area dimmed like the bars and stripes
  const fut = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  fut.setAttribute('y', vT); fut.setAttribute('height', hV); fut.setAttribute('fill', '#121927'); fut.setAttribute('fill-opacity', '.62');
  if (on.vol) $('tl-volume-area').after(fut);
  $('tl-dot').style.display = on.vol ? '' : 'none';
  const matchFigureIcon = (id) => {
    const value = $(id), icon = $(id + '-i');
    if (icon) icon.style.fill = getComputedStyle(value.firstElementChild === value.firstChild ? value.firstElementChild : value).fill;
  };
  // Give the integer and fractional parts a shared anchor at the decimal point.
  const decimalX = (sm ? 0 : 19) + 33;
  const figure = (value, unit) => {
    const point = value.indexOf('.');
    if (point < 0) return value;
    return `<tspan class="tl-number" x="${decimalX}" text-anchor="end">${value.slice(0, point)}</tspan><tspan class="tl-number" x="${decimalX}">${value.slice(point)}<tspan class="tl-lu"> ${unit}</tspan></tspan>`;
  };
  const loss = (v) => v < 0 ? ' tl-neg' : v > 0 ? ' tl-pos' : '';
  const upd = (yr) => {
    const fx = X(Math.max(Y0, Math.min(Y1, yr)));
    fut.setAttribute('x', fx); fut.setAttribute('width', Math.max(0, X(Y1) - fx));
    const r = rowAt(yr), t = tempAt(yr);
    if (on.vol) {
      const el = $('tl-v1');
      el.innerHTML = r ? figure(fmt(r[3], big ? 3 : 1), 'km³') : '–';
      matchFigureIcon('tl-v1');
    }
    if (on.mb) {
      const el = $('tl-v2'), v = r && r[2];
      el.setAttribute('class', 'tl-lv' + (v != null ? loss(v) : ''));
      el.innerHTML = v != null ? figure(`${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v), big ? 3 : 2)}`, 'm') : '<tspan class="tl-lu">no value</tspan>';
      matchFigureIcon('tl-v2');
    }
    if (on.temp) {
      const el = $('tl-v3');
      el.innerHTML = t ? figure(t[2].toFixed(big ? 2 : 1), '°C') : '<tspan class="tl-lu">no value</tspan>';
      // Lift the stripe color towards white for the numeric readout on the dark dock.
      const tc = t ? summerColor(t[2], 0.22) : null;
      if (tc) el.style.setProperty('fill', tc, 'important'); else el.style.removeProperty('fill');
      matchFigureIcon('tl-v3');
      if (temperatureMarker) {
        const { keyX, keyWidth, min, max } = temperatureMarker;
        const marker = $('tl-temperature-marker');
        marker.style.display = t ? '' : 'none';
        if (t) marker.setAttribute('cx', keyX + keyWidth * (max === min ? 0.5 : (t[2] - min) / (max - min)));
      }
    }
  };
  const bands = [
    ...(on.vol ? [{ metric: 'vol', top: vT, bottom: vB }] : []),
    ...(on.mb ? [{ metric: 'mb', top: mT, bottom: mB }] : []),
    ...(on.temp ? [{ metric: 'temp', top: temperaturePlotTop, bottom: tT + hT }] : []),
  ];
  TL = { X, chartSize, bands, snapCursor: showGuides, VY: null, DY: (yf) => Y(volAt('Switzerland', yf)), val: (yr) => { upd(yr); return ''; }, W, Hh: tB };
  TL.opYr = null;
  drawCursor(Math.round(S.year));
}
function renderTemp(yr) {
  const el = $('tl-temp'); if (!el) return;
  const t = tempAt(yr);
  el.textContent = t ? `${yr} · ${t[2].toFixed(1)} °C` : `${yr} · no value`;
}
function drawCursor(yr) {
  if (!TL) return;
  const cursorYear = TL.snapCursor ? yr : S.year;
  const x = TL.X(Math.max(Y0, Math.min(Y1, cursorYear)));
  const c = $('tl-cur'), d = $('tl-dot');
  c.setAttribute('x1', x); c.setAttribute('x2', x);
  d.setAttribute('cx', x); d.setAttribute('cy', TL.DY ? TL.DY(cursorYear) : TL.VY ? TL.VY(volAt('Switzerland', S.year)) : 0);
  if (TL.val && $('tl-val')) $('tl-val').innerHTML = TL.val(yr);
  const xb = TL.X(cmpYear()), cm = $('tl-cmp'), sp = $('tl-span');
  cm.setAttribute('x1', xb); cm.setAttribute('x2', xb); cm.style.display = S.compare ? '' : 'none';
  sp.setAttribute('x', Math.min(x, xb)); sp.setAttribute('width', Math.abs(x - xb)); sp.style.display = S.compare ? '' : 'none';
  S.cursorAt = S.year;
  if (TL.opYr !== yr) {
    TL.opYr = yr;
    for (const el of $('tl-chart').querySelectorAll('[data-y]')) el.setAttribute('opacity', +el.dataset.y <= yr ? 1 : 0.25);
  }
}

// ------------------------------------------------------------------ close-up: chunked LOD
function chunkGeo(ch, res) {
  const k = ch.alti ? ALTI_RES.indexOf(res) : -1;
  const n = Math.round(ch.size / res) + 1, step = ch.size / (n - 1), m = n + 2, cs = T.cell_m;
  const gc = (E) => (E - T.x_first_centre) / cs, gr = (N) => (T.y_first_centre - N) / cs;
  const ln = Math.ceil(ch.size / 100) + 1, ls = ch.size / (ln - 1);
  const LS = new Float32Array(ln * ln), LA = new Float32Array(ln * ln);
  for (let j = 0; j < ln; j++) for (let i = 0; i < ln; i++) {
    const E = ch.E0 + i * ls, N = ch.N1 - j * ls, cf = gc(E), rf = gr(N), hb = heightAt(E, N);
    LS[j * ln + i] = isNaN(hb) ? 1 : shadowAt(cf, rf, hb);
    LA[j * ln + i] = isNaN(hb) ? 1 : aoAt(cf, rf, hb);
  }
  const lAt = (F, E, N) => {
    const x = Math.min(ln - 1.001, Math.max(0, (E - ch.E0) / ls)), y = Math.min(ln - 1.001, Math.max(0, (ch.N1 - N) / ls));
    const i = Math.floor(x), j = Math.floor(y), dx = x - i, dy = y - j, q = j * ln + i;
    return (F[q] * (1 - dx) + F[q + 1] * dx) * (1 - dy) + (F[q + ln] * (1 - dx) + F[q + ln + 1] * dx) * dy;
  };
  const nv = m * m, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  const ice = new Float32Array(nv), sh = new Float32Array(nv), ao = new Float32Array(nv);
  const valid = new Uint8Array(nv), inside = new Uint8Array(nv), thk = new Float32Array(nv), edg = new Float32Array(nv);
  const W = S.detail.win;
  const edgeW = (E, N) => smoothstep(0, 1800, Math.min(E - W.E0, W.E1 - E, N - W.N0, W.N1 - N));
  const skirt = ySc(120);
  for (let j = 0; j < m; j++) {
    const jj = Math.min(n - 1, Math.max(0, j - 1)), N = ch.N1 - jj * step;
    for (let i = 0; i < m; i++) {
      const ii = Math.min(n - 1, Math.max(0, i - 1)), E = ch.E0 + ii * step, v = j * m + i;
      const cf = gc(E), rf = gr(N), we = edgeW(E, N);
      const hd = (EE, NN) => { const a = hDetail(EE, NN, k); if (we >= 1) return a; const l = hF2(gc(EE), gr(NN)); return isNaN(l) ? a : l + (a - l) * we; };
      let h = hd(E, N);
      edg[v] = we;
      valid[v] = isNaN(h) ? 0 : 1;
      inside[v] = isl(Math.round(cf), Math.round(rf)) > 0.02 ? 1 : 0;
      if (isNaN(h)) h = 0;
      const edge = i === 0 || j === 0 || i === m - 1 || j === m - 1;
      pos[v * 3] = sx(E); pos[v * 3 + 1] = ySc(h) - (edge ? skirt : 0); pos[v * 3 + 2] = sz(N);
      const th = iceTh(E, N);
      ice[v] = ySc(th); thk[v] = th;
      const d = res;
      const hx1 = hd(E + d, N), hx0 = hd(E - d, N), hn1 = hd(E, N + d), hn0 = hd(E, N - d);
      const gx = ((isNaN(hx1) ? h : hx1) - (isNaN(hx0) ? h : hx0)) / (2 * d) * VE;
      const gn = ((isNaN(hn1) ? h : hn1) - (isNaN(hn0) ? h : hn0)) / (2 * d) * VE;
      const l = Math.hypot(gx, 1, gn);
      nor[v * 3] = -gx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = gn / l;
      sh[v] = lAt(LS, E, N) * we + lightAt(LSH, cf, rf) * (1 - we); ao[v] = lAt(LA, E, N) * we + lightAt(LAO, cf, rf) * (1 - we);
    }
  }
  let idx = new Uint32Array((m - 1) * (m - 1) * 6), q = 0;
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
    const a = j * m + i, b = a + 1, c = a + m, d = c + 1;
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;
    if (!(valid[a] && valid[b] && valid[c] && valid[d])) continue;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  idx = idx.slice(0, q);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aIce', new THREE.BufferAttribute(ice, 1));
  g.setAttribute('aSh', new THREE.BufferAttribute(sh, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edg, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));

  let ig = null, iq = 0;
  const iidx = new Uint32Array((m - 3) * (m - 3) * 6);
  for (let j = 1; j < m - 2; j++) for (let i = 1; i < m - 2; i++) {
    const a = j * m + i, b = a + 1, c = a + m, d = c + 1;
    if (!(thk[a] > 0 || thk[b] > 0 || thk[c] > 0 || thk[d] > 0)) continue;
    if (!(valid[a] && valid[b] && valid[c] && valid[d] && (inside[a] || inside[d]))) continue;
    iidx[iq++] = a; iidx[iq++] = c; iidx[iq++] = b; iidx[iq++] = b; iidx[iq++] = c; iidx[iq++] = d;
  }
  if (iq) {
    const cat = new Float32Array(nv), gS = new Float32Array(nv * 2), gH = new Float32Array(nv * 2), dd = 50;
    const gl = new Float32Array(nv).fill(-1), gdh = new Float32Array(nv);
    for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) {
      const v = j * m + i;
      if (!(thk[v] > 0) && !(thk[v + 1] > 0) && !(thk[v - 1] > 0) && !(thk[v + m] > 0) && !(thk[v - m] > 0)) continue;
      const E = lvE(pos[v * 3]), N = lvN(pos[v * 3 + 2]);
      cat[v] = iceCatAt(E, N);
      const gd = iceGlAt(E, N); gl[v] = gd[0]; gdh[v] = gd[1];
      const ny = nor[v * 3 + 1];
      gS[v * 2] = -nor[v * 3] / ny; gS[v * 2 + 1] = -nor[v * 3 + 2] / ny;
      gH[v * 2] = (iceTh(E + dd, N) - iceTh(E - dd, N)) / (2 * dd) * VE;
      gH[v * 2 + 1] = -(iceTh(E, N + dd) - iceTh(E, N - dd)) / (2 * dd) * VE;
    }
    ig = new THREE.BufferGeometry();
    ig.setAttribute('position', g.getAttribute('position'));
    ig.setAttribute('aH', g.getAttribute('aIce'));
    ig.setAttribute('aCat', new THREE.BufferAttribute(cat, 1));
    ig.setAttribute('aGS', new THREE.BufferAttribute(gS, 2));
    ig.setAttribute('aGH', new THREE.BufferAttribute(gH, 2));
    ig.setAttribute('aGl', new THREE.BufferAttribute(gl, 1));
    ig.setAttribute('aDh', new THREE.BufferAttribute(gdh, 1));
    ig.setIndex(new THREE.BufferAttribute(iidx.slice(0, iq), 1));
  }
  return { g, ig };
}
function setChunk(ch, res) {
  const D = S.detail, { g: geo, ig } = chunkGeo(ch, res);
  if (ch.ice) { scene.remove(ch.ice, ch.ghost); ch.ice.geometry.dispose(); ch.ice = ch.ghost = null; }
  if (ig) {
    ch.ice = new THREE.Mesh(ig, D.imat); ch.ice.renderOrder = 1;
    ch.ghost = new THREE.Mesh(ig, D.gmat); ch.ghost.renderOrder = 2;
    ch.ice.frustumCulled = ch.ghost.frustumCulled = false;
    scene.add(ch.ice, ch.ghost);
  }

  if (ch.mesh) {
    ch.mesh.geometry.dispose();
    ch.mesh.geometry = geo; ch.shell.geometry = geo;
  } else {
    ch.mesh = new THREE.Mesh(geo, D.mat);
    ch.shell = new THREE.Mesh(geo, D.smat);
    ch.shell.renderOrder = 2;
    ch.mesh.frustumCulled = ch.shell.frustumCulled = false;
    scene.add(ch.mesh, ch.shell);
  }
  ch.res = res;
}
function wantRes(ch) {
  const x0 = sx(ch.E0), x1 = sx(ch.E0 + ch.size), z0 = sz(ch.N1), z1 = sz(ch.N1 - ch.size);
  const p = camera.position;
  const cx = Math.min(x1, Math.max(x0, p.x)), cz = Math.min(z1, Math.max(z0, p.z));
  const d = Math.max(0.3, Math.hypot(p.x - cx, p.y - ch.y, p.z - cz));
  const pxPerKm = canvas.clientHeight * renderer.getPixelRatio() / (2 * TAN * d);
  const opts = ch.alti ? [100, 50, 25] : [100, 50];
  for (const r of opts) if (r / 1000 * pxPerKm <= 3) return r;
  return opts[opts.length - 1];
}
function updateDetailLOD() {
  const D = S.detail;
  if (!D || !D.ready) return;
  if (D.tick++ % 12 === 0) {
    D.queue = D.chunks.filter((c) => (c.want = wantRes(c)) !== c.res)
      .sort((a, b) => a.want - b.want);
  }
  const t0 = performance.now();
  while (D.queue.length && performance.now() - t0 < 8) {
    const c = D.queue.shift();
    if (c.want === c.res) continue;
    if (c.want === 25 && !altiHas(0, c.E0, c.N1 - c.size, c.E0 + c.size, c.N1)) {   // ex202: fetch the 25 m tiles first, build when they are in
      if (!c.loading) { c.loading = true; altiLoadTiles(0, c.E0, c.N1 - c.size, c.E0 + c.size, c.N1).then(() => { c.loading = false; if (S.detail === D) D.tick = 0; }); }
      continue;
    }
    setChunk(c, c.want);
  }
}
// ex194: the sharp close-up layer (2048 px painting of the ice and outlines, finer relief chunks) used to exist only
// around an open glacier or the start area, so zooming in anywhere else showed the coarse Switzerland-wide map and only
// some glaciers were crisp. Now, once the view is close and has settled, the close-up is rebuilt around what you look
// at (same data and painting as for a glacier; nothing new is drawn). Rebuilt only when the view has left the middle
// of the current window or the zoom changed a lot, at most every 1.5 s.
const AUTO = { t: 0, still: 0, last: null };
function autoDetail(now) {
  if (!BLK || EMBED || S.selected || S.fly || INTRO.on || farU.value > 0.35 || !A.meta) { AUTO.last = null; return; }
  const t = controls.target;
  if (!AUTO.last || AUTO.last.distanceToSquared(t) > 0.0025) { AUTO.last = t.clone(); AUTO.still = now; return; }
  if (now - AUTO.still < 450 || now - AUTO.t < 1500) return;
  const E = E0 + t.x * 1000, N = N0 - t.z * 1000;
  const span = 2 * TAN * camera.position.distanceTo(t) * Math.max(camera.aspect, 1) * 1000;   // metres across the view
  const r = Math.min(30000, Math.max(5000, 0.65 * span));   // ex198: up to 60 km across (was 36 km) so middle distances stay sharp
  const D = S.detail;
  if (D && D.win) {
    const w = D.win, side = w.E1 - w.E0, cx = (w.E0 + w.E1) / 2, cy = (w.N0 + w.N1) / 2;
    // keep the current window while the view sits in its middle and the zoom roughly fits it (the wide start window
    // of the whole alti3D area is replaced too once you look closer: painted at 2048 px it is ~40 m a pixel)
    if (Math.abs(E - cx) < side * 0.22 && Math.abs(N - cy) < side * 0.22 && side > 1.4 * r && side < 3.2 * r) return;
  }
  AUTO.t = now;
  buildDetail({ auto: true, bb: [E - r, N - r, E + r, N + r], win: { E0: E - r, E1: E + r, N0: N - r, N1: N + r } });
}
function buildHomeDetail() {
  if (!A.meta || S.selected) return;
  const [w, s, e, n] = A.meta.areas?.[0]?.lv95 || A.meta.coverage_lv95;   // ex202: the start area (Aletsch), not all of the Alps
  return buildDetail({ home: true, bb: [w, s, e, n], win: { E0: w, E1: e, N0: s, N1: n } });
}
async function buildDetail(g) {
  clearDetail();
  const w = g.bb[2] - g.bb[0], h = g.bb[3] - g.bb[1];
  const m = Math.max(4500, 0.7 * Math.max(w, h));
  let win = g.win ? { ...g.win } : { E0: g.bb[0] - m, E1: g.bb[2] + m, N0: g.bb[1] - m, N1: g.bb[3] + m };
  const side = Math.max(win.E1 - win.E0, win.N1 - win.N0);
  const ce = (win.E0 + win.E1) / 2, cn = (win.N0 + win.N1) / 2;
  win = { E0: ce - side / 2, E1: ce + side / 2, N0: cn - side / 2, N1: cn + side / 2 };
  const px = 2048;
  const { color, mask } = paintWindow(win, px, px, { maskW: 2048, hatch: 9, line: 1.6, blur: 1.5 });
  const tex = canvasTex(color), mtex = canvasTex(mask);
  const b = boundsOf(win);
  const mat = terrainMaterial(tex, b, true, true);
  if (HIST && BLK) setHistTex(mat, win, 2048);   // the real outlines through time, painted once for this close-up
  mat.side = THREE.DoubleSide;
  const smat = shellMaterial(mtex, b, new THREE.Vector4(1e9, 1e9, -1e9, -1e9));
  smat.uniforms.uLift.value = 0.035;
  const om = { uMask: { value: mtex }, uMB: { value: b }, uUseMask: { value: 1 }, uAK: { value: 0.74 } };
  const D = { chunks: [], mat, smat, imat: iceMaterial(NOCUT, om), gmat: ghostMaterial(NOCUT, om), tex, mtex, g, win, tick: 0, queue: [], ready: false };
  S.detail = D;
  const nc = Math.max(1, Math.round(side / Math.max(2000, side / 8))), size = side / nc;
  for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
    const E0c = win.E0 + i * size, N1c = win.N1 - j * size;
    const alti = altiCovers(E0c, N1c - size, E0c + size, N1c);
    D.chunks.push({ E0: E0c, N1: N1c, size, alti, res: 0, want: 100, y: surfaceY(E0c + size / 2, N1c - size / 2, 0), mesh: null, shell: null });
  }
  for (const c of D.chunks) setChunk(c, 100);
  overview.cut.set(b.x + 0.4, b.y + 0.4, b.z - 0.4, b.w - 0.4);
  if (D.chunks.some((c) => c.alti)) {
    // ex202: the 50 m level for the whole window; the 25 m level up front only for a glacier-sized window, else per chunk when the camera comes close (updateDetailLOD)
    await Promise.all([side <= 22000 ? altiLoadTiles(0, win.E0, win.N0, win.E1, win.N1) : null, altiLoadTiles(1, win.E0, win.N0, win.E1, win.N1)]);
    if (S.detail !== D) return;
  }
  D.ready = true;
}
function clearDetail() {
  if (!S.detail) return;
  const d = S.detail;
  for (const c of d.chunks) {
    if (!c.mesh) continue;
    scene.remove(c.mesh, c.shell);
    c.mesh.geometry.dispose();
    if (c.ice) { scene.remove(c.ice, c.ghost); c.ice.geometry.dispose(); }
    if (c.dots) { scene.remove(c.dots); c.dots.children[0].geometry.dispose(); c.dots = null; }
  }
  for (const u of ['uH0', 'uH1']) if (d.mat.uniforms[u].value !== NOHIST) d.mat.uniforms[u].value.dispose();
  d.mat.dispose(); d.smat.dispose(); d.imat.dispose(); d.gmat.dispose();
  if (d.pmat) d.pmat.dispose();
  d.tex.dispose(); d.mtex.dispose();
  overview.cut.set(1e9, 1e9, -1e9, -1e9);
  S.detail = null;
}

// highlight outline for hover / selection
let hoverLine = null, selLine = null;
const navHint = { move: false, turn: false, t: 0 };   // ex192-193: each drag hint shows once per visit
function outlinePoints(g, lift) {
  const arr = [];
  for (const poly of g.coords) for (const ring of poly) {
    const pts = densify(ring, 60);
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1];
      arr.push(sx(a), surfaceY(a, b) + lift, sz(b), sx(c), surfaceY(c, d) + lift, sz(d));
    }
  }
  return arr;
}
function outlineOf(g, color, opacity, lift) {
  const l = lines(outlinePoints(g, lift), color, opacity);
  l.renderOrder = 4;
  l.material.depthTest = false;
  return l;
}
// Expand each boundary segment in screen space so its width stays fixed as the map zooms.
function hoverOutlineOf(g) {
  const points = outlinePoints(g, 0.07);
  const segments = new THREE.InstancedInterleavedBuffer(new Float32Array(points), 6);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute('segmentStart', new THREE.InterleavedBufferAttribute(segments, 3, 0));
  geometry.setAttribute('segmentEnd', new THREE.InterleavedBufferAttribute(segments, 3, 3));
  geometry.instanceCount = points.length / 6;
  const viewport = new THREE.Vector2();
  const material = new THREE.ShaderMaterial({
    // ex171: a finer hover outline, in the site's hairline style: a soft navy halo (1.2 px, 45 %) under a 1.2 px white line (was 4 px black + 2 px white)
    uniforms: { viewport: { value: viewport }, stroke: { value: new THREE.Color(0x112a45) }, radius: { value: 1.2 }, alpha: { value: 0.45 } },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    vertexShader: `
      attribute vec3 segmentStart, segmentEnd;
      uniform vec2 viewport;
      varying vec3 local;
      varying float segmentLength;
      void main() {
        vec4 a = projectionMatrix * modelViewMatrix * vec4(segmentStart, 1.0);
        vec4 b = projectionMatrix * modelViewMatrix * vec4(segmentEnd, 1.0);
        float frontA = a.z + a.w, frontB = b.z + b.w;
        if (frontA < 0.0 && frontB < 0.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }
        if (frontA < 0.0 || frontB < 0.0) {
          vec4 nearPoint = mix(a, b, frontA / (frontA - frontB));
          if (frontA < 0.0) a = nearPoint; else b = nearPoint;
        }
        vec2 delta = (b.xy / b.w - a.xy / a.w) * viewport * 0.5;
        segmentLength = length(delta);
        vec2 tangent = segmentLength > 0.001 ? delta / segmentLength : vec2(1.0, 0.0);
        vec2 normal = vec2(-tangent.y, tangent.x);
        vec2 offset = 2.5 * (tangent * (2.0 * position.x - 1.0) + normal * position.y);
        vec4 point = mix(a, b, position.x);
        point.xy += 2.0 * offset / viewport * point.w;
        local = vec3(position.x * segmentLength + 2.5 * (2.0 * position.x - 1.0), 2.5 * position.y, 1.0) * point.w;
        gl_Position = point;
      }
    `,
    fragmentShader: `
      uniform vec3 stroke;
      uniform float radius;
      uniform float alpha;
      varying vec3 local;
      varying float segmentLength;
      void main() {
        vec2 p = local.xy / local.z;
        float distanceToLine = length(vec2(p.x - clamp(p.x, 0.0, segmentLength), p.y));
        gl_FragColor = vec4(stroke, alpha * (1.0 - smoothstep(radius - 0.35, radius + 0.35, distanceToLine)));
        #include <colorspace_fragment>
      }
    `,
  });
  const white = material.clone();
  white.uniforms.viewport.value = viewport;
  white.uniforms.stroke.value.set(0xffffff);
  white.uniforms.radius.value = 0.6;
  white.uniforms.alpha.value = 0.95;
  const outline = new THREE.Group();
  for (const [layer, stroke] of [material, white].entries()) {
    const mesh = new THREE.Mesh(geometry, stroke);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4 + layer;
    mesh.onBeforeRender = () => viewport.set(canvas.clientWidth, canvas.clientHeight);
    outline.add(mesh);
  }
  return outline;
}
function setHover(g) {
  if (S.hover === g) return;
  S.hover = g;
  if (hoverLine) {
    scene.remove(hoverLine);
    if (hoverLine.isGroup) {
      hoverLine.children[0].geometry.dispose();
      for (const stroke of hoverLine.children) stroke.material.dispose();
    } else {
      hoverLine.geometry.dispose();
      hoverLine.material.dispose();
    }
    hoverLine = null;
  }
  // block look: the hovered glacier gets a high-contrast outline in every mode (its SGI 2023 extent), so you see
  // exactly which glacier the name belongs to
  hovGU.value = BLK && g && g !== S.selected && g.p && g.p.idx != null ? g.p.idx : -1;
  if (BLK && g && g !== S.selected) {   // its surroundings: the 2023 extent plus room for the tongue it lost since 1850
    const m = Math.max(700, 0.3 * Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]));
    const xa = sx(g.bb[0] - m), xb = sx(g.bb[2] + m), za = sz(g.bb[1] - m), zb = sz(g.bb[3] + m);
    hovBoxU.value.set(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb));
  }
  if (g && g !== S.selected && (BLK || S.mode !== 'model')) { hoverLine = BLK ? hoverOutlineOf(g) : outlineOf(g, 0x1f6fa8, 0.75, 0.07); scene.add(hoverLine); }
  canvas.style.cursor = g ? 'pointer' : '';
}

// ------------------------------------------------------------------ picking
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickGround(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  const top = ySc(T.z_max) + 0.1;
  let t = 0;
  if (o.y > top) { if (d.y >= 0) return null; t = (o.y - top) / -d.y; }
  const stepBase = Math.max(0.05, vDist() / 900);
  let prev = t;
  for (let i = 0; i < 6000; i++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < -0.2) return null;
    const h = heightAt(lvE(x), lvN(z));
    if (!isNaN(h) && y <= ySc(h)) {
      let a = prev, b = t;
      for (let k = 0; k < 14; k++) {
        const m = (a + b) / 2, hm = heightAt(lvE(o.x + d.x * m), lvN(o.z + d.z * m));
        if (!isNaN(hm) && o.y + d.y * m <= ySc(hm)) b = m; else a = m;
      }
      return { E: lvE(o.x + d.x * b), N: lvN(o.z + d.z * b) };
    }
    prev = t;
    t += stepBase * (1 + t * 0.002);
  }
  return null;
}
function inRing(ring, E, N) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > N) !== (yj > N) && E < (xj - xi) * (N - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function glacierAt(E, N) {
  for (const g of G) {
    if (E < g.bb[0] || E > g.bb[2] || N < g.bb[1] || N > g.bb[3]) continue;
    let ins = false;
    for (const poly of g.coords) for (const ring of poly) if (inRing(ring, E, N)) ins = !ins;
    if (ins) return g;
  }
  const tol = vDist() * 6;
  let best = null, bd = tol;
  for (const g of G) {
    const [le, ln] = g.label;
    const dd = Math.hypot(le - E, ln - N);
    if (dd < bd) { bd = dd; best = g; }
  }
  return best;
}

// ------------------------------------------------------------------ camera moves
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
const sphOf = (t, eye) => new THREE.Spherical().setFromVector3(eye.clone().sub(t));
function flyTo(target, position, ms = 1700, lift = 0.18) {
  const a = sphOf(controls.target, camera.position), b = sphOf(target, position);
  let dth = b.theta - a.theta;
  dth = Math.atan2(Math.sin(dth), Math.cos(dth));
  S.fly = { t0: performance.now(), ms, fromT: controls.target.clone(), toT: target.clone(), a, b, dth, lift,
    far: Math.max(a.radius, b.radius) / Math.min(a.radius, b.radius) > 3 };
}
function flyFrame(now) {
  const f = S.fly, k = Math.min(1, (now - f.t0) / f.ms), e = ease(k);
  const t = new THREE.Vector3().lerpVectors(f.fromT, f.toT, e);
  let r = Math.exp(Math.log(f.a.radius) + (Math.log(f.b.radius) - Math.log(f.a.radius)) * e);
  r *= 1 + Math.sin(Math.PI * e) * (f.far ? f.lift : f.lift * 0.5);
  const sp = new THREE.Spherical(r, f.a.phi + (f.b.phi - f.a.phi) * e, f.a.theta + f.dth * e);
  setView(t, new THREE.Vector3().setFromSpherical(sp).add(t));
  if (k >= 1) S.fly = null;
}
function viewFor(center, dist, polar, azimuth) {
  const p = new THREE.Vector3().setFromSphericalCoords(dist, polar, azimuth).add(center);
  return p;
}
const HOME_AZ = -0.30, HOME_POLAR = 1.26;
function homeView() {
  if (S.mode3d && BLK && !EMBED) {
    // block look: all of Switzerland, north up, tilted a little, so the country is recognisable at once
    const target = new THREE.Vector3(sx(2648000), ySc(600), sz(1150000));   // centred on the glacier belt, so zooming in heads for the glaciers; LIFT moves the picture up
    const dist = Math.max(330 / (2 * TAN * aspect), 230 / (2 * TAN)) * 1.22;
    return { target, pos: viewFor(target, dist, 0.62, 0) };
  }
  if (S.mode3d) {
    const target = new THREE.Vector3(sx(2641000), ySc(2300), sz(1126000));
    const dist = 125 * Math.pow(Math.max(1, 1.45 / aspect), 0.6);
    if (EMBED) { target.y += 22; return { target, pos: viewFor(target, dist * 0.70, 1.45, HOME_AZ) }; }
    return { target, pos: viewFor(target, dist, HOME_POLAR, HOME_AZ) };
  }
  const wKm = T.nx * T.cell_m / 1000, hKm = T.ny * T.cell_m / 1000;
  const hf = 2 * Math.atan(TAN * aspect);
  const target = new THREE.Vector3(6, 0, 6);
  const dist = Math.max((wKm * 0.50) / Math.tan(hf / 2), (hKm * 0.48) / TAN);
  return { target, pos: viewFor(target, dist, 0.0001, 0) };
}
// feedback: the map sits higher on screen (the timeline covers the lower part) without moving the orbit centre off the
// glaciers: the picture is shifted up by LIFT of the screen height on the overview, fading out as you zoom in
const LIFT = 0.06;
function liftView(d) {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!(BLK && !EMBED && S.mode3d) || !W || !H) { if (camera.view) camera.clearViewOffset(); return; }
  const hv = homeView(), hd = hv.pos.distanceTo(hv.target);
  const k = THREE.MathUtils.smoothstep(d, hd * 0.04, hd * 0.30);
  camera.setViewOffset(W, H, 0, Math.round(H * LIFT * k), W, H);
  // from the overview the wheel zooms towards the glacier belt (the orbit centre), not towards the cursor, which on
  // the whole-country view is often over the border or the timeline; closer in it zooms to the cursor again
  controls.zoomToCursor = d < hd * 0.15;
}
function goHome(ms = 1700) {
  const v = homeView();
  flyTo(v.target, v.pos, ms);
}
function glacierAxis(g) {
  let lo = null, hi = null;
  for (const poly of g.coords) for (const [E, N] of poly[0]) {
    const h = heightAt(E, N); if (isNaN(h)) continue;
    if (!lo || h < lo.h) lo = { E, N, h };
    if (!hi || h > hi.h) hi = { E, N, h };
  }
  return lo && hi && Math.hypot(lo.E - hi.E, lo.N - hi.N) > 300 ? Math.atan2(lo.E - hi.E, hi.N - lo.N) : null;
}

// ------------------------------------------------------------------ climber
const CLIMB = { sprite: null, tex: [], path: null, len: 0, t: 0, trail: null, done: true };
function climberTex(step, flip, top = false) {
  const W = 128, Hh = 160, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const c = cv.getContext('2d');
  if (flip) { c.translate(W, 0); c.scale(-1, 1); }
  c.lineCap = 'round'; c.lineJoin = 'round';
  const line = (pts, w, cc) => { c.strokeStyle = cc; c.lineWidth = w; c.beginPath(); c.moveTo(...pts[0]); for (const q of pts.slice(1)) c.lineTo(...q); c.stroke(); };
  // editorial look: the same figure in the page's monochrome (graphite jacket that reads on the snow, white helmet and flag, ice-blue pack and goggles),
  // with a soft dark halo so it reads on snow and on rock
  const MONO = BLK && !EMBED, K = MONO ? { '#2c3a57': '#3b3e44', '#1c2233': '#1d1f23', '#f2b534': '#a4c9de', '#d8931c': '#7f9fb2', '#ec5a36': '#26282c',
    '#f3c9a6': '#d9d6cf', '#d23b3b': '#f2f1ed', '#ffffff': '#f2f1ed', '#26324a': '#1d1f23', '#9fd3f0': '#a4c9de', '#5b6474': '#c9c8c3', '#3b4252': '#c9c8c3' } : {};
  const col = (x) => K[x] || x;
  if (MONO) { c.shadowColor = 'rgba(10,11,12,.75)'; c.shadowBlur = 6; }
  c.fillStyle = MONO ? 'rgba(0,0,0,.35)' : 'rgba(30,40,60,.22)'; c.beginPath(); c.ellipse(62, 152, 26, 5, 0, 0, Math.PI * 2); c.fill();
  const legs = top ? [[52, 146], [72, 146]] : step ? [[44, 146], [80, 144]] : [[58, 147], [66, 146]];
  for (const [fx, fy] of legs) { line([[62, 104], [(62 + fx) / 2, 126], [fx, fy - 6]], 13, col('#2c3a57')); line([[fx - 2, fy - 3], [fx + 7, fy - 2]], 9, col('#1c2233')); }
  c.fillStyle = col('#f2b534'); c.beginPath(); c.roundRect(34, 56, 24, 38, 8); c.fill();
  c.fillStyle = col('#d8931c'); c.beginPath(); c.roundRect(36, 82, 20, 8, 3); c.fill();
  c.fillStyle = col('#ec5a36'); c.beginPath(); c.roundRect(48, 52, 32, 56, 12); c.fill();
  c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.roundRect(52, 56, 8, 44, 4); c.fill();
  line([[64, 58], [64, 104]], 2, 'rgba(120,30,15,.45)');
  c.fillStyle = col('#f3c9a6'); c.beginPath(); c.arc(66, 40, 15, 0, Math.PI * 2); c.fill();
  c.fillStyle = col('#d23b3b'); c.beginPath(); c.arc(66, 36, 15.5, Math.PI, 0); c.fill(); c.fillRect(50, 33, 32, 6);
  c.fillStyle = col('#ffffff'); c.beginPath(); c.arc(66, 18, 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = col('#26324a'); c.beginPath(); c.roundRect(68, 39, 13, 7, 3); c.fill();
  c.fillStyle = col('#9fd3f0'); c.beginPath(); c.roundRect(71, 40.5, 8, 4, 2); c.fill();
  if (top) {
    line([[70, 64], [86, 44], [92, 24]], 10, col('#ec5a36'));
    line([[92, 26], [92, -2]], 3, col('#3b4252'));
    c.fillStyle = col('#d23b3b'); c.beginPath(); c.moveTo(93, 2); c.lineTo(120, 9); c.lineTo(93, 17); c.closePath(); c.fill();
    line([[56, 66], [44, 92]], 10, col('#ec5a36'));
    line([[40, 84], [40, 150]], 4, col('#5b6474')); line([[33, 86], [48, 82]], 4, col('#5b6474'));
  } else {
    const hx = step ? 92 : 86, hy = step ? 84 : 90;
    line([[70, 64], [80, 78], [hx, hy]], 10, col('#ec5a36'));
    line([[hx + 2, hy - 18], [hx + 6, hy + 50]], 4, col('#5b6474'));
    line([[hx - 6, hy - 18], [hx + 12, hy - 22]], 4, col('#5b6474'));
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// editorial look: an alpine ibex (Capra ibex) instead of the climber - side view facing right, graphite coat
// that reads on the snow, lighter belly, long ridged horns curving back; two walking frames and a standing pose
function ibexTex(step, flip, top = false) {
  const W = 160, Hh = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const c = cv.getContext('2d');
  if (flip) { c.translate(W, 0); c.scale(-1, 1); }
  c.lineCap = 'round'; c.lineJoin = 'round';
  const COAT = '#4a4743', DARK = '#26282c', BELLY = '#9a948b', HORN = '#d8d0bf';
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(80, 121, 42, 4, 0, 0, Math.PI * 2); c.fill();
  c.shadowColor = 'rgba(10,11,12,.6)'; c.shadowBlur = 3;
  // legs: hind pair and fore pair; the walking frames swing them, the standing pose keeps them straight
  const sw = top ? 0 : step ? 7 : -7;
  const leg = (x0, y0, dx, back) => {
    c.strokeStyle = back ? DARK : COAT; c.lineWidth = 7;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + dx * 0.4, y0 + 20); c.lineTo(x0 + dx, 114); c.stroke();
    c.fillStyle = DARK; c.fillRect(x0 + dx - 4, 113, 8, 5);
  };
  leg(54, 74, -sw, true); leg(104, 74, sw, true);      // far legs, darker
  // body
  c.fillStyle = COAT; c.beginPath(); c.ellipse(80, 64, 37, 18, 0, 0, Math.PI * 2); c.fill();
  c.shadowBlur = 0;
  c.fillStyle = BELLY; c.beginPath(); c.ellipse(84, 76, 25, 5, 0, 0, Math.PI * 2); c.fill();
  leg(60, 74, sw, false); leg(98, 74, -sw, false);     // near legs
  // tail
  c.fillStyle = DARK; c.beginPath(); c.ellipse(44, 56, 5, 3, -0.6, 0, Math.PI * 2); c.fill();
  // neck and head (raised a little higher in the standing pose)
  const hy = top ? -6 : 0;
  c.fillStyle = COAT; c.beginPath(); c.moveTo(100, 50); c.lineTo(117, 30 + hy); c.lineTo(129, 36 + hy); c.lineTo(114, 70); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(127, 37 + hy, 12, 7.5, 0.45, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(136, 43 + hy, 5.5, 4.5, 0.4, 0, Math.PI * 2); c.fill();          // muzzle
  c.fillStyle = DARK; c.beginPath(); c.moveTo(131, 46 + hy); c.lineTo(133, 57 + hy); c.lineTo(127, 47 + hy); c.closePath(); c.fill();   // beard
  c.beginPath(); c.moveTo(118, 31 + hy); c.lineTo(110, 28 + hy); c.lineTo(117, 36 + hy); c.closePath(); c.fill();                     // ear
  c.fillStyle = '#f2f1ed'; c.beginPath(); c.arc(127, 34 + hy, 1.6, 0, Math.PI * 2); c.fill();                                     // eye
  // horns: long, curving back over the neck, with ridges
  c.strokeStyle = HORN; c.lineWidth = 6;
  c.beginPath(); c.moveTo(123, 30 + hy); c.quadraticCurveTo(118, 2 + hy, 92, 12 + hy); c.stroke();
  c.lineWidth = 3.5; c.beginPath(); c.moveTo(92, 12 + hy); c.quadraticCurveTo(86, 14 + hy, 84, 20 + hy); c.stroke();
  c.strokeStyle = 'rgba(38,40,44,.55)'; c.lineWidth = 1.2;
  for (let i = 1; i <= 6; i++) {
    const t = i / 7, x = (1 - t) ** 2 * 123 + 2 * (1 - t) * t * 118 + t * t * 92, y = (1 - t) ** 2 * (30 + hy) + 2 * (1 - t) * t * (2 + hy) + t * t * (12 + hy);
    c.beginPath(); c.moveTo(x - 3, y - 2); c.lineTo(x + 3, y + 2); c.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function climbRoute(E, N) {
  const pts = [[E, N, heightNear(E, N)]];
  if (isNaN(pts[0][2])) return null;
  const st = 50;
  for (let k = 0; k < 600; k++) {
    const [e, n, h] = pts[pts.length - 1];
    let best = null;
    for (let a = 0; a < 24; a++) {
      const th = a / 24 * Math.PI * 2, e2 = e + Math.cos(th) * st, n2 = n + Math.sin(th) * st, h2 = heightNear(e2, n2);
      if (!isNaN(h2) && (!best || h2 > best[2])) best = [e2, n2, h2];
    }
    if (!best || best[2] <= h + 0.5) break;
    pts.push(best);
  }
  if (pts.length < 6) return null;
  const P = pts.map(([e, n]) => new THREE.Vector2(sx(e), sz(n)));
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
  return { P, cum, top: pts[pts.length - 1] };
}
function climbAt(d) {
  const { P, cum } = CLIMB.path;
  let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
  const f = Math.min(1, Math.max(0, (d - cum[i - 1]) / Math.max(cum[i] - cum[i - 1], 1e-9)));
  const x = P[i - 1].x + (P[i].x - P[i - 1].x) * f, z = P[i - 1].y + (P[i].y - P[i - 1].y) * f;
  return new THREE.Vector3(x, surfaceY(lvE(x), lvN(z), 0) + 0.004, z);
}
function stopClimb() {
  if (CLIMB.sprite) CLIMB.sprite.visible = false;
  if (CLIMB.trail) { scene.remove(CLIMB.trail); CLIMB.trail.geometry.dispose(); CLIMB.trail.material.dispose(); CLIMB.trail = null; }
  CLIMB.path = null; CLIMB.done = true;
}
function startClimb(g) {
  stopClimb();
  if (BLK && !EMBED) return;   // editorial look: the ibex is switched off for now (ibexTex is kept; delete this line to bring it back)
  const ce = (g.bb[0] + g.bb[2]) / 2, cn = (g.bb[1] + g.bb[3]) / 2;
  const r = climbRoute(ce, cn);
  if (!r) return;
  if (!CLIMB.sprite) {
    const tx = BLK && !EMBED ? ibexTex : climberTex;   // editorial look: an ibex walks up instead of the climber
    CLIMB.ar = BLK && !EMBED ? 1.25 : 0.8;
    CLIMB.tex = [tx(0, 0), tx(1, 0), tx(0, 1), tx(1, 1), tx(0, 0, true)];
    CLIMB.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: CLIMB.tex[0], transparent: true, depthTest: true, depthWrite: false, sizeAttenuation: false }));
    CLIMB.sprite.center.set(0.5, 0.05);
    CLIMB.sprite.renderOrder = 5;
    scene.add(CLIMB.sprite);
  }
  CLIMB.path = r; CLIMB.len = r.cum[r.cum.length - 1]; CLIMB.t = 0; CLIMB.done = false;
  const tg = new THREE.BufferGeometry().setFromPoints(r.P.map((_, i) => climbAt(r.cum[i])));
  tg.setDrawRange(0, 0);
  if (BLK && !EMBED) {   // editorial look: footsteps as small dots, no line
    CLIMB.trail = new THREE.Points(tg, new THREE.PointsMaterial({ color: 0xf2f1ed, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.75, depthTest: true }));
  } else {
    CLIMB.trail = new THREE.Line(tg, new THREE.LineDashedMaterial({ color: POINTS || WHITE ? 0x1b222c : 0xe9eef3, dashSize: 0.03, gapSize: 0.035, transparent: true, opacity: 0.55, depthTest: true }));
    CLIMB.trail.computeLineDistances();
  }
  CLIMB.trail.renderOrder = 5;
  scene.add(CLIMB.trail);
  CLIMB.sprite.position.copy(climbAt(0));
  CLIMB.sprite.visible = true;
  CLIMB.wait = 3.2;
}
function climbFrame(dt) {
  const C = CLIMB;
  if (!C.sprite || !C.path) return;
  const h = canvas.clientHeight || 800;
  const sc = (BLK && !EMBED ? 30 : 22) / h;
  const ar = C.ar || 0.8;
  if (C.done) { C.sprite.material.map = C.tex[4]; C.sprite.scale.set(sc * ar, sc, 1); return; }
  if (C.wait > 0) { C.wait -= dt; poke(120); return; }
  const v = Math.max(0.05, C.len / 38);
  const slow = 1 - 0.55 * Math.min(1, Math.max(0, (C.t - (C.len - 0.25)) / 0.25));
  C.t = Math.min(C.len, C.t + v * dt * slow);
  const p = climbAt(C.t), ahead = climbAt(Math.min(C.len, C.t + 0.05));
  C.sprite.position.copy(p);
  const a = p.clone().project(camera), b = ahead.clone().project(camera);
  const left = b.x < a.x - 1e-5, step = C.t < C.len ? Math.floor(timeU.value * 3.2) % 2 : 0;
  C.sprite.material.map = C.tex[(left ? 2 : 0) + step];
  C.sprite.scale.set(sc * ar, sc, 1);
  let i = 0; while (i < C.path.cum.length && C.path.cum[i] <= C.t) i++;
  C.trail.geometry.setDrawRange(0, i);
  if (C.t >= C.len) C.done = true;
  poke(120);
}

// ------------------------------------------------------------------ glacier card: a mountain triangle
const TRI = { el: null, g: null, key: '' };
const TRI_W = 220, TRI_H = 190, TRI_X0 = 46, TRI_X1 = 206, TRI_Y0 = 22, TRI_Y1 = 182;
// editorial look: the selected-glacier panel - name, share of ice lost, ice left, and an abstract triangle whose
// FILLED AREA is the share of ice left (a similar triangle on the same base, scaled by sqrt(f): area = f)
const GT = { W: 260, H: 210, x0: 10, x1: 250, yT: 12, yB: 202 };
function edCardEl() {
  if (TRI.el) return TRI.el;
  const el = document.createElement('aside');
  el.id = 'tri-card'; el.className = 'ed-gl'; el.style.display = 'none';
  const { W, H, x0, x1, yT, yB } = GT, mx = (x0 + x1) / 2;
  el.innerHTML = `<button type="button" class="ed-x" aria-label="Close">×</button>
    <h2 class="gl-name"></h2>
    <p class="gl-pct"><span class="gl-pv">–</span></p>
    <p class="gl-pk">of its ice lost since <span class="cmp-y">1915</span></p>
    <svg class="gl-tri" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <defs>
        <clipPath id="gl-out"><polygon points="${mx},${yT} ${x1},${yB} ${x0},${yB}"/></clipPath>
        <clipPath id="gl-in"><polygon class="gl-ice"/></clipPath>
      </defs>
      <g clip-path="url(#gl-out)">
        <polygon points="${mx},${yT} ${x1},${yB} ${x0},${yB}" fill="#2a2c30"/>
        <g class="gl-ph gl-ph-lost"></g>
        <polygon class="gl-lost-tint" points="${mx},${yT} ${x1},${yB} ${x0},${yB}" fill="${ACC}" fill-opacity=".38"/>
      </g>
      <g clip-path="url(#gl-in)">
        <polygon class="gl-ice-base" points="${mx},${yT} ${x1},${yB} ${x0},${yB}" fill="${ICE_HEX}"/>
        <g class="gl-ph gl-ph-ice"></g>
      </g>
      <polygon class="gl-ice-edge" fill="none" stroke="#eef1f3" stroke-width="1.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <polygon class="gl-out-edge" points="${mx},${yT} ${x1},${yB} ${x0},${yB}" fill="none" stroke="rgba(229,228,226,.35)" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <ul class="gl-key">
      <li><i class="gk-ice" style="background:${ICE_HEX}"></i><span class="gk-l">Ice left in <span class="gk-yr">2026</span></span><b class="gk-ice-v">–</b></li>
      <li><i class="gk-lost" style="background:${ACC}"></i><span class="gk-l">Lost since <span class="cmp-y">1915</span></span><b class="gk-lost-v">–</b></li>
    </ul>
    <p class="gl-rem"></p>
    <p class="gl-note"></p>`;
  el.querySelector('.ed-x').addEventListener('click', () => clearSelection());
  document.body.appendChild(el);
  TRI.el = el;
  return el;
}
// the SWISSIMAGE aerial photo of the selected glacier (one of the five areas in data-web/swissimage/),
// its outline box fitted to cover the triangle; none outside those areas
function edPhoto(g) {
  const el = TRI.el; el.querySelectorAll('.gl-ph').forEach((q) => { q.innerHTML = ''; });
  el.classList.remove('has-ph'); TRI.ph = null;
  const PA = PHOTO && photoFor(g.bb);
  if (!PA) return;
  const [w, s, e, n] = PA.bounds_lv95, [bw, bs, be, bn] = g.bb;
  const cx = (bw + be) / 2, cy = (bs + bn) / 2;
  if (!(cx >= w && cx <= e && cy >= s && cy <= n)) return;
  const { x0, x1, yT, yB } = GT, k = Math.max((x1 - x0) / (be - bw), (yB - yT) / (bn - bs));
  const mx = (x0 + x1) / 2, my = (yT + yB) / 2;
  const im = `<image href="${DATA}swissimage/${PA.file}" x="${(mx - (cx - w) * k).toFixed(1)}" y="${(my - (n - cy) * k).toFixed(1)}" width="${((e - w) * k).toFixed(1)}" height="${((n - s) * k).toFixed(1)}" preserveAspectRatio="none"/>`;
  el.querySelector('.gl-ph-lost').innerHTML = im;
  el.querySelector('.gl-ph-ice').innerHTML = im;
  el.classList.add('has-ph');
  const meta = PA.file === PHOTO.file ? PHOTO : (PHOTO.areas || []).find((a) => a.file === PA.file) || {};
  TRI.ph = (meta.years || []).join('–') || 'aerial image';
  TRI.key = '';
}
function updateEdCard() {
  const g = TRI.g;
  if (!g || !TRI.el || !ICE || !MB) return;
  const base = cmpYear(), y = S.year, key = `${y.toFixed(2)}|${base}`;
  if (key === TRI.key) return;
  TRI.key = key;
  const m = ICE.glaciers && ICE.glaciers[g.p.idx];
  let cat = m ? ICE.catchments[m[0]] : 'Switzerland';
  if (!MB.catchments[cat] || !(volAt(cat, ICE.ref_year) >= 0.01)) cat = 'Switzerland';
  const vb = volAt(cat, base), vy = volAt(cat, y);
  const f = vb > 0 ? Math.max(0, Math.min(1, vy / vb)) : 1, s = Math.sqrt(f);
  const { x0, x1, yT, yB } = GT, mx = (x0 + x1) / 2, half = (x1 - x0) / 2;
  const icePts = `${mx},${yB - (yB - yT) * s} ${mx + half * s},${yB} ${mx - half * s},${yB}`;
  TRI.el.querySelector('.gl-ice').setAttribute('points', icePts);
  TRI.el.querySelector('.gl-ice-edge').setAttribute('points', icePts);
  const lost = (1 - f) * 100, yr = Math.round(y);
  TRI.el.querySelector('.gl-pv').textContent = lost < 0.05 ? '0%' : `−${fmt(lost, lost < 10 ? 1 : 0)}%`;
  const vol = m ? m[1] * catRatio(m[0], y) : null;
  TRI.el.querySelector('.gl-rem').innerHTML = vol != null
    ? `<b>${fmt(vol, vol < 0.1 ? 3 : 2)} km³</b> of ice left in ${yr}` : `No modelled volume for this glacier`;
  // the key under the triangle: ice left (modelled volume of the year) and ice lost since the comparison year
  // (the same estimate at the comparison year minus the year's), both in km³
  const vol0 = m ? m[1] * catRatio(m[0], base) : null, dv = 2;
  TRI.el.querySelector('.gk-yr').textContent = yr;
  TRI.el.querySelector('.gk-ice-v').textContent = vol != null ? `${fmt(vol, vol < 0.1 ? 3 : dv)} km³` : `${fmt(f * 100, 0)}%`;
  TRI.el.querySelector('.gk-lost-v').textContent = vol != null && vol0 != null ? `${fmt(Math.max(0, vol0 - vol), vol0 - vol < 0.1 ? 3 : dv)} km³` : `${fmt(lost, 0)}%`;
  TRI.el.querySelector('.gl-note').textContent = `Estimate: ${cat === 'Switzerland' ? 'Swiss' : cat + ' catchment'} ice-volume change (GLAMOS) applied to this glacier’s 2023 ice model. Triangle area = ice left.` + (TRI.ph ? ` Photo: SWISSIMAGE ${TRI.ph}, swisstopo.` : '');
}
function triCardEl() {
  if (BLK && !EMBED) return edCardEl();
  if (TRI.el) return TRI.el;
  const isHudDark = POINTS || DARK;
  const el = document.createElement('aside');
  el.id = 'tri-card';
  Object.assign(el.style, {
    position: 'fixed', right: '92px', top: '50%', transform: 'translateY(-50%)', zIndex: '17', width: TRI_W + 24 + 'px',
    padding: '12px 12px 10px', borderRadius: '14px', display: 'none',
    background: BLK ? 'rgba(0,0,0,.86)' : isHudDark ? 'rgba(10,12,16,.82)' : 'rgba(248,249,251,.82)', backdropFilter: 'blur(12px)',
    border: isHudDark ? '1px solid rgba(255,255,255,.16)' : '1px solid rgba(20,25,29,.12)',
    color: isHudDark ? '#f2f4f7' : '#14191d', boxShadow: '0 10px 28px rgba(0,0,0,.28)',
    font: '500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace',
  });
  el.innerHTML = `<button type="button" aria-label="Close" style="position:absolute;right:8px;top:6px;border:0;background:none;color:inherit;font-size:16px;line-height:1;cursor:pointer;opacity:.65">×</button>
    <div class="tri-name" style="font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase;padding-right:18px"></div>
    <div class="tri-sub" style="opacity:.65;font-size:10px;margin-bottom:4px"></div>
    <svg viewBox="0 0 ${TRI_W} ${TRI_H + 8}" width="${TRI_W}" height="${TRI_H + 8}" style="display:block;overflow:visible"></svg>
    <div class="tri-loss" style="display:flex;justify-content:space-between;align-items:baseline;margin-top:4px"></div>
    <div class="tri-note" style="opacity:.6;font-size:9.5px;margin-top:4px"></div>`;
  el.querySelector('button').addEventListener('click', () => clearSelection());
  document.body.appendChild(el);
  TRI.el = el;
  return el;
}
function triPhoto(g, done) {
  const p = g.p, tries = [];   // no per-glacier photo set in data-web/ (only gave 404 errors): the SWISSIMAGE area photo is used
  const next = () => {
    const u = tries.shift();
    if (!u) {
      const PA = PHOTO && photoFor(g.bb);
      if (PA) {
        const [w, s, e, n] = PA.bounds_lv95, [bw, bs, be, bn] = g.bb;
        if (bw >= w && be <= e && bs >= s && bn <= n) {
          const kx = (TRI_X1 - TRI_X0) / (be - bw), ky = (TRI_Y1 - TRI_Y0) / (bn - bs), k = Math.max(kx, ky);
          const cx = (bw + be) / 2, cy = (bs + bn) / 2, mx = (TRI_X0 + TRI_X1) / 2, my = (TRI_Y0 + TRI_Y1) / 2;
          return done({ href: DATA + 'swissimage/' + PA.file, x: mx - (cx - w) * k, y: my - (n - cy) * k, w: (e - w) * k, h: (n - s) * k, src: 'SWISSIMAGE (swisstopo)' });
        }
      }
      return done(null);
    }
    const im = new Image();
    im.onload = () => done({ href: u, x: TRI_X0, y: TRI_Y0, w: TRI_X1 - TRI_X0, h: TRI_Y1 - TRI_Y0, cover: true, src: 'photo' });
    im.onerror = next;
    im.src = u;
  };
  next();
}
function showTriCard(g) {
  if (EMBED) return;
  if (BLK) {
    // block look: the Explore-the-glaciers detail panel replaces the triangle card (edCardEl, kept but unused)
    TRI.g = g;
    document.body.classList.add('has-sel');
    if (GREC) gxShow(g);
    return;
  }
  if (BLK) {
    const el = edCardEl();
    TRI.g = g; TRI.key = '';
    el.querySelector('.gl-name').textContent = g.p.name || 'Unnamed glacier';
    el.querySelectorAll('.cmp-y').forEach((c) => { c.textContent = cmpYear(); });
    edPhoto(g);
    el.style.display = 'block';
    document.body.classList.add('has-sel');
    updateEdCard();
    return;
  }
  const el = triCardEl(), p = g.p;
  TRI.g = g; TRI.key = '';
  el.querySelector('.tri-name').textContent = p.name || 'Unnamed glacier';
  el.querySelector('.tri-sub').textContent = `SGI ${p.sgi} · ${fmt(p.area_km2, p.area_km2 < 1 ? 2 : 1)} km²`;
  const svg = el.querySelector('svg');
  const lo = p.masl_min ?? 2000, hi = p.masl_max ?? 4000;
  const ticks = [];
  const stepM = hi - lo > 1600 ? 500 : hi - lo > 600 ? 200 : 100;
  for (let m = Math.ceil(lo / stepM) * stepM; m <= hi; m += stepM) {
    const y = TRI_Y1 - (m - lo) / (hi - lo) * (TRI_Y1 - TRI_Y0);
    ticks.push(`<line x1="34" x2="40" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".35"/><text x="30" y="${y + 3}" text-anchor="end" font-size="8.5" fill="currentColor" fill-opacity=".6">${fmt(m)}</text>`);
  }
  const mx = (TRI_X0 + TRI_X1) / 2, tri = `${mx},${TRI_Y0} ${TRI_X1},${TRI_Y1} ${TRI_X0},${TRI_Y1}`;
  const id = 'tri' + p.sgi.replace(/[^\w]/g, '');
  svg.innerHTML = `<defs><clipPath id="${id}"><polygon points="${tri}"/></clipPath>
      <linearGradient id="${id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${POINTS ? '#e6ebf2' : BLK ? '#8c8c8c' : '#8a93a0'}"/><stop offset="1" stop-color="${POINTS ? '#3c424c' : BLK ? '#3a3a3a' : '#4d5563'}"/></linearGradient>
      <linearGradient id="${id}s" x1="${TRI_X0}" y1="0" x2="${TRI_X1}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff6fa6"/><stop offset=".5" stop-color="#ff2e79"/><stop offset="1" stop-color="#ff6fa6"/></linearGradient>
      <linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${BLK ? '#dedede' : '#dcebf7'}"/></linearGradient></defs>
    <line x1="40" x2="40" y1="${TRI_Y0}" y2="${TRI_Y1}" stroke="currentColor" stroke-opacity=".25"/>${ticks.join('')}
    <text x="40" y="${TRI_Y0 - 9}" text-anchor="middle" font-size="8" fill="currentColor" fill-opacity=".6">m a.s.l.</text>
    <g clip-path="url(#${id})"><polygon points="${tri}" fill="url(#${id}r)"/><g class="tri-photo"></g>
      <polygon class="tri-base" fill="none" stroke="#ffffff" stroke-opacity=".9" stroke-width="1.2" stroke-dasharray="3 3"/>
      <polygon class="tri-ice" fill="url(#${id}i)" fill-opacity=".93"/>
      <line class="tri-red" stroke="${POINTS ? 'url(#' + id + 's)' : BLK ? ACC : '#e5483a'}" stroke-width="2.4" stroke-linecap="round"/></g>
    <polygon points="${tri}" fill="none" stroke="currentColor" stroke-opacity=".28"/>
    <text x="${mx}" y="${TRI_Y0 - 6}" text-anchor="middle" font-size="9" font-weight="700" fill="currentColor">${fmt(hi)} m</text>
    <text x="${TRI_X1}" y="${TRI_Y1 + 11}" text-anchor="end" font-size="8.5" fill="currentColor" fill-opacity=".6">${fmt(lo)} m</text>`;
  triPhoto(g, (ph) => {
    if (TRI.g !== g || !ph) return;
    svg.querySelector('.tri-photo').innerHTML = `<image href="${ph.href}" x="${ph.x}" y="${ph.y}" width="${ph.w}" height="${ph.h}" preserveAspectRatio="${ph.cover ? 'xMidYMid slice' : 'none'}" style="filter:${PHOTO && !ph.cover ? 'contrast(1.15) brightness(.85)' : 'none'}"/>`;
    TRI.src = ph.src; TRI.key = '';
  });
  TRI.src = null;
  el.style.display = 'block';
  updateTriCard();
}
function hideTriCard() { TRI.g = null; if (TRI.el) TRI.el.style.display = 'none'; document.body.classList.remove('has-sel'); if (BLK && !EMBED) gxHide(); }
const triCapY = (f) => TRI_Y0 + Math.sqrt(Math.max(0, Math.min(1, f))) * (TRI_Y1 - TRI_Y0);
function updateTriCard() {
  if (BLK && !EMBED) return gxTick();
  const g = TRI.g;
  if (!g || !TRI.el || !ICE || !MB) return;
  const base = cmpYear(), y = S.year, key = `${y.toFixed(2)}|${base}|${TRI.src}`;
  if (key === TRI.key) return;
  TRI.key = key;
  const m = ICE.glaciers && ICE.glaciers[g.p.idx];
  let cat = m ? ICE.catchments[m[0]] : 'Switzerland';
  if (!MB.catchments[cat] || !(volAt(cat, ICE.ref_year) >= 0.01)) cat = 'Switzerland';
  const vb = volAt(cat, base), vy = volAt(cat, y);
  const f = vb > 0 ? Math.min(1, vy / vb) : 1;
  const mx = (TRI_X0 + TRI_X1) / 2, half = (TRI_X1 - TRI_X0) / 2, svg = TRI.el.querySelector('svg');
  const cap = (yy) => { const t = (yy - TRI_Y0) / (TRI_Y1 - TRI_Y0); return `${mx},${TRI_Y0} ${mx + half * t},${yy} ${mx - half * t},${yy}`; };
  const yb = triCapY(1), yi = triCapY(f), ti = (yi - TRI_Y0) / (TRI_Y1 - TRI_Y0);
  svg.querySelector('.tri-base').setAttribute('points', cap(yb));
  svg.querySelector('.tri-ice').setAttribute('points', cap(yi));
  const red = svg.querySelector('.tri-red');
  red.setAttribute('x1', mx - half * ti); red.setAttribute('x2', mx + half * ti);
  red.setAttribute('y1', yi); red.setAttribute('y2', yi);
  red.style.display = f < 0.999 ? '' : 'none';
  const lost = (1 - f) * 100;
  TRI.el.querySelector('.tri-loss').innerHTML =
    `<span><b style="font-size:20px;font-weight:400;color:${POINTS ? '#ff2e79' : BLK ? ACC : '#e5483a'}">−${fmt(lost, lost < 10 ? 1 : 0)}%</b> <span style="opacity:.65">ice since ${base}</span></span><span style="font-weight:700;font-variant-numeric:tabular-nums">${Math.round(y)}</span>`;
  TRI.el.querySelector('.tri-note').textContent =
    `White area ∝ ice volume left (GLAMOS, ${cat === 'Switzerland' ? 'all of Switzerland' : cat + ' catchment'}); dashed = ${base}. Heights: SGI 2023.${TRI.src ? ' Image: ' + TRI.src + '.' : ''}`;
}
// ------------------------------------------------------------------ explore the glaciers (ported from Prototype_interface 2)
// A button on the right opens a rail of glacier cards (width ∝ log of the mapped area, search, sort, canton filter,
// ">75% loss" marking); a card opens the glacier and a detail panel (mapped area, GLAMOS length change, modelled
// year-over-year ice loss and its water equivalent). It replaces the triangle card in the block look.
// Data: glacier_records.json (GLAMOS: area per Swiss Glacier Inventory 1850/1931/1973/2010/2016, length change per
// year, per SGI id) and glacier_cantons.json (swissBOUNDARIES3D 2023-01 × SGI 2023 overlap), both copied unchanged
// from Prototype_interface 2; 2023 areas are the SGI 2023 outlines of this map.
let GREC = null, GCANT = null;
const INV_YEARS = [1850, 1931, 1973, 2010, 2016, 2023];
const GX = { buttons: new Map(), filterActive: false, entries: [], preview: null, refresh: null, waterPath: '', key: '', g: null, finishWater: null, scheduleWater: null };
const gxInv = (yr) => INV_YEARS.findLast((v) => v <= yr) ?? INV_YEARS[0];
const gxArea = (g, snap = gxInv(Math.round(S.year))) => snap === 2023 ? g.p.area_km2 : GREC?.[g.p.sgi]?.area?.[snap];
const gxNum = (v) => v == null ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: 3 });
function gxCmp(a, b, asc) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  return asc ? a - b : b - a;
}
const gxNames = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
function gxAdjacent(g, dir) {
  let list = [...GX.buttons.keys()];
  if (!GX.buttons.has(g)) {
    const asc = $('gx-sort').value === 'asc';
    list = [...G].sort((a, b) => gxCmp(gxArea(a), gxArea(b), asc));
  }
  const i = list.indexOf(g);
  return i < 0 ? undefined : list[i + dir];
}
function gxSync(g) {
  for (const [q, b] of GX.buttons) { if (q === g) b.setAttribute('aria-current', 'location'); else b.removeAttribute('aria-current'); }
  GX.buttons.get(g)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}
// Simplify the swisstopo border in icon coordinates so small bends stay readable.
function gxWaterIcon(border) {
  const polygons = border.features.flatMap(({ geometry }) =>
    geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]);
  const tolerance = 1.7;
  GX.waterPath = polygons.flatMap((rings) => rings.map((ring) => {
    const points = ring.map(([e, n]) => [(e - 2480000) / 3000, (1308000 - n) / 3000]);
    const simplified = [];
    function keepCorners(start, end) {
      const [x, y] = points[start], [ex, ey] = points[end];
      const dx = ex - x, dy = ey - y, lengthSquared = dx * dx + dy * dy;
      let farthest = start, maxDistance = tolerance * tolerance;
      for (let i = start + 1; i < end; i++) {
        const [px, py] = points[i], ix = px - x, iy = py - y;
        const fraction = lengthSquared ? Math.max(0, Math.min(1, (ix * dx + iy * dy) / lengthSquared)) : 0;
        const distance = (ix - fraction * dx) ** 2 + (iy - fraction * dy) ** 2;
        if (distance > maxDistance) { farthest = i; maxDistance = distance; }
      }
      if (farthest === start) simplified.push(points[start]);
      else {
        keepCorners(start, farthest);
        keepCorners(farthest, end);
      }
    }
    keepCorners(0, points.length - 1);
    return simplified.length >= 3 ? `M${simplified.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L')}Z` : '';
  })).join('');
}
// 9 million people × 150 L per day (Wasser für Wasser; Swiss population, FSO)
const GX_WATER_L_DAY = 9e6 * 150;
const GX_HOURS_PER_DAY = 24;
const GX_HOURS_PER_YEAR = 365 * GX_HOURS_PER_DAY;
function gxWaterDuration(hours) {
  const years = Math.floor(hours / GX_HOURS_PER_YEAR);
  const days = Math.floor((hours % GX_HOURS_PER_YEAR) / GX_HOURS_PER_DAY);
  const remainder = hours % GX_HOURS_PER_DAY;
  const part = (value, unit) => `<b class="gx-duration-part">${fmt(value)} <small>${unit}${value === 1 ? '' : 's'}</small></b>`;
  return [years && part(years, 'year'), days && part(days, 'day'), remainder && part(remainder, 'hour')]
    .filter(Boolean).join(' ') || '0';
}
function gxWater(dv, yr, opening) {
  GX.finishWater?.();
  GX.finishWater = GX.scheduleWater = null;
  const box = $('gx-water');
  const adv = dv == null ? null : Math.abs(dv);
  const direction = dv > 0 ? 'gain' : dv < 0 ? 'loss' : 'unchanged';
  const iceLabel = direction === 'unchanged' ? 'Ice change' : `Ice ${direction}`;
  const iceValue = adv == null ? '—' : `${adv > 0 && adv < .001 ? '&lt;0.001' : gxNum(adv)} <small>km³</small>`;
  const wrap = (water, method = '') => `<section class="gx-change gx-water" data-direction="${direction}">
    <div class="gx-cmp">
      <div class="gx-cmp-v"><h3>Annual ${iceLabel.toLowerCase()}</h3><strong>${iceValue}</strong></div>
      <svg class="gx-cmp-equals" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>
      <div class="gx-cmp-v"><h3>Water equivalent</h3>${water}</div>
    </div>${method}
  </section>`;
  if (direction === 'unchanged') {
    box.innerHTML = wrap(`<p class="gx-note">${dv == null ? '—' : 'No modelled ice change'}</p>`);
    return;
  }
  const rho = 900;   // kg/m³, ice density, the same ×0.9 as in the rest of the project (was 850)
  const litres = adv * 1e12 * rho / 1000;
  const open = box.querySelector('.gx-method')?.open;
  const hours = Math.round(litres / GX_WATER_L_DAY * GX_HOURS_PER_DAY);
  const finalDuration = hours ? gxWaterDuration(hours) : '&lt;1 <small>hour</small>';
  box.innerHTML = wrap(`
        <div class="gx-radar">
          <strong class="gx-duration" aria-hidden="true">${finalDuration}</strong>
          <span class="sr">${finalDuration}</span>
          <span>of Swiss household water use</span>
        </div>
        <svg class="gx-wicon" viewBox="0 0 126 80" aria-hidden="true">
          <defs><clipPath id="gx-wclip"><path d="${GX.waterPath}" clip-rule="evenodd"/></clipPath></defs>
          <path class="gx-wbase" d="${GX.waterPath}" fill-rule="evenodd"/>
          <g clip-path="url(#gx-wclip)"><path class="gx-wfill"/></g>
          <path class="gx-wline" d="${GX.waterPath}"/>
        </svg>
        <p class="gx-sweep-caption">One full fill = 365 days</p>`, `
    <details class="gx-method"${open ? ' open' : ''}><summary>How this is calculated</summary>
      <p>Converts the modelled ${yr - 1}–${yr} ice ${direction} shown alongside to water with an assumed ice density of ${rho} kg/m³. The household benchmark is 150 L per person per day for 9 million people. Each full sweep represents 365 days. The final partial fill shows the remaining days and hours. <a href="https://wfw.ch/en/water-facts/water-footprint" target="_blank" rel="noopener">Wasser für Wasser</a> · <a href="https://statistik.admin.ch/en/asset/36680494" target="_blank" rel="noopener">Swiss population</a></p>
    </details>`);
  const counter = box.querySelector('.gx-duration');
  const fill = box.querySelector('.gx-wfill');
  const { y, height } = box.querySelector('.gx-wbase').getBBox();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer, frame, shownHours = hours;

  const paint = (elapsedHours, phase, ripple) => {
    const fraction = (elapsedHours % GX_HOURS_PER_YEAR || (elapsedHours > 0 ? GX_HOURS_PER_YEAR : 0)) / GX_HOURS_PER_YEAR;
    const level = y + height * (1 - fraction);
    const amplitude = Math.min(3, height * fraction, height * (1 - fraction)) * ripple;
    const points = Array.from({ length: 33 }, (_, i) => {
      const surface = level + Math.sin(i * 0.8 - phase) * amplitude;
      return `${i * 4},${surface.toFixed(2)}`;
    });
    fill.setAttribute('d', `M${points.join('L')}L128,85H0Z`);
  };
  const finish = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    shownHours = hours;
    counter.innerHTML = finalDuration;
    paint(hours, 0, 0);
  };
  GX.finishWater = finish;
  GX.scheduleWater = (delay = 280) => {
    finish();
    if (S.playing || reducedMotion.matches || !hours) return;
    timer = setTimeout(() => {
      if (S.playing || reducedMotion.matches) return;
      const duration = Math.min(8500, 3200 + 850 * Math.floor(hours / GX_HOURS_PER_YEAR));
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, Math.max(0, (now - start) / duration));
        if (progress === 1 || reducedMotion.matches) { finish(); return; }
        const elapsed = hours * progress, wholeHours = Math.floor(elapsed);
        if (wholeHours !== shownHours) {
          shownHours = wholeHours;
          counter.innerHTML = gxWaterDuration(wholeHours);
        }
        paint(elapsed, (now - start) / 160, Math.min(1, (1 - progress) * 10));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delay);
  };
  GX.scheduleWater(opening ? 0 : 280);
}
// long-term change (from "Prototype_interface_with triangle"): modelled ice volume of this glacier against 1915;
// the filled triangle is scaled in both directions so its area is the share of ice remaining
function gxHistory(g, yr) {
  const v = glacierVol(g, yr), v0 = glacierVol(g, Y0);
  if (!Number.isFinite(v) || !(v0 > 0)) return '';
  const f = v / v0, pc = Math.round((f - 1) * 1000) / 10;
  const dir = pc < 0 ? 'loss' : pc > 0 ? 'gain' : 'unchanged', sign = pc < 0 ? '−' : pc > 0 ? '+' : '';
  const triangle = (scale) => `M${50 - 46 * scale} 77 50 ${77 - 74 * scale} ${50 + 46 * scale} 77Z`;
  const outer = triangle(1), inner = triangle(Math.sqrt(Math.max(0, f)));
  const ph = f > 1 ? null : gxPhoto(g);
  // with the SWISSIMAGE aerial photo of the glacier (as on the earlier triangle card): the ice left shows the clear
  // photo, the share lost the same photo under the loss cyan
  const tri = f > 1 ? `<svg viewBox="0 -3 100 83" aria-hidden="true">
    <path class="gx-hist-gain" d="${inner}"/>
    <path class="gx-hist-gain-baseline" d="${outer}"/>
  </svg>` : ph ? `<svg viewBox="0 0 100 80" aria-hidden="true">
    <defs><clipPath id="gxh-o"><path d="${outer}"/></clipPath><clipPath id="gxh-i"><path d="${inner}"/></clipPath></defs>
    <g clip-path="url(#gxh-o)">${ph.im}<path d="${outer}" fill="#ee6a3a" fill-opacity=".55"/></g>
    <g clip-path="url(#gxh-i)">${ph.im}</g>
    <path d="${outer}" fill="none" stroke="#bf4a1f" stroke-width="1" vector-effect="non-scaling-stroke"/>
    <path d="${inner}" fill="none" stroke="#fff" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
  </svg>` : `<svg viewBox="0 0 100 80" aria-hidden="true">
    <path class="gx-hist-base" d="${outer}"/>
    <path class="gx-hist-left" d="${inner}"/>
  </svg>`;
  return `<section class="gx-hist${ph ? ' has-ph' : ''}" data-direction="${dir}" aria-label="Modelled ice volume change">
    <div><strong>${sign}${gxNum(Math.abs(pc))}%</strong><p>Modelled ice volume change</p><span>${yr === Y0 ? `${Y0} baseline` : `${Y0}–${yr}`}</span></div>
    ${tri}
  </section>`;
}
// the SWISSIMAGE aerial photo of a glacier for the panel triangle (only inside the photo areas in data-web/swissimage/),
// fitted so the glacier's outline box covers the triangle (x 4..96, y 3..77)
// ex196: outside the five photo areas the triangle shows the Aletsch aerial photo as a neutral mountain picture (by
// design choice; it is decoration, not the glacier itself).
const GX_ALETSCH = 'B36-26';
function gxPhoto(g, fallback = true) {
  const PA = PHOTO && photoFor(g.bb);
  const stand = () => { const a = fallback && G.find((x) => x.p && x.p.sgi === GX_ALETSCH); return a && a !== g ? gxPhoto(a, false) : null; };
  if (!PA) return stand();
  const [w, s, e, n] = PA.bounds_lv95, [bw, bs, be, bn] = g.bb;
  const cx = (bw + be) / 2, cy = (bs + bn) / 2;
  if (!(cx >= w && cx <= e && cy >= s && cy <= n)) return stand();
  const k = Math.max(92 / (be - bw), 74 / (bn - bs)), mx = 50, my = 40;
  const im = `<image href="${DATA}swissimage/${PA.file}" x="${(mx - (cx - w) * k).toFixed(1)}" y="${(my - (n - cy) * k).toFixed(1)}" width="${((e - w) * k).toFixed(1)}" height="${((n - s) * k).toFixed(1)}" preserveAspectRatio="none"/>`;
  return { im };
}
function gxFacts(g, yr, opening = false) {
  const box = $('gx-facts'), snap = gxInv(yr), key = `${g.p.sgi}:${yr}`;
  if (GX.key === key) return;
  GX.key = key;
  const area = gxArea(g, snap);
  const len = GREC?.[g.p.sgi]?.length?.[yr];
  // modelled ice volume (2023 ice model × GLAMOS catchment trend, as on the map and chart)
  const v = yr > Y0 ? glacierVol(g, yr) : null, v0 = yr > Y0 ? glacierVol(g, yr - 1) : null;
  const dv = v == null || v0 == null ? null : v - v0;
  const row = (k, val, unit, per) => `<div class="gx-row"><span>${k}<small class="gx-per">${per}</small></span><strong>${val == null ? '—' : `${val} <small>${unit}</small>`}</strong></div>`;
  const sl = len == null ? null : `${len < 0 ? '−' : len > 0 ? '+' : ''}${gxNum(Math.abs(len))}`;
  box.innerHTML = `<div class="gx-row"><span>Total surface area</span>
    <strong>${area == null ? '—' : `${gxNum(area)} <small>km²</small>`}</strong>
  </div>` +
    row('Length change', sl, 'm', len == null ? `No GLAMOS report for ${yr}` : `GLAMOS · reported in ${yr}`) +
    gxHistory(g, yr);
  gxWater(dv, yr, opening);
}
function gxShow(g) {
  if (GX.g !== g) $('gx-detail').querySelector('.gx-detail-scroll').scrollTop = 0;
  GX.g = g; GX.key = '';
  $('gx-name').textContent = g.p.name || 'Unnamed glacier';
  const c = GCANT?.[g.p.sgi];
  $('gx-location').hidden = !c?.length;
  $('gx-cantons').textContent = c?.join(' · ') ?? '';
  $('gx-prev').disabled = !gxAdjacent(g, -1);
  $('gx-next').disabled = !gxAdjacent(g, 1);
  gxFacts(g, Math.round(S.year), true);
  gxSync(g);
  $('gx-rail').inert = true;
  $('gx-detail').inert = false;
  document.body.classList.add('gx-detail-open');
}
function gxHide() {
  GX.finishWater?.();
  GX.finishWater = GX.scheduleWater = null;
  GX.g = null;
  $('gx-rail').inert = !document.body.classList.contains('gx-open');
  $('gx-detail').inert = true;
  document.body.classList.remove('gx-detail-open');
  if (!S.selected) gxSync(null);
}
// feedback: hovering down the list must not throw the map around. The glacier is highlighted at once; the camera
// only moves (if the glacier is off screen) once the pointer has rested on the same name for GX_FLY_DELAY ms
const GX_FLY_DELAY = 500;
function gxPreview(g, fly = true) {
  if (GX.preview === g) return;
  clearTimeout(GX.flyTimer);
  GX.preview = g;
  setHover(g);
  if (g && !fly) GX.flyTimer = setTimeout(() => { if (GX.preview === g) gxPreviewFly(g); }, GX_FLY_DELAY);
  else if (g) gxPreviewFly(g);
  updateLabels();
  poke();
}
function gxPreviewFly(g) {
  const t = new THREE.Vector3(sx(g.label[0]), g.labelY, sz(g.label[1])), p = t.clone().project(camera);
  if (Math.abs(p.x) > 0.68 || Math.abs(p.y) > 0.65 || Math.abs(p.z) > 1) {
    const pos = camera.position.clone().sub(controls.target).add(t);
    // ex207: the glide takes longer the further it goes compared with the view (it was always 0.65 s, so from afar,
    // where a step between glaciers crosses a big part of the screen, the map whipped across)
    const far = t.distanceTo(controls.target) / Math.max(1, camera.position.distanceTo(controls.target));
    const ms = THREE.MathUtils.clamp(1000 + 1400 * far, 1100, 1900);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { S.fly = null; setView(t, pos); } else flyTo(t, pos, ms, 0);
  }
  poke();
}
function gxOpen(on) {
  document.body.classList.toggle('gx-open', on);
  $('gx-rail').inert = !on;
  $('gx-explore').setAttribute('aria-expanded', on);
  if (on) requestAnimationFrame(() => $('gx-search').focus({ preventScroll: true }));
  else if (GX.preview) gxPreview(null);
  updateLabels(); poke();
}
function gxWire(glaciers) {
  const rail = $('gx-scroll'), bar = $('gx-scrollbar'), search = $('gx-search'), sort = $('gx-sort');
  const cf = $('gx-canton'), co = $('gx-canton-options'), cs = $('gx-canton-summary');
  const lossFilter = $('gx-loss-filter');
  $('gx-explore').addEventListener('click', () => gxOpen(true));
  $('gx-hide').addEventListener('click', () => { gxOpen(false); $('gx-explore').focus({ preventScroll: true }); });
  let dragging = false;
  const axis = () => ({ off: 'scrollTop', range: rail.scrollHeight - rail.clientHeight });
  function upBar() {
    const { off, range } = axis();
    bar.disabled = bar.hidden = range <= 0;
    if (!dragging) bar.value = range > 0 ? rail[off] / range * Number(bar.max) : 0;
  }
  bar.addEventListener('pointerdown', () => { dragging = true; });
  const stop = () => { dragging = false; upBar(); };
  for (const ev of ['change', 'pointerup', 'pointercancel']) bar.addEventListener(ev, stop);
  bar.addEventListener('input', () => { const { off, range } = axis(); rail[off] = range * Number(bar.value) / Number(bar.max); });
  new ResizeObserver(upBar).observe(rail);
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const catalog = glaciers.map((g) => {
    const name = g.p.name || `Glacier ${g.p.sgi}`, cantons = GCANT?.[g.p.sgi] ?? [];
    const baseline = INV_YEARS.find((y) => gxArea(g, y) > 0);
    return { g, name, cantons, baseline, q: norm(`${name} ${g.p.sgi}`) };
  });
  for (const c of [...new Set(catalog.flatMap((e) => e.cantons))].sort(gxNames.compare)) {
    const l = document.createElement('label'), cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = c; l.append(cb, c); co.appendChild(l);
  }
  const maxArea = glaciers.reduce((m, g) => Math.max(m, g.p.area_km2, ...Object.values(GREC?.[g.p.sgi]?.area ?? {})), 1);
  const SCALE = 0.02, maxLog = Math.log1p(maxArea / SCALE);   // logarithmic: small glaciers still differ
  let candidates = [], entries = [], hasSearchOrCanton = false;
  function rank(animate = false) {
    const snap = gxInv(Math.round(S.year)), asc = sort.value === 'asc';
    const lossOnly = lossFilter.getAttribute('aria-pressed') === 'true';
    const ranked = candidates.map((entry) => {
      const { g, baseline } = entry;
      const area = gxArea(g, snap);
      const severe = area != null && baseline != null && area < gxArea(g, baseline) * 0.25;
      return { ...entry, area, severe };
    }).filter(({ severe }) => !lossOnly || severe);
    ranked.sort((a, b) => gxCmp(a.area, b.area, asc) || a.i - b.i);
    const changed = ranked.length !== entries.length || ranked.some(({ button }, i) => button !== entries[i].button);
    const prev = new Map();
    if (changed && animate && !$('gx-rail').inert && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const rb = rail.getBoundingClientRect();
      for (const { button } of entries) { const r = button.getBoundingClientRect(); if (r.bottom > rb.top && r.top < rb.bottom) prev.set(button, r); }
    }
    for (const { button, area, baseline, severe } of ranked) {
      button.style.setProperty('--card-scale', Math.log1p((area ?? 0) / SCALE) / maxLog);
      button.classList.toggle('gx-small', area != null && area < 4);
      button.style.setProperty('--name-fade', `${10 + 90 * Math.min(1, (area ?? 4) / 4)}%`);
      button.classList.toggle('gx-severe', severe);
      const mapped = area == null ? `No SGI ${snap} area` : `${gxNum(area)} km² · SGI ${snap}`;
      const label = severe ? `${mapped} · Lost over 75% of its SGI ${baseline} area` : mapped;
      button.querySelector('[hidden]').textContent = label;
      button.title = button.getAttribute('aria-label');   // cards show the glacier name only
    }
    if (changed || !animate) {
      const { scrollTop } = rail, focused = document.activeElement;
      rail.replaceChildren(...ranked.map(({ button }) => button));
      GX.buttons.clear();
      for (const { g, button } of ranked) GX.buttons.set(g, button);
      rail.scrollTo(0, animate ? scrollTop : 0);
      if (focused?.parentElement === rail) focused.focus({ preventScroll: true });
      for (const [button, before] of prev) {
        const after = button.getBoundingClientRect(), dx = before.left - after.left, dy = before.top - after.top;
        if (Math.abs(dx) + Math.abs(dy) > 1) button.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
      }
    }
    entries = ranked;
    const filterActive = lossOnly || hasSearchOrCanton;
    if (filterActive || GX.filterActive) poke();
    GX.filterActive = filterActive;
    const empty = $('gx-empty');
    empty.textContent = 'No matching glaciers';
    if (lossOnly) empty.textContent += ` with more than 75% loss in SGI ${snap}`;
    empty.hidden = entries.length > 0;
    $('gx-first').disabled = $('gx-last').disabled = entries.length === 0;
    if (GX.g) {
      $('gx-prev').disabled = !gxAdjacent(GX.g, -1);
      $('gx-next').disabled = !gxAdjacent(GX.g, 1);
    }
    upBar();
  }
  GX.refresh = () => rank(true);
  function render() {
    if (GX.preview) gxPreview(null);
    const terms = norm(search.value.trim()).split(/\s+/);
    const sel = new Set([...co.querySelectorAll(':checked')].map((i) => i.value));
    hasSearchOrCanton = Boolean(search.value.trim() || sel.size);
    cs.textContent = sel.size ? `Cantons (${sel.size})` : 'All cantons';
    const res = catalog.filter(({ q, cantons }) => (!sel.size || cantons.some((c) => sel.has(c))) && terms.every((t) => q.includes(t)));
    candidates = res.map(({ g, name, baseline }, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', name);
      const nl = document.createElement('span'), nt = document.createElement('span');
      nl.className = 'gx-card-name'; nt.className = 'gx-card-text'; nt.textContent = name; nl.appendChild(nt);
      let anim;
      const startScroll = () => {
        if (anim || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const dist = nl.scrollWidth - nl.clientWidth;
        if (dist <= 0) return;
        nl.classList.add('is-scrolling');
        anim = nt.animate([{ transform: 'translateX(0)' }, { transform: `translateX(-${dist}px)` }], { delay: 180, duration: Math.max(550, dist * 24), fill: 'forwards' });
      };
      const stopScroll = () => {
        if (button.matches(':hover, :focus-visible')) return;
        anim?.cancel(); anim = undefined; nl.classList.remove('is-scrolling');
      };
      button.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch') return; gxPreview(g, false); startScroll(); });
      button.addEventListener('focus', startScroll);
      button.addEventListener('pointerleave', () => { if (GX.preview === g) gxPreview(null); stopScroll(); });
      button.addEventListener('blur', stopScroll);
      button.appendChild(nl);
      const m = document.createElement('span');
      m.hidden = true; m.id = `gx-m-${g.p.idx}`;
      button.setAttribute('aria-describedby', m.id);
      button.appendChild(m);
      button.addEventListener('click', () => {
        if (GX.preview) gxPreview(null);
        if (g !== S.selected) focusGlacier(g); else gxShow(g);
        $('gx-close').focus({ preventScroll: true });
      });
      return { g, button, baseline, i };
    });
    rank();
    gxSync(S.selected);
  }
  const jump = (e) => e?.button.scrollIntoView({ block: 'start', inline: 'start', behavior: 'instant' });
  $('gx-first').onclick = () => jump(entries[0]);
  $('gx-last').onclick = () => jump(entries.at(-1));
  lossFilter.addEventListener('click', () => {
    lossFilter.setAttribute('aria-pressed', lossFilter.getAttribute('aria-pressed') !== 'true');
    if (GX.preview) gxPreview(null);
    rank();
  });
  search.addEventListener('input', render);
  co.addEventListener('change', render);
  sort.addEventListener('change', () => rank(true));
  $('gx-all').textContent = `All ${gxNum(glaciers.length)} glaciers`;   // feedback: show the total in the list
  $('gx-all').onclick = () => {
    clearSelection(); goHome();
    search.value = '';
    lossFilter.setAttribute('aria-pressed', 'false');
    for (const cb of co.querySelectorAll(':checked')) cb.checked = false;
    cf.open = false;
    render();
    $('gx-all').focus({ preventScroll: true });
  };
  // the logo zooms the map back out to the whole of Switzerland (instead of reloading the page); during the intro it still reloads
  document.querySelector('.brand')?.addEventListener('click', (e) => {
    if (INTRO.on || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    clearSelection(); goHome();
  });
  const step = (dir) => { const g = gxAdjacent(S.selected, dir); if (g) focusGlacier(g); };
  $('gx-prev').onclick = () => step(-1);
  $('gx-next').onclick = () => step(1);
  $('gx-close').onclick = () => {
    const b = GX.buttons.get(S.selected);
    clearSelection();
    (document.body.classList.contains('gx-open') ? b ?? search : $('gx-explore')).focus({ preventScroll: true });
    poke();
  };
  // keys typed in the rail and panel stay there (the map uses r, space, arrows); Escape closes the canton list,
  // then the panel, then the rail
  for (const el of [$('gx-rail'), $('gx-detail')]) el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (cf.open) { cf.open = false; cs.focus(); }
      else if (document.body.classList.contains('gx-detail-open')) $('gx-close').click();
      else { gxOpen(false); $('gx-explore').focus({ preventScroll: true }); }
    }
    e.stopPropagation();
  });
  rail.addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = entries.findIndex(({ button }) => button === e.target);
    if (i < 0) return;
    e.preventDefault();
    const n = entries[i + d];
    if (n) { n.button.focus({ preventScroll: true }); n.button.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  });
  rail.addEventListener('scroll', upBar, { passive: true });
  render();
  $('gx-explore').disabled = false;
}
async function gxLoad(border) {
  try {
    const [rec, can] = await Promise.all(['glacier_records.json', 'glacier_cantons.json'].map((f) => fetch(DATA + f).then((r) => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); })));
    GREC = rec; GCANT = can.cantons;
    gxWaterIcon(border);
    gxWire([...G].sort((a, b) => b.p.area_km2 - a.p.area_km2));
    if (S.selected) gxShow(S.selected);
  } catch (e) { console.warn('glacier explorer data not loaded', e); }
}
let gxSnap = null;
function gxTick() {
  const yr = Math.round(S.year), snap = gxInv(yr);
  if (snap !== gxSnap) { gxSnap = snap; GX.refresh?.(); }
  if (GX.g && document.body.classList.contains('gx-detail-open')) gxFacts(GX.g, yr);
}

function focusGlacier(g, fromSearch = false) {
  S.selected = g;
  selGU.value = g.p && g.p.idx != null ? g.p.idx : -1; selKU.value = 0;
  setHover(null);
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine.material.dispose(); }
  selLine = outlineOf(g, BLK ? 0xa4c9de : 0x1f6fa8, 0.9, 0.08);
  selLine.visible = S.mode !== 'model';
  scene.add(selLine);
  usePhotoFor(g.bb);
  buildDetail(g);
  const ce = (g.bb[0] + g.bb[2]) / 2, cn = (g.bb[1] + g.bb[3]) / 2;
  const size = Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) / 1000;
  const target = new THREE.Vector3(sx(ce), surfaceY(ce, cn, ySc(g.p.masl_med || 2500)), sz(cn));
  const dist = Math.max(10, size * 2.4) / DK;
  const cur = sphOf(controls.target, camera.position).theta;
  let az = glacierAxis(g);
  if (az == null) az = cur;
  else { let d = Math.atan2(Math.sin(az - cur), Math.cos(az - cur)); d = Math.max(-1.75, Math.min(1.75, d)); az = cur + d; }
  const pos = S.mode3d ? viewFor(target, dist, 1.06, az) : viewFor(target, dist, 0.0001, 0);
  pos.y = Math.max(pos.y, surfaceY(lvE(pos.x), lvN(pos.z), 0) + 1.2);
  flyTo(target, pos, fromSearch ? 3400 : 3000, 0.30);
  showInfo(g);
  startClimb(g);
  showTriCard(g);
}
function clearSelection() {
  S.selected = null;
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine.material.dispose(); selLine = null; }
  clearDetail();
  stopClimb();
  hideTriCard();
  buildHomeDetail();
  $('info').hidden = true;
}

function setMode(is3d) {
  S.mode3d = is3d;
  $('v3d').classList.toggle('on', is3d); $('v2d').classList.toggle('on', !is3d);
  $('v3d').setAttribute('aria-pressed', is3d); $('v2d').setAttribute('aria-pressed', !is3d);
  controls.minPolarAngle = 0;
  controls.maxPolarAngle = is3d ? polarLimit(controls.getDistance()) : 0.0001;
  controls.enableRotate = true;
  controls.mouseButtons.LEFT = is3d ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  controls.mouseButtons.RIGHT = is3d ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.touches.ONE = is3d ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
  const t = controls.target.clone();
  const dist = controls.getDistance();
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t));
  flyTo(t, viewFor(t, dist, is3d ? 0.95 : 0.0001, is3d ? sph.theta : 0), 1100, 0);
  document.querySelector('.hint').textContent = is3d
    ? 'Drag to rotate · right-drag to pan · scroll to zoom · click a glacier · space = play'
    : 'Drag to pan · right-drag to turn · scroll to zoom · click a glacier · space = play';
}

function setDataMode(mode) {
  S.mode = mode;
  const model = mode === 'model';
  $('m-model').classList.toggle('on', model); $('m-meas').classList.toggle('on', !model);
  $('m-model').setAttribute('aria-pressed', model); $('m-meas').setAttribute('aria-pressed', !model);
  $('leg-model').hidden = !model || POINTS; $('leg-meas').hidden = model;
  if ($('leg-points')) $('leg-points').hidden = !model || !POINTS;
  $('sub-model').hidden = !model; $('sub-meas').hidden = model;
  ptsMesh.material.uniforms.uShowM.value = !model && S.layers.measured ? 1 : 0;
  ptsMesh.material.uniforms.uShowL.value = !model && S.layers.lost ? 1 : 0;
  paintOverview();
  if (S.detail) buildDetail(S.detail.g);
  if (S.selected) showInfo(S.selected);
  if (selLine) selLine.visible = !model;
  setHover(null);
}

// ------------------------------------------------------------------ UI
const fmt = (v, d = 0) => (v == null ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));
function showInfo(g) {
  const p = g.p, t = p.thickness;
  $('i-id').textContent = `SGI ${p.sgi}`;
  $('i-name').textContent = p.name || 'Unnamed glacier';
  $('i-facts').innerHTML = [
    ['Area', `${fmt(p.area_km2, p.area_km2 < 1 ? 2 : 1)} <small>km²</small>`],
    ['Length', p.length_km != null ? `${fmt(p.length_km, 1)} <small>km</small>` : '–'],
    ['Elevation', `${fmt(p.masl_min)}–${fmt(p.masl_max)} <small>m</small>`],
    ['Outline from', `${p.year_acq ?? '–'} <small>imagery</small>`],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  let h = '<p class="lh">Ice thickness</p>';
  if (!t) {
    h += `<p class="note none">No thickness measurements exist for this glacier in the GLAMOS 2020 dataset. The map shows its outline only and does not guess a thickness.</p>`;
  } else {
    const m = t.cov_measured * 100, i = t.cov_interp * 100, n = t.cov_none * 100;
    h += `<div class="row"><div><span class="big">${fmt(t.th_max)}</span> m<small>max. measured</small></div>
          <div><span class="big">${fmt(t.th_mean)}</span> m<small>mean of points</small></div></div>
          <div class="cov" title="Share of the 2023 outline area"><i class="c1" style="width:${m}%"></i><i class="c2" style="width:${i}%"></i><i class="c3" style="width:${n}%"></i></div>
          <div class="cov-k"><span>measured ${fmt(m)}%</span><span>interpolated ${fmt(i)}%</span><span>no data ${fmt(n)}%</span></div>
          <p class="note">${fmt(t.th_points)} radar points (≈ ±${fmt(t.th_unc ?? 0)} m) · surveys ${t.th_years.length ? t.th_years.join(', ') : 'year not given'} · ${t.th_sources.join(', ')}</p>`;
    if (t.th_cells_outside_2023 > 0) h += `<p class="note">${fmt(t.th_cells_outside_2023)} measured cells now lie outside the 2023 outline (grey dots).</p>`;
  }
  $('i-th').innerHTML = h;
  $('i-th').hidden = S.mode === 'model';
  renderModelInfo(g, Math.round(S.year));
  $('info').hidden = false;
}
function renderModelInfo(g, yr) {
  const m = ICE.glaciers[g.p.idx], box = $('i-model');
  if (S.mode !== 'model' || !m) { box.hidden = true; return; }
  const [ci, vref, hmean, hmax, share] = m;
  const r = catRatio(ci, yr);
  const cat = ICE.catchments[ci];
  box.hidden = false;
  box.innerHTML = `<p class="lh">Modelled ice · ${yr}</p>
    <div class="row"><div><span class="big">${fmt(hmean * r)}</span> m<small>mean thickness</small></div>
    <div><span class="big">${fmt(vref * r, vref * r < 0.1 ? 3 : 2)}</span> km³<small>volume</small></div></div>
    <p class="badge">Regional estimate, not a measurement of this glacier</p>
    <p class="note">${cat} catchment volume in ${yr}: ${fmt(r * 100)}% of 2023. Pattern: ${share > 0 ? fmt(share * 100) + '% GLAMOS radar data, rest estimated' : 'area-based estimate (no radar data)'}. Measured values: switch to “Measured thickness”.</p>`;
}

function drawRamp() {
  const col = new THREE.Color();
  document.querySelectorAll('.ramp-c').forEach((c) => {
    const x = c.getContext('2d');
    for (let i = 0; i < c.width; i++) {
      rampColor(i / (c.width - 1) * RAMP_MAX, col);
      x.fillStyle = css(col); x.fillRect(i, 0, 1, c.height);
    }
  });
  const ci = $('ramp-ice');
  if (ci && WHITE) {
    const x = ci.getContext('2d'), c0 = new THREE.Color(0.80, 0.91, 0.985), c1 = new THREE.Color(0.36, 0.64, 0.92);
    for (let i = 0; i < ci.width; i++) {
      const t = Math.min(1, i / (ci.width - 1) * RAMP_MAX / 320), tq = t * t * (3 - 2 * t);
      col.copy(c0).lerp(c1, tq);
      x.clearRect(i, 0, 1, ci.height); x.fillStyle = css(col); x.fillRect(i, 0, 1, ci.height);
    }
  } else if (ci) {
    const x = ci.getContext('2d'), th = new THREE.Color(0.64, 0.82, 0.94), md = new THREE.Color(0.36, 0.64, 0.87), dp = new THREE.Color(0.10, 0.32, 0.58);
    for (let i = 0; i < ci.width; i++) {
      const ab = 1 - Math.exp(-(i / (ci.width - 1) * RAMP_MAX) / 160);
      if (ab < 0.5) col.copy(th).lerp(md, ab * 2); else col.copy(md).lerp(dp, ab * 2 - 1);
      x.fillStyle = css(col, 0.50 + 0.38 * ab); x.clearRect(i, 0, 1, ci.height); x.fillRect(i, 0, 1, ci.height);
    }
  }
  document.querySelectorAll('.ramp-ax').forEach((ax) => {
    ax.innerHTML = [0, 150, 300, 450, 600].map((v) => `<span style="left:${v / RAMP_MAX * 100}%">${v === 600 ? '600+' : v}</span>`).join('');
  });
}

const labelEls = new Map();
const v3 = new THREE.Vector3();
function glacierVol(g, yr) {
  const m = ICE.glaciers[g.p.idx];
  return m ? m[1] * catRatio(m[0], yr) : null;
}
// the five key glaciers (largest, with the 2 m relief): always labelled first, with their figures
const KEY_SGI = ['B36-26', 'B56-07', 'B40-07', 'A54g-11', 'B43-03'];
let KEYG = null;
function updateLabels() {
  const W = canvas.clientWidth, Hh = canvas.clientHeight;
  const dist = vDist();
  const minArea = BLK ? (dist > 250 ? 7 : dist > 120 ? 3 : dist > 40 ? 1.5 : 0.6) : dist > 250 ? 15 : dist > 120 ? 4 : dist > 40 ? 1.5 : 0.6;
  const blocks = ['info', 'legend-box', 'stats-box', 'top-box', 'dock', 'leg-points', 'tri-card', 'v-timeline'].map((id) => $(id))
    .filter((el) => el && !el.hidden && el.offsetWidth).map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
  // block look: keep the names clear of the editorial pieces (title, figures, key, chart, controls, panels)
  if (BLK) for (const el of document.querySelectorAll('.ed-id, .ed-meta, .ed-big, .ed-fig, .map-key, .tl, .ed-ctl, .ed-find, #dock, .ed-panel:not([hidden]), .gl-panel, .hero-card, body.gx-open:not(.gx-detail-open) .gx-rail, body.gx-open:not(.gx-detail-open) .gx-tools, body.gx-detail-open .gx-detail, body:not(.gx-open):not(.gx-detail-open):not(.intro) .gx-explore'))
    if (el.offsetWidth && getComputedStyle(el).display !== 'none') { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) blocks.push(r); }
  if (!KEYG) KEYG = new Set(KEY_SGI.map((id) => G.find((g) => g.p.sgi === id)).filter(Boolean));
  const base = cmpYear();
  const placed = [];
  const used = new Set();
  const yr = Math.round(S.year);
  let majors = 0;
  for (const g of [...KEYG, ...G.filter((x) => !KEYG.has(x))]) {
    const key = KEYG.has(g);
    if (!key && g.p.area_km2 < minArea && g !== S.selected) break;
    if (!g.p.name) continue;
    v3.set(sx(g.label[0]), g.labelY + 0.1, sz(g.label[1])).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) continue;
    const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * Hh;
    const major = key || g === S.selected || (!POINTS && majors < (BLK ? (dist > 250 ? 6 : 8) : 6) && g.p.area_km2 >= minArea * (BLK ? 1 : 1.6));
    if (BLK && !major) continue;   // block look: only the largest glaciers get a name plate
    const w = BLK ? g.p.name.length * 6.3 + 14 : POINTS ? (major ? Math.max(g.p.name.length * 8.2, 178) + 24 : g.p.name.length * 6.4 + 18) : Math.max(g.p.name.length * (major ? 8.6 : 5.9), 40) + 6;
    const th = BLK ? 18 : POINTS ? (major ? 54 : 22) : major ? 32 : 14;
    const gx = BLK ? 12 : 6, gy = BLK ? 8 : 4;   // block look: wider gaps between plates, so neighbours never touch
    const hit = (l, t, ww, hh) => placed.some((r) => l < r.l + r.w + gx && l + ww + gx > r.l && t < r.t + r.h + gy && t + hh + gy > r.t);
    const lead0 = major ? 34 + (g.p.area_km2 > 20 ? 22 : 8) : 0;
    // key glaciers try longer leader lines (and a short one) until their plate finds free space
    const leads = key && POINTS ? [lead0, lead0 + 62, -1, lead0 + 124, 22, lead0 + 186] : BLK ? [22, 50, -1, 78, 106] : [lead0];   // -1 = plate below the point
    if (y > Hh - 40) continue;
    let lead = null, top = 0, left = 0, flip = false;
    search: for (const strict of key && (POINTS || BLK) ? [true, false] : [true]) for (const ld of leads) for (const fl of POINTS ? (key ? [false, true] : [false]) : BLK ? [false, true] : [false]) {
      const t = ld < 0 ? y + 10 : y - ld - th, l = fl ? x - w + 10 : x - 3, lh = Math.max(0, ld);
      if (t < 70 || l < 4 || l + w > W - 4 || t + th > Hh - 10) continue;
      if (hit(l, t, w, th) || (strict && lh && hit(x - 4, y - lh, 8, lh))) continue;   // 2nd pass: a key leader may pass behind a plate
      if (blocks.some((b) => l + w > b.left - 6 && l < b.right + 6 && t + th + lh > b.top - 6 && t < b.bottom + 6)) continue;
      lead = ld; top = t; left = l; flip = fl; break search;
    }
    if (lead === null) continue;
    placed.push({ l: left, t: top, w, h: th });
    if (lead > 0) placed.push({ l: x - 4, t: y - lead, w: 8, h: lead });
    used.add(g);
    if (major) majors++;
    let el = labelEls.get(g);
    if (!el) {
      el = document.createElement('div'); el.className = 'lbl';
      el.innerHTML = `<div class="lbl-box"><span class="lbl-t"></span><span class="lbl-v"></span></div>`;
      if (POINTS || BLK) el.querySelector('.lbl-box').addEventListener('click', () => focusGlacier(g));
      $('labels').appendChild(el); labelEls.set(g, el);
    }
    el.classList.toggle('major', major);
    el.classList.toggle('sel', g === S.selected);
    el.querySelector('.lbl-t').textContent = g.p.name;
    const v = major && (S.mode === 'model' || POINTS) ? glacierVol(g, yr) : null;
    if (POINTS && major) {
      // SGI 2023 area, modelled ice volume of the year and its change since the base year (GLAMOS catchment)
      const v0 = glacierVol(g, base), d = v != null && v0 ? v / v0 - 1 : null;
      el.querySelector('.lbl-v').innerHTML = `${fmt(g.p.area_km2, 1)} km²` + (v == null ? '' : ` · ${fmt(v, v < 1 ? 2 : 1)} km³ ice`)
        + (d == null || base === yr ? '' : `<b>${d < 0 ? '−' : '+'}${Math.abs(Math.round(d * 100))}% since ${base}</b>`);
    } else el.querySelector('.lbl-v').textContent = v == null ? '' : `${fmt(v, v < 0.1 ? 3 : v < 1 ? 2 : 1)} km³`;
    el.classList.toggle('key', key);
    el.classList.toggle('flip', flip);
    el.classList.toggle('below', lead < 0 && major);
    if (lead < 0) lead = 0;
    el.style.setProperty('--lead', lead + 'px');
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.opacity = 1;
    if (placed.length > 14) break;
  }
  for (const [g, el] of labelEls) if (!used.has(g)) el.style.opacity = 0;
  if (BLK && !EMBED) { updateMarkers(W, Hh, blocks, dist); updateLabels.blocks = blocks; }
  updateCoords(W, Hh, blocks);
}
function wgsToLv95(lat, lon) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  return [2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l * l * l,
    1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p * p * p];
}
let GRAT = null;
const coordEls = [];
function updateCoords(W, Hh, blocks) {
  if (!GRAT) {
    GRAT = [];
    for (let lat = 45.5; lat <= 48; lat += 0.5) for (let lon = 5.5; lon <= 11; lon += 0.5) {
      const [E, N] = wgsToLv95(lat, lon), h = heightAt(E, N);
      if (!isNaN(h)) GRAT.push({ lat, lon, x: sx(E), y: ySc(h), z: sz(N) });
    }
  }
  const shown = [];
  for (const q of GRAT) {
    v3.set(q.x, q.y, q.z).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 0.92 || Math.abs(v3.y) > 0.85) continue;
    const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * Hh;
    if (blocks.some((b) => x > b.left - 20 && x < b.right + 20 && y > b.top - 20 && y < b.bottom + 20)) continue;
    if (shown.some((p) => Math.hypot(p.x - x, p.y - y) < 260)) continue;
    shown.push({ x, y, t: `${q.lat.toFixed(1)}° N · ${q.lon.toFixed(1)}° E` });
    if (shown.length >= 3) break;
  }
  for (let i = 0; i < 3; i++) {
    let el = coordEls[i];
    if (!el) { el = document.createElement('div'); el.className = 'crd'; $('coords').appendChild(el); coordEls[i] = el; }
    const q = shown[i];
    el.style.opacity = q ? 1 : 0;
    if (q) { el.style.left = q.x + 'px'; el.style.top = q.y + 'px'; el.textContent = q.t; }
  }
}

// ------------------------------------------------------------------ events
function wire() {
  buildVerticalTimeline();
  $('v3d').onclick = () => setMode(true);
  $('v2d').onclick = () => setMode(false);
  $('reset').onclick = () => { clearSelection(); goHome(); };
  const nav = (k) => document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('on', b.dataset.nav === k));
  const panels = { climate: $('climate'), data: $('sources') };
  const closePanels = () => { Object.values(panels).forEach((p) => { p.hidden = true; }); $('gl-pick').hidden = true; $('dock').classList.remove('focus'); };
  document.querySelectorAll('.nav button').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.nav;
      closePanels(); nav(k);
      if (k === 'overview') { clearSelection(); goHome(); }
      if (k === 'glaciers') { $('gl-pick').hidden = false; }
      if (k === 'climate') { panels.climate.hidden = false; $('dock').classList.add('focus'); }
      if (k === 'data') panels.data.hidden = false;
    };
  });
  document.querySelectorAll('.panel .x').forEach((b) => { b.onclick = () => { closePanels(); nav('overview'); }; });
  $('gl-pick-list').innerHTML = G.filter((g) => g.p.name).slice(0, 14).map((g, i) =>
    `<li><button data-i="${G.indexOf(g)}"><span>${g.p.name}</span><em>${fmt(g.p.area_km2, 1)} km²</em></button></li>`).join('');
  $('gl-pick-list').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('gl-pick').hidden = true; nav('glaciers'); focusGlacier(G[+b.dataset.i], true);
  };
  $('find-btn').onclick = () => { $('find').classList.toggle('open'); $('find').focus(); };
  const cy = $('cmp-year');
  $('cmp').onclick = () => {
    S.compare = !S.compare;
    $('cmp').classList.toggle('on', S.compare); $('cmp').setAttribute('aria-pressed', S.compare);
    cy.disabled = !S.compare;
    S.shownYear = null;
    if ($('pc-former')) $('pc-former').hidden = !(S.lostIce || S.compare);
  };
  if ($('pc-lost')) $('pc-lost').onclick = () => {
    S.lostIce = !S.lostIce;
    $('pc-lost').classList.toggle('on', S.lostIce); $('pc-lost').setAttribute('aria-pressed', S.lostIce);
    $('pc-lost-n').hidden = !S.lostIce;
    if ($('pc-former')) $('pc-former').hidden = !(S.lostIce || S.compare);
    poke();
  };
  if (POINTS) {
    $('leg-points').hidden = S.mode !== 'model'; $('leg-model').hidden = true;
    $('sub-model').textContent = 'Sculptural white relief over a black sky with liquid crimson-pink melt flow and valley-retreating ice glass.';
  }
  $('clim').onclick = () => {
    S.climate = !S.climate;
    $('clim').classList.toggle('on', S.climate); $('clim').setAttribute('aria-pressed', S.climate);
    $('clim-note').hidden = !S.climate;
  };
  cy.addEventListener('change', () => {
    S.cmp = Math.max(Y0, Math.min(Y1, Math.round(+cy.value || Y0)));
    cy.value = S.cmp; S.shownYear = null;
  });
  $('info-close').onclick = () => clearSelection();
  document.querySelectorAll('.kinds button').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.layer;
      S.layers[k] = !S.layers[k];
      b.classList.toggle('on', S.layers[k]); b.setAttribute('aria-pressed', S.layers[k]);
      ptsMesh.material.uniforms.uShowM.value = S.mode === 'meas' && S.layers.measured ? 1 : 0;
      ptsMesh.material.uniforms.uShowL.value = S.mode === 'meas' && S.layers.lost ? 1 : 0;
      if (k !== 'lost') { paintOverview(); if (S.detail) buildDetail(S.detail.g); }
    };
  });
  const dl = $('gl-list');
  const named = G.filter((g) => g.p.name);
  dl.innerHTML = named.map((g) => `<option value="${g.p.name} · ${g.p.sgi}">`).join('');
  const findGl = (e) => {
    const v = e.target.value.trim().toLowerCase();
    if (!v) return;
    const g = G.find((x) => `${x.p.name} · ${x.p.sgi}`.toLowerCase() === v) ||
      G.find((x) => (x.p.name || '').toLowerCase() === v) ||
      G.find((x) => (x.p.name || '').toLowerCase().includes(v) || x.p.sgi.toLowerCase() === v);
    if (g) { focusGlacier(g, true); e.target.blur(); }
  };
  $('find').addEventListener('change', findGl);
  if ($('ed-find-in')) {
    // block look: the visible search; picking from the list or pressing Enter opens the glacier, then the field clears
    const fi = $('ed-find-in');
    fi.addEventListener('change', (e) => { findGl(e); if (document.activeElement !== fi) fi.value = ''; });
    fi.addEventListener('keydown', (e) => { if (e.key === 'Enter') { findGl(e); fi.value = ''; } if (e.key === 'Escape') { fi.value = ''; fi.blur(); } e.stopPropagation(); });
  }
  let down = null, pending = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    const hit = pickGround(e.clientX, e.clientY);
    const g = hit && glacierAt(hit.E, hit.N);
    if (g) focusGlacier(g);
  });
  // ex195: double-click the map (not a glacier) to glide in towards that point, half the distance
  canvas.addEventListener('dblclick', (e) => {
    if (!BLK || EMBED || INTRO.on) return;
    const hit = pickGround(e.clientX, e.clientY);
    if (!hit || glacierAt(hit.E, hit.N)) return;
    const t = new THREE.Vector3(sx(hit.E), surfaceY(hit.E, hit.N), sz(hit.N));
    const off = camera.position.clone().sub(controls.target);
    const len = Math.max(controls.minDistance * 1.1, off.length() * 0.5);
    flyTo(t, t.clone().add(off.setLength(len)), 700, 0);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) { $('tip').hidden = true; return; }
    pending = e;
  });
  canvas.addEventListener('pointerleave', () => { pending = null; setHover(null); $('tip').hidden = true; poke(); });
  setInterval(() => {
    if (!pending || S.fly) return;
    const e = pending; pending = null;
    const hit = pickGround(e.clientX, e.clientY);
    const g = hit && glacierAt(hit.E, hit.N);
    const hg = INTRO.on || document.body.classList.contains('howto-open') ? null : g;
    if (S.hover !== hg) { setHover(hg); poke(); }
    const tip = $('tip');
    if (BLK) { tip.hidden = true; S.hoverXY = g && hg ? [e.clientX, e.clientY] : null; }
    else if (g && !INTRO.on && !document.body.classList.contains('howto-open')) {
      tip.innerHTML = BLK ? `${g.p.name || 'Unnamed glacier'}` : `${g.p.name || 'Unnamed glacier'}<small>${g.p.thickness ? 'thickness measured' : 'no thickness data'}</small>`;
      tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.hidden = false;
      tip.style.transform = e.clientX + tip.offsetWidth + 30 > innerWidth ? 'translate(calc(-100% - 14px), -50%)' : '';
    } else tip.hidden = true;
  }, 60);
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') { clearSelection(); }
    if (e.key === 'r') { clearSelection(); goHome(); }
  });
  window.addEventListener('resize', resize);
  $('m-model').onclick = () => setDataMode('model');
  $('m-meas').onclick = () => setDataMode('meas');
  const yr = $('year');
  yr.addEventListener('input', () => { S.dragging = true; setPlaying(false); setYear(+yr.value); });
  yr.addEventListener('change', () => { S.dragging = false; });
  yr.addEventListener('pointerup', () => { S.dragging = false; });
  $('play').onclick = () => setPlaying(!S.playing);
  // + / - keys zoom along the line of sight towards the point the camera looks at, within the usual limits
  const zoomBy = (k) => {
    const t = controls.target.clone(), d = camera.position.clone().sub(t);
    const len = THREE.MathUtils.clamp(d.length() * k, controls.minDistance * 1.05, controls.maxDistance * 0.98);
    flyTo(t, t.clone().add(d.setLength(len)), 450, 0);
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(0.6); }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(1 / 0.6); }
  });
  // chart buttons: each one shows or hides one strip; the last one shown stays on
  const tlShow = $('tl-show');
  if (tlShow) tlShow.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    const k = b.dataset.s, n = Object.values(TLV).filter(Boolean).length;
    if (TLV[k] && n === 1) return;
    TLV[k] = !TLV[k]; b.setAttribute('aria-pressed', TLV[k]);
    drawTimeline(); poke();
  });
  const tip = $('tl-tip');
  yr.addEventListener('pointermove', (e) => {
    const rc = yr.getBoundingClientRect();
    const inset = TL?.snapCursor ? 6 : 7;
    const y = Math.round(Y0 + Math.max(0, Math.min(1, (e.clientX - rc.left - inset) / (rc.width - 2 * inset))) * (Y1 - Y0));
    const r = rowAt(y);
    const t = tempAt(y);
    const detailed = TL?.chartSize === 'big';
    const chartRect = $('tl-chart').getBoundingClientRect();
    const pointerY = e.clientY - chartRect.top;
    const band = TL?.bands?.find(({ top, bottom }) => pointerY >= top && pointerY < bottom);
    if (TL?.bands && !band) { tip.hidden = true; return; }
    const values = [y];
    if (!band || band.metric === 'vol') values.push(`${r[3].toFixed(detailed ? 3 : 1)} km³`);
    if (!band || band.metric === 'mb') values.push(r[2] == null ? 'No mass balance' : `${r[2] > 0 ? '+' : ''}${r[2].toFixed(detailed ? 3 : 2)} m`);
    if ((!band && (t || TSER())) || band?.metric === 'temp') {
      values.push(t ? `Summer ${t[2].toFixed(detailed ? 2 : 1)} °C` : 'No temperature');
    }
    tip.textContent = values.join(' · ');
    tip.style.left = (e.clientX - rc.left) + 'px'; tip.hidden = false;
    if (BLK) {
      // block look: the tip sits 12px above whatever lies just above the chart (the figures row, the map key),
      // so it never covers the statistics; horizontally it stays within the chart (clear of the big percentage)
      const tl = tip.offsetParent || tip.parentElement, tr = tl.getBoundingClientRect();
      let top = tr.top;
      for (const el of document.querySelectorAll('.ed-read .ed-fig, .map-key, .cmp-box, .clim-box')) {
        if (!el.offsetWidth || getComputedStyle(el).display === 'none' || +getComputedStyle(el).opacity === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.height && r.bottom <= tr.top + 6 && r.bottom >= tr.top - 60) top = Math.min(top, r.top);
      }
      const w = tip.offsetWidth, cx = Math.max(tr.left + w / 2, Math.min(Math.min(tr.right, innerWidth - 6) - w / 2, e.clientX));
      tip.style.left = (cx - tr.left) + 'px';
      tip.style.top = (top - tr.top - 12) + 'px';
      tip.style.transform = 'translate(-50%, -100%)';
    }
  });
  yr.addEventListener('pointerleave', () => { tip.hidden = true; });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); }
    if (e.target.type === 'range') return;
    if (e.key === 'ArrowLeft') { setPlaying(false); setYear(Math.round(S.target) - 1); }
    if (e.key === 'ArrowRight') { setPlaying(false); setYear(Math.round(S.target) + 1); }
  });
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  const pr = renderer.getPixelRatio();
  viewHU.value = Math.round(h * pr);
  grainPass.uniforms.uRes.value.set(Math.round(w * pr), Math.round(h * pr));
  skyResU.value.set(Math.round(w * pr), Math.round(h * pr));
  skyRT.setSize(Math.max(1, Math.round(w * pr / 2)), Math.max(1, Math.round(h * pr / 2)));
  poke();
  aspect = w / h;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  if (MB) drawTimeline();
}

// ------------------------------------------------------------------ loop
let last = performance.now(), labelTick = 0, lastRender = -1e9, activeUntil = 0, labelsSettled = false, sig = [];
const ACTIVE_MS = 1000 / 62, IDLE_MS = 1000 / 12, BLUR_MS = 1000 / 4;
function poke(ms = 700) { activeUntil = Math.max(activeUntil, performance.now() + ms); }
function changed() {
  const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, D = S.detail;
  const cur = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14], p[0], p[5],
    S.year, carveU.value, iceOnU.value, climOnU.value, S.lostIce ? 1 : 0, S.compare ? S.cmp : 0, scene.children.length, photoOn.value,
    D ? D.queue.length : -1, D ? +D.ready : -1, overview.cut ? overview.cut.x : 0];
  let d = cur.length !== sig.length;
  for (let i = 0; !d && i < cur.length; i++) if (cur[i] !== sig[i]) d = true;
  sig = cur;
  return d;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); poke(); } });
let lastInput = performance.now();   // for the slow idle drift of the editorial look
for (const ev of ['pointerdown', 'wheel', 'keydown', 'input', 'click', 'focus']) window.addEventListener(ev, () => { lastInput = performance.now(); poke(); }, { passive: true, capture: true });
canvas.addEventListener('pointermove', () => poke(400), { passive: true });
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  timeU.value += dt;
  grainPass.uniforms.uTime.value = timeU.value;
  grainPass.uniforms.uStreak.value += ((S.playing ? 1.0 : 0.45) - grainPass.uniforms.uStreak.value) * Math.min(1, dt * 2);
  if (S.fly) flyFrame(now);
  if (BLK) {
    // how far we look: the visible span in km (the larger of width and height). From 220 km up only the dots
    // show; by 120 km they are gone and the ice is its real white; in between dots, blue ice and loss tint blend
    const spanKm = 2 * TAN * camera.position.distanceTo(controls.target) * Math.max(camera.aspect, 1);
    farU.value = Math.min(1, Math.max(0, (spanKm - 120) / 100));
  } else farU.value = 0;
  updateGlDots();
  if (BLK) { glTag(); hovOnU.value += ((hovGU.value >= 0 && farU.value < 0.5 ? 1 : 0) - hovOnU.value) * Math.min(1, dt * 6); }
  // ex184+: from afar the glaciers are only dots; the hover outline would pile up on the neighbours, so it shows only
  // once the dots fade (same threshold as the dots box)
  if (BLK && hoverLine) hoverLine.visible = dotsKU.value < 0.25;
  // ex191: close up the map is moved like a map - press and drag pans (right-drag turns); from afar drag still turns
  // the whole of Switzerland. OrbitControls reads the buttons at pointerdown, so a drag never switches midway.
  if (BLK && !EMBED && S.mode3d) {
    // ex193: with a glacier open, a drag turns the view around it (tilt down, turn sideways) and right-drag moves;
    // close up without a glacier a drag moves the map; from afar a drag turns Switzerland
    // ex208c: close up a drag moves the map and Shift + drag turns it (all the way round), with or without a glacier
    // open; OrbitControls turns a pan drag into a turn while Shift (or Cmd / Ctrl) is held. From afar a drag turns.
    const near = farU.value < 0.5, pan = near;
    // ex192: a hand cursor where a drag moves the map; the first time a short hint says how (once for moving the map,
    // once for turning a glacier)
    document.body.classList.toggle('map-near', near);
    const calm = !S.fly && !INTRO.on && !document.body.classList.contains('intro') && $('howto')?.hidden !== false;
    const hintKey = S.selected ? 'turn' : near ? 'move' : null;
  if (!hintKey && navHint.t) { $('map-hint')?.classList.remove('on'); }   // ex200: the hint goes when you leave the close view (it stayed over the whole-country view)
    if (hintKey && calm && !navHint[hintKey]) {
      navHint[hintKey] = true; const h = $('map-hint');
      if (h) {
        h.textContent = hintKey === 'turn' ? 'Drag to move · Shift + drag to turn the glacier · scroll to zoom' : 'Drag to move · Shift + drag to turn · double-click to zoom in';
        h.classList.add('on'); clearTimeout(navHint.t); navHint.t = setTimeout(() => h.classList.remove('on'), 5000);
      }
    }
    controls.mouseButtons.LEFT = pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.mouseButtons.RIGHT = pan ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.touches.ONE = pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  }
  if (INTRO.on) introFrame(now);
  else if (S.playing) {
    S.target = Math.min(Y1, S.target + dt * 8);
    if (S.target >= Y1) setPlaying(false);
    S.year = S.target;
  } else S.year += (S.target - S.year) * Math.min(1, dt * 6);
  if (Math.abs(S.target - S.year) < 0.002) S.year = S.target;
  updateRatios(S.year);
  selKU.value += ((S.selected ? 1 : 0) - selKU.value) * Math.min(1, dt * 5);
  climOnU.value += ((S.climate && TSER() ? 1 : 0) - climOnU.value) * Math.min(1, dt * 4);
  if (climOnU.value > 0.001) {
    const y0 = Math.floor(S.year), a0 = tempAt(y0), a1 = tempAt(Math.min(Y1, y0 + 1)) || a0;
    if (a0) climU.value.setRGB(...climRGB(a0[1] + (a1[1] - a0[1]) * (S.year - y0)));
  }
  const model = S.mode === 'model';
  carveU.value += ((model ? 1 : 0) - carveU.value) * Math.min(1, dt * 4);
  iceOnU.value += ((model ? 1 : 0) - iceOnU.value) * Math.min(1, dt * 4);
  shellOn.value = 1 - carveU.value;
  const yr = Math.round(S.year);
  setHistory(S.year);
  if (yr !== S.shownYear) { S.shownYear = yr; renderYear(yr); } else if (S.year !== S.cursorAt) drawCursor(yr);
  syncVertScale();
  updateTriCard();
  if (S.mode3d && !S.fly && !EMBED) controls.maxPolarAngle = polarLimit(controls.getDistance());
  if (!S.fly && !EMBED) {
    const hv = homeView();
    controls.maxDistance = hv.pos.distanceTo(hv.target) * (S.mode3d ? 1.3 : 1.08);
    const tg = controls.target, cx = THREE.MathUtils.clamp(tg.x, sx(2500000), sx(2820000)), cz = THREE.MathUtils.clamp(tg.z, sz(1290000), sz(1080000));
    if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
  }
  if (BLK && !EMBED) {   // after 10 s without input the camera sways very slowly around its target; any input stops it
    // a slow sway of about ±10 degrees (period about a minute), so north never drifts far
    const idle = !S.fly && !S.playing && now - lastInput > 10000;
    controls.autoRotate = idle; controls.autoRotateSpeed = 0.16 * Math.sin(0.096 * (now - lastInput - 10000) / 1000 + Math.PI / 2);
    if (idle) poke(120);
  }
  controls.update();
  if (bloomPass) {   // the glow belongs to the overview; close up the ice fills the screen, so it fades to a hint
    const dz = camera.position.distanceTo(controls.target);
    bloomPass.strength = 0.04 + 0.36 * THREE.MathUtils.smoothstep(dz, 70, 380);
    bloomPass.radius = 0.20 + 0.35 * THREE.MathUtils.smoothstep(dz, 70, 380);
  }
  if (GEO.labels.length) drawGeoLabels();
  const ground = surfaceY(lvE(camera.position.x), lvN(camera.position.z), 0) + 0.25;
  if (camera.position.y < ground) camera.position.y = ground;
  const d = controls.getDistance();
  camera.near = Math.max(0.05, d * 0.01); camera.far = d * 4 + 600;
  liftView(d);
  camera.updateProjectionMatrix();
  const pxScale = canvas.clientHeight * renderer.getPixelRatio() / (2 * TAN);
  if (ptsMesh) ptsMesh.material.uniforms.uScale.value = pxScale;
  if (meltPtsMesh) meltPtsMesh.material.uniforms.uScale.value = pxScale;
  fogR.value.set(d * 0.8, d * 2.3);
  autoDetail(now);
  updateDetailLOD();
  climbFrame(dt);
  if (changed() || (POINTS && iceOnU.value > 0.01)) poke();
  if (document.hidden || S.paused) return;
  const active = now < activeUntil || S.playing || S.fly || (POINTS && iceOnU.value > 0.01);
  if (now - lastRender < (active ? ACTIVE_MS : document.hasFocus() ? IDLE_MS : BLUR_MS)) return;
  lastRender = now;
  const iceVis = iceOnU.value > 0.01, shellVis = shellOn.value > 0.002;
  iceMesh.visible = iceVis;
  ghostMesh.visible = iceVis && (POINTS || S.lostIce || S.compare);
  if (meltPtsMesh) meltPtsMesh.visible = iceVis && POINTS && (S.lostIce || S.compare || S.year > Y0 + 0.1);
  overview.shell.visible = shellVis && !POINTS;
  if (iceDots) { iceDots.visible = false; lostDots.visible = false; formerDots.visible = false; }
  if (ptsMesh) { const u = ptsMesh.material.uniforms; ptsMesh.visible = u.uShowM.value + u.uShowL.value > 0; }
  if (S.detail) for (const c of S.detail.chunks) {
    if (c.shell) c.shell.visible = shellVis && !POINTS;
    if (c.ice) { c.ice.visible = iceVis; c.ghost.visible = iceVis && (POINTS || S.lostIce || S.compare); }
  }
  renderer.setRenderTarget(skyRT);
  renderer.render(skyScene, skyCam);
  renderer.setRenderTarget(null);
  composer.render();
  if (active) {
    labelsSettled = false;
    if (++labelTick % 3 === 0) updateLabels();
    // ex200: the glacier dots follow the camera every frame (they lagged three frames and drifted off the map in a fast flight)
    else if (BLK && !EMBED && dotsKU.value > 0.005 && updateLabels.blocks) updateMarkers(canvas.clientWidth, canvas.clientHeight, updateLabels.blocks, vDist());
  }
  else if (!labelsSettled) { labelsSettled = true; updateLabels(); }
}

// ------------------------------------------------------------------ init
(async function init() {
  try {
    const [manifest, extMeta, terrainBuf, chBuf, border, glaciers, cellBuf, mb, iceMeta, iceBuf] = await load();
    MB = mb; ICE = iceMeta; iceCells = new Int16Array(iceBuf);
    T = extMeta;
    thMeta = manifest.thickness;
    loadTxt.textContent = 'Loading swissALTI3D relief…'; setLoad(0.74);
    await altiLoadIndex();
    await loadPhoto();
    if (A.meta) { const c = A.meta.coverage_lv95; await altiLoadTiles(2, c[0], c[1], c[2], c[3]); }
    H = smoothTerrain(new Int16Array(terrainBuf));
    buildIsland(new Int16Array(chBuf), manifest.terrain);
    cells = new Int16Array(cellBuf);
    E0 = T.x_first_centre + (T.nx - 1) * T.cell_m / 2;
    N0 = T.y_first_centre - (T.ny - 1) * T.cell_m / 2;
    islGeo.value.set(sx(T.x_first_centre), sz(T.y_first_centre), T.cell_m / 1000, 0);
    setPhotoBounds();
    buildBorderTex(border);
    islSize.value.set(T.nx, T.ny);
    loadTxt.textContent = 'Building relief…'; setLoad(0.86);
    await new Promise((r) => setTimeout(r, 20));
    G = glaciers.features.map((f) => {
      const coords = f.geometry.coordinates;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const poly of coords) for (const [x, y] of poly[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const label = f.properties.label || [(x0 + x1) / 2, (y0 + y1) / 2];
      return { p: f.properties, coords, bb: [x0, y0, x1, y1], label, labelY: surfaceY(label[0], label[1], 0) };
    });
    $('n-gl').textContent = G.length.toLocaleString('en-US');
    $('ve').textContent = VE;
    $('src-pts').textContent = thMeta.points_total.toLocaleString('en-US');
    $('src-gl').textContent = thMeta.glaciers_with_measurements;
    resize();
    buildIce();
    loadTxt.textContent = 'Computing light and shadow…'; setLoad(0.94);
    await new Promise((r) => setTimeout(r, 20));
    buildLightFields();
    buildOverview(border);
    if (BLK && !EMBED) buildGeography();
    if (BLK && !EMBED) gxLoad(border);
    const histP = BLK ? loadHistory() : null;   // ex204: awaited below, before the loading screen goes
    const homeP = buildHomeDetail();
    resize();
    drawRamp();
    wire();
    setDataMode('model');
    drawTimeline();
    renderYear(Y1); S.shownYear = Y1;
    const v = homeView();
    setView(v.target, viewFor(v.target, v.pos.distanceTo(v.target) * 1.6, 0.30, HOME_AZ + 0.55));
    // a link to one glacier: index.html?glacier=<SGI id>&year=<year> opens that glacier in that year
    const back = new URLSearchParams(location.search);
    const backG = back.get('glacier') && G.find((g) => g.p && g.p.sgi === back.get('glacier'));
    if (backG) {
      const by = +back.get('year');
      if (by >= Y0 && by <= Y1) setYear(by, true);
      focusGlacier(backG);
    } else flyTo(v.target, v.pos, 4200, 0);
    setupHowto();
    if (INTRO_WILL && !backG) startIntro(); else document.body.classList.remove('intro');
    requestAnimationFrame(frame);
    setLoad(1);
    // ex204: the first frames compile the shaders and upload the big textures (about 0.8 s with the page frozen). Let
    // them run under the loading screen, so "Start exploring" appears only when the page answers at once.
    // The outlines through time (two 4096 px paintings) and the start close-up are also finished first.
    await Promise.all([histP, homeP]);
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    $('loading').classList.add('done');
    if (INTRO.howtoPending) { INTRO.howtoPending = false; showHowto(true); }
    try {
      const r = await fetch(DATA + 'climate.json');
      if (r.ok) {
        const idx = await r.json();
        for (const f of idx.series || []) {
          const q = await fetch(DATA + f);
          if (q.ok) CLIMATE.push(await q.json());
        }
        drawTimeline();
      }
    } catch (e) { console.warn('climate series not loaded', e); }
    $('clim-box').hidden = !TSER();
    window.__map = { A, buildDetail, meltVol, GLF, S, G, scene, focusGlacier, setMode, goHome, camera, controls, setYear, setPlaying, setDataMode,
      clearSelection, setPaused: (on) => { S.paused = on; if (!on) poke(); }, ready: true };
    if (EMBED) window.parent.postMessage({ type: 'map-ready' }, location.origin);
  } catch (err) {
    console.error(err);
    loadTxt.textContent = location.protocol === 'file:'
      ? 'Open this page through a local server (see README): browsers block data files on file://'
      : 'Could not load the map data: ' + err.message;
  }
})();