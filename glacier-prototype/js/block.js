// Glacier blocks (block.html?g=aletsch|gorner|fiescher|unteraar|rhone): one cut-out block of swissALTI3D relief around a glacier,
// on black, with the modelled ice of each year 1915-2026.
//
// Data (all already in data-web/, nothing new):
//   alti3d/L0/*.bin             swissALTI3D 2 m as 25 m means (uint16 dm, 8 km tiles, rows north -> south)
//   terrain_200m_i16.bin        DHM200, only for ice cells outside the block (their height for the melt model)
//   glaciers_sgi2023.geojson    SGI 2023 outlines, names, areas, label points
//   ice_model.json / _bin       reference ice thickness 2023 per 100 m cell (GLAMOS + volume-area), per glacier
//   massbalance_swisswide.json  GLAMOS volume per year and catchment
// Ice of a year: each glacier keeps V_ref * V_catchment(year) / V_catchment(2023); the change is spread by
// elevation with the Huss et al. (2010) delta-h curves, the same model as the main map (js/realmap.js).
// Coordinates LV95; scene units 1 = 1 km; x = east, -z = north, y = height * VE.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const DATA = 'data-web/';
const VE = 1.5;
// the five blocks: each inside its downloaded 2 m area (tools/download_glacier_areas.py), about 1 km around the
// SGI 2023 outline, edges on the 100 m ice grid. lift = leader length scale, az = view direction.
export const BLOCKS = {
  aletsch:  { n: '01', short: 'Aletsch',  sgi: 'B36-26',  E0: 2635000, E1: 2653000, N0: 1138500, N1: 1158500, az: 0.72 },
  gorner:   { n: '02', short: 'Gorner',   sgi: 'B56-07',  E0: 2623000, E1: 2636000, N0: 1085000, N1: 1094000, az: -2.45 },
  fiescher: { n: '03', short: 'Fiescher', sgi: 'B40-07',  E0: 2646500, E1: 2659000, N0: 1144000, N1: 1157500, az: 0.45 },
  unteraar: { n: '04', short: 'Unteraar', sgi: 'A54g-11', E0: 2650500, E1: 2663500, N0: 1152500, N1: 1163500, az: 1.25 },
  rhone:    { n: '05', short: 'Rhone',    sgi: 'B43-03',  E0: 2670000, E1: 2677000, N0: 1158000, N1: 1169000, az: 0.35 },
};
const KEY = BLOCKS[new URLSearchParams(location.search).get('g')] ? new URLSearchParams(location.search).get('g') : 'aletsch';
const B = BLOCKS[KEY];
const { E0, E1, N0, N1 } = B;
const SIZE = Math.max(E1 - E0, N1 - N0) / 1000;                     // km, for camera and leader lengths
const CELL = 25;
const NX = (E1 - E0) / CELL, NY = (N1 - N0) / CELL;               // 720 x 800 relief cells
const IC = 100, TX = (E1 - E0) / IC, TY = (N1 - N0) / IC;           // ice grid 180 x 200
const EC = (E0 + E1) / 2, NC = (N0 + N1) / 2;
const Y0 = 1915, Y1 = 2026, REF = 2023;
const SUN = new THREE.Vector3(-0.62, 0.62, -0.48).normalize();     // light from the north-west, as on Swiss maps

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const sx = (E) => (E - EC) / 1000;
const sz = (N) => -(N - NC) / 1000;

async function bin(url, T) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return new T(await r.arrayBuffer()); }
async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }

// ------------------------------------------------------------------ relief of the block (25 m)
async function loadRelief() {
  const Z = new Float32Array(NX * NY).fill(NaN);
  const jobs = [];
  for (let ek = Math.floor(E0 / 8000) * 8; ek * 1000 < E1; ek += 8)
    for (let nk = Math.floor(N0 / 8000) * 8; nk * 1000 < N1; nk += 8) jobs.push([ek, nk]);
  await Promise.all(jobs.map(async ([ek, nk]) => {
    let a;
    try { a = await bin(`${DATA}alti3d/L0/${ek}_${nk}.bin`, Uint16Array); } catch (e) { return; }
    const per = 320, top = (nk + 8) * 1000, west = ek * 1000;
    for (let r = 0; r < per; r++) {
      const N = top - (r + 0.5) * CELL;
      const j = Math.floor((N1 - N) / CELL);
      if (j < 0 || j >= NY) continue;
      for (let c = 0; c < per; c++) {
        const E = west + (c + 0.5) * CELL;
        const i = Math.floor((E - E0) / CELL);
        if (i < 0 || i >= NX) continue;
        const v = a[r * per + c];
        if (v) Z[j * NX + i] = v / 10;
      }
    }
  }));
  // cells without data stay NaN (swissALTI3D ends at the Swiss border, e.g. south of Gorner): init() cuts the block there
  return Z;
}

// ------------------------------------------------------------------ ice model
function hussDh(hr, area) {
  const [a, b, c, gm] = area > 20 ? [-0.02, 0.12, 0, 6] : area > 5 ? [-0.05, 0.19, 0.01, 4] : [-0.30, 0.60, 0.09, 2];
  const x = hr + a;
  return Math.max(0.01, Math.min(1, Math.sign(x) * Math.pow(Math.abs(x), gm) + b * x + c));
}

async function loadIce(Z, sgi) {
  const [meta, rec, mb, man] = await Promise.all([
    json(`${DATA}ice_model.json`), bin(`${DATA}ice_model_100m_i16.bin`, Int16Array),
    json(`${DATA}massbalance_swisswide.json`), json(`${DATA}manifest.json`),
  ]);
  const T = man.terrain;
  const dhm = await bin(`${DATA}${T.file}`, Int16Array);
  const coarse = (E, N) => {
    const c = Math.round((E - T.x_first_centre) / T.cell_m), r = Math.round((T.y_first_centre - N) / T.cell_m);
    const v = c >= 0 && c < T.nx && r >= 0 && r < T.ny ? dhm[r * T.nx + c] : T.nodata;
    return v === T.nodata ? NaN : v;
  };
  const heightAt = (E, N) => {
    const i = Math.floor((E - E0) / CELL), j = Math.floor((N1 - N) / CELL);
    return i >= 0 && i < NX && j >= 0 && j < NY ? Z[j * NX + i] : coarse(E, N);
  };
  const [gx0, gy0] = meta.grid_origin_lv95, C = meta.cell_m;
  const inBlock = new Set();
  for (let k = 0; k < rec.length; k += 5) {
    const E = gx0 + (rec[k] + 0.5) * C, N = gy0 + (rec[k + 1] + 0.5) * C;
    if (E > E0 && E < E1 && N > N0 && N < N1) inBlock.add(rec[k + 3]);
  }
  const byIdx = new Map(sgi.features.map((f) => [f.properties.idx, f.properties]));
  const glaciers = new Map();
  for (let k = 0; k < rec.length; k += 5) {
    const gi = rec[k + 3];
    if (!inBlock.has(gi)) continue;
    const E = gx0 + (rec[k] + 0.5) * C, N = gy0 + (rec[k + 1] + 0.5) * C;
    let g = glaciers.get(gi);
    if (!g) {
      const p = byIdx.get(gi) || {};
      const catName = meta.catchments[meta.glaciers[gi][0]];
      g = { gi, p, area: p.area_km2 || 0.1, series: mb.catchments[catName], cells: [] };
      glaciers.set(gi, g);
    }
    const z = heightAt(E, N);
    const ti = Math.floor((E - E0) / IC), tj = Math.floor((N - N0) / IC);
    g.cells.push({ H: rec[k + 2] / 10, z: Number.isNaN(z) ? 2500 : z, t: ti >= 0 && ti < TX && tj >= 0 && tj < TY ? tj * TX + ti : -1, E, N });
  }
  for (const g of glaciers.values()) {
    let zmin = Infinity, zmax = -Infinity;
    for (const c of g.cells) { zmin = Math.min(zmin, c.z); zmax = Math.max(zmax, c.z); }
    let V = 0, D = 0, smax = 0;
    for (const c of g.cells) {
      c.dh = hussDh(zmax > zmin ? (zmax - c.z) / (zmax - zmin) : 1, g.area);
      V += c.H; D += c.dh; smax = Math.max(smax, c.H / c.dh);
    }
    Object.assign(g, { V, D, smax });
    const row = (y) => g.series.find((r) => r[0] === y);
    g.vref = row(REF)[3];
  }
  return { glaciers, cellArea: C * C };
}

// catchment volume of a (fractional) year, linear between the yearly GLAMOS values
function catVol(series, y) {
  const a = Math.max(Y0, Math.min(Y1, Math.floor(y))), b = Math.min(Y1, a + 1), f = Math.max(0, Math.min(1, y - a));
  const va = series[a - series[0][0]][3], vb = series[b - series[0][0]][3];
  return va + (vb - va) * f;
}

// thickness of every cell in year y -> fills c.h ; returns nothing
function iceOfYear(ICE, y) {
  for (const g of ICE.glaciers.values()) {
    const r = catVol(g.series, y) / g.vref;
    if (r >= 1) {
      const k = g.D > 0 ? (r - 1) * g.V / g.D : 0;
      for (const c of g.cells) c.h = c.H + k * c.dh;
      continue;
    }
    const target = r * g.V;
    let lo = 0, hi = g.smax;
    for (let it = 0; it < 40; it++) {
      const s = (lo + hi) / 2;
      let v = 0;
      for (const c of g.cells) { const h = c.H - s * c.dh; if (h > 0) v += h; }
      if (v > target) lo = s; else hi = s;
    }
    const s = (lo + hi) / 2;
    for (const c of g.cells) c.h = Math.max(0, c.H - s * c.dh);
  }
}

// ------------------------------------------------------------------ scene
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(0x000000, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = 1.38;
controls.minDistance = 12;
controls.maxDistance = 120;
controls.enablePan = false;

const U = {
  uZ: { value: null }, uT: { value: null }, uM: { value: null }, uD: { value: null },
  uVE: { value: VE }, uSun: { value: SUN }, uBase: { value: 0 },
  uTex: { value: new THREE.Vector2(1 / NX, 1 / NY) }, uSize: { value: new THREE.Vector2((E1 - E0) / 1000, (N1 - N0) / 1000) },
};

const HEIGHT_GLSL = /* glsl */`
  uniform sampler2D uZ, uT, uM;
  uniform float uVE;
  uniform vec2 uTex, uSize;
  // surface height (m) at block uv: 2 m relief (25 m means) + modelled change of ice thickness since 2023,
  // only inside the SGI 2023 outline
  float hAt(vec2 uv) {
    uv = clamp(uv, uTex * 0.5, 1.0 - uTex * 0.5);
    float m = texture2D(uM, uv).r;
    return texture2D(uZ, uv).r + texture2D(uT, uv).r * m;
  }
`;

const surfVS = /* glsl */`
  ${HEIGHT_GLSL}
  varying vec3 vN;
  varying vec2 vUv;
  varying float vH;
  void main() {
    vUv = uv;
    float h = hAt(uv);
    vec2 d = uTex;
    float hx = hAt(uv + vec2(d.x, 0.0)) - hAt(uv - vec2(d.x, 0.0));
    float hy = hAt(uv + vec2(0.0, d.y)) - hAt(uv - vec2(0.0, d.y));
    // x east, z south: dh/dx over 2 cells, dh/dz = -dh/dN
    float cx = 2.0 * d.x * uSize.x * 1000.0, cy = 2.0 * d.y * uSize.y * 1000.0;
    vN = normalize(vec3(-hx / cx * uVE, 1.0, hy / cy * uVE));
    vH = h;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, h * 0.001 * uVE, position.z, 1.0);
  }
`;
const surfFS = /* glsl */`
  uniform sampler2D uT, uM, uD;
  uniform vec3 uSun;
  uniform float uBase;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vH;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vN);
    float dif = max(dot(n, uSun), 0.0);
    float sky = 0.5 + 0.5 * n.y;
    float m = texture2D(uM, vUv).r;
    float hy = texture2D(uT, vUv).g;                       // modelled ice thickness of the year (m)
    float ice = m * smoothstep(0.5, 6.0, hy);
    float slope = 1.0 - n.y;
    // matte model: rock mid grey, a little darker when steep; ice near white with a cool cast
    vec3 rock = vec3(0.47, 0.47, 0.46) * (1.0 - 0.25 * smoothstep(0.25, 0.65, slope));
    rock *= 0.92 + 0.10 * smoothstep(1400.0, 3600.0, vH);
    vec3 icec = mix(vec3(0.80, 0.83, 0.86), vec3(0.96, 0.97, 0.98), smoothstep(0.0, 180.0, hy));
    vec3 alb = mix(rock, icec, ice);
    vec3 col = alb * (0.14 + 0.92 * dif + 0.26 * sky);
    // where the relief data end (Swiss border): the cut face, as on the side walls
    if (texture2D(uD, vUv).r < 0.98) {
      float f = abs(fract(vH / 250.0) - 0.5), w = fwidth(vH / 250.0);
      vec3 wc = vec3(0.30, 0.30, 0.295) * (0.35 + 0.65 * dif);
      wc = mix(wc, wc * 0.62, 1.0 - smoothstep(0.0, w * 1.5, 0.5 - f));
      col = wc * (0.78 + 0.22 * smoothstep(uBase, uBase + 1200.0, vH));
    }
    col += (hash(gl_FragCoord.xy) - 0.5) * 0.018;          // film grain against banding
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.92)), 1.0);
  }
`;

const wallVS = /* glsl */`
  ${HEIGHT_GLSL}
  uniform float uBase;
  attribute float aTop;
  attribute vec3 aNorm;
  varying float vH;
  varying vec3 vN;
  void main() {
    float h = mix(uBase, hAt(uv), aTop);
    vH = h;
    vN = aNorm;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, h * 0.001 * uVE, position.z, 1.0);
  }
`;
const wallFS = /* glsl */`
  uniform vec3 uSun;
  uniform float uBase;
  varying float vH;
  varying vec3 vN;
  void main() {
    float dif = max(dot(normalize(vN), uSun), 0.0);
    vec3 col = vec3(0.30, 0.30, 0.295) * (0.35 + 0.65 * dif);
    // contour strata every 250 m of height, like the cut edge of a layered model
    float f = abs(fract(vH / 250.0) - 0.5);
    float w = fwidth(vH / 250.0);
    float line = 1.0 - smoothstep(0.0, w * 1.5, 0.5 - f);
    col = mix(col, col * 0.62, line);
    col *= 0.78 + 0.22 * smoothstep(uBase, uBase + 1200.0, vH);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildSurface() {
  const pos = new Float32Array(NX * NY * 3), uv = new Float32Array(NX * NY * 2);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const v = j * NX + i, E = E0 + (i + 0.5) * CELL, N = N1 - (j + 0.5) * CELL;
    pos[v * 3] = sx(E); pos[v * 3 + 2] = sz(N);
    uv[v * 2] = (E - E0) / (E1 - E0); uv[v * 2 + 1] = (N - N0) / (N1 - N0);
  }
  const idx = new Uint32Array((NX - 1) * (NY - 1) * 6);
  let k = 0;
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 20);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: surfVS, fragmentShader: surfFS, uniforms: U }));
  mesh.frustumCulled = false;
  scene.add(mesh);
}

function buildWalls() {
  // the four cut faces: one strip of (top, bottom) pairs along each edge, plus the floor
  const P = [], UV = [], TOP = [], NRM = [], I = [];
  const edge = (pts, n) => {
    const s = P.length / 3;
    for (const [E, N] of pts) {
      const u = (E - E0) / (E1 - E0), v = (N - N0) / (N1 - N0);
      for (const t of [1, 0]) { P.push(sx(E), 0, sz(N)); UV.push(u, v); TOP.push(t); NRM.push(...n); }
    }
    for (let q = 0; q < pts.length - 1; q++) {
      const a = s + q * 2, b = a + 1, c = a + 2, d = a + 3;
      I.push(a, b, c, c, b, d);
    }
  };
  const along = (n, f) => Array.from({ length: n }, (_, q) => f(q));
  const xs = along(NX, (i) => E0 + (i + 0.5) * CELL), ys = along(NY, (j) => N0 + (j + 0.5) * CELL);
  edge(xs.map((E) => [E, ys[0]]), [0, 0, 1]);              // south face
  edge(xs.map((E) => [E, ys[NY - 1]]), [0, 0, -1]);        // north face
  edge(ys.map((N) => [xs[0], N]), [-1, 0, 0]);             // west face
  edge(ys.map((N) => [xs[NX - 1], N]), [1, 0, 0]);         // east face
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('aTop', new THREE.Float32BufferAttribute(TOP, 1));
  g.setAttribute('aNorm', new THREE.Float32BufferAttribute(NRM, 3));
  g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: wallVS, fragmentShader: wallFS, uniforms: U, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  scene.add(m);
  // floor
  const fl = new THREE.Mesh(new THREE.PlaneGeometry((E1 - E0) / 1000, (N1 - N0) / 1000), new THREE.MeshBasicMaterial({ color: 0x0b0b0b, side: THREE.DoubleSide }));
  fl.rotation.x = -Math.PI / 2;
  fl.position.y = U.uBase.value * 0.001 * VE - 0.001;
  scene.add(fl);
}

function outlineMask(sgi) {
  const cv = document.createElement('canvas');
  cv.width = NX; cv.height = NY;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#000'; cx.fillRect(0, 0, NX, NY);
  cx.fillStyle = '#fff';
  for (const f of sgi.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      let hit = false;
      for (const [E, N] of poly[0]) if (E > E0 - 500 && E < E1 + 500 && N > N0 - 500 && N < N1 + 500) { hit = true; break; }
      if (!hit) continue;
      cx.beginPath();
      for (const ring of poly) ring.forEach(([E, N], q) => {
        const x = (E - E0) / CELL, y = (N1 - N) / CELL;
        if (q) cx.lineTo(x, y); else cx.moveTo(x, y);
      });
      cx.closePath();
      cx.fill('evenodd');
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

// ------------------------------------------------------------------ labels with leader lines
const LABELS = [];
const svg = $('leads');
function addLabel(o) {
  const el = document.createElement('div');
  el.className = 'lab' + (o.dim ? ' dim' : '');
  el.innerHTML = '<b></b><span></span>';
  $('labels').appendChild(el);
  const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '2');
  svg.append(ln, dot);
  LABELS.push(Object.assign(o, { el, ln, dot }));
}
const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
function drawLabels() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const placed = [];
  for (const L of LABELS) {
    if (!L.show) { L.el.style.opacity = 0; L.ln.style.opacity = 0; L.dot.style.opacity = 0; continue; }
    const y = L.h * 0.001 * VE;
    v3.set(sx(L.E), y, sz(L.N)).project(camera);
    v3b.set(sx(L.E), y + L.lift, sz(L.N)).project(camera);
    const ax = (v3.x * 0.5 + 0.5) * W, ay = (-v3.y * 0.5 + 0.5) * H;
    let tx = (v3b.x * 0.5 + 0.5) * W, ty = (-v3b.y * 0.5 + 0.5) * H;
    // the line stays vertical in the world; a label that would cover one placed before rises further
    const dx = ay !== ty ? (tx - ax) / (ay - ty) : 0;
    const w = Math.max(L.title.length * 7.9, L.sub.length * 5.6) + 14, h = 34;
    for (let k = 0; k < 40; k++) {
      const l = tx - w / 2, t = ty - h;
      if (!placed.some((r) => l < r.l + r.w && l + w > r.l && t < r.t + r.h && t + h > r.t)) break;
      ty -= 12; tx = ax + dx * (ay - ty);
    }
    placed.push({ l: tx - w / 2, t: ty - h, w, h });
    const vis = v3.z < 1 && ty > 150 && ty < H - 130 && tx > 30 && tx < W - 30 ? 1 : 0;
    L.ln.setAttribute('x1', ax); L.ln.setAttribute('y1', ay); L.ln.setAttribute('x2', tx); L.ln.setAttribute('y2', ty);
    L.dot.setAttribute('cx', ax); L.dot.setAttribute('cy', ay);
    L.el.style.left = `${tx}px`; L.el.style.top = `${ty}px`;
    L.el.style.opacity = vis; L.ln.style.opacity = vis; L.dot.style.opacity = vis;
    L.el.querySelector('b').textContent = L.title;
    L.el.querySelector('span').textContent = L.sub;
  }
}

// ------------------------------------------------------------------ year
const S = { year: Y1, play: null, base1915: 0, ICE: null, tex: null, texData: null, Z: null, main: null, tongue: null };

function setYear(y) {
  S.year = y;
  const ICE = S.ICE;
  iceOfYear(ICE, y);
  const d = S.texData;
  d.fill(0);
  const half = THREE.DataUtils.toHalfFloat;
  const acc = new Float32Array(TX * TY * 2);
  let vol = 0;
  for (const g of ICE.glaciers.values()) for (const c of g.cells) {
    if (c.t < 0) continue;
    acc[c.t * 2] += c.h - c.H;
    acc[c.t * 2 + 1] += c.h;
    vol += c.h;
  }
  for (let q = 0; q < TX * TY * 2; q++) d[q] = half(acc[q]);
  S.tex.needsUpdate = true;
  const km3 = vol * ICE.cellArea / 1e9;
  if (!S.base1915) S.base1915 = km3;
  // the block's glacier on its own, and its lowest ice of the year
  const A = S.main;
  let va = 0, low = null;
  for (const c of A.cells) { va += c.h; if (c.h > 1 && (!low || c.z < low.z)) low = c; }
  const yi = Math.round(y);
  $('year').textContent = yi;
  $('slider').value = yi;
  $('r-vol').textContent = fmt(km3, 1);
  const pct = Math.round((km3 / S.base1915 - 1) * 100);
  $('r-line').innerHTML = (yi === Y0 ? 'the reference year' : `<b>${pct <= 0 ? '−' : '+'}${Math.abs(pct)}%</b> since 1915`)
    + `<br>${A.p.name}: ${fmt(va * ICE.cellArea / 1e9, 1)} km³`;
  // the tongue only from 2023 on: older outlines are not in the data, so before 2023 the model cannot place it
  if (S.tongue) {
    S.tongue.show = !!low && y >= REF;
    if (S.tongue.show) Object.assign(S.tongue, { E: low.E, N: low.N, h: surfaceAt(low.E, low.N), title: `${fmt(Math.round(low.z))} m`, sub: `lowest ice of ${B.short}, ${yi} (model)` });
  }
  for (const L of LABELS) if (L.glacier) L.h = surfaceAt(L.E, L.N);
}

function surfaceAt(E, N) {
  const i = Math.max(0, Math.min(NX - 1, Math.floor((E - E0) / CELL))), j = Math.max(0, Math.min(NY - 1, Math.floor((N1 - N) / CELL)));
  const ti = Math.floor((E - E0) / IC), tj = Math.floor((N - N0) / IC);
  let dz = 0;
  if (ti >= 0 && ti < TX && tj >= 0 && tj < TY) dz = THREE.DataUtils.fromHalfFloat(S.texData[(tj * TX + ti) * 2]);
  return S.Z[j * NX + i] + dz;
}

function playToggle() {
  if (S.play) { cancelAnimationFrame(S.play.raf); S.play = null; $('play').classList.remove('on'); $('play').firstElementChild.textContent = '▶'; return; }
  const from = S.year >= Y1 ? Y0 : S.year;
  const t0 = performance.now(), ms = (Y1 - from) * 110;
  $('play').classList.add('on'); $('play').firstElementChild.textContent = '❚❚';
  const step = (t) => {
    const f = Math.min(1, (t - t0) / ms);
    setYear(from + (Y1 - from) * f);
    if (f < 1) S.play.raf = requestAnimationFrame(step); else playToggle();
  };
  S.play = { raf: requestAnimationFrame(step) };
}

// ------------------------------------------------------------------ start
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

async function init() {
  const sgi = await json(`${DATA}glaciers_sgi2023.geojson`);
  const Z = await loadRelief();
  S.Z = Z;
  let zmin = Infinity, zmax = -Infinity, top = null;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const z = Z[j * NX + i];
    if (z < zmin) zmin = z;
    if (z > zmax) { zmax = z; top = { E: E0 + (i + 0.5) * CELL, N: N1 - (j + 0.5) * CELL, z }; }
  }
  U.uBase.value = Math.floor((zmin - 500) / 100) * 100;
  // no data (outside Switzerland): the block is cut down to its floor there, and the cut is drawn like the side walls
  const valid = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const q = j * NX + i;
    if (Number.isNaN(Z[q])) Z[q] = U.uBase.value; else valid[(NY - 1 - j) * NX + i] = 255;
  }
  const dt = new THREE.DataTexture(valid, NX, NY, THREE.RedFormat, THREE.UnsignedByteType);
  dt.minFilter = dt.magFilter = THREE.LinearFilter;
  dt.needsUpdate = true;
  U.uD.value = dt;
  const zt = new THREE.DataTexture(Z, NX, NY, THREE.RedFormat, THREE.FloatType);
  zt.flipY = false;
  // rows of Z run north -> south, the texture's v runs south -> north: flip the data once
  const Zf = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++) Zf.set(Z.subarray(j * NX, (j + 1) * NX), (NY - 1 - j) * NX);
  zt.image.data = Zf;
  zt.minFilter = zt.magFilter = THREE.NearestFilter;
  zt.needsUpdate = true;
  U.uZ.value = zt;
  U.uM.value = outlineMask(sgi);

  S.ICE = await loadIce(Z, sgi);
  const mainP = sgi.features.find((f) => f.properties.sgi === B.sgi).properties;
  S.main = S.ICE.glaciers.get(mainP.idx);
  S.texData = new Uint16Array(TX * TY * 2);
  S.tex = new THREE.DataTexture(S.texData, TX, TY, THREE.RGFormat, THREE.HalfFloatType);
  S.tex.minFilter = S.tex.magFilter = THREE.LinearFilter;
  S.tex.needsUpdate = true;
  U.uT.value = S.tex;

  buildSurface();
  buildWalls();

  // labels: the five largest SGI glaciers whose label point lies in the block, the highest point, the tongue
  const k = SIZE / 20;
  const big = [mainP].concat(sgi.features.map((f) => f.properties)
    .filter((p) => p !== mainP && p.label && p.label[0] > E0 + 600 && p.label[0] < E1 - 600 && p.label[1] > N0 + 600 && p.label[1] < N1 - 600 && p.area_km2 >= 1)
    .sort((a, b) => b.area_km2 - a.area_km2).slice(0, 4));
  big.forEach((p, q) => addLabel({
    glacier: true, show: true, E: p.label[0], N: p.label[1], h: 0, lift: (q === 0 ? 4.6 : 2.6 + 0.5 * (q % 3)) * k, dim: q > 0,
    title: `0${q + 1}  ${p.name}`, sub: `${fmt(p.area_km2, 1)} km² · SGI 2023`,
  }));
  addLabel({ show: true, E: top.E, N: top.N, h: top.z, lift: 2.2 * k, dim: true, title: `${fmt(Math.round(top.z))} m`, sub: 'highest point of the block' });
  S.tongue = { show: false, E: 0, N: 0, h: 0, lift: 1.6 * k, dim: true, title: '', sub: '' };
  addLabel(S.tongue);

  // base year first (for the % change), then the year asked for by the map (block.html?year=1973), else today
  setYear(Y0);
  const qy = +new URLSearchParams(location.search).get('year');
  setYear(qy >= Y0 && qy <= Y1 ? Math.round(qy) : Y1);
  // back to the main map, on this glacier and in the year shown here
  $('back').addEventListener('click', (e) => { e.currentTarget.href = `index.html?glacier=${B.sgi}&year=${Math.round(S.year)}`; });
  // the five blocks as one series: 01 Aletsch ... 05 Rhone, in the same year
  $('series').innerHTML = Object.entries(BLOCKS).map(([key, b]) =>
    `<a href="block.html?g=${key}" data-g="${key}"${key === KEY ? ' aria-current="page"' : ''}><i>${b.n}</i>${b.short}</a>`).join('');
  $('series').addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) a.href = `block.html?g=${a.dataset.g}&year=${Math.round(S.year)}`; });
  $('kicker').innerHTML = `Swiss glaciers 1915–2026 &nbsp;/&nbsp; ${B.n}`;
  $('name').textContent = B.short;
  document.title = `${B.short} · one block of ice, 1915–2026`;
  canvas.setAttribute('aria-label', `3D block of relief around the ${mainP.name}`);
  $('lead').textContent = `${mainP.name}: ${fmt(mainP.area_km2, 1)} km², ${fmt(mainP.length_km, 1)} km long, ${fmt(mainP.masl_min)}–${fmt(mainP.masl_max)} m (SGI 2023).`;

  $('dims').textContent = `${(E1 - E0) / 1000} × ${(N1 - N0) / 1000} km, heights ${fmt(Math.round(zmin))}–${fmt(Math.round(zmax))} m`;
  $('slider').addEventListener('input', (e) => { if (S.play) playToggle(); setYear(+e.target.value); });
  $('play').addEventListener('click', playToggle);
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); playToggle(); } });
  const ticks = $('slider').parentElement.querySelectorAll('.ticks span');
  ticks.forEach((s) => { s.style.left = `${((+s.textContent - Y0) / (Y1 - Y0)) * 100}%`; });

  // view: from the south-east, a little above, the whole block in frame
  controls.target.set(0, (zmin + zmax) * 0.5 * 0.001 * VE * 0.7, 0);
  camera.position.copy(new THREE.Vector3().setFromSphericalCoords(58 * SIZE / 20, 0.98, B.az).add(controls.target));
  controls.minDistance = 12 * SIZE / 20;
  controls.maxDistance = 120 * SIZE / 20;
  controls.update();

  resize();
  window.addEventListener('resize', resize);
  const frame = () => {
    controls.update();
    renderer.render(scene, camera);
    drawLabels();
    requestAnimationFrame(frame);
  };
  frame();
  $('loading').classList.add('done');
}

init().catch((e) => { console.error(e); $('loading').textContent = 'Could not load the data: ' + e.message; });
