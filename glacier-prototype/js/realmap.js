// Real-data glacier map (Three.js) - light cinematic version: white rock, ice-blue glaciers.
// Every input comes from ../data-web, produced by tools/prepare_data.py from
// the original swisstopo / GLAMOS files. Coordinates: LV95 (EPSG:2056).
// Scene units: 1 unit = 1 km; x = east, -z = north, y = elevation x VE.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const VE = 2.0;                       // vertical exaggeration (relief and ice alike): enough to read the form, close to natural proportions
// low raking light from the west (about 22 degrees high): long shadows to the east carve the
// ridges and valleys; the camera looks from the south-south-west, so the light comes from the side
const SUN = new THREE.Vector3(-0.90, 0.40, 0.14).normalize();
const SUN_GLSL = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
const DATA = 'data-web/';
// theme: dark grey (default) or light; set on <body> by the inline script in index.html
// (?theme=light / ?theme=dark, remembered in localStorage)
const DARK = document.body.classList.contains('dark');
// embed mode (story.html): the map is a live background, driven by the page around it;
// no dock, no own input, a lower camera with more sky
const EMBED = new URLSearchParams(location.search).has('embed');
if (EMBED) document.body.classList.add('embed');
const BG = DARK ? new THREE.Color(0.150, 0.158, 0.170) : new THREE.Color(0.815, 0.826, 0.840);       // mid tone of the sky (loading screen, charts)
// Sky: a soft grey gradient, darker at the top and misty light towards the horizon, like a
// black-and-white mountain photograph. The same function colours the background (final pass) and
// the atmosphere on the relief, so the land dissolves into the sky without an edge.
// t = screen height (0 bottom, 1 top).
const SKY_GLSL = /* glsl */`
  vec3 skyAt(float t) {
    vec3 a = ${DARK ? 'vec3(0.215, 0.212, 0.208), b = vec3(0.150, 0.158, 0.170), c = vec3(0.062, 0.072, 0.088)'
                    : 'vec3(0.935, 0.918, 0.892), b = vec3(0.815, 0.826, 0.840), c = vec3(0.545, 0.592, 0.650)'};
    return t < 0.42 ? mix(a, b, smoothstep(0.0, 0.42, t)) : mix(b, c, smoothstep(0.42, 1.0, t));
  }
  // sky with drifting smoke and cloud banks (dark theme); shared by the final pass and the terrain
  // fog, so where the relief dissolves it dissolves into the same clouds, without a seam
  float skH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float skN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skH(i), skH(i + vec2(1.0, 0.0)), f.x), mix(skH(i + vec2(0.0, 1.0)), skH(i + vec2(1.0, 1.0)), f.x), f.y); }
  float skF(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * skN(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
  vec3 skyFull(vec2 fc, float H, float t) {
    vec3 c = skyAt(fc.y / H);
    ${DARK ? `vec2 p = fc / H;
    float w = (1.0 - smoothstep(0.45, 1.0, p.y)) * smoothstep(0.0, 0.18, p.y);   // mostly low, where the land ends
    vec2 q = p * vec2(2.2, 5.0);
    float warp = skF(q * 0.6 + vec2(t * 0.010, 0.0));
    float d = skF(q + vec2(t * 0.018, 0.0) + warp * 1.6);
    c = mix(c, c + vec3(0.20, 0.205, 0.215), smoothstep(0.36, 0.66, d) * w * 0.85);` : ''}
    return c;
  }`;
const $ = (id) => document.getElementById(id);

// thickness colour ramp (m) - pale thin ice -> deep blue thick ice (reads on the white rock)
const RAMP = [[0, '#a9dcf5'], [80, '#7cc6ee'], [180, '#4aa6e0'], [300, '#2a86c9'], [450, '#1c66a8'], [600, '#134a80']];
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
  compare: false, cmp: 1915,    // comparison year: the orange shell shows the ice lost since then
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
// MeteoSwiss Swiss summer (JJA) temperature: [year, anomaly vs 1961-1990, JJA mean] or null
const TSER = () => CLIMATE.find((c) => c.id === 'ch_summer');
function tempAt(y) {
  const t = TSER(); if (!t) return null;
  const r = t.values.find((v) => v[0] === y);
  return r && r[1] != null ? r : null;
}
// one colour scale for the warming stripes and the Climate tint, anomaly in °C:
// cool blues below 0, neutral grey at 0, warm orange to red above (clamped at -2 and +5)
const CLIM_STOPS = [[-2, [0.20, 0.42, 0.74]], [-1, [0.43, 0.63, 0.83]], [0, [0.56, 0.58, 0.61]],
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
const fmtA = (a) => (a > 0 ? '+' : a < 0 ? '−' : '±') + Math.abs(a).toFixed(1) + ' °C';

// ------------------------------------------------------------------ loading
const loadBar = $('load-bar'), loadTxt = $('load-txt');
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
    loadBar.style.width = ((i + 1) / steps.length * 100) + '%';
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
  return v === -32768 ? NaN : v;          // H is the smoothed Float32 field (NaN where DHM200 has no data)
}
// terrain height in metres at LV95 E/N (NaN where there is no data). Catmull-Rom bicubic
// interpolation of the 200 m grid: it passes exactly through every DHM200 value and is smooth
// in between (no new landforms); bilinear next to missing data.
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
// near the border the 200 m grid can end just inside the line: look around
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

// ------------------------------------------------------------------ swissALTI3D (finer relief where available)
// Optional. tools/prepare_alti3d.py averages the swisstopo swissALTI3D 2 m tiles to a pyramid of
// 25 / 50 / 100 m in 8 km tiles (data-web/alti3d/). Where it exists it replaces DHM200: at 200 m
// for the whole map (so relief, ice and shadows agree) and at 25-100 m in the close-up, chosen per
// chunk by distance (LOD). It blends into DHM200 over the last 2 km of its coverage.
const A = { meta: null, lv: [], gW: 0, gN: 0, K: 8 };
const ALTI_RES = [25, 50, 100];                   // metres per level 0, 1, 2
async function altiLoadIndex() {
  try {
    const r = await fetch(DATA + 'alti3d/index.json');
    if (!r.ok) return;
    const m = await r.json();
    A.meta = m; A.K = m.tile_km;
    A.gW = Math.min(...m.tiles.map((t) => t[0])) * 1000;
    A.gN = (Math.max(...m.tiles.map((t) => t[1])) + m.tile_km) * 1000;
    A.lv = m.levels.map((l) => ({ cs: l.cell_m, per: l.cells_per_tile, tiles: new Map(), pending: new Map() }));
  } catch (e) { A.meta = null; }
}
// load the tiles of one level that touch a window (LV95 metres); already loaded tiles are kept
function altiLoadTiles(k, E0w, N0w, E1w, N1w) {
  if (!A.meta) return Promise.resolve();
  const L = A.lv[k], jobs = [];
  for (const [e, n] of A.meta.tiles) {
    if (e * 1000 > E1w || (e + A.K) * 1000 < E0w || n * 1000 > N1w || (n + A.K) * 1000 < N0w) continue;
    const key = e + '_' + n;
    if (L.tiles.has(key)) continue;
    if (!L.pending.has(key)) {
      L.pending.set(key, fetch(`${DATA}alti3d/L${k}/${key}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => { if (b) L.tiles.set(key, new Uint16Array(b)); L.pending.delete(key); })
        .catch(() => L.pending.delete(key)));
    }
    jobs.push(L.pending.get(key));
  }
  return Promise.all(jobs);
}
function altiCell(L, ci, ri) {
  if (ci < 0 || ri < 0) return NaN;
  const tc = Math.floor(ci / L.per), tr = Math.floor(ri / L.per);
  const t = L.tiles.get((A.gW / 1000 + tc * A.K) + '_' + (A.gN / 1000 - (tr + 1) * A.K));
  if (!t) return NaN;
  const v = t[(ri - tr * L.per) * L.per + ci - tc * L.per];
  return v ? v / 10 : NaN;
}
// bilinear height of level k (NaN outside the data)
function altiAt(k, E, N) {
  const L = A.lv[k];
  if (!L) return NaN;
  const fc = (E - A.gW) / L.cs - 0.5, fr = (A.gN - N) / L.cs - 0.5;
  const c = Math.floor(fc), r = Math.floor(fr), dx = fc - c, dy = fr - r;
  const a = altiCell(L, c, r), b = altiCell(L, c + 1, r), d = altiCell(L, c, r + 1), e = altiCell(L, c + 1, r + 1);
  return (a * (1 - dx) + b * dx) * (1 - dy) + (d * (1 - dx) + e * dx) * dy;   // NaN if any is missing
}
// weight of swissALTI3D: 1 inside its coverage, easing to 0 over the last 2 km
function altiW(E, N) {
  if (!A.meta) return 0;
  const [w, s, e, n] = A.meta.coverage_lv95;
  return smoothstep(150, 2000, Math.min(E - w, e - E, N - s, n - N));
}
// Grayscale orthophoto (swisstopo SWISSIMAGE, 2 m averaged to 6 m) where available: Aletsch test
// area. Optional; tools/prepare_swissimage.py.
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
  } catch (e) { PHOTO = null; console.warn('orthophoto not loaded', e); }
}
function setPhotoBounds() {
  if (!PHOTO) return;
  const [w, s, e, n] = PHOTO.bounds_lv95;
  photoB.value.set(sx(w), sz(n), sx(e), sz(s));
}
// close-up height: bicubic DHM200, replaced by swissALTI3D level k where it exists (k < 0: DHM only)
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
// swissALTI3D at 200 m (mean of the 100 m level) into the raw DHM200 grid, before smoothing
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
// No MSAA on the canvas: the scene is drawn into the composer's target (which has none), and the
// canvas only receives the final full-screen pass, so canvas MSAA cost memory and did nothing.
// Pixel ratio at most 1.5: on Retina screens 2.0 meant 4x the pixels of the window; with the grain
// and haze the difference to 1.5 is hardly visible, the GPU work drops by about 45%.
const PR_MAX = 1.5;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
renderer.setPixelRatio(Math.min(PR_MAX, window.devicePixelRatio));
renderer.setClearColor(0x000000, 0);                      // transparent: the final pass paints the sky behind
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // shaders write display colours directly
const scene = new THREE.Scene();
scene.background = null;
// Perspective camera (26 degrees, a slightly long lens): depth and scale without strong distortion.
// The rest of the code thinks in "viewing distance" of the former 34-degree camera: vDist()
// converts, so label density, picking steps and zoom limits keep their meaning.
const FOV = 26, TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const TAN34 = Math.tan(THREE.MathUtils.degToRad(17)), DK = TAN / TAN34;   // real distance x DK = 34-degree distance
let aspect = 1;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 6000);
const controls = new OrbitControls(camera, canvas);
const vDist = () => controls.getDistance() * DK;
function setView(target, eye) {
  controls.target.copy(target);
  camera.position.copy(eye);
}
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// final pass: the sky behind the scene, a fine animated film grain (strongest in the mid tones)
// and a faint darkening of the corners, as in an analogue print
const viewHU = { value: 1 };
const grainPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSky: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D uSky; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 s = texture2D(tDiffuse, vUv);
      vec3 col = s.rgb + texture2D(uSky, vUv).rgb * (1.0 - s.a);    // sky (see skyRT)
      // warm light from the low western sun, glowing through the haze in the upper left
      // (over sky and relief alike, so the horizon keeps no seam)
      vec2 sq = (vUv - vec2(0.08, 0.95)) * vec2(uRes.x / uRes.y, 1.0);
      float glow = exp(-dot(sq, sq) * 2.6);
      col = mix(col, col * vec3(1.04, 1.01, 0.96) + vec3(${DARK ? '0.040, 0.028, 0.012' : '0.075, 0.055, 0.025'}), glow);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec2 px = floor(vUv * uRes);
      float t = floor(uTime * 12.0);
      float n = (h(px + t * 17.13) + h(px * 1.7 + t * 5.71) - 1.0);
      col += n * 0.038 * (1.0 - 0.7 * abs(l * 2.0 - 1.0));
      vec2 q = vUv - 0.5;
      col *= 1.0 - 0.10 * smoothstep(0.35, 0.85, length(q * vec2(1.0, 1.25)));
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(grainPass);
controls.enableDamping = true;
if (EMBED) { controls.enabled = false; controls.maxPolarAngle = 1.5; }   // driven by the story page only
controls.dampingFactor = 0.08;
controls.screenSpacePanning = false;
controls.minDistance = 2.5 / DK;
controls.maxDistance = 900 / DK;
controls.maxPolarAngle = 1.30;
// the lowest view allowed: about 17 degrees above the horizon close up, rising to about 30 degrees
// far away, so the relief never reads as a thin sheet seen edge-on
const polarLimit = (d) => 1.30 - 0.22 * Math.min(1, Math.max(0, (d - 80) / 320));
controls.zoomToCursor = true;
controls.rotateSpeed = 0.6;

// ------------------------------------------------------------------ shaders
const terrainVS = /* glsl */`
  attribute float aIce; attribute float aSh; attribute float aAO; attribute float aEdge; uniform float uCarve; uniform float uIceX;
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO; varying float vEdge;
  void main() {
    vec3 p = position;
    p.y -= aIce * uIceX * uCarve;          // bedrock = surface - reference ice thickness
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz; vN = normal; vH = p.y; vIce = aIce * uCarve; vSh = aSh; vAO = aAO; vEdge = aEdge;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
// rock: matte graphite-to-white, raking light, cast shadows and ambient occlusion from the relief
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
  uniform sampler2D uTex; uniform vec4 uB;      // x0, zNorth, x1, zSouth
  uniform sampler2D uIsl; uniform sampler2D uNrm; uniform vec4 uIG; uniform vec2 uIS; uniform float uFine;
  uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE; uniform float uTime; uniform float uScan; uniform float uViewH;
  uniform sampler2D uPhoto; uniform vec4 uPB; uniform float uPOn;   // grayscale orthophoto (SWISSIMAGE), bounds x0, zN, x1, zS
  uniform sampler2D uCH; uniform sampler2D uCHW; uniform vec4 uCB;  // Switzerland from the vector border
  uniform sampler2D uSky; uniform vec2 uSkyRes;   // the sky of this frame (skyRT), full drawing-buffer size
  uniform vec3 uClim; uniform float uClimOn;   // Climate mode: one colour for the Swiss-mean summer anomaly of the year
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO; varying float vEdge;
  ${ROCK_GLSL}
  ${SKY_GLSL}
  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec4 isl = islAt(uIsl, uIG, uIS, vW);       // r: fade at the data edge, g: medium fade, a: wide fade (b unused)
    // Switzerland from the vector border: r sharp, g blurred ~2 km, b blurred ~4 km
    vec2 cu = vec2((vW.x - uCB.x) / (uCB.z - uCB.x), 1.0 - (vW.z - uCB.y) / (uCB.w - uCB.y));
    vec3 chT = texture2D(uCHW, cu).rgb;
    // the neighbouring relief continues and dissolves into the haze over ~20 km; inside Switzerland
    // only the narrow fade at the very edge of the data applies, so no Swiss relief is lost
    float inCHs = smoothstep(0.25, 0.60, chT.b);
    float edge = max(isl.a, min(isl.r, isl.g) * inCHs);
    if (edge < 0.004) discard;
    vec3 fogc = texture2D(uSky, gl_FragCoord.xy / uSkyRes).rgb;   // same sky as behind the relief, no seam
    // overview: 200 m normals from a texture; close-up: normals of the fine surface per vertex
    // overview: 200 m normals from a texture; close-up: per-vertex normals of the fine surface,
    // easing into the overview normals at the edge of the close-up window (no visible rectangle)
    vec3 nT = normalize(islAt(uNrm, uIG, uIS, vW).xyz * 2.0 - 1.0);
    vec3 n = uFine > 0.5 ? normalize(mix(nT, normalize(vN), vEdge)) : nT;
    if (vIce > 0.0005) n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.3));
    vec3 L = ${SUN_GLSL};
    float elev = (vH + vIce) / uVE * 1000.0;     // metres a.s.l. of the surface
    // Black-and-white photographic material, from slope and altitude only (a rendering, not
    // snow-cover data): gentle high ground is light, steep faces are dark rock, lower slopes
    // mid to dark grey. The noise only frays the transitions and adds grain; no landforms.
    float g1 = vnoise(vW.xz * 7.0), g2 = vnoise(vW.xz * 29.0), g3 = vnoise(vW.xz * 120.0);
    float grain = g1 * 0.5 + g2 * 0.32 + g3 * 0.18;
    float slope = 1.0 - n.y;
    float hi = smoothstep(1900.0, 3000.0, elev + (grain - 0.5) * 600.0);
    float gentle = 1.0 - smoothstep(0.14, 0.32, slope + (grain - 0.5) * 0.18);
    vec3 rock = vec3(0.140, 0.142, 0.146) * (0.75 + 0.5 * g2);
    vec3 low = vec3(0.260, 0.262, 0.265) * (0.85 + 0.3 * g1);
    vec3 bright = vec3(0.70, 0.705, 0.71) * (0.95 + 0.07 * g3);
    vec3 albedo = mix(mix(low, rock, smoothstep(0.22, 0.55, slope)), bright, gentle * hi);
    // one hard directional sun, a weak sky: the relief is carved by light and shadow
    float dif = max(dot(n, L), 0.0) * vSh;
    float skyl = (0.5 + 0.5 * n.y) * vAO;
    vec3 rad = albedo * (3.2 * dif + 0.34 * skyl);
    vec3 col = pow(aces(rad * 0.80), vec3(1.0 / 2.2));
    // real surface where the orthophoto exists: its grey values (rock, scree, firn, ice, moraines)
    // replace the procedural material. The photo already holds the light of its flight day, so
    // only part of the computed light is laid over it.
    if (uPOn > 0.5) {
      vec2 pu = vec2((vW.x - uPB.x) / (uPB.z - uPB.x), (vW.z - uPB.y) / (uPB.w - uPB.y));
      if (pu.x > 0.0 && pu.x < 1.0 && pu.y > 0.0 && pu.y < 1.0) {
        // wide soft edge (about 2.5 km) so the end of the photo never reads as a rectangle
        vec2 pm = vec2(min(pu.x, 1.0 - pu.x) * (uPB.z - uPB.x), min(pu.y, 1.0 - pu.y) * (uPB.w - uPB.y));
        float pw = smoothstep(0.2, 2.6, min(pm.x, pm.y));
        // only on approach: from far away the photo would read as a patch in the procedural relief
        pw *= 1.0 - smoothstep(55.0, 95.0, length(cameraPosition - vW));
        float ph = texture2D(uPhoto, vec2(pu.x, 1.0 - pu.y)).r;
        ph = clamp((ph - 0.5) * 1.22 + 0.55, 0.0, 1.0);          // print contrast
        float lit = 0.30 + 0.85 * dif + 0.20 * skyl;
        vec3 pc = vec3(ph) * mix(1.0, lit, 0.68);
        col = mix(col, pc, pw);
      }
    }
    // no pure white, no pure black: a soft photographic shoulder and toe
    col = 0.045 + 0.90 * col;
    ${DARK ? `// dark theme: the relief in deep greys, highlights kept, so it glows softly out of the dark
    col = pow(col, vec3(1.06)) * 0.94;` : ''}
    // bedrock seen through the ice: muted blue where the modelled ice is thick
    float ice = smoothstep(0.0, 0.8, vIce);
    col = mix(col, vec3(0.24, 0.42, 0.60), ice * 0.55);
    ${DARK ? 'col += vec3(0.05, 0.15, 0.30) * ice;            // the bed under the ice glows faintly' : ''}
    vec2 uv = vec2((vW.x - uB.x) / (uB.z - uB.x), (uB.w - vW.z) / (uB.w - uB.y));
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec4 g = texture2D(uTex, uv);
      col = mix(col, g.rgb * (0.80 + 0.28 * dif), g.a * 0.85);
    }
    // Switzerland from the vector border (antialiased, ~94 m texels): r sharp, wide = blurred ~2 km
    float chS = texture2D(uCH, cu).r, chW = chT.g;
    // outside Switzerland the relief continues, but paler and flatter, like seen through haze;
    // the change happens right at the border (sharp field, slightly softened)
    float inCH = smoothstep(0.15, 0.85, mix(chS, chW, 0.35));
    float lumO = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 outside = mix(mix(vec3(lumO), col, 0.35) * ${DARK ? '0.62 + 0.02' : '0.80 + 0.17'}, fogc, ${DARK ? '0.45' : '0.38'});
    col = mix(outside, col, inCH);
    // a soft grey band just outside the border (~1-2 km), so the outline reads also from far away
    col *= 1.0 - 0.13 * (1.0 - inCH) * smoothstep(0.12, 0.45, chW);
    // the national border: a clear, smooth dark line with a faint light seam on the Swiss side
    float fw = max(fwidth(chS), 1e-4);
    float dl = abs(chS - 0.5) / fw;
    ${DARK ? `col = mix(col, vec3(0.80, 0.82, 0.84), 0.55 * (1.0 - smoothstep(0.7, 1.9, dl)));   // light line on dark
    col += 0.03 * (1.0 - smoothstep(1.6, 4.0, dl)) * step(0.5, chS);`
           : `col *= 1.0 - 0.50 * (1.0 - smoothstep(0.7, 1.9, dl));
    col += 0.05 * (1.0 - smoothstep(1.6, 4.0, dl)) * step(0.5, chS);`}
    // split toning, as in a toned print: light faces slightly warm, shadows cool blue-grey
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col *= mix(vec3(0.90, 0.95, 1.06), vec3(1.035, 1.0, 0.945), smoothstep(0.22, 0.80, lum));
    // Climate mode: the relief is coloured (brightness kept) by ONE value for the whole country,
    // the Swiss-mean summer anomaly of the year; strongest on Swiss land, faint outside, not on the
    // ice bed, and the ice itself is a separate layer that stays untouched
    if (uClimOn > 0.001) {
      vec3 lw = vec3(0.299, 0.587, 0.114);
      float l = dot(col, lw);
      vec3 tc = mix(vec3(l), uClim * (l / max(dot(uClim, lw), 1e-3)), 0.5);   // half-saturated, same brightness
      col = mix(col, tc, uClimOn * mix(0.10, 0.45, inCH) * (1.0 - ice));
    }
    // atmosphere: aerial perspective with distance, mist in the low valleys
    float d = length(cameraPosition - vW);
    col = mix(col, fogc, 0.52 * smoothstep(uFogR.x, uFogR.y, d));
    col = mix(col, fogc, 0.25 * (1.0 - smoothstep(600.0, 1700.0, elev)));
    ${DARK ? `// smoke lying over the land where the relief ends: world-anchored wisps that drift slowly
    float sm = skF(vW.xz * 0.05 + vec2(uTime * 0.020, uTime * 0.007));
    sm = smoothstep(0.40, 0.64, sm + 0.25 * skF(vW.xz * 0.16 - vec2(uTime * 0.03, 0.0)) - 0.12);
    col = mix(col, fogc + vec3(0.17, 0.172, 0.18), sm * 0.90 * (1.0 - smoothstep(0.15, 0.98, edge)));` : ''}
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

// ------------------------------------------------------------------ smoothing, border distance
// DHM200 is smoothed once with a small Gaussian (binomial 1-4-6-4-1, sigma ~ 1 cell = 200 m),
// ignoring cells outside Switzerland. Everything (relief, ice, shadows, picking) uses this field,
// so rock and ice stay consistent. It removes grid noise; it adds no landforms.
// HN is smoothed twice more and is only used for the shading normals of the overview.
let HN;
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
  HN = blurField(blurField(a, T.nx, T.ny), T.nx, T.ny);
  return a;
}
const hN = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? NaN : HN[r * T.nx + c]);
// ------------------------------------------------------------------ edge of the landscape
// The relief is not cut out: everything DHM200 contains is drawn, Switzerland plus the strip of
// real neighbouring relief, and it fades into the dark over the last ~4 km before the data stop.
// ISL: 1 = fully visible, 0 = background. CHM: 1 inside Switzerland (swisstopo mask).
// Texture uIsl: r = ISL, g = Switzerland (sharp, for the border hairline), b = Switzerland (wide,
// for the light falling off outside). Texture uNrm: shading normals at the full 200 m resolution.
let ISL, CHM, HF, islTex, nrmTex;
function chamfer(seed, nx, ny) {          // distance in cells to the nearest seed cell (chamfer 3-4)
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
    for (let r = 0; r < ny; r++) {              // horizontal (edges clamp)
      const o = r * nx; let acc = 0;
      for (let k = -rad; k <= rad; k++) acc += a[o + Math.min(nx - 1, Math.max(0, k))];
      for (let c = 0; c < nx; c++) {
        b[o + c] = acc / w;
        acc += a[o + Math.min(nx - 1, c + rad + 1)] - a[o + Math.max(0, c - rad)];
      }
    }
    for (let c = 0; c < nx; c++) {              // vertical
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
  // fade: 0 within 1 km of the data edge, soft (~4 km) towards the inside, corners rounded by the blur
  let f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = Math.min(1, Math.max(0, (dNo[i] - 5) / 14));
  f = boxBlur(f, nx, ny, 4, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) f[i] = 0; f[i] = f[i] * f[i] * (3 - 2 * f[i]); }
  ISL = f;
  HF = H;
  // a = a much softer fade for the look only: ~1 km -> ~22 km from the data edge, heavily rounded,
  // so the neighbouring relief continues and dissolves into the haze without showing the data's steps
  let soft = new Float32Array(n);
  for (let i = 0; i < n; i++) soft[i] = Math.min(1, Math.max(0, (dNo[i] - 4) / 105));
  soft = boxBlur(soft, nx, ny, 22, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) soft[i] = 0; const v = soft[i]; soft[i] = v * v * (3 - 2 * v); }
  // g = a medium fade (~1 -> ~7 km) for where the data end at the Swiss border (south of the Alps)
  let mid = new Float32Array(n);
  for (let i = 0; i < n; i++) mid[i] = Math.min(1, Math.max(0, (dNo[i] - 5) / 30));
  mid = boxBlur(mid, nx, ny, 6, 3);
  for (let i = 0; i < n; i++) { if (noData[i]) mid[i] = 0; const v = mid[i]; mid[i] = v * v * (3 - 2 * v); }
  const chw = boxBlur(Float32Array.from(CHM), nx, ny, 10, 3);     // ~6 km soft fall-off of the light
  const px = new Uint8Array(n * 4), nm = new Uint8Array(n * 4);
  const cs = T.cell_m;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c;
    px[i * 4] = Math.round(ISL[i] * 255);
    px[i * 4 + 1] = Math.round(mid[i] * 255);
    px[i * 4 + 2] = Math.round(Math.max(chw[i], CHM[i] ? 0.85 : 0) * 255);
    px[i * 4 + 3] = Math.round(soft[i] * 255);
    // normal from the smoothed relief (central differences, exaggerated like the mesh)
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
function hF2(cf, rf) {                     // bilinear between the 200 m nodes (= the overview mesh)
  const c = Math.floor(cf), r = Math.floor(rf), dx = cf - c, dy = rf - r;
  return (hF(c, r) * (1 - dx) + hF(c + 1, r) * dx) * (1 - dy) + (hF(c, r + 1) * (1 - dx) + hF(c + 1, r + 1) * dx) * dy;
}
// ambient occlusion: how much of the sky each node sees (8 directions, 5 distances)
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
    occ += m / Math.hypot(1, m);           // sine of the horizon angle
  }
  return 1 - 0.9 * occ / 8;
}

// ------------------------------------------------------------------ cast shadows
// March from each terrain node towards the sun over the 200 m grid (in the exaggerated
// scene heights, so shadows match what is drawn). Soft edge: how far the ray passes
// below the skyline, as an angle. 1 = lit, 0 = in shadow.
const SUN_H = Math.hypot(SUN.x, SUN.z), SUN_SLOPE = SUN.y / SUN_H;   // rise per horizontal km
const SUN_DC = SUN.x / SUN_H, SUN_DR = SUN.z / SUN_H;               // grid step: +E = +col, -N (= +z) = +row
function shadowAt(c, r, h) {
  const y0 = ySc(h), top = ySc(T.z_max);
  let worst = -1;
  for (let k = 1; k <= 160; k++) {
    const d = k * T.cell_m / 1000;                  // km
    const ry = y0 + d * SUN_SLOPE;
    if (ry > top) break;
    const v = hRaw(Math.round(c + SUN_DC * k), Math.round(r + SUN_DR * k));
    if (isNaN(v)) continue;
    const a = (ySc(v) - ry) / d;                    // > 0: the skyline is above the ray
    if (a > worst) worst = a;
  }
  return 1 - smoothstep(-0.05, 0.10, worst);        // wide penumbra: soft studio shadows
}
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ terrain mesh
// Cast shadows and ambient occlusion are soft by nature: they are computed once on a 400 m grid
// and sampled smoothly (bilinear) by every vertex, so the shading has no vertex-sized blotches.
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
// Overview: one vertex per DHM200 node (200 m), shading normals from the 200 m normal texture.
// Close-up (fine = true): a finer grid (step < 1 cell) on the bicubic surface, with its own
// normals, cast shadows and occlusion per vertex.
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
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;   // outside the visible relief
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
// Switzerland drawn from the swissBOUNDARIES3D polygon (not the 200 m raster), antialiased on a
// canvas over the relief extent; a blurred copy gives the soft veil outside the border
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
  // g: blurred ~2 km (veil), b: blurred ~4 km (the soft outline of the whole relief)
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
const islGeo = { value: new THREE.Vector4() }, islSize = { value: new THREE.Vector2() };   // filled in init
const timeU = { value: 0 }, scanU = { value: 0 };
const carveU = { value: 1 }, iceXU = { value: 1 }, iceOnU = { value: 1 };
const ratioU = { value: new Array(12).fill(1) };
const climU = { value: new THREE.Color(0.56, 0.58, 0.61) }, climOnU = { value: 0 };   // Climate tint colour, strength 0..1
// The sky with its drifting clouds is drawn once per frame at half resolution into a texture; the
// final pass (behind the relief) and the terrain haze both read it. Before, every pixel computed the
// cloud noise twice. The clouds are soft, so half resolution with linear filtering looks the same.
const skyRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
const skyTexU = { value: skyRT.texture }, skyResU = { value: new THREE.Vector2(1, 1) };
const skyScene = new THREE.Scene(), skyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
{
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uRes: skyResU, uTime: timeU }, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform vec2 uRes; uniform float uTime; varying vec2 vUv;
      ${SKY_GLSL}
      void main() { gl_FragColor = vec4(skyFull(vUv * uRes, uRes.y, uTime), 1.0); }`,
  }));
  m.frustumCulled = false; skyScene.add(m);
}
grainPass.uniforms.uSky.value = skyRT.texture;
function terrainMaterial(tex, bounds, offset = false, fine = false) {
  return new THREE.ShaderMaterial({
    vertexShader: terrainVS, fragmentShader: terrainFS,
    uniforms: { uTex: { value: tex }, uB: { value: bounds }, uFog: fogU, uFogR: fogR, uVE: { value: VE }, uTime: timeU, uScan: scanU, uViewH: viewHU,
      uPhoto: photoU, uPB: photoB, uPOn: photoOn, uCH: chU, uCHW: chwU, uCB: chB,
      uCarve: carveU, uIceX: iceXU, uIsl: { value: islTex }, uNrm: { value: nrmTex }, uIG: islGeo, uIS: islSize, uFine: { value: fine ? 1 : 0 }, uClim: climU, uClimOn: climOnU, uSky: skyTexU, uSkyRes: skyResU },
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
// One routine paints glaciers into any canvas window (overview or detail).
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
function paintWindow(win, W, Hh, opts) {
  // win: {E0, E1, N0, N1} (LV95) ; returns {color, mask} canvases
  const mpp = (win.E1 - win.E0) / W;
  const X = (E) => (E - win.E0) / mpp, Y = (N) => (win.N1 - N) / mpp;
  const color = document.createElement('canvas'); color.width = W; color.height = Hh;
  const mask = document.createElement('canvas'); mask.width = opts.maskW; mask.height = Math.round(opts.maskW * Hh / W);
  const ctx = color.getContext('2d'), mctx = mask.getContext('2d');
  const inWin = (g) => g.bb[2] > win.E0 && g.bb[0] < win.E1 && g.bb[3] > win.N0 && g.bb[1] < win.N1;
  const list = G.filter(inWin);
  // 1) base for every glacier (= "no thickness data" unless covered below)
  const hatch = hatchPattern(ctx, opts.hatch);
  if (S.mode === 'model') {               // ice volume carries the information: only footprints + outlines
    for (const g of list) { pathFor(ctx, g, X, Y); ctx.fillStyle = 'rgba(103,188,235,0.10)'; ctx.fill('evenodd'); }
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
  // 2) thickness field (interpolated + measured cells), clipped to outlines
  const fld = document.createElement('canvas'); fld.width = W; fld.height = Hh;
  const f = fld.getContext('2d');
  const C = thMeta.cell_m, [gx0, gy0] = thMeta.grid_origin_lv95;
  const col = new THREE.Color();
  const csz = Math.max(1, C / mpp + 0.6);
  for (let pass = 0; pass < 2; pass++) {       // pass 0 interpolated, 1 measured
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
    if (pass === 0 && opts.blur) {           // soften the interpolated field a little
      const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = Hh;
      const t = tmp.getContext('2d'); t.filter = `blur(${opts.blur}px)`; t.drawImage(fld, 0, 0);
      f.clearRect(0, 0, W, Hh); f.drawImage(tmp, 0, 0);
    }
  }
  // clip the field to the union of all outlines (one mask, one composite)
  const clip = document.createElement('canvas'); clip.width = W; clip.height = Hh;
  const cx = clip.getContext('2d'); cx.fillStyle = '#fff';
  for (const g of list) { pathFor(cx, g, X, Y); cx.fill('evenodd'); }
  f.globalCompositeOperation = 'destination-in';
  f.drawImage(clip, 0, 0);
  ctx.drawImage(fld, 0, 0);
  // 3) outlines
  ctx.lineWidth = opts.line;
  ctx.strokeStyle = 'rgba(31,111,168,0.85)';
  for (const g of list) { pathFor(ctx, g, X, Y); ctx.stroke(); }
  // mask for the translucent ice layer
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
let overview = {}, ptsMesh, outlineLines, borderLines;

function buildOverview(border) {
  // glacier window: all glaciers + margin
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
  // ice layer: same grid, only where glaciers exist (cells in glacier window)
  const shellGeo = new THREE.BufferGeometry();         // shares the vertex data, own index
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
  overview.cut = DCUT;           // shared with the overview ice: both give way to the close-up
  overview.shell = new THREE.Mesh(shellGeo, shellMaterial(overview.maskTex, b, overview.cut));
  overview.shell.renderOrder = 2;
  scene.add(overview.shell);
  // the overview arrays (~100 MB) are never changed after this: keep them only on the GPU
  // (bounds computed now, while the arrays still exist; three.js would otherwise do it lazily)
  shellGeo.computeBoundingSphere(); shellGeo.computeBoundingBox(); geo.computeBoundingBox();
  const drop = function () { this.array = null; };
  for (const a of Object.values(geo.attributes)) a.onUpload(drop);
  geo.index.onUpload(drop); shellGeo.index.onUpload(drop);

  buildPoints();
}

function paintOverview() {
  const { color, mask } = paintWindow(overview.win, overview.W, overview.H, { maskW: 2048, hatch: 5, line: 1, blur: 0 });
  if (overview.tex) { overview.tex.image = color; overview.tex.needsUpdate = true; }
  else overview.tex = canvasTex(color);
  if (!overview.maskTex) {
    overview.maskTex = canvasTex(mask);
    // coarse occupancy grid for selecting the ice-layer triangles (dilated by 1)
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
  const col = new THREE.Color(), lost = new THREE.Color(0x8a9097);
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
// One translucent column per 100 m cell, from the bedrock up to the modelled
// ice surface of the selected year. Height = ref thickness x catchment ratio.
const iceVS = /* glsl */`
  attribute float aH;      // reference (2023) ice thickness, scene units, true vertical scale
  attribute float aCat;    // catchment index
  attribute vec2 aGS;      // slope of the 2023 ice surface (dy/dx, dy/dz)
  attribute vec2 aGH;      // slope of the thickness field
  uniform float uR[12]; uniform float uOn; uniform float uVE;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    float r = uR[int(aCat + 0.5)];
    // ice surface of the year = bed + H*r = surface + H*(r-1)  (linear in r, so is its slope)
    vec3 p = position;
    p.y += aH * (r - 1.0) + 0.002;
    vec2 g = aGS + (r - 1.0) * aGH;
    vN = normalize(vec3(-g.x, 1.0, -g.y));
    vT = aH * r / uVE * 1000.0;            // thickness in metres
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const iceFS = /* glsl */`
  uniform float uOn; uniform float uTime; uniform vec3 uFog; uniform vec2 uFogR; uniform vec4 uCut;
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uUseMask; uniform float uAK;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    if (vT < 0.5) discard;
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    // close-up: exactly inside the SGI 2023 outlines
    float om = 1.0;
    if (uUseMask > 0.5) {
      om = texture2D(uMask, vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y))).r;
      if (om < 0.08) discard;
      om = smoothstep(0.08, 0.6, om);
    }
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    vec3 L = ${SUN_GLSL};
    // one continuous body of ice: colour from the thickness (Beer-Lambert absorption), light from
    // the same sun as the rock, a cool sky reflection at grazing angles, a soft highlight
    float ab = 1.0 - exp(-vT / 160.0);
    vec3 thin = vec3(0.64, 0.82, 0.94), mid = vec3(0.36, 0.64, 0.87), deep = vec3(0.10, 0.32, 0.58);
    vec3 body = ab < 0.5 ? mix(thin, mid, ab * 2.0) : mix(mid, deep, ab * 2.0 - 1.0);
    float dif = max(dot(n, L), 0.0);
    vec3 col = body * (0.70 + 0.40 * dif);
    // X-ray: see-through in the middle, a pale rim where the surface turns away
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    col = mix(col, vec3(0.88, 0.93, 0.97), fr * 0.45);
    // delicate thickness contours every 50 m (they move as the ice thins through time)
    float fw = max(fwidth(vT), 1e-3);
    float cl = (1.0 - smoothstep(0.6, 1.6, abs(mod(vT + 25.0, 50.0) - 25.0) / fw)) * smoothstep(15.0, 45.0, vT);
    col = mix(col, vec3(0.93, 0.96, 0.99), cl * 0.32);
    float spec = pow(max(dot(n, normalize(L + v)), 0.0), 60.0) * 0.25;
    float a = clamp((0.50 + 0.38 * ab + 0.14 * fr) * uAK + 0.12 * cl, 0.0, 0.92);
    vec3 rgb = col * a + vec3(1.0) * spec;
    ${DARK ? 'rgb += vec3(0.18, 0.46, 0.86) * (0.32 + 0.40 * ab + 0.70 * fr + 0.25 * cl) * 0.55;   // the ice glows out of the dark' : ''}
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.45 * smoothstep(uFogR.x, uFogR.y, d)) * uOn * om;
    gl_FragColor = vec4(rgb * f, a * f);
  }`;
// the same model at the comparison year (default 1915): a muted orange glassy shell over the
// ice that is gone - modelled, like the ice itself
const ghostVS = /* glsl */`
  attribute float aH; attribute float aCat; attribute vec2 aGS; attribute vec2 aGH;
  uniform float uR[12]; uniform float uG[12]; uniform float uOn; uniform float uVE;
  varying vec3 vW; varying vec3 vN; varying float vGap;
  void main() {
    int c = int(aCat + 0.5);
    vec3 p = position;
    p.y += aH * (uG[c] - 1.0) + 0.004;
    vec2 g = aGS + (uG[c] - 1.0) * aGH;
    vN = normalize(vec3(-g.x, 1.0, -g.y));
    vGap = aH * (uG[c] - uR[c]) / uVE * 1000.0;   // metres of ice lost here
    if (uOn < 0.01) p.y -= 500.0;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const ghostFS = /* glsl */`
  uniform float uOn; uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE; uniform vec4 uCut;
  uniform sampler2D uMask; uniform vec4 uMB; uniform float uUseMask;
  varying vec3 vW; varying vec3 vN; varying float vGap;
  void main() {
    if (vGap < 2.0) discard;
    if (vW.x > uCut.x && vW.x < uCut.z && vW.z > uCut.y && vW.z < uCut.w) discard;
    if (uUseMask > 0.5 && texture2D(uMask, vec2((vW.x - uMB.x) / (uMB.z - uMB.x), (uMB.w - vW.z) / (uMB.w - uMB.y))).r < 0.08) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    if (!gl_FrontFacing) n = -n;
    float fr = pow(1.0 - abs(dot(n, v)), 2.5);
    float k = smoothstep(2.0, 50.0, vGap);
    float a = (0.05 + 0.22 * fr) * k;
    vec3 col = vec3(0.96, 0.965, 0.97);                 // pale glass: blue stays the only colour on the map
    // a fine orange line where the lost layer thins out: the edge of the lost volume
    float fw = max(fwidth(vGap), 1e-3);
    float edge = 1.0 - smoothstep(0.5, 1.5, abs(vGap - 10.0) / fw);
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.75 * smoothstep(uFogR.x, uFogR.y, d)) * uOn;
    a = (a + 0.55 * edge) * f;
    gl_FragColor = vec4(col * a, a);
  }`;
let iceMesh, ghostMesh;
const ghostU = { value: new Array(12).fill(1) };
// the window of the close-up, where the close-up draws its own ice (scene x/z: min x, min z, max x, max z)
const DCUT = new THREE.Vector4(1e9, 1e9, -1e9, -1e9), NOCUT = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);
let ICEH = null, ICEC = null;           // reference thickness (m) and catchment per 100 m ice cell
const iceKey = (i, j) => i * 100000 + j;
// reference ice thickness in metres, bilinear between the 100 m cells of the ice model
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
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uOn: iceOnU, uVE: { value: VE }, uTime: timeU, uFog: fogU, uFogR: fogR, uCut: { value: cut }, ...m },
  });
}
function ghostMaterial(cut, m = NOMASK) {
  return new THREE.ShaderMaterial({
    vertexShader: ghostVS, fragmentShader: ghostFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uG: ghostU, uOn: iceOnU, uVE: { value: VE }, uFog: fogU, uFogR: fogR, uCut: { value: cut }, ...m },
  });
}
function buildIce() {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  // thickness and catchment per 100 m cell
  const Hc = new Map(), Cc = new Map(), key = (i, j) => i * 100000 + j;
  for (let i = 0; i < iceCells.length; i += 5) {
    const k = key(iceCells[i], iceCells[i + 1]);
    Hc.set(k, iceCells[i + 2] / 10); Cc.set(k, iceCells[i + 4] >> 2);
  }
  ICEH = Hc; ICEC = Cc;
  // vertices: every ice cell + its neighbours (thickness 0) so the ice tapers onto the rock
  const vid = new Map(), pos = [], aH = [], aCat = [], gS = [], gH = [];
  const Hget = (i, j) => Hc.get(key(i, j)) || 0;
  const addV = (i, j) => {
    const k = key(i, j);
    if (vid.has(k)) return;
    const E = gx0 + (i + 0.5) * C, N = gy0 + (j + 0.5) * C;
    const h = heightNear(E, N);
    if (isNaN(h)) { vid.set(k, -1); return; }
    let cat = Cc.get(k);
    if (cat === undefined) for (let di = -1; di <= 1 && cat === undefined; di++) for (let dj = -1; dj <= 1; dj++) { const c2 = Cc.get(key(i + di, j + dj)); if (c2 !== undefined) { cat = c2; break; } }
    const d = C;                     // slopes from the relief and from the thickness grid
    const he = heightNear(E + d, N), hw = heightNear(E - d, N), hn = heightNear(E, N + d), hs = heightNear(E, N - d);
    const dhdE = ((isNaN(he) ? h : he) - (isNaN(hw) ? h : hw)) / (2 * d), dhdN = ((isNaN(hn) ? h : hn) - (isNaN(hs) ? h : hs)) / (2 * d);
    const dHdE = (Hget(i + 1, j) - Hget(i - 1, j)) / (2 * d), dHdN = (Hget(i, j + 1) - Hget(i, j - 1)) / (2 * d);
    vid.set(k, pos.length / 3);
    pos.push(sx(E), ySc(h), sz(N));
    aH.push(ySc(Hget(i, j))); aCat.push(cat || 0);
    gS.push(dhdE * VE, -dhdN * VE);   // scene: x = E, z = -N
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
      // +N is -z: keep counter-clockwise when seen from above
      idx.push(v00, v10, v11, v00, v11, v01);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
  g.setAttribute('aCat', new THREE.Float32BufferAttribute(aCat, 1));
  g.setAttribute('aGS', new THREE.Float32BufferAttribute(gS, 2));
  g.setAttribute('aGH', new THREE.Float32BufferAttribute(gH, 2));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  iceMesh = new THREE.Mesh(g, iceMaterial(DCUT));
  iceMesh.frustumCulled = false;
  iceMesh.renderOrder = 1;
  ghostMesh = new THREE.Mesh(g, ghostMaterial(DCUT));
  ghostMesh.frustumCulled = false;
  ghostMesh.renderOrder = 2;
  scene.add(iceMesh, ghostMesh);
  // carve the relief under the ice: deepest 100 m cell inside each 200 m terrain cell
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
const catIdx = {};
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
}
function catRatio(ci, y) {
  let cat = ICE.catchments[ci];
  if (!(volAt(cat, ICE.ref_year) >= 0.01)) cat = 'Switzerland';
  return volAt(cat, y) / volAt(cat, ICE.ref_year);
}
function setYear(y, immediate = false) {
  S.target = Math.max(Y0, Math.min(Y1, y));
  if (immediate) S.year = S.target;
}
function setPlaying(on) {
  S.playing = on;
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
  if (S.selected) renderModelInfo(S.selected, yr);
}

// chart stack under the map, one shared time axis: two temperature stripe rows (only when a
// series is in data-web/climate.json; otherwise the row says so), mass balance bars, volume line
let TL = null;
const ROWS = [
  { id: 'ch_summer', label: 'Switzerland · summer temperature (Jun–Aug)', short: 'CH summer temp.', kind: 'stripes', h: 10 },
  { id: 'global_summer', label: 'Global · summer temperature', kind: 'stripes', h: 12 },
  { id: 'mb', label: 'Annual glacier mass balance · m w.e.', kind: 'bars', h: 34 },
  { id: 'vol', label: 'Remaining ice volume · km³', kind: 'line', h: 26 },
];
function stripeColor(a) {            // the shared scale (climRGB): blue (cool) -> grey -> orange -> red (warm)
  return `rgb(${climRGB(a).map((v) => Math.round(v * 255)).join(',')})`;
}
const INK = DARK ? '230,233,236' : '20,25,29';
// footer switch: reloads with the other theme (the shaders are built for one theme)
{
  const btn = $('theme-btn');
  if (btn) {
    btn.textContent = DARK ? 'Light' : 'Dark';
    btn.addEventListener('click', () => {
      const u = new URL(location.href); u.searchParams.set('theme', DARK ? 'light' : 'dark'); location.href = u.toString();
    });
  }
}
function drawTimeline() {
  const svg = $('tl-chart'), W = svg.clientWidth || 800;
  // temperature rows only when a real series is in the project (see Climate); nothing is drawn instead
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
        for (const [yy, a] of ser.values) if (yy >= Y0 && yy <= Y1 && a != null)
          out += `<rect data-y="${yy}" class="tl-s" x="${(X(yy) - bw / 2 - 0.75).toFixed(1)}" y="${top}" width="${(bw + 1.5).toFixed(1)}" height="${R.h}" fill="${stripeColor(a)}"/>`;
        // the selected year: JJA mean and anomaly (filled in by renderYear)
        if (R.id === 'ch_summer') top_ += `<text class="tl-src tl-t" id="tl-temp" x="${W}" y="${y0 + 7}" text-anchor="end"></text>`;
      }
    } else if (R.kind === 'bars') {
      const z0 = top + R.h * 0.32, k = R.h * 0.68 / 3.2;
      out += `<line x1="6" x2="${W - 6}" y1="${z0}" y2="${z0}" stroke="rgba(${INK},.2)"/><g id="tl-bars">`;
      for (const r of rows) {
        if (r[2] == null) continue;
        const h = Math.min(R.h * 0.68, Math.abs(r[2]) * k);
        out += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, h).toFixed(1)}" rx="${Math.min(1, bw / 3).toFixed(1)}" fill="${r[2] < 0 ? '#dc7a52' : '#5f95c6'}"/>`;
      }
      out += '</g>';
    } else {
      const vmax = V1915() * 1.04, b = top + R.h;
      VY = (v) => b - v / vmax * R.h;
      const line = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r[0]).toFixed(1)},${VY(r[3]).toFixed(1)}`).join('');
      out += `<path d="${line}L${X(Y1)},${b}L${X(Y0)},${b}Z" fill="url(#tl-vol)"/><path d="${line}" fill="none" stroke="${DARK ? '#7fb3e0' : '#3f78a6'}" stroke-width="1.5" stroke-linejoin="round"/>`;
    }
    y0 += R.h + gap;
  }
  let ax = `<line x1="6" x2="${W - 6}" y1="${Hh}" y2="${Hh}" stroke="rgba(${INK},.25)"/>`;
  for (let y = 1920; y <= 2020; y += W < 520 ? 20 : 10) ax += `<line x1="${X(y)}" x2="${X(y)}" y1="${Hh}" y2="${Hh + 3}" stroke="rgba(${INK},.35)"/><text class="tl-ax" x="${X(y)}" y="${Hh + 13}" text-anchor="middle">${y}</text>`;
  svg.innerHTML = `<defs><linearGradient id="tl-vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DARK ? '#6fa6d6' : '#3f78a6'}" stop-opacity="${DARK ? '.30' : '.26'}"/><stop offset="1" stop-color="#3f78a6" stop-opacity="0"/></linearGradient></defs><rect id="tl-span" y="0" height="${Hh}" fill="rgba(223,128,93,.07)"/>${out}${ax}
    <line id="tl-cmp" y1="0" y2="${Hh}" stroke="#df805d" stroke-width="1" stroke-dasharray="2 2"/>
    <line id="tl-cur" y1="0" y2="${Hh + 3}" stroke="${DARK ? '#e6e9ec' : '#14191d'}" stroke-width="1"/>
    <circle id="tl-dot" r="4" fill="${DARK ? '#e6e9ec' : '#14191d'}" stroke="${DARK ? '#1d2228' : '#f7f5f1'}" stroke-width="2"/>${top_}`;
  TL = { X, VY, W, Hh };
  drawCursor(Math.round(S.year));
  renderTemp(Math.round(S.year));
}
function renderTemp(yr) {
  const el = $('tl-temp'); if (!el) return;
  const t = tempAt(yr), ref = TSER() && TSER().reference;
  el.textContent = !t ? `${yr} · no value` : TL && TL.W < 640 ? `${t[2].toFixed(1)} °C · ${fmtA(t[1])}`
    : `${yr} · ${t[2].toFixed(1)} °C · ${fmtA(t[1])} vs ${ref} · MeteoSwiss`;
}
function drawCursor(yr) {
  if (!TL) return;
  const x = TL.X(Math.max(Y0, Math.min(Y1, S.year)));
  const c = $('tl-cur'), d = $('tl-dot');
  c.setAttribute('x1', x); c.setAttribute('x2', x);
  d.setAttribute('cx', x); d.setAttribute('cy', TL.VY ? TL.VY(volAt('Switzerland', S.year)) : 0);
  const xb = TL.X(cmpYear()), cm = $('tl-cmp'), sp = $('tl-span');
  cm.setAttribute('x1', xb); cm.setAttribute('x2', xb); cm.style.display = S.compare ? '' : 'none';
  sp.setAttribute('x', Math.min(x, xb)); sp.setAttribute('width', Math.abs(x - xb)); sp.style.display = S.compare ? '' : 'none';
  S.cursorAt = S.year;
  if (TL.opYr !== yr) {           // the dimmed years change only with the year
    TL.opYr = yr;
    for (const el of $('tl-chart').querySelectorAll('[data-y]')) el.setAttribute('opacity', +el.dataset.y <= yr ? 1 : 0.25);
  }
}

// detail patch at full 200 m resolution with a sharp local texture
// ------------------------------------------------------------------ close-up: chunked LOD
// The close-up window is cut into square chunks. Each chunk is meshed at 25, 50 or 100 m,
// chosen by how large one cell would appear on screen (finer near the camera). 25 m exists only
// where swissALTI3D covers the chunk; elsewhere the finest level is 50 m on the bicubic DHM200
// surface (finer would only interpolate). Chunks carry a skirt (a short wall down from the edge)
// so neighbours of different resolution never show a crack. Shadows and occlusion come from the
// 200 m relief on a 100 m lattice per chunk; the fine shading comes from the per-vertex normals.
// The ice of the close-up is drawn per chunk on the same surface (thickness bilinear between the
// 100 m cells of the ice model); the overview ice gives way inside the window.
function chunkGeo(ch, res) {
  const k = ch.alti ? ALTI_RES.indexOf(res) : -1;
  const n = Math.round(ch.size / res) + 1, step = ch.size / (n - 1), m = n + 2, cs = T.cell_m;
  const gc = (E) => (E - T.x_first_centre) / cs, gr = (N) => (T.y_first_centre - N) / cs;
  // light lattice (100 m): cast shadow and occlusion from the 200 m relief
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
  // the grid has one extra ring on every side: the skirt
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
      // towards the window edge the surface eases into the overview mesh (linear between the
      // 200 m nodes), so the close-up has no visible border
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
  // ice on the same surface: ice surface of the year = this surface + H (r - 1), so it meets the
  // carved bed exactly (no skirt ring)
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
    for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) {
      const v = j * m + i;
      if (!(thk[v] > 0) && !(thk[v + 1] > 0) && !(thk[v - 1] > 0) && !(thk[v + m] > 0) && !(thk[v - m] > 0)) continue;
      const E = lvE(pos[v * 3]), N = lvN(pos[v * 3 + 2]);
      cat[v] = iceCatAt(E, N);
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
    ch.mesh.frustumCulled = ch.shell.frustumCulled = false;   // the carved bed lies below the bounds
    scene.add(ch.mesh, ch.shell);
  }
  ch.res = res;
}
// finest level whose cells stay under ~3 px on screen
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
      .sort((a, b) => a.want - b.want);           // finest first: they are the ones nearest the camera
  }
  const t0 = performance.now();
  while (D.queue.length && performance.now() - t0 < 8) { const c = D.queue.shift(); if (c.want !== c.res) setChunk(c, c.want); }
}
// Without a selected glacier the close-up stays on the swissALTI3D area, so its real 25-50 m
// relief is also seen from the overview.
function buildHomeDetail() {
  if (!A.meta || S.selected) return;
  const [w, s, e, n] = A.meta.coverage_lv95;
  buildDetail({ home: true, bb: [w, s, e, n], win: { E0: w, E1: e, N0: s, N1: n } });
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
  mat.side = THREE.DoubleSide;                    // the skirts are vertical walls seen from either side
  const smat = shellMaterial(mtex, b, new THREE.Vector4(1e9, 1e9, -1e9, -1e9));
  smat.uniforms.uLift.value = 0.035;
  // close-up: clipped to the outlines and a little clearer, so the real ice surface of the photo shows through
  const om = { uMask: { value: mtex }, uMB: { value: b }, uUseMask: { value: 1 }, uAK: { value: 0.74 } };
  const D = { chunks: [], mat, smat, imat: iceMaterial(NOCUT, om), gmat: ghostMaterial(NOCUT, om), tex, mtex, g, win, tick: 0, queue: [], ready: false };
  S.detail = D;
  // chunks: about 8 per side, at least 2 km
  const nc = Math.max(1, Math.round(side / Math.max(2000, side / 8))), size = side / nc;
  const cov = A.meta ? A.meta.coverage_lv95 : null;
  for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
    const E0c = win.E0 + i * size, N1c = win.N1 - j * size;
    const alti = !!cov && !(E0c + size < cov[0] + 150 || E0c > cov[2] - 150 || N1c < cov[1] + 150 || N1c - size > cov[3] - 150);
    D.chunks.push({ E0: E0c, N1: N1c, size, alti, res: 0, want: 100, y: surfaceY(E0c + size / 2, N1c - size / 2, 0), mesh: null, shell: null });
  }
  // first everything at 100 m so the window is never empty, then refine in the frame loop
  for (const c of D.chunks) setChunk(c, 100);
  overview.cut.set(b.x + 0.4, b.y + 0.4, b.z - 0.4, b.w - 0.4);
  // finer swissALTI3D levels for this window (loaded once, kept)
  if (D.chunks.some((c) => c.alti)) {
    await Promise.all([altiLoadTiles(0, win.E0, win.N0, win.E1, win.N1), altiLoadTiles(1, win.E0, win.N0, win.E1, win.N1)]);
    if (S.detail !== D) return;               // another glacier was chosen meanwhile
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
  }
  d.mat.dispose(); d.smat.dispose(); d.imat.dispose(); d.gmat.dispose();
  d.tex.dispose(); d.mtex.dispose();
  overview.cut.set(1e9, 1e9, -1e9, -1e9);
  S.detail = null;
}

// highlight outline for hover / selection
let hoverLine = null, selLine = null;
function outlineOf(g, color, opacity, lift) {
  const arr = [];
  for (const poly of g.coords) for (const ring of poly) {
    const pts = densify(ring, 60);
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1];
      arr.push(sx(a), surfaceY(a, b) + lift, sz(b), sx(c), surfaceY(c, d) + lift, sz(d));
    }
  }
  const l = lines(arr, color, opacity);
  l.renderOrder = 4;
  l.material.depthTest = false;
  return l;
}
function setHover(g) {
  if (S.hover === g) return;
  S.hover = g;
  if (hoverLine) { scene.remove(hoverLine); hoverLine.geometry.dispose(); hoverLine.material.dispose(); hoverLine = null; }
  if (g && g !== S.selected && S.mode !== 'model') { hoverLine = outlineOf(g, 0x1f6fa8, 0.75, 0.07); scene.add(hoverLine); }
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
      let a = prev, b = t;                      // refine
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
  // tolerance for tiny glaciers at small scales: nearest label within a few pixels
  const tol = vDist() * 6;      // metres
  let best = null, bd = tol;
  for (const g of G) {
    const [le, ln] = g.label;
    const dd = Math.hypot(le - E, ln - N);
    if (dd < bd) { bd = dd; best = g; }
  }
  return best;
}

// ------------------------------------------------------------------ camera moves
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);      // smootherstep: gentle start and landing
// camera flights in spherical coordinates around a moving target: the direction turns the short
// way round, the distance changes on a log scale and swells a little mid-way (a gentle crane move)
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
// home: a low, cinematic view from the south-south-west into the high Alps of the Valais and the
// Bernese Oberland (Gorner, Aletsch, Rhone); the rest of the country recedes into the haze
const HOME_AZ = -0.30, HOME_POLAR = 1.26;
function homeView() {
  if (S.mode3d) {
    const target = new THREE.Vector3(sx(2641000), ySc(2300), sz(1126000));
    const dist = 125 * Math.pow(Math.max(1, 1.45 / aspect), 0.6);   // portrait screens: further back, but not by the full ratio
    // embed: a lower, more distant eye aimed above the peaks, so the Alps sit in the lower part
    // of the frame under a wide sky (as in a mountain photograph)
    if (EMBED) { target.y += 22; return { target, pos: viewFor(target, dist * 0.70, 1.45, HOME_AZ) }; }
    return { target, pos: viewFor(target, dist, HOME_POLAR, HOME_AZ) };
  }
  const wKm = T.nx * T.cell_m / 1000, hKm = T.ny * T.cell_m / 1000;
  const hf = 2 * Math.atan(TAN * aspect);
  const target = new THREE.Vector3(6, 0, 6);
  const dist = Math.max((wKm * 0.50) / Math.tan(hf / 2), (hKm * 0.48) / TAN);
  return { target, pos: viewFor(target, dist, 0.0001, 0) };
}
function goHome(ms = 1700) {
  const v = homeView();
  flyTo(v.target, v.pos, ms);
}
// the lowest and highest outline points: the camera looks up the glacier from below its tongue
function glacierAxis(g) {
  let lo = null, hi = null;
  for (const poly of g.coords) for (const [E, N] of poly[0]) {
    const h = heightAt(E, N); if (isNaN(h)) continue;
    if (!lo || h < lo.h) lo = { E, N, h };
    if (!hi || h > hi.h) hi = { E, N, h };
  }
  return lo && hi && Math.hypot(lo.E - hi.E, lo.N - hi.N) > 300 ? Math.atan2(lo.E - hi.E, hi.N - lo.N) : null;
}
function focusGlacier(g, fromSearch = false) {
  S.selected = g;
  setHover(null);
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine.material.dispose(); }
  selLine = outlineOf(g, 0x1f6fa8, 1, 0.08);
  selLine.visible = S.mode !== 'model';
  scene.add(selLine);
  buildDetail(g);
  const ce = (g.bb[0] + g.bb[2]) / 2, cn = (g.bb[1] + g.bb[3]) / 2;
  const size = Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) / 1000;
  const target = new THREE.Vector3(sx(ce), surfaceY(ce, cn, ySc(g.p.masl_med || 2500)), sz(cn));
  const dist = Math.max(10, size * 2.4) / DK;      // small glaciers: keep enough distance to see the valley
  // azimuth: from the tongue looking up-glacier, but never more than ~100 degrees from the current view
  const cur = sphOf(controls.target, camera.position).theta;
  let az = glacierAxis(g);
  if (az == null) az = cur;
  else { let d = Math.atan2(Math.sin(az - cur), Math.cos(az - cur)); d = Math.max(-1.75, Math.min(1.75, d)); az = cur + d; }
  const pos = S.mode3d ? viewFor(target, dist, 1.06, az) : viewFor(target, dist, 0.0001, 0);
  pos.y = Math.max(pos.y, surfaceY(lvE(pos.x), lvN(pos.z), 0) + 1.2);
  flyTo(target, pos, fromSearch ? 3400 : 3000, 0.30);
  showInfo(g);
}
function clearSelection() {
  S.selected = null;
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine.material.dispose(); selLine = null; }
  clearDetail();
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
  $('leg-model').hidden = !model; $('leg-meas').hidden = model;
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
  // the modelled ice uses Beer-Lambert absorption (same formula as the ice shader)
  const ci = $('ramp-ice');
  if (ci) {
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

// glacier names: the largest in view stand above the relief on a thin vertical line, with the
// glacier's own modelled volume for the year (model mode); smaller ones get a name and a dot
const labelEls = new Map();
const v3 = new THREE.Vector3();
function glacierVol(g, yr) {
  const m = ICE.glaciers[g.p.idx];
  return m ? m[1] * catRatio(m[0], yr) : null;
}
function updateLabels() {
  const W = canvas.clientWidth, Hh = canvas.clientHeight;
  const dist = vDist();
  const minArea = dist > 250 ? 15 : dist > 120 ? 4 : dist > 40 ? 1.5 : 0.6;
  const blocks = ['info', 'legend-box', 'stats-box', 'top-box', 'dock'].map((id) => $(id)).filter((el) => el && !el.hidden).map((el) => el.getBoundingClientRect());
  const placed = [];
  const used = new Set();
  const yr = Math.round(S.year);
  let majors = 0;
  for (const g of G) {
    if (g.p.area_km2 < minArea && g !== S.selected) break;
    if (!g.p.name) continue;
    v3.set(sx(g.label[0]), g.labelY + 0.1, sz(g.label[1])).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) continue;
    const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * Hh;
    const major = (majors < 6 && g.p.area_km2 >= minArea * 1.6) || g === S.selected;
    const lead = major ? 34 + (g.p.area_km2 > 20 ? 22 : 8) : 0;
    const w = Math.max(g.p.name.length * (major ? 8.6 : 5.9), 40) + 6, th = major ? 32 : 14;
    const top = y - lead - th, left = x - 3;
    if (left < 4 || left + w > W - 4 || top < 70 || y > Hh - 40) continue;
    const hit = (l, t, ww, hh) => placed.some((r) => l < r.l + r.w + 6 && l + ww + 6 > r.l && t < r.t + r.h + 4 && t + hh + 4 > r.t);
    if (hit(left, top, w, th) || (lead && hit(x - 4, y - lead, 8, lead))) continue;
    if (blocks.some((b) => left + w > b.left - 6 && left < b.right + 6 && top + th + lead > b.top - 6 && top < b.bottom + 6)) continue;
    placed.push({ l: left, t: top, w, h: th });
    if (lead) placed.push({ l: x - 4, t: y - lead, w: 8, h: lead });
    used.add(g);
    if (major) majors++;
    let el = labelEls.get(g);
    if (!el) {
      el = document.createElement('div'); el.className = 'lbl';
      el.innerHTML = `<span class="lbl-t"></span><span class="lbl-v"></span>`;
      $('labels').appendChild(el); labelEls.set(g, el);
    }
    el.classList.toggle('major', major);
    el.classList.toggle('sel', g === S.selected);
    el.querySelector('.lbl-t').textContent = g.p.name;
    const v = major && S.mode === 'model' ? glacierVol(g, yr) : null;
    el.querySelector('.lbl-v').textContent = v == null ? '' : `${fmt(v, v < 0.1 ? 3 : v < 1 ? 2 : 1)} km³`;
    el.style.setProperty('--lead', lead + 'px');
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.opacity = 1;
    if (placed.length > 14) break;
  }
  for (const [g, el] of labelEls) if (!used.has(g)) el.style.opacity = 0;
  updateCoords(W, Hh, blocks);
}
// restrained coordinate marks: real WGS84 graticule crossings (every 0.5 degrees) on the relief,
// converted to LV95 with the swisstopo approximate formulas (accuracy ~1 m)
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
  $('v3d').onclick = () => setMode(true);
  $('v2d').onclick = () => setMode(false);
  $('reset').onclick = () => { clearSelection(); goHome(); };
  // top navigation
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
  // the largest glaciers as a short list (GLACIERS)
  $('gl-pick-list').innerHTML = G.filter((g) => g.p.name).slice(0, 14).map((g, i) =>
    `<li><button data-i="${G.indexOf(g)}"><span>${g.p.name}</span><em>${fmt(g.p.area_km2, 1)} km²</em></button></li>`).join('');
  $('gl-pick-list').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('gl-pick').hidden = true; nav('glaciers'); focusGlacier(G[+b.dataset.i], true);
  };
  $('find-btn').onclick = () => { $('find').classList.toggle('open'); $('find').focus(); };
  // compare two years: the orange shell, the deltas and the dashed cursor follow the second year
  const cy = $('cmp-year');
  $('cmp').onclick = () => {
    S.compare = !S.compare;
    $('cmp').classList.toggle('on', S.compare); $('cmp').setAttribute('aria-pressed', S.compare);
    cy.disabled = !S.compare;
    S.shownYear = null;
  };
  // Climate mode on / off (the map returns to its normal look when off)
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
  // search
  const dl = $('gl-list');
  const named = G.filter((g) => g.p.name);
  dl.innerHTML = named.map((g) => `<option value="${g.p.name} · ${g.p.sgi}">`).join('');
  $('find').addEventListener('change', (e) => {
    const v = e.target.value.trim().toLowerCase();
    if (!v) return;
    const g = G.find((x) => `${x.p.name} · ${x.p.sgi}`.toLowerCase() === v) ||
      G.find((x) => (x.p.name || '').toLowerCase() === v) ||
      G.find((x) => (x.p.name || '').toLowerCase().includes(v) || x.p.sgi.toLowerCase() === v);
    if (g) { focusGlacier(g, true); e.target.blur(); }
  });
  // hover + click (click = pointer up without drag)
  let down = null, pending = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    const hit = pickGround(e.clientX, e.clientY);
    const g = hit && glacierAt(hit.E, hit.N);
    if (g) focusGlacier(g);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) { $('tip').hidden = true; return; }
    pending = e;
  });
  canvas.addEventListener('pointerleave', () => { pending = null; setHover(null); $('tip').hidden = true; });
  setInterval(() => {
    if (!pending || S.fly) return;
    const e = pending; pending = null;
    const hit = pickGround(e.clientX, e.clientY);
    const g = hit && glacierAt(hit.E, hit.N);
    setHover(g);
    const tip = $('tip');
    if (g) {
      tip.innerHTML = `${g.p.name || 'Unnamed glacier'}<small>${g.p.thickness ? 'thickness measured' : 'no thickness data'}</small>`;
      tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.hidden = false;
    } else tip.hidden = true;
  }, 60);
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') { clearSelection(); }
    if (e.key === 'r') { clearSelection(); goHome(); }
  });
  window.addEventListener('resize', resize);
  // modes + depth
  $('m-model').onclick = () => setDataMode('model');
  $('m-meas').onclick = () => setDataMode('meas');
  // timeline
  const yr = $('year');
  yr.addEventListener('input', () => { S.dragging = true; setPlaying(false); setYear(+yr.value); });
  yr.addEventListener('change', () => { S.dragging = false; });
  yr.addEventListener('pointerup', () => { S.dragging = false; });
  $('play').onclick = () => setPlaying(!S.playing);
  const tip = $('tl-tip');
  yr.addEventListener('pointermove', (e) => {
    const rc = yr.getBoundingClientRect();
    const y = Math.round(Y0 + Math.max(0, Math.min(1, (e.clientX - rc.left - 7) / (rc.width - 14))) * (Y1 - Y0));
    const r = rowAt(y);
    const t = tempAt(y);
    tip.innerHTML = `${y}${t ? ` · summer ${t[2].toFixed(1)} °C (${fmtA(t[1])})` : TSER() ? ' · no temperature' : ''} · ${r[2] == null ? '–' : (r[2] > 0 ? '+' : '') + r[2].toFixed(2) + ' m w.e.'} · ${r[3].toFixed(1)} km³`;
    tip.style.left = (e.clientX - rc.left) + 'px'; tip.hidden = false;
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
// Render on demand: full frame rate only while something changes (camera, year, a mode fading,
// fly-to, playback, input, close-up refining); otherwise a slow idle rate, enough for the drifting
// clouds and the film grain (which changes 12 times a second anyway). Nothing is drawn while the
// tab is hidden, and a background window idles even slower.
let last = performance.now(), labelTick = 0, lastRender = -1e9, activeUntil = 0, labelsSettled = false, sig = [];
const ACTIVE_MS = 1000 / 62, IDLE_MS = 1000 / 12, BLUR_MS = 1000 / 4;
function poke(ms = 700) { activeUntil = Math.max(activeUntil, performance.now() + ms); }
function changed() {             // what the picture depends on, compared with the last frame
  const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, D = S.detail;
  const cur = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14], p[0], p[5],
    S.year, carveU.value, iceOnU.value, climOnU.value, scene.children.length, photoOn.value,
    D ? D.queue.length : -1, D ? +D.ready : -1, overview.cut ? overview.cut.x : 0];
  let d = cur.length !== sig.length;
  for (let i = 0; !d && i < cur.length; i++) if (cur[i] !== sig[i]) d = true;
  sig = cur;
  return d;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); poke(); } });
for (const ev of ['pointerdown', 'wheel', 'keydown', 'input', 'click', 'focus']) window.addEventListener(ev, () => poke(), { passive: true, capture: true });
canvas.addEventListener('pointermove', () => poke(400), { passive: true });
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  timeU.value += dt;
  grainPass.uniforms.uTime.value = timeU.value;
  if (S.fly) flyFrame(now);
  // time: playback, smooth year, ratios, smooth mode / depth changes
  if (S.playing) {
    S.target = Math.min(Y1, S.target + dt * 8);
    if (S.target >= Y1) setPlaying(false);
    S.year = S.target;
  } else S.year += (S.target - S.year) * Math.min(1, dt * 6);
  if (Math.abs(S.target - S.year) < 0.002) S.year = S.target;
  updateRatios(S.year);
  // Climate tint: colour of the anomaly between the two neighbouring years (smooth in playback)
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
  if (yr !== S.shownYear) { S.shownYear = yr; renderYear(yr); } else if (S.year !== S.cursorAt) drawCursor(yr);
  if (S.mode3d && !S.fly && !EMBED) controls.maxPolarAngle = polarLimit(controls.getDistance());
  if (!S.fly && !EMBED) {
    // zoom out only a little beyond the start view, and keep the centre over Switzerland,
    // so the edge of the relief stays out of sight
    const hv = homeView();
    controls.maxDistance = hv.pos.distanceTo(hv.target) * (S.mode3d ? 1.3 : 1.08);
    const tg = controls.target, cx = THREE.MathUtils.clamp(tg.x, sx(2500000), sx(2820000)), cz = THREE.MathUtils.clamp(tg.z, sz(1290000), sz(1080000));
    if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
  }
  controls.update();
  // never let the camera dip into the relief
  const ground = surfaceY(lvE(camera.position.x), lvN(camera.position.z), 0) + 0.25;
  if (camera.position.y < ground) camera.position.y = ground;
  const d = controls.getDistance();
  camera.near = Math.max(0.05, d * 0.01); camera.far = d * 4 + 600;
  camera.updateProjectionMatrix();
  // points keep their ground size: pixels per km at distance 1
  if (ptsMesh) ptsMesh.material.uniforms.uScale.value = canvas.clientHeight * renderer.getPixelRatio() / (2 * TAN);
  fogR.value.set(d * 0.8, d * 2.3);
  updateDetailLOD();
  if (changed()) poke();
  if (document.hidden || S.paused) return;
  const active = now < activeUntil || S.playing || S.fly;
  // at most ~60 frames a second while active (a 120 Hz screen would otherwise double the work)
  if (now - lastRender < (active ? ACTIVE_MS : document.hasFocus() ? IDLE_MS : BLUR_MS)) return;
  lastRender = now;
  // layers that are fully faded out are not drawn at all (their shaders already make them invisible)
  const iceVis = iceOnU.value > 0.01, shellVis = shellOn.value > 0.002;
  iceMesh.visible = ghostMesh.visible = iceVis;
  overview.shell.visible = shellVis;
  if (ptsMesh) { const u = ptsMesh.material.uniforms; ptsMesh.visible = u.uShowM.value + u.uShowL.value > 0; }
  if (S.detail) for (const c of S.detail.chunks) {
    if (c.shell) c.shell.visible = shellVis;
    if (c.ice) c.ice.visible = c.ghost.visible = iceVis;
  }
  renderer.setRenderTarget(skyRT);
  renderer.render(skyScene, skyCam);
  renderer.setRenderTarget(null);
  composer.render();
  // labels follow the camera and the year; when nothing moves they are placed once and left alone
  if (active) { labelsSettled = false; if (++labelTick % 3 === 0) updateLabels(); }
  else if (!labelsSettled) { labelsSettled = true; updateLabels(); }
}

// ------------------------------------------------------------------ init
(async function init() {
  try {
    const [manifest, extMeta, terrainBuf, chBuf, border, glaciers, cellBuf, mb, iceMeta, iceBuf] = await load();
    MB = mb; ICE = iceMeta; iceCells = new Int16Array(iceBuf);
    T = extMeta;             // full DHM200 extent, including the strip outside Switzerland
    thMeta = manifest.thickness;
    loadTxt.textContent = 'Loading swissALTI3D relief…';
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
    loadTxt.textContent = 'Building relief…';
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
    buildIce();             // also fills Hice, needed by the terrain
    loadTxt.textContent = 'Computing light and shadow…';
    await new Promise((r) => setTimeout(r, 20));
    buildLightFields();
    buildOverview(border);
    buildHomeDetail();
    resize();
    drawRamp();
    wire();
    setDataMode('model');
    drawTimeline();
    renderYear(Y1); S.shownYear = Y1;
    // opening move: from high above, a slow crane down into the three-quarter view
    const v = homeView();
    setView(v.target, viewFor(v.target, v.pos.distanceTo(v.target) * 1.6, 0.30, HOME_AZ + 0.55));
    flyTo(v.target, v.pos, 4200, 0);
    requestAnimationFrame(frame);
    $('loading').classList.add('done');
    // optional climate series (no file -> the rows say there is no data; never invented)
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
    $('clim-box').hidden = !TSER();    // no series -> no Climate mode (nothing invented)
    window.__map = { S, G, focusGlacier, setMode, goHome, camera, controls, setYear, setPlaying, setDataMode,
      clearSelection, setPaused: (on) => { S.paused = on; if (!on) poke(); }, ready: true };
    if (EMBED) window.parent.postMessage({ type: 'map-ready' }, location.origin);
  } catch (err) {
    console.error(err);
    loadTxt.textContent = location.protocol === 'file:'
      ? 'Open this page through a local server (see README): browsers block data files on file://'
      : 'Could not load the map data: ' + err.message;
  }
})();
