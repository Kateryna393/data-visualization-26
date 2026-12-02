// The Unseen · atlas — white printed relief + glacier sculptures (experimental)
// Independent page: reads only the prepared data in data-web/.
// Switzerland is a flat white slab (no relief) lying on a sheet with an LV95 grid.
// The largest glaciers rise from it as relief sculptures: real DHM200 heights (bicubic to 100 m, x VE),
// lifted above their own valley floor and faded into the print at the edge.
// Units: 1 scene unit = 1 km; x = east, -z = north, y = up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const DATA = 'data-web/';
const VE = 2.2;                 // height exaggeration baked into the sculpture geometry
// displayed exaggeration: x2.2 close up, up to x9 on the national overview (shown in the footer)
const veAt = (z) => VE + (9 - VE) * Math.min(1, Math.max(0, 1 - Math.log(z) / Math.log(8)));
let VK = 1;                     // = veAt(zoom) / VE, applied as a vertical scale
const STEP = 100;               // sculpture grid (m); DHM200 resampled bicubically
const TILT = 0.6;               // polar angle of the camera (rad from vertical)
const Y0 = 1915, Y1 = 2026;
const PAPER_HEX = '#ebebe8';         // the sheet under the slab
const TOP_HEX = '#fbfbfa';           // top face of the country slab
const SIDE_HEX = '#d8dadb';          // slab sides
const SLAB = 3.2;                    // slab thickness (km, decorative, not a measurement)
const $ = (id) => document.getElementById(id);
const FEATURED = ['Grosser Aletschgletscher', 'Gornergletscher', 'Rhonegletscher', 'Vadret da Morteratsch',
  'Glacier de la Plaine Morte', 'Claridenfirn', 'Ghiacciaio del Basòdino'];
// approximate centre coordinates (WGS84) of reference places, converted to LV95 below
const CITIES = [
  ['Zürich', 47.3769, 8.5417, 1], ['Genève', 46.2044, 6.1432, 1], ['Basel', 47.5596, 7.5886, 1], ['Bern', 46.9480, 7.4474, 1],
  ['Lausanne', 46.5197, 6.6323, 1], ['Luzern', 47.0502, 8.3093, 1], ['St. Gallen', 47.4245, 9.3767, 1], ['Lugano', 46.0037, 8.9511, 1],
  ['Chur', 46.8508, 9.5320, 0], ['Sion', 46.2331, 7.3606, 0], ['Brig', 46.3159, 7.9876, 0], ['Zermatt', 46.0207, 7.7491, 0],
  ['Interlaken', 46.6863, 7.8632, 0], ['Davos', 46.8027, 9.8360, 0], ['St. Moritz', 46.4908, 9.8355, 0], ['Andermatt', 46.6356, 8.5939, 0],
  ['Bellinzona', 46.1946, 9.0244, 0], ['Neuchâtel', 46.9900, 6.9293, 0], ['Winterthur', 47.4988, 8.7237, 0], ['Martigny', 46.1028, 7.0726, 0],
];
const LAKES = [
  ['Lac Léman', 46.43, 6.55, 1], ['Lac de Neuchâtel', 46.90, 6.85, 1], ['Vierwaldstättersee', 47.00, 8.45, 1], ['Zürichsee', 47.25, 8.70, 1],
  ['Lago Maggiore', 46.13, 8.80, 0], ['Lago di Lugano', 45.97, 8.97, 0], ['Thunersee', 46.69, 7.72, 0], ['Brienzersee', 46.73, 7.97, 0],
  ['Bielersee', 47.08, 7.17, 0], ['Zugersee', 47.13, 8.48, 0], ['Walensee', 47.12, 9.20, 0],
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
  sites: [], queue: [], selected: null, fly: null, dragging: false };
let T, H, E0, N0, G = [], GA = [], MB, ICE, iceCells, thMeta;
let lakeMask, lakeInfo = [];
let Hc, Cc, thMap;                    // ice model thickness / catchment per 100 m cell; measured per 50 m cell
const key = (i, j) => i * 100000 + j;

// ------------------------------------------------------------------ coordinates + terrain
const sx = (E) => (E - E0) / 1000, sz = (N) => (N0 - N) / 1000;
const lvE = (x) => x * 1000 + E0, lvN = (z) => N0 - z * 1000;
function hRaw(c, r) {
  if (c < 0 || r < 0 || c >= T.nx || r >= T.ny) return NaN;
  const v = H[r * T.nx + c];
  return v === -32768 ? NaN : v;
}
function heightAt(E, N) {                // bilinear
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
// Catmull-Rom bicubic: passes through every DHM200 value, keeps ridges sharper
// than bilinear and adds no landforms. Falls back to bilinear near the border.
const cr = (t) => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
function heightBic(E, N) {
  const fc = (E - T.x_first_centre) / T.cell_m, fr = (T.y_first_centre - N) / T.cell_m;
  const c = Math.floor(fc), r = Math.floor(fr);
  const wx = cr(fc - c), wy = cr(fr - r);
  let s = 0;
  for (let j = 0; j < 4; j++) {
    let row = 0;
    for (let i = 0; i < 4; i++) {
      const v = hRaw(c - 1 + i, r - 1 + j);
      if (isNaN(v)) return heightAt(E, N);
      row += v * wx[i];
    }
    s += row * wy[j];
  }
  return s;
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
    $('load-bar').style.width = ((i + 1) / (files.length + 3) * 100) + '%';
  }
  return out;
}
const tick = () => new Promise((r) => setTimeout(r, 16));

// ------------------------------------------------------------------ hydrology from DHM200
// Lakes: large perfectly level areas that sit in a depression. Rivers: priority-flood
// flow routing on the 200 m grid, drawn where more than RIVER_KM2 drain through a cell.
const RIVER_KM2 = 250;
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

// ------------------------------------------------------------------ renderer, orthographic camera, light
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setClearColor(PAPER_HEX, 1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const CAM_D = 1500;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.09;
controls.screenSpacePanning = false; controls.zoomToCursor = true;
controls.minZoom = 0.75; controls.maxZoom = 40;
controls.minPolarAngle = 0; controls.maxPolarAngle = 1.05;
controls.minAzimuthAngle = -0.8; controls.maxAzimuthAngle = 0.8;
controls.rotateSpeed = 0.5;

// A flat surface lit by sky + sun renders exactly at its albedo (sky + sun*cos = pi),
// so the foot of each sculpture matches the printed map under it.
// light from the west, a little south: the slopes facing the tilted camera catch it
const SUN_DIR = new THREE.Vector3(-0.78, 0.62, 0.12).normalize();
const SUN_I = 2.6, SKY_I = Math.PI - SUN_I * SUN_DIR.y;
scene.add(new THREE.HemisphereLight(0xffffff, 0xc9ced3, SKY_I));
const sun = new THREE.DirectionalLight(0xffffff, SUN_I);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 5;
scene.add(sun, sun.target);

// fit Switzerland into the free area between the interface columns
let halfH0 = 120;
function pads() {
  const W = innerWidth, g = Math.min(40, Math.max(18, W * 0.024));
  const wide = W > 1100, mid = W > 760;
  const col = wide ? 250 : 220;
  return { l: mid ? g + col + 24 : g, r: mid ? g + col + 24 : g, t: mid ? g : g + 190, b: mid ? g + 128 : g + 250 };
}
function fit() {
  const W = innerWidth, Hh = innerHeight, p = pads();
  const uw = Math.max(200, W - p.l - p.r), uh = Math.max(160, Hh - p.t - p.b);
  const wKm = T.nx * T.cell_m / 1000, hKm = T.ny * T.cell_m / 1000;
  const pxPerKm = Math.min(uw / (wKm * 1.03), uh / (hKm * Math.cos(TILT) * 1.03 + 8));
  halfH0 = Hh / 2 / pxPerKm;
  const a = W / Hh;
  camera.left = -halfH0 * a; camera.right = halfH0 * a; camera.top = halfH0; camera.bottom = -halfH0;
  camera.setViewOffset(W, Hh, W / 2 - (p.l + uw / 2), Hh / 2 - (p.t + uh / 2), W, Hh);
  camera.updateProjectionMatrix();
}
const kmPerPx = () => 2 * halfH0 / camera.zoom / innerHeight;

// ------------------------------------------------------------------ printed paper map
let paper = {};
function buildPaper(border, hydro) {
  const M = 14000;
  const e0 = T.x_first_centre - 100 - M, e1 = T.x_first_centre + (T.nx - 0.5) * T.cell_m + M;
  const n1 = T.y_first_centre + 100 + M, n0 = T.y_first_centre - (T.ny - 0.5) * T.cell_m - M;
  const W = Math.min(4096, renderer.capabilities.maxTextureSize), Hh = Math.round(W * (n1 - n0) / (e1 - e0));
  const mpp = (e1 - e0) / W, X = (E) => (E - e0) / mpp, Y = (N) => (n1 - N) / mpp;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = PAPER_HEX; ctx.fillRect(0, 0, W, Hh);
  const path = (coords) => {
    ctx.beginPath();
    for (const poly of coords) for (const ring of poly) { ring.forEach((p, k) => (k ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.closePath(); }
  };
  // the top of the country slab: plain white, no relief - lakes and glacier tints only
  ctx.fillStyle = TOP_HEX; ctx.fillRect(0, 0, W, Hh);
  const nx = T.nx, ny = T.ny, cs = T.cell_m;
  const gx0 = X(T.x_first_centre - 100), gy0 = Y(T.y_first_centre + 100), gw = nx * cs / mpp, gh = ny * cs / mpp;
  // lakes (derived from DHM200)
  const lk = document.createElement('canvas'); lk.width = nx; lk.height = ny;
  const lx = lk.getContext('2d'), li = lx.createImageData(nx, ny);
  for (let i = 0; i < lakeMask.length; i++) if (lakeMask[i]) { li.data[i * 4] = 222; li.data[i * 4 + 1] = 230; li.data[i * 4 + 2] = 235; li.data[i * 4 + 3] = 255; }
  lx.putImageData(li, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.save(); ctx.filter = 'blur(1px)'; ctx.drawImage(lk, gx0, gy0, gw, gh); ctx.restore();
  // all glaciers: a pale ice tint (crisp outlines are vector lines)
  for (const g of G) { path(g.coords); ctx.fillStyle = '#e3eef4'; ctx.fill('evenodd'); }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  // Switzerland as an extruded slab: top face at y = 0, sides down to -SLAB
  const shapes = [];
  for (const poly of border.features[0].geometry.coordinates) {
    const sh = new THREE.Shape(poly[0].map(([E, N]) => new THREE.Vector2(sx(E), -sz(N))));
    for (const hole of poly.slice(1)) sh.holes.push(new THREE.Path(hole.map(([E, N]) => new THREE.Vector2(sx(E), -sz(N)))));
    shapes.push(sh);
  }
  const sg = new THREE.ExtrudeGeometry(shapes, { depth: SLAB, bevelEnabled: false, curveSegments: 1 });
  sg.rotateX(-Math.PI / 2); sg.translate(0, -SLAB, 0);
  const sp = sg.attributes.position, uv = new Float32Array(sp.count * 2);
  for (let i = 0; i < sp.count; i++) {
    uv[i * 2] = (lvE(sp.getX(i)) - e0) / (e1 - e0); uv[i * 2 + 1] = (lvN(sp.getZ(i)) - n0) / (n1 - n0);
  }
  sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const plane = new THREE.Mesh(sg, [new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ color: SIDE_HEX })]);   // even side colour: the slab reads as one block
  plane.castShadow = true; plane.receiveShadow = true;
  scene.add(plane);
  // sculpture shadows on the slab top, slab shadow on the sheet below
  const topGeo = new THREE.ShapeGeometry(shapes, 1).rotateX(-Math.PI / 2);
  const topCatch = new THREE.Mesh(topGeo, new THREE.ShadowMaterial({ color: 0x27323b, opacity: 0.12 }));
  topCatch.position.y = 0.001; topCatch.receiveShadow = true; scene.add(topCatch);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAPER_HEX }));
  sheet.position.y = -SLAB - 0.02; scene.add(sheet);
  const groundCatch = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x27323b, opacity: 0.2 }));
  groundCatch.position.y = -SLAB + 0.002; groundCatch.receiveShadow = true; scene.add(groundCatch);
  buildGround(e0, e1, n0, n1);
  paper = { plane, e0, e1, n0, n1, mpp, W, Hh, px: ctx.getImageData(0, 0, W, Hh).data };

  // vector layers: border, main rivers, every glacier outline
  const seg = [];
  for (const poly of border.features[0].geometry.coordinates) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) {
    seg.push(sx(ring[i][0]), 0.014, sz(ring[i][1]), sx(ring[i + 1][0]), 0.014, sz(ring[i + 1][1]));
  }
  scene.add(lineSeg(seg, 0x2a3238, 0.35));
  const foot = [];
  for (let i = 0; i < seg.length; i += 3) foot.push(seg[i], -SLAB + 0.01, seg[i + 2]);
  scene.add(lineSeg(foot, 0x2c78b8, 0.7));
  const big = [], small = [];
  const cE = (i) => T.x_first_centre + (i % T.nx) * T.cell_m, cN = (i) => T.y_first_centre - ((i / T.nx) | 0) * T.cell_m;
  for (const ch of hydro.chains) {
    const pts = chaikin(ch.map((i) => [cE(i), cN(i)]));
    const isBig = hydro.acc[ch[ch.length - 1]] > 1500;
    for (let k = 0; k < pts.length - 1; k++) {
      if (lakeMask[ch[Math.min(ch.length - 1, Math.floor(k / 4))]]) continue;
      (isBig ? big : small).push(sx(pts[k][0]), 0.01, sz(pts[k][1]), sx(pts[k + 1][0]), 0.01, sz(pts[k + 1][1]));
    }
  }
  scene.add(lineSeg(big, 0x86aec4, 0.95), lineSeg(small, 0x9dbdcf, 0.6));
  const ol = [];
  for (const g of G) for (const poly of g.coords) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) {
    ol.push(sx(ring[i][0]), 0.012, sz(ring[i][1]), sx(ring[i + 1][0]), 0.012, sz(ring[i + 1][1]));
  }
  scene.add(lineSeg(ol, 0x4f8fbc, 0.75));
}
function buildGround(e0, e1, n0, n1) {
  const M = 120000, ge0 = Math.floor((e0 - M) / 50000) * 50000, ge1 = Math.ceil((e1 + M) / 50000) * 50000;
  const gn0 = Math.floor((n0 - M) / 50000) * 50000, gn1 = Math.ceil((n1 + M) / 50000) * 50000;
  const W = 3072, Hh = Math.round(W * (gn1 - gn0) / (ge1 - ge0)), mpp = (ge1 - ge0) / W;
  const X = (E) => (E - ge0) / mpp, Y = (N) => (gn1 - N) / mpp;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = PAPER_HEX; ctx.fillRect(0, 0, W, Hh);
  const fmtK = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  for (let E = ge0; E <= ge1; E += 10000) {
    const big = E % 50000 === 0;
    ctx.strokeStyle = big ? 'rgba(23,28,32,.10)' : 'rgba(23,28,32,.035)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X(E), 0); ctx.lineTo(X(E), Hh); ctx.stroke();
  }
  for (let N = gn0; N <= gn1; N += 10000) {
    const big = N % 50000 === 0;
    ctx.strokeStyle = big ? 'rgba(23,28,32,.10)' : 'rgba(23,28,32,.035)';
    ctx.beginPath(); ctx.moveTo(0, Y(N)); ctx.lineTo(W, Y(N)); ctx.stroke();
  }
  ctx.font = '500 11px "SF Mono", Menlo, monospace'; ctx.fillStyle = 'rgba(23,28,32,.38)';
  for (let E = ge0 + 50000; E < ge1; E += 50000) for (let N = gn0 + 50000; N < gn1; N += 50000) {
    ctx.strokeStyle = 'rgba(23,28,32,.32)';
    ctx.beginPath(); ctx.moveTo(X(E) - 5, Y(N)); ctx.lineTo(X(E) + 5, Y(N)); ctx.moveTo(X(E), Y(N) - 5); ctx.lineTo(X(E), Y(N) + 5); ctx.stroke();
    if ((E / 50000 + N / 50000) % 2 === 0) { ctx.fillText(`E ${fmtK(E)}`, X(E) + 6, Y(N) - 6); ctx.fillText(`N ${fmtK(N)}`, X(E) + 6, Y(N) + 14); }
  }
  ctx.fillText('CH1903+ / LV95  ·  grid 10 km', X(ge0 + 60000), Y(gn0 + 40000));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const pl = new THREE.Mesh(new THREE.PlaneGeometry((ge1 - ge0) / 1000, (gn1 - gn0) / 1000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex }));
  pl.position.set(sx((ge0 + ge1) / 2), -SLAB - 0.01, sz((gn0 + gn1) / 2));
  scene.add(pl);
}
function lineSeg(arr, color, opacity) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false }));
}
// colour printed on the sheet at E/N (linear), so a sculpture can fade into it exactly
function paperAt(E, N, out) {
  const x = Math.min(paper.W - 1, Math.max(0, Math.floor((E - paper.e0) / paper.mpp)));
  const y = Math.min(paper.Hh - 1, Math.max(0, Math.floor((paper.n1 - N) / paper.mpp)));
  const i = (y * paper.W + x) * 4;
  return out.setRGB(paper.px[i] / 255, paper.px[i + 1] / 255, paper.px[i + 2] / 255, THREE.SRGBColorSpace);
}

// ------------------------------------------------------------------ glacier sculptures
// A site is a circular window around a glacier. Inside it the relief rises:
//   y = max(0, h - base) * VE * w(d)   (base = local valley floor, w = smooth radial falloff)
// so the outline of the raised land follows real valleys, not a drawn shape.
// Overlapping sites share one lift function; each triangle belongs to the site with
// the largest weight, so neighbouring sculptures join without seams or overlap.
function siteSpec(g, featured) {
  if (g.spec && g.spec.featured === featured) return Object.assign({}, g.spec);
  const w = g.bb[2] - g.bb[0], h = g.bb[3] - g.bb[1];
  // featured: a wide window of the real massif around the glacier; others: tighter
  const r = featured ? Math.min(19000, Math.max(9000, 0.75 * Math.hypot(w, h) + 6000))
    : Math.min(12000, Math.max(5500, 0.55 * Math.hypot(w, h) + 3500));
  const cx = (g.bb[0] + g.bb[2]) / 2, cy = (g.bb[1] + g.bb[3]) / 2;
  const hs = [];
  for (let dy = -r; dy <= r; dy += 500) for (let dx = -r; dx <= r; dx += 500) {
    if (dx * dx + dy * dy > r * r) continue;
    const v = heightAt(cx + dx, cy + dy); if (!isNaN(v)) hs.push(v);
  }
  hs.sort((a, b) => a - b);
  g.spec = { g, cx, cy, r, featured, base: hs[Math.floor(hs.length * 0.15)] || 1000 };
  return Object.assign({}, g.spec);
}
function wOf(s, E, N) {
  const d = Math.hypot(E - s.cx, N - s.cy);
  if (d >= s.r) return 0;
  const u = Math.max(0, (d - 0.5 * s.r) / (0.5 * s.r));
  return 1 - u * u * (3 - 2 * u);
}
let LY = 0, LW = 0, LO = null;          // results of lift()
function lift(E, N, h, list) {
  LY = 0; LW = 0; LO = null;
  for (const s of list) {
    const wi = wOf(s, E, N);
    if (wi <= 0) continue;
    const yi = Math.max(0, h - s.base) / 1000 * VE * wi;
    if (yi > LY) LY = yi;
    if (wi > LW) { LW = wi; LO = s; }
  }
}
const neighbours = (s) => S.sites.filter((o) => o === s || Math.hypot(o.cx - s.cx, o.cy - s.cy) < o.r + s.r);
function heightNear(E, N) {
  let h = heightBic(E, N);
  for (let r = 1; r <= 3 && isNaN(h); r++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const v = heightAt(E + a * r * 150, N + b * r * 150); if (!isNaN(v)) { h = v; break; }
  }
  return h;
}
function liftAtPoint(E, N) { const h = heightNear(E, N); if (isNaN(h)) return 0; lift(E, N, h, S.sites); return LY * VK; }

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ROCK_LO = new THREE.Color('#a9afb5'), ROCK_HI = new THREE.Color('#f4f5f5'), BED = new THREE.Color('#8796a3');
const MEAS_RAMP = [[0, '#d7ebf5'], [100, '#9ccbe3'], [250, '#5c9ec7'], [450, '#2f6f9e'], [650, '#1d4d73']].map(([v, c]) => [v, new THREE.Color(c)]);
function measColor(t, out) {
  for (let i = 1; i < MEAS_RAMP.length; i++) if (t <= MEAS_RAMP[i][0]) return out.copy(MEAS_RAMP[i - 1][1]).lerp(MEAS_RAMP[i][1], (t - MEAS_RAMP[i - 1][0]) / (MEAS_RAMP[i][0] - MEAS_RAMP[i - 1][0]));
  return out.copy(MEAS_RAMP[MEAS_RAMP.length - 1][1]);
}
function thAt(E, N) {
  const C50 = thMeta.cell_m, [gx0, gy0] = thMeta.grid_origin_lv95;
  const i = Math.floor((E - gx0) / C50), j = Math.floor((N - gy0) / C50);
  let best = null;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const v = thMap.get(key(i + a, j + b));
    if (v && (!best || v[1] < best[1])) best = v;
  }
  return best;
}
// ambient occlusion from the relief: how much of the sky each point sees (8 directions)
const AO_D = [300, 700, 1500], AO_DIR = [...Array(8)].map((_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
function aoAt(E, N, h) {
  let occ = 0;
  for (const [dx, dy] of AO_DIR) {
    let m = 0;
    for (const d of AO_D) {
      const v = heightAt(E + dx * d, N + dy * d);
      if (isNaN(v)) continue;
      const t = (v - h) * VE / d;
      if (t > m) m = t;
    }
    occ += m / Math.hypot(1, m);
  }
  return Math.max(0.45, 1 - 0.7 * occ / 8);
}

const carveU = { value: 1 }, iceOnU = { value: 1 }, ratioU = { value: new Array(12).fill(1) }, ghostU = { value: new Array(12).fill(1) };
const timeU = { value: 0 };
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
rockMat.onBeforeCompile = (sh) => {
  sh.uniforms.uCarve = carveU;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aIce; uniform float uCarve;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= aIce * uCarve;');
};

function buildSite(s) {
  disposeSite(s);
  const list = neighbours(s);
  const X0 = T.x_first_centre, YN = T.y_first_centre;
  const k0 = Math.floor((s.cx - s.r - X0) / STEP), k1 = Math.ceil((s.cx + s.r - X0) / STEP);
  const l0 = Math.floor((YN - (s.cy + s.r)) / STEP), l1 = Math.ceil((YN - (s.cy - s.r)) / STEP);
  const cols = k1 - k0 + 1, rows = l1 - l0 + 1;
  const vix = new Int32Array(cols * rows).fill(-1);
  const pos = [], colM = [], colD = [], aIce = [], border = [];
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const pc = new THREE.Color(), rock = new THREE.Color(), mc = new THREE.Color(), out = new THREE.Color();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const E = X0 + (k0 + i) * STEP, N = YN - (l0 + j) * STEP;
    if (Math.hypot(E - s.cx, N - s.cy) > s.r + STEP) continue;
    const h = heightBic(E, N);
    if (isNaN(h)) continue;
    lift(E, N, h, list);
    const y = LY, w = LW, base = LO ? LO.base : s.base;
    vix[j * cols + i] = pos.length / 3;
    border.push(isNaN(heightAt(E + STEP * 2, N)) || isNaN(heightAt(E - STEP * 2, N)) || isNaN(heightAt(E, N + STEP * 2)) || isNaN(heightAt(E, N - STEP * 2)));
    pos.push(sx(E), y + 0.003, sz(N));
    // reference ice under this vertex: deepest of the four 100 m model cells around it
    const ii = Math.floor((E - gx0) / C), jj = Math.floor((N - gy0) / C);
    let hm = 0;
    for (let a = -1; a <= 0; a++) for (let b = -1; b <= 0; b++) { const v = Hc.get(key(ii + a, jj + b)); if (v > hm) hm = v; }
    aIce.push(Math.min(hm / 1000 * VE * w, y));
    // colour: printed map at the foot, sculpted rock above the valley floor
    paperAt(E, N, pc);
    const ff = smooth(0, 0.45, w) * smooth(0, 450, h - base);
    const ao = w > 0 ? aoAt(E, N, h) : 1;
    rock.copy(ROCK_LO).lerp(ROCK_HI, smooth(1400, 4200, h)).multiplyScalar(ao);
    if (hm > 0) rock.lerp(BED, 0.4);
    out.copy(pc).lerp(rock, ff); colM.push(out.r, out.g, out.b);
    // measured layer: GLAMOS thickness on the glacier, pale where no survey exists
    if (hm > 0) { const t = thAt(E, N); if (t) measColor(t[0], mc).lerp(new THREE.Color(1, 1, 1), t[1] === 2 ? 0.3 : 0); else mc.set('#e6f1f7'); mc.multiplyScalar(0.55 + 0.45 * ao); }
    else mc.copy(ROCK_LO).lerp(ROCK_HI, smooth(1400, 4200, h)).multiplyScalar(ao);
    out.copy(pc).lerp(mc, ff); colD.push(out.r, out.g, out.b);
  }
  const idx = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = vix[j * cols + i], b = vix[j * cols + i + 1], c = vix[(j + 1) * cols + i], d = vix[(j + 1) * cols + i + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    const Ec = X0 + (k0 + i + 0.5) * STEP, Nc = YN - (l0 + j + 0.5) * STEP;
    let best = null, bw = 0;
    for (const o of list) { const wo = wOf(o, Ec, Nc); if (wo > bw) { bw = wo; best = o; } }
    if (best !== s) continue;
    idx.push(a, c, b, b, c, d);
  }
  // the DHM200 ends at the national border: close the cut with a wall down through the slab
  const cnt = new Map(), ek = (u, v) => (u < v ? u * 4194304 + v : v * 4194304 + u);
  for (let t = 0; t < idx.length; t += 3) for (const [u, v] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) {
    const k = ek(u, v), e = cnt.get(k); if (e) e[2]++; else cnt.set(k, [u, v, 1]);
  }
  const cut = new THREE.Color(SIDE_HEX);
  for (const [u, v, n] of cnt.values()) {
    if (n !== 1 || !border[u] || !border[v] || (pos[u * 3 + 1] < 0.08 && pos[v * 3 + 1] < 0.08)) continue;
    const b0 = pos.length / 3;
    for (const q of [u, v]) {
      pos.push(pos[q * 3], -SLAB, pos[q * 3 + 2]); aIce.push(0);   // below the sheet: hidden, reads as the slab wall
      colM.push(cut.r, cut.g, cut.b); colD.push(cut.r, cut.g, cut.b);
    }
    idx.push(u, v, b0 + 1, u, b0 + 1, b0, u, b0 + 1, v, u, b0, b0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(S.mode === 'model' ? colM : colD, 3));
  geo.setAttribute('aIce', new THREE.Float32BufferAttribute(aIce, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  geo.userData = { colM: new Float32Array(colM), colD: new Float32Array(colD) };
  s.mesh = new THREE.Mesh(geo, rockMat);
  s.mesh.castShadow = true; s.mesh.receiveShadow = true; s.mesh.scale.y = VK;
  scene.add(s.mesh);
  buildIce(s, list);
  s.built = true;
}

// translucent blue ice surface of the selected year, clipped to the SGI 2023 outlines
const iceVS = /* glsl */`
  attribute float aH; attribute float aCat; attribute vec2 aGS; attribute vec2 aGH; attribute float aW;
  uniform float uR[12]; uniform float uOn; uniform float uK;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    float r = uR[int(aCat + 0.5)];
    vec3 p = position; p.y += aH * (r - 1.0) + 0.006;
    vec2 g = aGS + (r - 1.0) * aGH;
    vN = normalize(vec3(-g.x * uK, 1.0, -g.y * uK));
    vT = aH * r * ${(1000 / VE).toFixed(3)} / max(aW, 0.08);   // metres of ice
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const iceFS = /* glsl */`
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uOn; uniform float uTime; uniform vec3 uL; uniform vec3 uV;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    vec2 uv = vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y));
    if (texture2D(uMask, uv).r < 0.5 || vT < 1.0) discard;
    float t = uTime * 0.25;
    vec3 n = normalize(vN + 0.015 * vec3(sin(vW.x * 53.0 + t) + sin(vW.z * 37.0 - t), 0.0, cos(vW.z * 47.0 + t) + sin((vW.x + vW.z) * 29.0)));
    float ab = 1.0 - exp(-vT / 110.0);                 // thicker ice absorbs more red: deeper blue
    vec3 c = mix(vec3(0.80, 0.92, 0.98), vec3(0.13, 0.46, 0.80), ab);
    float dif = 0.62 + 0.5 * max(dot(n, uL), 0.0);
    float fr = pow(1.0 - max(dot(n, uV), 0.0), 3.0);
    float sp = pow(max(dot(n, normalize(uL + uV)), 0.0), 70.0);
    vec3 rgb = c * dif + vec3(1.0) * (sp * 0.55 + fr * 0.12);
    float a = clamp(0.8 + 0.16 * ab, 0.0, 0.96) * uOn;
    gl_FragColor = vec4(rgb * a, a);
  }`;
const ghostVS = /* glsl */`
  attribute float aH; attribute float aCat; attribute float aW;
  uniform float uR[12]; uniform float uG[12]; uniform float uOn;
  varying vec3 vW; varying float vGap;
  void main() {
    int c = int(aCat + 0.5);
    vec3 p = position; p.y += aH * (uG[c] - 1.0) + 0.008;
    vGap = aH * (uG[c] - uR[c]) * ${(1000 / VE).toFixed(3)} / max(aW, 0.08);
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ghostFS = /* glsl */`
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uOn;
  varying vec3 vW; varying float vGap;
  void main() {
    vec2 uv = vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y));
    if (texture2D(uMask, uv).r < 0.5 || vGap < 3.0) discard;
    float a = 0.14 * smoothstep(3.0, 80.0, vGap) * uOn;
    gl_FragColor = vec4(vec3(0.55, 0.74, 0.88) * a, a);
  }`;
const lightU = { value: SUN_DIR.clone() }, viewU = { value: new THREE.Vector3(0, 1, 0) }, kU = { value: 1 };
function outlineMask(s) {
  const px = 1024, cv = document.createElement('canvas'); cv.width = cv.height = px;
  const ctx = cv.getContext('2d'), mpp = 2 * s.r / px;
  const X = (E) => (E - (s.cx - s.r)) / mpp, Y = (N) => ((s.cy + s.r) - N) / mpp;
  ctx.fillStyle = '#fff';
  for (const g of G) {
    if (g.bb[2] < s.cx - s.r || g.bb[0] > s.cx + s.r || g.bb[3] < s.cy - s.r || g.bb[1] > s.cy + s.r) continue;
    ctx.beginPath();
    for (const poly of g.coords) for (const ring of poly) { ring.forEach((p, k) => (k ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.closePath(); }
    ctx.fill('evenodd');
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
function buildIce(s, list) {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  const vid = new Map(), pos = [], aH = [], aCat = [], gS = [], gH = [], aW = [];
  const cat = (i, j) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const v = Cc.get(key(i + a, j + b)); if (v !== undefined) return v; } return 0; };
  const surf = (E, N) => { const h = heightBic(E, N); if (isNaN(h)) return [NaN, 0]; lift(E, N, h, list); return [LY, LW]; };
  const Hs = (i, j) => {
    const v = Hc.get(key(i, j)); if (!v) return 0;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C, [y, w] = surf(E, N);
    return Math.min(v / 1000 * VE * w, y || 0);
  };
  const addV = (i, j) => {
    const k = key(i, j); if (vid.has(k)) return;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    const [y, w] = surf(E, N);
    if (isNaN(y) || w <= 0) { vid.set(k, -1); return; }
    vid.set(k, pos.length / 3);
    pos.push(sx(E), y + 0.003, sz(N));
    aH.push(Hs(i, j)); aCat.push(cat(i, j)); aW.push(w);
    const ye = surf(E + C, N)[0], yw = surf(E - C, N)[0], yn = surf(E, N + C)[0], ys = surf(E, N - C)[0];
    gS.push(((isNaN(ye) ? y : ye) - (isNaN(yw) ? y : yw)) / (2 * C / 1000), -((isNaN(yn) ? y : yn) - (isNaN(ys) ? y : ys)) / (2 * C / 1000));
    gH.push((Hs(i + 1, j) - Hs(i - 1, j)) / (2 * C / 1000), -(Hs(i, j + 1) - Hs(i, j - 1)) / (2 * C / 1000));
  };
  const cellsIn = [];
  for (const k of Hc.keys()) {
    const i = Math.floor(k / 100000), j = k % 100000;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    if (Math.abs(E - s.cx) > s.r || Math.abs(N - s.cy) > s.r || wOf(s, E, N) <= 0) continue;
    // same ownership rule as the rock: the ice belongs to the strongest site
    let best = null, bw = 0;
    for (const o of list) { const wo = wOf(o, E, N); if (wo > bw) { bw = wo; best = o; } }
    if (best === s) cellsIn.push([i, j]);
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
  g.setAttribute('aW', new THREE.Float32BufferAttribute(aW, 1));
  g.setIndex(idx);
  s.mask = outlineMask(s);
  const mb = new THREE.Vector4(sx(s.cx - s.r), sz(s.cy + s.r), sx(s.cx + s.r), sz(s.cy - s.r));
  const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  s.ice = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: iceVS, fragmentShader: iceFS, ...blend,
    uniforms: { uR: ratioU, uOn: iceOnU, uK: kU, uTime: timeU, uMask: { value: s.mask }, uMB: { value: mb }, uL: lightU, uV: viewU } }));
  s.ghost = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: ghostVS, fragmentShader: ghostFS, ...blend,
    uniforms: { uR: ratioU, uG: ghostU, uOn: iceOnU, uMask: { value: s.mask }, uMB: { value: mb } } }));
  s.ice.renderOrder = 2; s.ghost.renderOrder = 3;
  s.ice.frustumCulled = s.ghost.frustumCulled = false;
  s.ice.scale.y = s.ghost.scale.y = VK;
  scene.add(s.ice, s.ghost);
}
function disposeSite(s) {
  if (s.mesh) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
  if (s.ice) { scene.remove(s.ice, s.ghost); s.ice.geometry.dispose(); s.ice.material.dispose(); s.ghost.material.dispose(); s.ice = s.ghost = null; }
  if (s.mask) { s.mask.dispose(); s.mask = null; }
  s.built = false;
}
function enqueue(s) { if (!S.queue.includes(s)) S.queue.push(s); }

// ------------------------------------------------------------------ progressive reveal
// Overview: the featured sculptures. Zooming in raises the next-largest glaciers that
// are in view (plus the selected one); the rest stay as outlines on the print.
const covered = (g, list) => list.some((w) => Math.hypot(g.label[0] - w.cx, g.label[1] - w.cy) < w.r * 0.62);
const pv = new THREE.Vector3();
function inView(g, m = 0.92) { pv.set(sx(g.label[0]), 0, sz(g.label[1])).project(camera); return Math.abs(pv.x) < m && Math.abs(pv.y) < m; }
function updateSites() {
  const want = FEATURED.map((n) => G.find((g) => g.p.name === n)).filter(Boolean).map((g) => siteSpec(g, true));
  const sel = S.selected?.g;
  if (sel && !covered(sel, want)) want.push(siteSpec(sel, false));
  const z = camera.zoom;
  if (z >= 1.8) {
    const minA = z < 2.6 ? 5 : z < 4 ? 2 : z < 7 ? 0.8 : 0.3;
    let extra = 0;
    for (const g of GA) {
      if (g.p.area_km2 < minA || extra >= 10) break;
      if (covered(g, want) || !inView(g)) continue;
      want.push(siteSpec(g, false)); extra++;
    }
  }
  const keepG = new Set(want.map((w) => w.g));
  const removed = S.sites.filter((s) => !keepG.has(s.g));
  const added = want.filter((w) => !S.sites.some((s) => s.g === w.g));
  if (!removed.length && !added.length) return;
  for (const s of removed) disposeSite(s);
  S.sites = S.sites.filter((s) => keepG.has(s.g));
  S.queue = S.queue.filter((s) => keepG.has(s.g));
  for (const a of added) S.sites.push(a);
  for (const s of [...removed, ...added]) for (const o of S.sites) if (o === s || Math.hypot(o.cx - s.cx, o.cy - s.cy) < o.r + s.r) enqueue(o);
  // build what is selected or largest first
  S.queue.sort((a, b) => (b.g === sel) - (a.g === sel) || b.featured - a.featured || b.g.p.area_km2 - a.g.p.area_km2);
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
const fmtVol = (v) => fmt(v, v < 0.1 ? 3 : v < 1 ? 2 : 1);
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
  const water = Math.max(0, lost) * 0.9, yrs = water / 0.931;
  $('w-years').innerHTML = water > 0.05 ? `<b>${fmt(water, 1)} km³</b> of water, or <b>${fmt(yrs)} ${Math.round(yrs) === 1 ? 'year' : 'years'}</b> of Switzerland's public water supply.` : 'No net loss yet compared with 1915.';
  $('w-lakes').innerHTML = LAKE_VOL.map(([n, v]) => `<div class="lake"><span>${n}</span><span class="bar"><i style="width:${Math.min(100, water / v * 100).toFixed(1)}%"></i></span><b>${water / v >= 1 ? fmt(water / v, 1) + '×' : fmt(water / v * 100) + '%'}</b></div>`).join('');
  drawCursor(yr);
  annKey = '';
  if (S.selected) renderDetail(S.selected.g, yr);
}
let TL = null;
function drawTimeline() {
  const svg = $('tl-chart'), W = svg.clientWidth || 800, Hh = 50;
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  const rows = MB.catchments.Switzerland, X = (y) => 7 + (y - Y0) / (Y1 - Y0) * (W - 14);
  const z0 = 13, k = 9, bw = Math.max(1, (W - 14) / (Y1 - Y0) - 1.6);
  const vmax = rows[0][3] * 1.05, VY = (v) => Hh - 2 - v / vmax * (Hh - 8);
  let bars = '';
  for (const r of rows) if (r[2] != null) {
    const h = Math.abs(r[2]) * k;
    bars += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, h).toFixed(1)}" fill="${r[2] < 0 ? '#c98a63' : '#6c9fc4'}"/>`;
  }
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r[0]).toFixed(1)},${VY(r[3]).toFixed(1)}`).join('');
  let ax = '';
  for (let y = 1920; y <= 2020; y += 10) ax += `<text class="tl-ax" x="${X(y)}" y="${Hh + 11}" text-anchor="middle">${y}</text>`;
  svg.innerHTML = `<line x1="0" x2="${W}" y1="${z0}" y2="${z0}" stroke="rgba(23,28,32,.18)"/><g id="tl-bars">${bars}</g>
    <path d="${line}" fill="none" stroke="#171c20" stroke-width="1"/>${ax}
    <line id="tl-cur" y1="-24" y2="${Hh + 2}" stroke="#1f6fae" stroke-width="1"/><circle id="tl-dot" r="2.6" fill="#1f6fae"/>`;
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

// ------------------------------------------------------------------ annotations (thin leader lines)
const shortName = (n) => (n || 'Unnamed').replace(/^Grosser\s+/, '').replace(/gletscher$/i, '').replace(/^Glacier (de la |du |des |de |d')/, '')
  .replace(/^Vadret da\s+/, '').replace(/^Ghiacciaio del\s+/, '').trim();
const annEls = new Map();
let annKey = '';
function annContent(s, yr) {
  const m = ICE.glaciers[s.g.p.idx], sel = S.selected?.g === s.g;
  const v = m ? m[1] * catRatio(m[0], yr) : null;
  const big = s.featured || sel;
  return `<span class="ann-k">${shortName(s.g.p.name)}</span>` +
    (big && v != null ? `<span class="ann-v">${fmtVol(v)}<small>km³ · ${yr}</small></span>` : '') +
    (sel && m ? `<span class="ann-s">model · ${catName(m[0])} ${catName(m[0]) === 'Switzerland' ? '' : 'basin '}${fmt((volAt(catName(m[0]), yr) / volAt(catName(m[0]), Y0) - 1) * 100)} % since 1915</span>` : '');
}
function uiRects() {
  return ['detail', 'stats'].map((id) => $(id)).filter((e) => !e.hidden).map((e) => e.getBoundingClientRect())
    .concat([...document.querySelectorAll('.head,.dock,.ctrl,.foot')].map((e) => e.getBoundingClientRect()));
}
function updateAnns(yr) {
  const W = canvas.clientWidth, Hh = canvas.clientHeight, blocks = uiRects(), placed = [], svg = [];
  const fresh = annKey !== `${yr}|${S.selected?.g.p.idx}|${camera.zoom > 4}`;
  annKey = `${yr}|${S.selected?.g.p.idx}|${camera.zoom > 4}`;
  const list = S.sites.slice().sort((a, b) => (b.g === S.selected?.g) - (a.g === S.selected?.g) || b.featured - a.featured || b.g.p.area_km2 - a.g.p.area_km2);
  for (const s of list) {
    let el = annEls.get(s.g);
    if (!el) { el = document.createElement('div'); el.onclick = () => select(s.g); $('anns').appendChild(el); annEls.set(s.g, el); }
    if (fresh || !el.innerHTML) el.innerHTML = annContent(s, yr);
    el.className = 'ann' + (s.featured || S.selected?.g === s.g ? '' : ' minor') + (S.selected?.g === s.g ? ' sel' : '');
    const [le, ln] = s.g.label;
    pv.set(sx(le), (s.built ? liftAtPoint(le, ln) : 0) + 0.02, sz(ln)).project(camera);
    const ax = (pv.x + 1) / 2 * W, ay = (1 - pv.y) / 2 * Hh;
    const w = el.offsetWidth || 80, h = el.offsetHeight || 30;
    const L0 = s.featured ? 46 : 30, dx = w / 2 + 14;
    const cand = [[0, L0], [-dx, L0], [dx, L0], [0, L0 + 34], [-dx, L0 + 34], [dx, L0 + 34], [0, L0 + 70], [-dx * 1.6, L0 + 10], [dx * 1.6, L0 + 10]];
    const clash = (x, y) => placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 8 && Math.abs(p.y - (y - h / 2)) < (p.h + h) / 2 + 4) ||
      blocks.some((b) => x + w / 2 > b.left && x - w / 2 < b.right && y > b.top && y - h < b.bottom) || y - h < 4 || x - w / 2 < 4 || x + w / 2 > W - 4;
    let cx = ax, cy = ay - L0, vis = ax > 0 && ax < W && ay > 0 && ay < Hh, ok = false;
    for (const [ox, oy] of cand) { if (!clash(ax + ox, ay - oy)) { cx = ax + ox; cy = ay - oy; ok = true; break; } }
    if (!ok) vis = false;
    if (vis) placed.push({ x: cx, y: cy - h / 2, w, h });
    el.style.left = cx + 'px'; el.style.top = cy + 'px';
    el.style.opacity = vis ? 1 : 0; el.style.pointerEvents = vis ? 'auto' : 'none';
    if (vis) {
      const sel = S.selected?.g === s.g, col = sel ? '#1f6fae' : '#171c20';
      svg.push(`<line x1="${ax}" y1="${ay}" x2="${cx}" y2="${cy + 1}" stroke="${col}" stroke-width=".75" opacity=".8"/>`,
        `<circle cx="${ax}" cy="${ay}" r="${sel ? 9 : 6}" fill="none" stroke="${col}" stroke-width=".75" opacity=".55"/><circle cx="${ax}" cy="${ay}" r="1.6" fill="${col}"/>`);
    }
  }
  for (const [g, el] of annEls) if (!S.sites.some((s) => s.g === g)) { el.remove(); annEls.delete(g); }
  $('leaders').innerHTML = svg.join('');
  updateLabels(placed);
}
const labelEls = [];
function buildLabels() {
  for (const [n, lat, lon, big] of CITIES) {
    const [E, N] = toLV95(lat, lon);
    if (isNaN(heightAt(E, N))) continue;
    const el = document.createElement('div'); el.className = 'lbl lbl-city' + (big ? ' big' : ''); el.textContent = n;
    $('labels').appendChild(el); labelEls.push({ el, E, N, pri: big ? 2 : 1, minZ: big ? 0 : 2.0 });
  }
  for (const [n, lat, lon, big] of LAKES) {
    const [E, N] = toLV95(lat, lon);
    let best = null, bd = 9000;
    for (const L of lakeInfo) { const d = Math.hypot(L.E - E, L.N - N); if (d < bd && L.cells > 40) { bd = d; best = L; } }
    if (!best) continue;
    const el = document.createElement('div'); el.className = 'lbl lbl-lake'; el.textContent = n;
    $('labels').appendChild(el); labelEls.push({ el, E: best.E, N: best.N, pri: 1.5, minZ: big ? 0 : 1.6 });
  }
}
function updateLabels(annBoxes) {
  const W = canvas.clientWidth, Hh = canvas.clientHeight, placed = annBoxes.map((b) => ({ x: b.x, y: b.y, w: b.w + 10, h: b.h }));
  const blocks = uiRects();
  for (const L of labelEls.slice().sort((a, b) => b.pri - a.pri)) {
    pv.set(sx(L.E), S.sites.length ? liftAtPoint(L.E, L.N) + 0.01 : 0.01, sz(L.N)).project(camera);
    const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * Hh;
    const w = L.el.textContent.length * 7 + 14;
    let show = camera.zoom >= L.minZ && x > 10 && x < W - 60 && y > 10 && y < Hh - 10;
    if (show && placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < (p.h || 16) / 2 + 8)) show = false;
    if (show && blocks.some((b) => x + w > b.left && x - 10 < b.right && y > b.top - 6 && y < b.bottom + 6)) show = false;
    if (show) placed.push({ x, y, w, h: 16 });
    L.el.style.opacity = show ? 1 : 0;
    L.el.style.left = x + 'px'; L.el.style.top = y + 'px';
  }
}

// ------------------------------------------------------------------ selected glacier
let selLine = null;
function drawSelection() {
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine.material.dispose(); selLine = null; }
  const g = S.selected?.g; if (!g) return;
  const arr = [];
  for (const poly of g.coords) for (const ring of poly) {
    const pts = [];
    for (let i = 0; i < ring.length - 1; i++) {
      const [a, b] = ring[i], [c, d] = ring[i + 1], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 60));
      for (let k = 0; k < n; k++) pts.push([a + (c - a) * k / n, b + (d - b) * k / n]);
    }
    pts.push(ring[ring.length - 1]);
    for (let i = 0; i < pts.length - 1; i++) arr.push(sx(pts[i][0]), liftAtPoint(...pts[i]) / VK + 0.02, sz(pts[i][1]), sx(pts[i + 1][0]), liftAtPoint(...pts[i + 1]) / VK + 0.02, sz(pts[i + 1][1]));
  }
  selLine = lineSeg(arr, 0x1f6fae, 0.95);
  selLine.material.depthTest = false; selLine.renderOrder = 5; selLine.scale.y = VK;
  scene.add(selLine);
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
      <div class="row2"><div class="n">${fmt(hmean * r)} <small>m mean</small></div><div class="n">${fmtVol(vref * r)} <small>km³</small></div></div>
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
  const hits = ray.intersectObjects([...S.sites.map((s) => s.mesh).filter(Boolean), paper.plane], false);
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
  const tol = kmPerPx() * 1000 * 7;
  let best = null, bd = tol;
  for (const g of G) { const dd = Math.hypot(g.label[0] - E, g.label[1] - N); if (dd < bd) { bd = dd; best = g; } }
  return best;
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sph = new THREE.Spherical();
function flyTo(target, polar, azimuth, zoom, ms = 1600) {
  sph.setFromVector3(camera.position.clone().sub(controls.target));
  S.fly = { t0: performance.now(), ms, fT: controls.target.clone(), tT: target, fp: sph.phi, tp: polar, fa: sph.theta, ta: azimuth, fz: camera.zoom, tz: zoom };
}
function placeCamera(t, polar, az) { camera.position.copy(new THREE.Vector3().setFromSphericalCoords(CAM_D, Math.max(1e-4, polar), az).add(t)); controls.target.copy(t); }
const homeTarget = () => new THREE.Vector3(0, 0, 0);
function goHome(ms = 1600) { flyTo(homeTarget(), S.top ? 1e-4 : TILT, 0, 1, ms); }
function select(g) {
  if (!g) return;
  S.selected = { g };
  updateSites();
  const s = S.sites.find((x) => x.g === g) || S.sites.find((x) => covered(g, [x]));
  if (s && !s.built) { S.queue = [s, ...S.queue.filter((q) => q !== s)]; }
  renderDetail(g, Math.round(S.year));
  annKey = '';
  const site = s || siteSpec(g, false);
  const zoom = THREE.MathUtils.clamp(halfH0 / (site.r / 1000 * 1.25), 1.5, 30);
  sph.setFromVector3(camera.position.clone().sub(controls.target));
  flyTo(new THREE.Vector3(sx((g.bb[0] + g.bb[2]) / 2), 0, sz((g.bb[1] + g.bb[3]) / 2)), S.top ? 1e-4 : Math.max(0.55, Math.min(0.85, sph.phi)), S.top ? 0 : sph.theta, zoom);
  pendingSel = true;
}
let pendingSel = false;
function clearSelection() {
  S.selected = null; $('detail').hidden = true; annKey = '';
  drawSelection();
}
function setMode(m) {
  S.mode = m;
  const model = m === 'model';
  $('m-model').classList.toggle('on', model); $('m-meas').classList.toggle('on', !model);
  $('m-model').setAttribute('aria-pressed', model); $('m-meas').setAttribute('aria-pressed', !model);
  $('leg-model').hidden = !model; $('leg-meas').hidden = model;
  for (const s of S.sites) if (s.mesh) { const c = s.mesh.geometry.attributes.color; c.array.set(model ? s.mesh.geometry.userData.colM : s.mesh.geometry.userData.colD); c.needsUpdate = true; }
}
function setTop(top) {
  S.top = top;
  $('v-top').classList.toggle('on', top); $('v-persp').classList.toggle('on', !top);
  $('v-top').setAttribute('aria-pressed', top); $('v-persp').setAttribute('aria-pressed', !top);
  controls.mouseButtons.LEFT = top ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = top ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  controls.touches.ONE = top ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  flyTo(controls.target.clone(), top ? 1e-4 : TILT, top ? 0 : sph.setFromVector3(camera.position.clone().sub(controls.target)).theta, camera.zoom, 1100);
}
function zoomBy(f) {
  sph.setFromVector3(camera.position.clone().sub(controls.target));
  flyTo(controls.target.clone(), sph.phi, sph.theta, THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom), 600);
}
function wire() {
  $('m-model').onclick = () => setMode('model');
  $('m-meas').onclick = () => setMode('meas');
  $('v-persp').onclick = () => setTop(false);
  $('v-top').onclick = () => setTop(true);
  $('zin').onclick = () => zoomBy(1.7); $('zout').onclick = () => zoomBy(1 / 1.7);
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
    tip.style.left = (e.clientX - rc.left) + 'px'; tip.hidden = false;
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
    if (e.key === 'Escape') { clearSelection(); $('sources').hidden = true; }
    if (e.target.type === 'range') return;
    if (e.key === 'ArrowLeft') { setPlaying(false); setYear(Math.round(S.target) - 1); }
    if (e.key === 'ArrowRight') { setPlaying(false); setYear(Math.round(S.target) + 1); }
    if (e.key === 'r' && !e.metaKey && !e.ctrlKey) { clearSelection(); goHome(1600); }
  });
  window.addEventListener('resize', resize);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  if (T) fit();
  if (MB) drawTimeline();
}
function drawRamps() {
  const a = $('ramp-model').getContext('2d'), b = $('ramp-meas').getContext('2d'), c = new THREE.Color();
  const thin = new THREE.Color(0.80, 0.92, 0.98), deep = new THREE.Color(0.13, 0.46, 0.80);
  for (let i = 0; i < 200; i++) {
    const ab = 1 - Math.exp(-(i / 199 * 600) / 110);
    c.copy(thin).lerp(deep, ab); a.fillStyle = `rgb(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0})`; a.fillRect(i, 0, 1, 6);
    measColor(i / 199 * 650, c); b.fillStyle = `#${c.getHexString()}`; b.fillRect(i, 0, 1, 6);
  }
}

// ------------------------------------------------------------------ loop
let last = performance.now(), lt = 0, siteT = 0;
const vdir = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  timeU.value += dt;
  if (S.fly) {
    const f = S.fly, k = Math.min(1, (now - f.t0) / f.ms), e = ease(k);
    const t = f.fT.clone().lerp(f.tT, e);
    placeCamera(t, f.fp + (f.tp - f.fp) * e, f.fa + (f.ta - f.fa) * e);
    camera.zoom = f.fz * Math.pow(f.tz / f.fz, e); camera.updateProjectionMatrix();
    if (k >= 1) S.fly = null;
  }
  if (S.playing) { S.target = Math.min(Y1, S.target + dt * 8); if (S.target >= Y1) setPlaying(false); S.year = S.target; }
  else S.year += (S.target - S.year) * Math.min(1, dt * 6);
  if (Math.abs(S.target - S.year) < 0.002) S.year = S.target;
  updateRatios(S.year);
  const vk = veAt(camera.zoom) / VE;
  if (Math.abs(vk - VK) > 0.002) {
    VK = vk; kU.value = vk;
    for (const s of S.sites) { if (s.mesh) s.mesh.scale.y = vk; if (s.ice) s.ice.scale.y = s.ghost.scale.y = vk; }
    if (selLine) selLine.scale.y = vk;
    $('ve').textContent = fmt(veAt(camera.zoom), 1);
  }
  const model = S.mode === 'model';
  carveU.value += ((model ? 1 : 0) - carveU.value) * Math.min(1, dt * 4);
  iceOnU.value += ((model ? 1 : 0) - iceOnU.value) * Math.min(1, dt * 4);
  const yr = Math.round(S.year);
  if (yr !== S.shownYear) { S.shownYear = yr; renderYear(yr); } else drawCursor(yr);
  if (!S.fly) controls.update();
  // progressive reveal + one sculpture build per frame
  if ((siteT += dt) > 0.35 && !S.fly) { siteT = 0; updateSites(); }
  if (S.queue.length) {
    buildSite(S.queue.shift());
    if (!S.queue.length && S.selected) drawSelection();
  } else if (pendingSel && !S.fly) { pendingSel = false; drawSelection(); }
  // sun shadows follow the visible area
  const t = controls.target, ext = THREE.MathUtils.clamp(halfH0 * camera.right / camera.top / camera.zoom * 1.25, 8, 260);
  const sc = sun.shadow.camera;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = ext * 6 + 60;
  sc.updateProjectionMatrix();
  sun.position.copy(t).addScaledVector(SUN_DIR, ext * 3 + 30); sun.target.position.copy(t);
  camera.getWorldDirection(vdir); viewU.value.copy(vdir).negate();
  renderer.render(scene, camera);
  if (++lt % 2 === 0) updateAnns(yr);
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
    GA = G.slice().sort((a, b) => b.p.area_km2 - a.p.area_km2);
    Hc = new Map(); Cc = new Map();
    for (let i = 0; i < iceCells.length; i += 5) { const k = key(iceCells[i], iceCells[i + 1]); Hc.set(k, iceCells[i + 2] / 10); Cc.set(k, iceCells[i + 4] >> 2); }
    const tc = new Int16Array(thb); thMap = new Map();
    for (let i = 0; i < tc.length; i += 4) { const kind = tc[i + 3] & 3; if (kind !== 1) thMap.set(key(tc[i], tc[i + 1]), [tc[i + 2] / 10, kind]); }
    $('load-txt').textContent = 'Tracing lakes and rivers from the relief…'; await tick();
    computeLakes();
    const hydro = computeRivers();
    $('load-bar').style.width = '80%'; $('load-txt').textContent = 'Printing the map…'; await tick();
    resize();
    buildPaper(border, hydro);
    ICE.catchments.forEach((c, i) => { ghostU.value[i] = catRatio(i, Y0); });
    $('load-bar').style.width = '90%'; $('load-txt').textContent = 'Raising the glaciers…'; await tick();
    placeCamera(homeTarget(), TILT, 0); camera.zoom = 1; camera.updateProjectionMatrix();
    updateSites();
    while (S.queue.length) buildSite(S.queue.shift());
    $('ve').textContent = fmt(veAt(1), 1); $('ve2').textContent = `${VE} close up, up to ×${fmt(veAt(0.75), 0)} on the overview`;
    buildLabels();
    drawRamps();
    wire();
    drawTimeline();
    placeCamera(homeTarget(), 0.25, -0.25); camera.zoom = 0.85; camera.updateProjectionMatrix();
    goHome(2600);
    renderYear(Y1); S.shownYear = Y1;
    requestAnimationFrame(frame);
    $('loading').classList.add('done');
    window.__atlas = { S, G, select, setYear, setPlaying, setMode, setTop, camera, controls, lakeInfo, zoomBy, goHome };
  } catch (err) {
    console.error(err);
    $('load-txt').textContent = location.protocol === 'file:' ? 'Open this page with Live Server: browsers block the data files on file://' : 'Could not load the map: ' + err.message;
  }
})();
