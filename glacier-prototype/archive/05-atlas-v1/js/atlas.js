// The Unseen · atlas (experimental, light paper-map direction)
// Independent page: reuses only the prepared data in data-web/ (read-only).
// A flat paper map of Switzerland in perspective; real DHM200 mountains grow
// out of it around chosen glaciers, at their true LV95 coordinates.
// Units: 1 scene unit = 1 km; x = east, -z = north, y = up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const DATA = 'data-web/';
const VE = 1.5;                 // vertical exaggeration of the mountains
const Y0 = 1915, Y1 = 2026;
const $ = (id) => document.getElementById(id);
const FEATURED = ['Grosser Aletschgletscher', 'Gornergletscher', 'Rhonegletscher', 'Vadret da Morteratsch',
  "Glacier d'Otemma", 'Glacier de la Plaine Morte', 'Claridenfirn', 'Silvrettagletscher', 'Ghiacciaio del Basòdino'];
// approximate centre coordinates (WGS84) of reference places, converted to LV95 below
const CITIES = [
  ['Zürich', 47.3769, 8.5417, 1], ['Genève', 46.2044, 6.1432, 1], ['Basel', 47.5596, 7.5886, 1], ['Bern', 46.9480, 7.4474, 1],
  ['Lausanne', 46.5197, 6.6323, 1], ['Luzern', 47.0502, 8.3093, 1], ['St. Gallen', 47.4245, 9.3767, 1], ['Lugano', 46.0037, 8.9511, 1],
  ['Biel/Bienne', 47.1368, 7.2468, 0], ['Winterthur', 47.4988, 8.7237, 0], ['Chur', 46.8508, 9.5320, 0], ['Sion', 46.2331, 7.3606, 0],
  ['Neuchâtel', 46.9900, 6.9293, 0], ['Fribourg', 46.8065, 7.1620, 0], ['Schaffhausen', 47.6973, 8.6349, 0], ['Bellinzona', 46.1946, 9.0244, 0],
  ['Brig', 46.3159, 7.9876, 0], ['Zermatt', 46.0207, 7.7491, 0], ['Interlaken', 46.6863, 7.8632, 0], ['Davos', 46.8027, 9.8360, 0],
  ['St. Moritz', 46.4908, 9.8355, 0], ['Andermatt', 46.6356, 8.5939, 0], ['Martigny', 46.1028, 7.0726, 0], ['Locarno', 46.1709, 8.7995, 0],
];
const LAKES = [
  ['Lac Léman', 46.43, 6.55], ['Lac de Neuchâtel', 46.90, 6.85], ['Vierwaldstättersee', 47.00, 8.45], ['Zürichsee', 47.25, 8.70],
  ['Lago Maggiore', 46.13, 8.80], ['Lago di Lugano', 45.97, 8.97], ['Thunersee', 46.69, 7.72], ['Brienzersee', 46.73, 7.97],
  ['Bielersee', 47.08, 7.17], ['Zugersee', 47.13, 8.48], ['Walensee', 47.12, 9.20], ['Sempachersee', 47.15, 8.15],
];
const LAKE_VOL = [['Zürichsee', 3.9], ['Thunersee', 6.5], ['Vierwaldstättersee', 11.8], ['Lac Léman', 89.0]];

// swisstopo approximate formulas WGS84 -> LV95 (accuracy ~1 m)
function toLV95(lat, lon) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  return [2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l * l * l,
    1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p * p * p];
}

// ------------------------------------------------------------------ state
const S = { mode: 'model', year: Y1, target: Y1, playing: false, shownYear: null, top: false,
  sites: [], selected: null, fly: null, dragging: false };
let T, H, E0, N0, G = [], MB, ICE, iceCells, thCells, thMeta;
let lakeMask, lakeInfo = [];

// ------------------------------------------------------------------ coordinates + terrain
const sx = (E) => (E - E0) / 1000, sz = (N) => (N0 - N) / 1000;
const lvE = (x) => x * 1000 + E0, lvN = (z) => N0 - z * 1000;
function hRaw(c, r) {
  if (c < 0 || r < 0 || c >= T.nx || r >= T.ny) return NaN;
  const v = H[r * T.nx + c];
  return v === -32768 ? NaN : v;
}
function heightAt(E, N) {
  const fc = (E - T.x_first_centre) / T.cell_m, fr = (T.y_first_centre - N) / T.cell_m;
  const c = Math.floor(fc), r = Math.floor(fr), dx = fc - c, dy = fr - r;
  const a = hRaw(c, r), b = hRaw(c + 1, r), d = hRaw(c, r + 1), e = hRaw(c + 1, r + 1);
  let s = 0, w = 0;
  if (!isNaN(a)) { s += a * (1 - dx) * (1 - dy); w += (1 - dx) * (1 - dy); }
  if (!isNaN(b)) { s += b * dx * (1 - dy); w += dx * (1 - dy); }
  if (!isNaN(d)) { s += d * (1 - dx) * dy; w += (1 - dx) * dy; }
  if (!isNaN(e)) { s += e * dx * dy; w += dx * dy; }
  return w > 1e-6 ? s / w : NaN;
}

// ------------------------------------------------------------------ loading
async function load() {
  const files = [['manifest.json', 'json'], ['terrain_200m_i16.bin', 'buf'], ['boundary.geojson', 'json'],
    ['glaciers_sgi2023.geojson', 'json'], ['thickness_cells_i16.bin', 'buf'], ['massbalance_swisswide.json', 'json'],
    ['ice_model.json', 'json'], ['ice_model_100m_i16.bin', 'buf']];
  const out = [];
  for (let i = 0; i < files.length; i++) {
    const r = await fetch(DATA + files[i][0]);
    if (!r.ok) throw new Error(files[i][0] + ' ' + r.status);
    out.push(files[i][1] === 'json' ? await r.json() : await r.arrayBuffer());
    $('load-bar').style.width = ((i + 1) / (files.length + 2) * 100) + '%';
  }
  return out;
}
const tick = () => new Promise((r) => setTimeout(r, 16));

// ------------------------------------------------------------------ hydrology from DHM200
// Lakes: large perfectly level areas that sit in a depression. Rivers: priority-flood
// flow routing on the 200 m grid, drawn where more than RIVER_KM2 drain through a cell.
const RIVER_KM2 = 150;
function computeLakes() {
  const nx = T.nx, ny = T.ny, n = nx * ny;
  const flat = new Uint8Array(n);
  for (let r = 1; r < ny - 1; r++) for (let c = 1; c < nx - 1; c++) {
    const i = r * nx + c, h = H[i];
    if (h === -32768) continue;
    let ok = true;
    for (let dr = -1; dr <= 1 && ok; dr++) for (let dc = -1; dc <= 1; dc++) if (H[i + dr * nx + dc] !== h) { ok = false; break; }
    if (ok) flat[i] = 1;
  }
  lakeMask = new Uint8Array(n);
  const seen = new Uint8Array(n), stack = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (!flat[s] || seen[s]) continue;
    let sp = 0, cnt = 0, sc = 0, sr = 0, c0 = 1e9, c1 = -1, r0 = 1e9, r1 = -1;
    const cells = [];
    stack[sp++] = s; seen[s] = 1;
    while (sp) {
      const i = stack[--sp]; cells.push(i); cnt++;
      const c = i % nx, r = (i / nx) | 0; sc += c; sr += r;
      c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
      for (const j of [i - 1, i + 1, i - nx, i + nx]) if (flat[j] && !seen[j]) { seen[j] = 1; stack[sp++] = j; }
    }
    if (cnt < 12) continue;
    const level = H[s];
    const fill = cnt / ((c1 - c0 + 1) * (r1 - r0 + 1));
    // ring test: a lake surface is not higher than its shore (except the outflow)
    let ring = 0, lower = 0;
    for (const i of cells) for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const j = i + dr * nx + dc, hj = H[j];
      if (flat[j] || hj === -32768) continue;
      ring++; if (hj < level) lower++;
    }
    if (fill < 0.08 || lower > ring * 0.04) continue;
    for (const i of cells) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const j = i + dr * nx + dc;
      if (H[j] !== -32768 && Math.abs(H[j] - level) <= 1) lakeMask[j] = 1;
    }
    lakeInfo.push({ E: T.x_first_centre + sc / cnt * T.cell_m, N: T.y_first_centre - sr / cnt * T.cell_m, cells: cnt, level });
  }
}
function computeRivers() {
  const nx = T.nx, ny = T.ny, n = nx * ny;
  const zf = new Float32Array(n), state = new Uint8Array(n), recv = new Int32Array(n).fill(-1), order = new Int32Array(n);
  const hk = new Float32Array(n), hv = new Int32Array(n);
  let hs = 0, oc = 0;
  const push = (k, v) => {
    let i = hs++;
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
    hk[i] = k; hv[i] = v;
  };
  const pop = () => {
    const v = hv[0], k = hk[--hs], vv = hv[hs];
    let i = 0;
    while (true) {
      let c = 2 * i + 1;
      if (c >= hs) break;
      if (c + 1 < hs && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= k) break;
      hk[i] = hk[c]; hv[i] = hv[c]; i = c;
    }
    hk[i] = k; hv[i] = vv;
    return v;
  };
  const valid = (i) => H[i] !== -32768;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c;
    if (!valid(i)) continue;
    let edge = r === 0 || c === 0 || r === ny - 1 || c === nx - 1;
    if (!edge) for (let dr = -1; dr <= 1 && !edge; dr++) for (let dc = -1; dc <= 1; dc++) if (!valid(i + dr * nx + dc)) { edge = true; break; }
    if (edge) { zf[i] = H[i]; state[i] = 1; push(zf[i], i); }
  }
  const D = [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1];
  while (hs) {
    const i = pop(); order[oc++] = i;
    const c = i % nx;
    for (let k = 0; k < 8; k++) {
      const j = i + D[k];
      if (j < 0 || j >= n) continue;
      const cj = j % nx;
      if (Math.abs(cj - c) > 1 || state[j] || !valid(j)) continue;
      state[j] = 1; zf[j] = Math.max(H[j], zf[i] + 0.001); recv[j] = i; push(zf[j], j);
    }
  }
  const acc = new Float32Array(n);
  for (let k = oc - 1; k >= 0; k--) { const i = order[k]; acc[i] += T.cell_m * T.cell_m / 1e6; if (recv[i] >= 0) acc[recv[i]] += acc[i]; }
  // chains for smooth lines
  const isR = (i) => acc[i] >= RIVER_KM2;
  const hasUp = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (isR(i) && recv[i] >= 0) hasUp[recv[i]] = 1;
  const used = new Uint8Array(n), chains = [];
  for (let i = 0; i < n; i++) {
    if (!isR(i) || hasUp[i]) continue;
    let cur = i; const pts = [];
    while (cur >= 0 && isR(cur)) {
      pts.push(cur);
      if (used[cur]) break;
      used[cur] = 1; cur = recv[cur];
    }
    if (pts.length > 1) chains.push(pts);
  }
  return { chains, acc };
}
function chaikin(p, it = 2) {
  for (let k = 0; k < it; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

// ------------------------------------------------------------------ renderer
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setClearColor(0xeef0ee, 1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xeef0ee, 400, 1200);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 4000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.screenSpacePanning = false; controls.zoomToCursor = true;
controls.minDistance = 4; controls.maxDistance = 900; controls.maxPolarAngle = 1.2; controls.rotateSpeed = 0.55;

scene.add(new THREE.HemisphereLight(0xf6f8fa, 0xb9b4aa, 1.55));
const sun = new THREE.DirectionalLight(0xfffaf2, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 4;
const SUN_DIR = new THREE.Vector3(-0.55, 0.7, -0.45).normalize();
scene.add(sun, sun.target);

// ------------------------------------------------------------------ paper map
let paper = {};
function buildPaper(border, hydro) {
  const M = 16000;
  const e0 = T.x_first_centre - 100 - M, e1 = T.x_first_centre + (T.nx - 0.5) * T.cell_m + M;
  const n1 = T.y_first_centre + 100 + M, n0 = T.y_first_centre - (T.ny - 0.5) * T.cell_m - M;
  const W = Math.min(4096, renderer.capabilities.maxTextureSize), Hh = Math.round(W * (n1 - n0) / (e1 - e0));
  const mpp = (e1 - e0) / W, X = (E) => (E - e0) / mpp, Y = (N) => (n1 - N) / mpp;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const ctx = cv.getContext('2d');
  // paper with fibres
  ctx.fillStyle = '#f4f3ef'; ctx.fillRect(0, 0, W, Hh);
  const img = ctx.getImageData(0, 0, W, Hh), d = img.data;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i += 4) {
    const p = i / 4, x = p % W, y = (p / W) | 0;
    const m = Math.sin(x * 0.011 + Math.sin(y * 0.007) * 2) * 2 + Math.sin(y * 0.017 + x * 0.003) * 1.5;
    const g = (rnd() - 0.5) * 7 + m;
    d[i] += g; d[i + 1] += g; d[i + 2] += g - 0.5;
  }
  ctx.putImageData(img, 0, 0);
  // land
  const path = (coords) => {
    ctx.beginPath();
    for (const poly of coords) for (const ring of poly) { ring.forEach((p, k) => (k ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.closePath(); }
  };
  path(border.features[0].geometry.coordinates);
  ctx.fillStyle = 'rgba(214, 222, 224, 0.38)'; ctx.fill('evenodd');
  // lakes (derived from DHM200) - drawn from a cell mask, softened
  const lk = document.createElement('canvas'); lk.width = T.nx; lk.height = T.ny;
  const lx = lk.getContext('2d'), li = lx.createImageData(T.nx, T.ny);
  for (let i = 0; i < lakeMask.length; i++) if (lakeMask[i]) { li.data[i * 4] = 172; li.data[i * 4 + 1] = 199; li.data[i * 4 + 2] = 212; li.data[i * 4 + 3] = 255; }
  lx.putImageData(li, 0, 0);
  const gx = X(T.x_first_centre - 100), gy = Y(T.y_first_centre + 100), gw = T.nx * T.cell_m / mpp, gh = T.ny * T.cell_m / mpp;
  ctx.imageSmoothingEnabled = true;
  ctx.save(); ctx.filter = 'blur(1.2px)'; ctx.globalAlpha = 0.9; ctx.drawImage(lk, gx, gy, gw, gh); ctx.restore();
  // all 1,291 glaciers as flat map symbols
  for (const g of G) {
    path(g.coords);
    ctx.fillStyle = '#dce9f0'; ctx.fill('evenodd');
    ctx.lineWidth = 0.6; ctx.strokeStyle = '#a9c6d6'; ctx.stroke();
  }
  // frame + LV95 ticks
  const fx0 = X(e0 + M * 0.55), fx1 = X(e1 - M * 0.55), fy0 = Y(n1 - M * 0.55), fy1 = Y(n0 + M * 0.55);
  ctx.strokeStyle = 'rgba(60,75,85,.45)'; ctx.lineWidth = 1.2; ctx.strokeRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
  ctx.font = '500 15px "SF Mono", Menlo, monospace'; ctx.fillStyle = 'rgba(60,75,85,.62)';
  const fmtK = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  for (let E = Math.ceil(e0 / 10000) * 10000; E <= e1; E += 10000) {
    const x = X(E); if (x < fx0 || x > fx1) continue;
    const big = E % 50000 === 0;
    ctx.beginPath(); ctx.moveTo(x, fy0); ctx.lineTo(x, fy0 + (big ? 14 : 7)); ctx.moveTo(x, fy1); ctx.lineTo(x, fy1 - (big ? 14 : 7)); ctx.stroke();
    if (big) { ctx.textAlign = 'center'; ctx.fillText(fmtK(E), x, fy0 - 10); }
  }
  for (let N = Math.ceil(n0 / 10000) * 10000; N <= n1; N += 10000) {
    const y = Y(N); if (y < fy0 || y > fy1) continue;
    const big = N % 50000 === 0;
    ctx.beginPath(); ctx.moveTo(fx0, y); ctx.lineTo(fx0 + (big ? 14 : 7), y); ctx.moveTo(fx1, y); ctx.lineTo(fx1 - (big ? 14 : 7), y); ctx.stroke();
    if (big) { ctx.save(); ctx.translate(fx0 - 12, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(fmtK(N), 0, 0); ctx.restore(); }
  }
  ctx.textAlign = 'left'; ctx.font = '500 13px "SF Mono", Menlo, monospace';
  ctx.fillText('CH1903+ / LV95  ·  swisstopo DHM200, swissBOUNDARIES3D  ·  SGI 2023 (GLAMOS)', fx0, fy1 + 26);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const wKm = (e1 - e0) / 1000, hKm = (n1 - n0) / 1000;
  const geo = new THREE.PlaneGeometry(wKm, hKm); geo.rotateX(-Math.PI / 2);
  const plane = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
  plane.position.set(sx((e0 + e1) / 2), 0, sz((n0 + n1) / 2));
  plane.receiveShadow = true;
  scene.add(plane);
  // soft paper shadow under the sheet
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(wKm * 1.04, hKm * 1.06).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xd9dcd9, transparent: true, opacity: 0.6 }));
  sh.position.set(plane.position.x + 1.5, -0.6, plane.position.z + 2.5);
  scene.add(sh);
  paper = { plane, e0, e1, n0, n1 };

  // vector layers (crisp at every zoom)
  const seg = [];
  for (const poly of border.features[0].geometry.coordinates) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) {
    seg.push(sx(ring[i][0]), 0.012, sz(ring[i][1]), sx(ring[i + 1][0]), 0.012, sz(ring[i + 1][1]));
  }
  scene.add(lineSeg(seg, 0x56656e, 0.85));
  const grid = [];
  for (let E = Math.ceil(e0 / 10000) * 10000; E <= e1 - M * 0.55; E += 10000) if (E > e0 + M * 0.55) grid.push(sx(E), 0.004, sz(n1 - M * 0.55), sx(E), 0.004, sz(n0 + M * 0.55));
  for (let N = Math.ceil(n0 / 10000) * 10000; N <= n1 - M * 0.55; N += 10000) if (N > n0 + M * 0.55) grid.push(sx(e0 + M * 0.55), 0.004, sz(N), sx(e1 - M * 0.55), 0.004, sz(N));
  scene.add(lineSeg(grid, 0x7d8a90, 0.13));
  // rivers
  const big = [], small = [];
  const cE = (i) => T.x_first_centre + (i % T.nx) * T.cell_m, cN = (i) => T.y_first_centre - ((i / T.nx) | 0) * T.cell_m;
  for (const ch of hydro.chains) {
    const pts = chaikin(ch.map((i) => [cE(i), cN(i)]));
    const lake = ch.map((i) => lakeMask[i]);
    const isBig = hydro.acc[ch[ch.length - 1]] > 1500;
    for (let k = 0; k < pts.length - 1; k++) {
      const li2 = Math.min(ch.length - 1, Math.floor(k / 4));
      if (lake[li2]) continue;
      (isBig ? big : small).push(sx(pts[k][0]), 0.008, sz(pts[k][1]), sx(pts[k + 1][0]), 0.008, sz(pts[k + 1][1]));
    }
  }
  scene.add(lineSeg(big, 0x4f86a8, 1), lineSeg(small, 0x7aa6bf, 0.8));
}
function lineSeg(arr, color, opacity) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false }));
}

// ------------------------------------------------------------------ mountains (grown out of the map)
let mountain = null, iceMesh = null, ghostMesh = null, rings = null;
const carveU = { value: 1 }, iceOnU = { value: 1 }, ratioU = { value: new Array(12).fill(1) }, ghostU = { value: new Array(12).fill(1) };
const timeU = { value: 0 };
let Hc = null, Kc = null, Cc = null, thMap = null;   // ice model thickness / kind per 100 m cell; measured per 50 m cell
const key = (i, j) => i * 100000 + j;

function makeSite(g, featured) {
  const w = g.bb[2] - g.bb[0], h = g.bb[3] - g.bb[1];
  const r = Math.min(15000, Math.max(6500, 0.62 * Math.hypot(w, h) + 3500));
  const cx = (g.bb[0] + g.bb[2]) / 2, cy = (g.bb[1] + g.bb[3]) / 2;
  const hs = [];
  for (let dy = -r; dy <= r; dy += 400) for (let dx = -r; dx <= r; dx += 400) {
    if (dx * dx + dy * dy > r * r) continue;
    const v = heightAt(cx + dx, cy + dy); if (!isNaN(v)) hs.push(v);
  }
  hs.sort((a, b) => a - b);
  return { g, featured, cx, cy, r, base: hs[Math.floor(hs.length * 0.12)] || 1000, ph: (g.p.idx * 1.37) % 6.28 };
}
function siteW(s, E, N) {
  const dx = E - s.cx, dy = N - s.cy, d = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx);
  const re = s.r * (1 + 0.09 * Math.sin(3 * a + s.ph) + 0.05 * Math.sin(5 * a + 2 * s.ph) + 0.03 * Math.sin(9 * a - s.ph));
  const t = d / re;
  if (t >= 1) return 0;
  const u = Math.min(1, Math.max(0, (t - 0.5) / 0.5));
  return 1 - u * u * (3 - 2 * u);
}
// height of the grown surface (scene units) and the weight of the dominant site
function lift(E, N, h) {
  let y = 0, w = 0;
  for (const s of S.sites) {
    const wi = siteW(s, E, N);
    if (wi <= 0) continue;
    const yi = Math.max(0, h - s.base) / 1000 * VE * wi;
    if (yi >= y) { y = yi; w = wi; }
    if (wi > w && yi === 0) w = Math.max(w, wi);
  }
  return [y, w];
}
const PAPER = new THREE.Color('#e7e6e1');
const ROCK_LO = new THREE.Color('#a59f96'), ROCK_HI = new THREE.Color('#dedad4'), SNOW = new THREE.Color('#f6f7f8'), BED = new THREE.Color('#8b9095');
const MEAS_RAMP = [[0, '#d7ebf5'], [100, '#9ccbe3'], [250, '#5c9ec7'], [450, '#2f6f9e'], [650, '#1d4d73']].map(([v, c]) => [v, new THREE.Color(c)]);
function measColor(t, out) {
  for (let i = 1; i < MEAS_RAMP.length; i++) if (t <= MEAS_RAMP[i][0]) return out.copy(MEAS_RAMP[i - 1][1]).lerp(MEAS_RAMP[i][1], (t - MEAS_RAMP[i - 1][0]) / (MEAS_RAMP[i][0] - MEAS_RAMP[i - 1][0]));
  return out.copy(MEAS_RAMP[MEAS_RAMP.length - 1][1]);
}

function buildMountains() {
  for (const o of [mountain, iceMesh, ghostMesh, rings]) if (o) { scene.remove(o); o.traverse?.((m) => { m.geometry?.dispose(); }); }
  if (!S.sites.length) return;
  let E0b = Infinity, E1b = -Infinity, N0b = Infinity, N1b = -Infinity;
  for (const s of S.sites) { E0b = Math.min(E0b, s.cx - s.r * 1.2); E1b = Math.max(E1b, s.cx + s.r * 1.2); N0b = Math.min(N0b, s.cy - s.r * 1.2); N1b = Math.max(N1b, s.cy + s.r * 1.2); }
  const c0 = Math.max(0, Math.floor((E0b - T.x_first_centre) / T.cell_m)), c1 = Math.min(T.nx - 1, Math.ceil((E1b - T.x_first_centre) / T.cell_m));
  const r0 = Math.max(0, Math.floor((T.y_first_centre - N1b) / T.cell_m)), r1 = Math.min(T.ny - 1, Math.ceil((T.y_first_centre - N0b) / T.cell_m));
  const cols = c1 - c0 + 1, rows = r1 - r0 + 1;
  const vix = new Int32Array(cols * rows).fill(-1);
  const pos = [], colM = [], colD = [], aIce = [], aElev = [];
  const col = new THREE.Color(), C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const c = c0 + i, r = r0 + j, h = hRaw(c, r);
    if (isNaN(h)) continue;
    const E = T.x_first_centre + c * T.cell_m, N = T.y_first_centre - r * T.cell_m;
    let anyW = false;
    for (const s of S.sites) if (siteW(s, E, N) > 0) { anyW = true; break; }
    if (!anyW) continue;
    const [y, w] = lift(E, N, h);
    vix[j * cols + i] = pos.length / 3;
    pos.push(sx(E), y + 0.003 * Math.min(1, w * 4), sz(N));
    aElev.push(h);
    // reference ice thickness under this vertex: deepest 100 m cell in the 200 m footprint
    const ii = Math.floor((E - gx0) / C), jj = Math.floor((N - gy0) / C);
    let hm = 0, kind = -1;
    for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) {
      const k2 = key(ii + a, jj + b), v = Hc.get(k2);
      if (v !== undefined && v > hm) { hm = v; kind = Kc.get(k2); }
    }
    aIce.push(hm / 1000 * VE * w);
    // colours: rock by elevation, snow on the highest summits
    const e = Math.min(1, Math.max(0, (h - 1200) / 2600));
    col.copy(ROCK_LO).lerp(ROCK_HI, e); if (h > 3600) col.lerp(SNOW, Math.min(1, (h - 3600) / 600));
    const rock = col.clone();
    // model mode: carved bedrock under the ice volume
    if (hm > 0) col.copy(BED).lerp(rock, 0.25);
    // fade into the paper towards the edge so the mountain grows out of the map
    const fade = Math.min(1, Math.max(0, w / 0.35)), ff = fade * fade * (3 - 2 * fade);
    col.lerp(PAPER, 1 - ff);
    colM.push(col.r, col.g, col.b);
    // measured mode: GLAMOS cells (measured / interpolated), pale where a glacier has no data
    let mc = rock;
    if (hm > 0 || kind >= 0) {
      const t = thAt(E, N);
      if (t) mc = measColor(t[0], new THREE.Color()).lerp(new THREE.Color('#ffffff'), t[1] === 2 ? 0.35 : 0);
      else mc = new THREE.Color('#e9f3f8');
    }
    mc = mc.clone().lerp(PAPER, 1 - ff);
    colD.push(mc.r, mc.g, mc.b);
  }
  const idx = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = vix[j * cols + i], b = vix[j * cols + i + 1], c = vix[(j + 1) * cols + i], d = vix[(j + 1) * cols + i + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(S.mode === 'model' ? colM : colD, 3));
  g.setAttribute('aIce', new THREE.Float32BufferAttribute(aIce, 1));
  g.setAttribute('aElev', new THREE.Float32BufferAttribute(aElev, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData = { colM: new Float32Array(colM), colD: new Float32Array(colD) };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCarve = carveU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aIce; attribute float aElev; uniform float uCarve; varying float vElev;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= aIce * uCarve; vElev = aElev;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vElev;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float fw = fwidth(vElev);
        float f1 = abs(fract(vElev / 200.0 + 0.5) - 0.5) * 200.0;
        float ln = (1.0 - smoothstep(0.0, fw * 1.1, f1)) * (1.0 - smoothstep(0.25, 0.7, fw / 200.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), ln * 0.55);`);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mountain = new THREE.Mesh(g, mat);
  mountain.customDepthMaterial = depth;
  mountain.castShadow = true; mountain.receiveShadow = true;
  scene.add(mountain);
  buildIce();
  buildRings();
}
function thAt(E, N) {
  const C50 = thMeta.cell_m, [gx0, gy0] = thMeta.grid_origin_lv95;
  const i = Math.floor((E - gx0) / C50), j = Math.floor((N - gy0) / C50);
  let best = null;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const v = thMap.get(key(i + a, j + b));
    if (v && (!best || v[1] < best[1])) best = v;
  }
  return best;
}

// translucent ice surface of the selected year (modelled), same logic as the main page
const iceVS = /* glsl */`
  attribute float aH; attribute float aCat; attribute vec2 aGS; attribute vec2 aGH;
  uniform float uR[12]; uniform float uOn; uniform float uScale;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    float r = uR[int(aCat + 0.5)];
    vec3 p = position; p.y += aH * (r - 1.0) + 0.004;
    vec2 g = aGS + (r - 1.0) * aGH;
    vN = normalize(vec3(-g.x, 1.0, -g.y));
    vT = aH * r * uScale;
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const iceFS = /* glsl */`
  uniform float uOn; uniform float uTime;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    if (vT < 0.5) discard;
    float t = uTime * 0.3;
    vec3 n = normalize(vN + 0.02 * vec3(sin(vW.x * 41.0 + t) + sin(vW.z * 29.0 - t), 0.0, cos(vW.z * 37.0 + t) + sin((vW.x + vW.z) * 19.0 + t)));
    vec3 v = normalize(cameraPosition - vW);
    vec3 L = normalize(vec3(-0.55, 0.7, -0.45));
    float ab = 1.0 - exp(-vT / 150.0);
    vec3 c = mix(vec3(0.86, 0.94, 0.98), vec3(0.42, 0.66, 0.84), ab);
    float dif = 0.62 + 0.45 * max(dot(n, L), 0.0);
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float sp = pow(max(dot(n, normalize(L + v)), 0.0), 70.0);
    float a = clamp(0.55 + 0.35 * ab + 0.15 * fr, 0.0, 0.94) * uOn;
    vec3 rgb = c * dif + vec3(1.0) * (sp * 0.45 + fr * 0.18);
    gl_FragColor = vec4(rgb * a, a);
  }`;
const ghostVS = /* glsl */`
  attribute float aH; attribute float aCat;
  uniform float uR[12]; uniform float uG[12]; uniform float uOn; uniform float uScale;
  varying float vGap;
  void main() {
    int c = int(aCat + 0.5);
    vec3 p = position; p.y += aH * (uG[c] - 1.0) + 0.006;
    vGap = aH * (uG[c] - uR[c]) * uScale;
    if (uOn < 0.01) p.y -= 500.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const ghostFS = /* glsl */`
  uniform float uOn; varying float vGap;
  void main() {
    if (vGap < 3.0) discard;
    float a = 0.16 * smoothstep(3.0, 80.0, vGap) * uOn;
    gl_FragColor = vec4(vec3(0.62, 0.78, 0.88) * a, a);
  }`;
function buildIce() {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const vid = new Map(), pos = [], aH = [], aCat = [], gS = [], gH = [];
  const cat = (i, j) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = Cc.get(key(i + a, j + b)); if (v !== undefined) return v; } return 0; };
  const surf = (E, N) => { const h = heightAt(E, N); if (isNaN(h)) return [NaN, 0]; return lift(E, N, h); };
  const Hs = (i, j) => {
    const v = Hc.get(key(i, j)); if (!v) return 0;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    return v / 1000 * VE * surf(E, N)[1];
  };
  const addV = (i, j) => {
    const k = key(i, j); if (vid.has(k)) return;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    const [y, w] = surf(E, N);
    if (isNaN(y) || w <= 0) { vid.set(k, -1); return; }
    vid.set(k, pos.length / 3);
    pos.push(sx(E), y, sz(N));
    aH.push(Hs(i, j)); aCat.push(cat(i, j));
    const ye = surf(E + C, N)[0], yw = surf(E - C, N)[0], yn = surf(E, N + C)[0], ys = surf(E, N - C)[0];
    gS.push(((isNaN(ye) ? y : ye) - (isNaN(yw) ? y : yw)) / (2 * C / 1000), -((isNaN(yn) ? y : yn) - (isNaN(ys) ? y : ys)) / (2 * C / 1000));
    gH.push((Hs(i + 1, j) - Hs(i - 1, j)) / (2 * C / 1000), -(Hs(i, j + 1) - Hs(i, j - 1)) / (2 * C / 1000));
  };
  const cellsIn = [];
  for (const k of Hc.keys()) {
    const i = Math.floor(k / 100000), j = k % 100000;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    let inside = false;
    for (const s of S.sites) if (Math.abs(E - s.cx) < s.r && Math.abs(N - s.cy) < s.r && siteW(s, E, N) > 0) { inside = true; break; }
    if (inside) cellsIn.push([i, j]);
  }
  for (const [i, j] of cellsIn) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addV(i + a, j + b);
  const idx = [], done = new Set();
  for (const [i, j] of cellsIn) for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) {
    const q = key(i + a, j + b); if (done.has(q)) continue; done.add(q);
    const v = [vid.get(key(i + a, j + b)), vid.get(key(i + a + 1, j + b)), vid.get(key(i + a, j + b + 1)), vid.get(key(i + a + 1, j + b + 1))];
    if (v.some((x) => x === undefined || x < 0)) continue;
    idx.push(v[0], v[1], v[3], v[0], v[3], v[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
  g.setAttribute('aCat', new THREE.Float32BufferAttribute(aCat, 1));
  g.setAttribute('aGS', new THREE.Float32BufferAttribute(gS, 2));
  g.setAttribute('aGH', new THREE.Float32BufferAttribute(gH, 2));
  g.setIndex(idx);
  const uScale = { value: 1000 / VE };  // scene units -> metres (approx. where the site weight is 1)
  iceMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: iceVS, fragmentShader: iceFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uOn: iceOnU, uScale, uTime: timeU } }));
  ghostMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: ghostVS, fragmentShader: ghostFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uG: ghostU, uOn: iceOnU, uScale } }));
  iceMesh.renderOrder = 2; ghostMesh.renderOrder = 3;
  iceMesh.frustumCulled = ghostMesh.frustumCulled = false;
  scene.add(iceMesh, ghostMesh);
}
function buildRings() {
  rings = new THREE.Group();
  for (const s of S.sites) {
    for (const [f, o] of [[0.62, 0.32], [0.98, 0.2], [1.3, 0.12]]) {
      const pts = [];
      for (let k = 0; k <= 96; k++) { const a = k / 96 * Math.PI * 2; pts.push(new THREE.Vector3(sx(s.cx) + Math.cos(a) * s.r * f / 1000, 0.006, sz(s.cy) - Math.sin(a) * s.r * f / 1000)); }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5f93b5, transparent: true, opacity: o, depthWrite: false }));
      l.userData.site = s; rings.add(l);
    }
  }
  scene.add(rings);
}

// ------------------------------------------------------------------ time (GLAMOS volumes)
function volAt(cat, y) {
  const rows = MB.catchments[cat];
  const i = Math.max(0, Math.min(rows.length - 2, Math.floor(y) - rows[0][0]));
  const a = rows[i], b = rows[i + 1], f = Math.max(0, Math.min(1, y - a[0]));
  return a[3] + (b[3] - a[3]) * f;
}
function catName(ci) { const c = ICE.catchments[ci]; return volAt(c, ICE.ref_year) >= 0.01 ? c : 'Switzerland'; }
function catRatio(ci, y) { const c = catName(ci); return volAt(c, y) / volAt(c, ICE.ref_year); }
function updateRatios(y) { ICE.catchments.forEach((c, i) => { ratioU.value[i] = catRatio(i, y); }); }
const rowAt = (y) => { const r = MB.catchments.Switzerland; return r[Math.max(0, Math.min(r.length - 1, y - r[0][0]))]; };
const fmt = (v, d = 0) => (v == null ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));
function setYear(y, now = false) { S.target = Math.max(Y0, Math.min(Y1, y)); if (now) S.year = S.target; }
function setPlaying(on) {
  S.playing = on;
  if (on && S.target >= Y1 - 0.01) { S.target = Y0; S.year = Y0; }
  $('play-icon').setAttribute('d', on ? 'M4.5 2.5h2.8v11H4.5zM9 2.5h2.8v11H9z' : 'M4.5 2.5v11l9-5.5z');
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}
function renderYear(yr) {
  const r = rowAt(yr), v0 = MB.catchments.Switzerland[0][3], lost = v0 - r[3];
  $('year-out').textContent = yr; $('s-year').textContent = yr;
  if (!S.dragging) $('year').value = yr;
  $('s-vol').textContent = fmt(r[3], 1);
  $('s-pct').textContent = lost > 0.05 ? '−' + fmt(lost / v0 * 100) + '%' : lost < -0.05 ? '+' + fmt(-lost / v0 * 100) + '%' : '0%';
  $('s-loss').textContent = lost >= 0 ? fmt(lost, 1) : '0.0';
  $('s-mb').textContent = r[2] == null ? 'n/a' : (r[2] > 0 ? '+' : r[2] < 0 ? '−' : '') + fmt(Math.abs(r[2]), 2) + ' m w.e.';
  const water = Math.max(0, lost) * 0.9;
  const yrs = water / 0.931;
  $('w-years').innerHTML = water > 0.05 ? `<b>${fmt(water, 1)} km³</b> of water, or <b>${fmt(yrs)} ${Math.round(yrs) === 1 ? 'year' : 'years'}</b> of Switzerland's public water supply.` : 'No net loss yet compared with 1915.';
  $('w-lakes').innerHTML = LAKE_VOL.map(([n, v]) => `<div class="lake"><span>${n}</span><span class="bar"><i style="width:${Math.min(100, water / v * 100).toFixed(1)}%"></i></span><b>${water / v >= 1 ? fmt(water / v, 1) + '×' : fmt(water / v * 100) + '%'}</b></div>`).join('');
  drawCursor(yr);
  updateCards(yr, true);
  if (S.selected) renderDetail(S.selected.g, yr);
}
let TL = null;
function drawTimeline() {
  const svg = $('tl-chart'), W = svg.clientWidth || 800, Hh = 56;
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  const rows = MB.catchments.Switzerland, X = (y) => 7 + (y - Y0) / (Y1 - Y0) * (W - 14);
  const z0 = 14, k = 10, bw = Math.max(1, (W - 14) / (Y1 - Y0) - 1.4);
  const vmax = rows[0][3] * 1.05, VY = (v) => Hh - 2 - v / vmax * (Hh - 8);
  let bars = '';
  for (const r of rows) if (r[2] != null) {
    const h = Math.abs(r[2]) * k;
    bars += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, h).toFixed(1)}" rx="0.6" fill="${r[2] < 0 ? '#d98a5a' : '#6c9fc4'}"/>`;
  }
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r[0]).toFixed(1)},${VY(r[3]).toFixed(1)}`).join('');
  let ax = '';
  for (let y = 1920; y <= 2020; y += 10) ax += `<text class="tl-ax" x="${X(y)}" y="${Hh + 11}" text-anchor="middle">${y}</text>`;
  svg.innerHTML = `<line x1="0" x2="${W}" y1="${z0}" y2="${z0}" stroke="rgba(31,43,51,.18)"/><g id="tl-bars">${bars}</g>
    <path d="${line}" fill="none" stroke="#3d4f5a" stroke-width="1.2"/>${ax}
    <line id="tl-cur" y1="-24" y2="${Hh + 2}" stroke="#2f7fb3" stroke-width="1.4"/><circle id="tl-dot" r="3" fill="#2f7fb3"/>`;
  TL = { X, VY };
  drawCursor(Math.round(S.year));
}
function drawCursor(yr) {
  if (!TL) return;
  const x = TL.X(S.year);
  $('tl-cur').setAttribute('x1', x); $('tl-cur').setAttribute('x2', x);
  $('tl-dot').setAttribute('cx', x); $('tl-dot').setAttribute('cy', TL.VY(volAt('Switzerland', S.year)));
  for (const el of $('tl-bars').children) el.setAttribute('opacity', +el.dataset.y <= yr ? 1 : 0.25);
}

// ------------------------------------------------------------------ cards, labels, detail
const shortName = (n) => (n || 'Unnamed').replace(/^Grosser\s+/, '').replace(/gletscher$/i, '').replace(/^Glacier (de la |du |des |de |d')/, '')
  .replace(/^Vadret da\s+/, '').replace(/^Ghiacciaio del\s+/, '').replace(/firn$/, 'firn').trim();
const cardEls = new Map();
function siteAnchor(s) {
  const [le, ln] = s.g.label;
  const h = heightAt(le, ln);
  return new THREE.Vector3(sx(le), (isNaN(h) ? 0 : lift(le, ln, h)[0]) + 0.05, sz(ln));
}
function updateCards(yr, content = false) {
  const W = canvas.clientWidth, Hh = canvas.clientHeight;
  const svgParts = [];
  const placed = [];
  const uiBlocks = ['stats', 'detail'].map((id) => $(id)).filter((e) => !e.hidden).map((e) => e.getBoundingClientRect())
    .concat([...document.querySelectorAll('.menu,.dock,.kicker,.ctrl')].map((e) => e.getBoundingClientRect()));
  const list = S.sites.slice().sort((a, b) => (a === S.selected?.site ? 1 : 0) - (b === S.selected?.site ? 1 : 0));
  for (const s of list) {
    let el = cardEls.get(s);
    if (!el) {
      el = document.createElement('div'); el.className = 'gcard';
      el.onclick = () => select(s.g);
      $('cards').appendChild(el); cardEls.set(s, el); content = true;
    }
    if (content) {
      // headline = this glacier's own modelled volume; the % is the whole catchment
      // (every glacier in a catchment follows the same curve, so it is labelled as such)
      const m = ICE.glaciers[s.g.p.idx];
      const ci = m ? m[0] : 0, cn = catName(ci);
      const ch = (volAt(cn, yr) / volAt(cn, Y0) - 1) * 100;
      const v = m ? m[1] * catRatio(ci, yr) : null;
      el.innerHTML = `<h4>${shortName(s.g.p.name)}</h4>
        <div class="m"><svg viewBox="0 0 18 16"><rect x="1" y="9" width="3.5" height="6"/><rect x="7" y="5" width="3.5" height="10"/><rect x="13" y="1" width="3.5" height="14"/></svg>
        <span class="big">${v == null ? '–' : fmt(v, v < 0.1 ? 3 : v < 1 ? 2 : 1)} km³</span></div>
        <div class="sm">ice in ${yr} <span class="tag tag-model">model</span></div>
        <div class="sm">${cn === 'Switzerland' ? 'All Swiss glaciers' : cn + ' basin'}: ${Math.abs(ch) < 0.5 ? '±0' : (ch > 0 ? '+' : '−') + fmt(Math.abs(ch))} % since 1915</div>
        <div class="sm meas">${fmt(s.g.p.area_km2, s.g.p.area_km2 < 10 ? 1 : 0)} km²${s.g.p.thickness ? ' · up to ' + fmt(s.g.p.thickness.th_max) + ' m thick' : ''} <span class="tag tag-meas">measured</span></div>`;
    }
    el.classList.toggle('sel', S.selected?.site === s);
    el.classList.toggle('compact', controls.getDistance() > 160 && S.selected?.site !== s);
    const a = siteAnchor(s).project(camera);
    const ax = (a.x + 1) / 2 * W, ay = (1 - a.y) / 2 * Hh;
    const visible = a.z < 1 && ax > -50 && ax < W + 50 && ay > -50 && ay < Hh + 50;
    let cx = ax, cy = ay - 70;
    const w = el.offsetWidth || 140, h = el.offsetHeight || 70;
    for (let k = 0; k < 6; k++) {
      const hit = placed.find((p) => Math.abs(p.x - cx) < (p.w + w) / 2 + 6 && Math.abs(p.y - cy) < (p.h + h) / 2 + 6);
      if (!hit) break;
      cx += (cx < hit.x ? -1 : 1) * ((hit.w + w) / 2 + 8 - Math.abs(hit.x - cx));
      cy -= 10;
    }
    // keep cards off the interface panels
    for (const b of uiBlocks) {
      if (cx + w / 2 > b.left - 8 && cx - w / 2 < b.right + 8 && cy > b.top - 8 && cy - h < b.bottom + 8) {
        if (ay + 40 + h < Hh - 10 && !(cx + w / 2 > b.left && cx - w / 2 < b.right && ay + 40 + h > b.top && ay + 40 < b.bottom)) cy = ay + 40 + h;
        else cx = cx < (b.left + b.right) / 2 ? b.left - w / 2 - 10 : b.right + w / 2 + 10;
      }
    }
    placed.push({ x: cx, y: cy - h / 2, w, h });
    el.style.left = cx + 'px'; el.style.top = cy + 'px';
    el.style.opacity = visible ? 1 : 0; el.style.pointerEvents = visible ? 'auto' : 'none';
    if (visible) {
      const below = cy > ay, sy = below ? cy - h : cy + 6;
      svgParts.push(`<path d="M${cx},${sy} C${cx},${sy + (below ? -24 : 24)} ${ax},${ay + (below ? 20 : -20)} ${ax},${ay}" fill="none" stroke="#5f93b5" stroke-width="1" opacity=".7"/>
        <circle cx="${ax}" cy="${ay}" r="3.2" fill="#fff" stroke="#2f7fb3" stroke-width="1.4"/>`);
    }
  }
  for (const [s, el] of cardEls) if (!S.sites.includes(s)) { el.remove(); cardEls.delete(s); }
  $('leaders').innerHTML = svgParts.join('');
}
const labelEls = [];
function buildLabels() {
  for (const [n, lat, lon, big] of CITIES) {
    const [E, N] = toLV95(lat, lon);
    if (isNaN(heightAt(E, N))) continue;
    const el = document.createElement('div'); el.className = 'lbl lbl-city' + (big ? ' big' : ''); el.textContent = n;
    $('labels').appendChild(el); labelEls.push({ el, v: new THREE.Vector3(sx(E), 0.01, sz(N)), pri: big ? 2 : 1 });
  }
  for (const [n, lat, lon] of LAKES) {
    const [E, N] = toLV95(lat, lon);
    let best = null, bd = 9000;
    for (const L of lakeInfo) { const d = Math.hypot(L.E - E, L.N - N); if (d < bd && L.cells > 40) { bd = d; best = L; } }
    if (!best) continue;
    const el = document.createElement('div'); el.className = 'lbl lbl-lake'; el.textContent = n;
    $('labels').appendChild(el); labelEls.push({ el, v: new THREE.Vector3(sx(best.E), 0.01, sz(best.N)), pri: 1.5 });
  }
}
const pv = new THREE.Vector3();
function updateLabels() {
  const W = canvas.clientWidth, Hh = canvas.clientHeight, placed = [];
  const blocks = ['detail', 'stats'].map((id) => $(id)).filter((e) => !e.hidden).map((e) => e.getBoundingClientRect())
    .concat([...document.querySelectorAll('.menu,.dock,.ctrl,.brand,.gcard')].map((e) => e.getBoundingClientRect()));
  const d = controls.getDistance();
  for (const L of labelEls.slice().sort((a, b) => b.pri - a.pri)) {
    pv.copy(L.v).project(camera);
    const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * Hh;
    let show = pv.z < 1 && x > 10 && x < W - 60 && y > 10 && y < Hh - 10 && (L.pri >= 1.5 || d < 330);
    const w = L.el.textContent.length * 7 + 14;
    if (show && placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < 16)) show = false;
    if (show && blocks.some((b) => x + w > b.left && x - 10 < b.right && y > b.top - 6 && y < b.bottom + 6)) show = false;
    if (show) placed.push({ x, y, w });
    L.el.style.opacity = show ? 1 : 0;
    L.el.style.left = x + 'px'; L.el.style.top = y + 'px';
  }
}
function renderDetail(g, yr) {
  const p = g.p, t = p.thickness, m = ICE.glaciers[p.idx];
  $('d-id').textContent = `SGI ${p.sgi}`;
  $('d-name').textContent = p.name || 'Unnamed glacier';
  $('d-facts').innerHTML = [['Area 2023', `${fmt(p.area_km2, p.area_km2 < 1 ? 2 : 1)} km²`], ['Length', p.length_km != null ? `${fmt(p.length_km, 1)} km` : '–'],
    ['Elevation', `${fmt(p.masl_min)}–${fmt(p.masl_max)} m`], ['Outline', `${p.year_acq ?? '–'}`]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('d-meas').innerHTML = t
    ? `<div class="sec"><h5>Ice thickness <span class="tag tag-meas">measured</span></h5>
        <div class="row2"><div class="n">${fmt(t.th_max)} <small>m max</small></div><div class="n">${fmt(t.th_mean)} <small>m mean</small></div></div>
        <div class="cov"><i style="width:${t.cov_measured * 100}%"></i><i style="width:${t.cov_interp * 100}%"></i><i style="width:${t.cov_none * 100}%"></i></div>
        <div class="cov-k"><span>measured ${fmt(t.cov_measured * 100)}%</span><span>interp. ${fmt(t.cov_interp * 100)}%</span><span>no data ${fmt(t.cov_none * 100)}%</span></div>
        <p>${fmt(t.th_points)} radar points · surveys ${t.th_years.join(', ') || 'n/a'}</p></div>`
    : `<div class="sec"><h5>Ice thickness <span class="tag tag-meas">measured</span></h5><p>No thickness survey exists for this glacier. Nothing is estimated here.</p></div>`;
  if (m) {
    const [ci, vref, hmean] = m, r = catRatio(ci, yr), cn = catName(ci);
    $('d-model').innerHTML = `<div class="sec"><h5>Ice in ${yr} <span class="tag tag-model">model</span></h5>
      <div class="row2"><div class="n">${fmt(hmean * r)} <small>m mean</small></div><div class="n">${fmt(vref * r, vref * r < 0.1 ? 3 : 2)} <small>km³</small></div></div>
      <p>Regional estimate, not a measurement of this glacier: its 2023 pattern scaled with the GLAMOS ${cn} catchment volume (${yr} = ${fmt(r * 100)}% of 2023).</p></div>`;
  } else $('d-model').innerHTML = '';
  $('detail').hidden = false;
}

// ------------------------------------------------------------------ interaction
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects([mountain, paper.plane].filter(Boolean), false);
  if (!hits.length) return null;
  return { E: lvE(hits[0].point.x), N: lvN(hits[0].point.z) };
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
  const tol = controls.getDistance() * 5;
  let best = null, bd = tol;
  for (const g of G) { const dd = Math.hypot(g.label[0] - E, g.label[1] - N); if (dd < bd) { bd = dd; best = g; } }
  return best;
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function flyTo(target, pos, ms = 1800) { S.fly = { t0: performance.now(), ms, fT: controls.target.clone(), fP: camera.position.clone(), tT: target, tP: pos }; }
function homeView() {
  const wKm = (paper.e1 - paper.e0) / 1000;
  const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
  const t = new THREE.Vector3(sx((paper.e0 + paper.e1) / 2) + 6, 0, sz((paper.n0 + paper.n1) / 2) + (S.top ? 4 : 14));
  const dist = (wKm * 0.5) / Math.tan(hf / 2) * (S.top ? 1.0 : 0.92);
  return [t, new THREE.Vector3().setFromSphericalCoords(dist, S.top ? 0.0001 : 0.82, 0).add(t)];
}
function goHome(ms) { const [t, p] = homeView(); flyTo(t, p, ms); }
function select(g) {
  let s = S.sites.find((x) => x.g === g);
  if (!s) {
    S.sites = S.sites.filter((x) => x.featured);   // keep one non-featured "grown" glacier at a time
    s = makeSite(g, false); S.sites.push(s);
    buildMountains();
  }
  S.selected = { g, site: s };
  renderDetail(g, Math.round(S.year));
  updateCards(Math.round(S.year), true);
  const target = new THREE.Vector3(sx(s.cx), siteAnchor(s).y * 0.45, sz(s.cy));
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const dist = Math.max(12, s.r / 1000 * 3.2);
  flyTo(target, new THREE.Vector3().setFromSphericalCoords(dist, S.top ? 0.0001 : 0.95, S.top ? 0 : sph.theta).add(target));
}
function clearSelection() {
  S.selected = null; $('detail').hidden = true;
  updateCards(Math.round(S.year), true);
}
function setMode(m) {
  S.mode = m;
  const model = m === 'model';
  $('m-model').classList.toggle('on', model); $('m-meas').classList.toggle('on', !model);
  $('m-model').setAttribute('aria-pressed', model); $('m-meas').setAttribute('aria-pressed', !model);
  $('leg-model').hidden = !model; $('leg-meas').hidden = model;
  if (mountain) { const c = mountain.geometry.attributes.color; c.array.set(model ? mountain.geometry.userData.colM : mountain.geometry.userData.colD); c.needsUpdate = true; }
}
function setTop(top) {
  S.top = top;
  $('v-top').classList.toggle('on', top); $('v-persp').classList.toggle('on', !top);
  controls.maxPolarAngle = top ? 0.0001 : 1.2;
  controls.mouseButtons.LEFT = top ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = top ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  const t = controls.target.clone(), d = camera.position.distanceTo(t);
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t));
  flyTo(t, new THREE.Vector3().setFromSphericalCoords(d, top ? 0.0001 : 0.9, top ? 0 : sph.theta).add(t), 1100);
}
function zoom(f) {
  const t = controls.target, p = camera.position.clone().sub(t).multiplyScalar(f);
  const d = THREE.MathUtils.clamp(p.length(), controls.minDistance, controls.maxDistance);
  flyTo(t.clone(), p.setLength(d).add(t), 600);
}
function wire() {
  $('m-model').onclick = () => setMode('model');
  $('m-meas').onclick = () => setMode('meas');
  $('v-persp').onclick = () => setTop(false);
  $('v-top').onclick = () => setTop(true);
  $('zin').onclick = () => zoom(0.6); $('zout').onclick = () => zoom(1.6);
  $('reset').onclick = () => { clearSelection(); goHome(1600); };
  $('d-close').onclick = clearSelection;
  $('src-btn').onclick = () => { $('sources').hidden = !$('sources').hidden; };
  $('src-close').onclick = () => { $('sources').hidden = true; };
  $('gl-list').innerHTML = G.filter((g) => g.p.name).map((g) => `<option value="${g.p.name} · ${g.p.sgi}">`).join('');
  $('find').addEventListener('change', (e) => {
    const v = e.target.value.trim().toLowerCase(); if (!v) return;
    const g = G.find((x) => `${x.p.name} · ${x.p.sgi}`.toLowerCase() === v) || G.find((x) => (x.p.name || '').toLowerCase().includes(v) || x.p.sgi.toLowerCase() === v);
    if (g) { select(g); e.target.blur(); }
  });
  const yr = $('year'), tip = $('tl-tip');
  yr.addEventListener('input', () => { S.dragging = true; setPlaying(false); setYear(+yr.value); });
  yr.addEventListener('change', () => { S.dragging = false; });
  yr.addEventListener('pointerup', () => { S.dragging = false; });
  yr.addEventListener('pointermove', (e) => {
    const rc = yr.getBoundingClientRect();
    const y = Math.round(Y0 + Math.max(0, Math.min(1, (e.clientX - rc.left - 7) / (rc.width - 14))) * (Y1 - Y0)), r = rowAt(y);
    tip.textContent = `${y} · ${r[2] == null ? '–' : (r[2] > 0 ? '+' : '') + r[2].toFixed(2) + ' m w.e.'} · ${r[3].toFixed(1)} km³`;
    tip.style.left = (e.clientX - rc.left + 12) + 'px'; tip.hidden = false;
  });
  yr.addEventListener('pointerleave', () => { tip.hidden = true; });
  $('play').onclick = () => setPlaying(!S.playing);
  let down = null, pending = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    const h = pick(e.clientX, e.clientY), g = h && glacierAt(h.E, h.N);
    if (g) select(g);
  });
  canvas.addEventListener('pointermove', (e) => { if (!e.buttons) pending = e; else $('tip').hidden = true; });
  canvas.addEventListener('pointerleave', () => { pending = null; $('tip').hidden = true; canvas.style.cursor = ''; });
  setInterval(() => {
    if (!pending || S.fly) return;
    const e = pending; pending = null;
    const h = pick(e.clientX, e.clientY), g = h && glacierAt(h.E, h.N), tp = $('tip');
    canvas.style.cursor = g ? 'pointer' : '';
    if (g) { tp.innerHTML = `${g.p.name || 'Unnamed glacier'}<small>${fmt(g.p.area_km2, 2)} km²</small>`; tp.style.left = e.clientX + 'px'; tp.style.top = e.clientY + 'px'; tp.hidden = false; }
    else tp.hidden = true;
  }, 70);
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); }
    if (e.key === 'Escape') clearSelection();
    if (e.target.type === 'range') return;
    if (e.key === 'ArrowLeft') { setPlaying(false); setYear(Math.round(S.target) - 1); }
    if (e.key === 'ArrowRight') { setPlaying(false); setYear(Math.round(S.target) + 1); }
    if (e.key === 'r') { clearSelection(); goHome(1600); }
  });
  window.addEventListener('resize', resize);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (MB) drawTimeline();
}
function drawRamps() {
  const a = $('ramp-model').getContext('2d'), b = $('ramp-meas').getContext('2d'), c = new THREE.Color();
  for (let i = 0; i < 200; i++) {
    const ab = 1 - Math.exp(-(i / 199 * 600) / 150);
    c.set(0.86, 0.94, 0.98).lerp(new THREE.Color(0.42, 0.66, 0.84), ab);
    a.fillStyle = `#${c.getHexString()}`; a.fillRect(i, 0, 1, 8);
    measColor(i / 199 * 650, c); b.fillStyle = `#${c.getHexString()}`; b.fillRect(i, 0, 1, 8);
  }
}

// ------------------------------------------------------------------ loop
let last = performance.now(), lt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  timeU.value += dt;
  if (S.fly) {
    const f = S.fly, k = Math.min(1, (now - f.t0) / f.ms), e = ease(k);
    controls.target.lerpVectors(f.fT, f.tT, e);
    camera.position.lerpVectors(f.fP, f.tP, e);
    camera.position.y += Math.sin(Math.PI * e) * f.fP.distanceTo(f.tP) * 0.1;
    if (k >= 1) S.fly = null;
  }
  if (S.playing) { S.target = Math.min(Y1, S.target + dt * 8); if (S.target >= Y1) setPlaying(false); S.year = S.target; }
  else S.year += (S.target - S.year) * Math.min(1, dt * 6);
  if (Math.abs(S.target - S.year) < 0.002) S.year = S.target;
  updateRatios(S.year);
  const model = S.mode === 'model';
  carveU.value += ((model ? 1 : 0) - carveU.value) * Math.min(1, dt * 4);
  iceOnU.value += ((model ? 1 : 0) - iceOnU.value) * Math.min(1, dt * 4);
  const yr = Math.round(S.year);
  if (yr !== S.shownYear) { S.shownYear = yr; renderYear(yr); } else drawCursor(yr);
  controls.update();
  if (camera.position.y < 0.6) camera.position.y = 0.6;
  // shadows follow the view
  const d = controls.getDistance(), t = controls.target;
  const ext = Math.min(260, Math.max(25, d * 0.9));
  const sc = sun.shadow.camera;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = ext * 4 + 50;
  sc.updateProjectionMatrix();
  sun.position.copy(t).addScaledVector(SUN_DIR, ext * 2 + 20);
  sun.target.position.copy(t);
  scene.fog.near = d * 1.6; scene.fog.far = d * 4.5;
  renderer.render(scene, camera);
  if (++lt % 2 === 0) { updateCards(yr); updateLabels(); }
}

// ------------------------------------------------------------------ init
(async function init() {
  try {
    const [manifest, tb, border, gj, thb, mb, im, ib] = await load();
    T = manifest.terrain; thMeta = manifest.thickness; H = new Int16Array(tb); MB = mb; ICE = im; iceCells = new Int16Array(ib);
    E0 = T.x_first_centre + (T.nx - 1) * T.cell_m / 2; N0 = T.y_first_centre - (T.ny - 1) * T.cell_m / 2;
    G = gj.features.map((f) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const poly of f.geometry.coordinates) for (const [x, y] of poly[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return { p: f.properties, coords: f.geometry.coordinates, bb: [x0, y0, x1, y1], label: f.properties.label || [(x0 + x1) / 2, (y0 + y1) / 2] };
    });
    Hc = new Map(); Kc = new Map(); Cc = new Map();
    for (let i = 0; i < iceCells.length; i += 5) { const k = key(iceCells[i], iceCells[i + 1]); Hc.set(k, iceCells[i + 2] / 10); Kc.set(k, iceCells[i + 4] & 3); Cc.set(k, iceCells[i + 4] >> 2); }
    const tc = new Int16Array(thb); thMap = new Map();
    for (let i = 0; i < tc.length; i += 4) { const kind = tc[i + 3] & 3; if (kind !== 1) thMap.set(key(tc[i], tc[i + 1]), [tc[i + 2] / 10, kind]); }
    $('load-txt').textContent = 'Tracing lakes and rivers from the relief…'; await tick();
    computeLakes();
    const hydro = computeRivers();
    $('load-bar').style.width = '90%'; $('load-txt').textContent = 'Printing the map…'; await tick();
    resize();
    buildPaper(border, hydro);
    S.sites = FEATURED.map((n) => G.find((g) => g.p.name === n)).filter(Boolean).map((g) => makeSite(g, true));
    ICE.catchments.forEach((c, i) => { ghostU.value[i] = catRatio(i, Y0); });
    buildMountains();
    buildLabels();
    drawRamps();
    wire();
    drawTimeline();
    const [t, p] = homeView();
    controls.target.copy(t); camera.position.copy(p.clone().sub(t).multiplyScalar(1.35).add(t));
    goHome(2400);
    renderYear(Y1); S.shownYear = Y1;
    requestAnimationFrame(frame);
    $('loading').classList.add('done');
    window.__atlas = { S, G, select, setYear, setPlaying, setMode, setTop, camera, controls, lakeInfo };
  } catch (err) {
    console.error(err);
    $('load-txt').textContent = location.protocol === 'file:' ? 'Open this page with Live Server: browsers block the data files on file://' : 'Could not load the map: ' + err.message;
  }
})();
