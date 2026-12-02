// Real-data glacier map (Three.js) - light version: white plaster relief, blue ice.
// Every input comes from ../data-web, produced by tools/prepare_data.py from
// the original swisstopo / GLAMOS files. Coordinates: LV95 (EPSG:2056).
// Scene units: 1 unit = 1 km; x = east, -z = north, y = elevation x VE.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';

const VE = 2.6;                       // vertical exaggeration (relief and ice alike)
// low side light from the west, slightly south (about 25 degrees high): long soft shadows
// to the east model the ridges; the camera looks from the south-west, so the light comes from the side
const SUN = new THREE.Vector3(-0.86, 0.44, 0.20).normalize();
const SUN_GLSL = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
const DATA = 'data-web/';
const BASE = -3.2;                     // underside of the model (scene units, decorative thickness)
const BG = new THREE.Color(0xe4e2de);   // warm light-grey studio table under the model
const $ = (id) => document.getElementById(id);

// thickness colour ramp (m) - pale thin ice -> deep blue thick ice (reads on the white relief)
const RAMP = [[0, '#cfe6f5'], [80, '#93c6ea'], [180, '#4f9ad6'], [300, '#2672b8'], [450, '#16508f'], [600, '#0c3366']];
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
};
const Y0 = 1915, Y1 = 2026;
let ICE, iceCells, MB, Hice;   // ice model meta, Int16 cells, mass balance, ice grid on the 200 m terrain
let T, E0, N0, H;          // terrain meta, scene origin (LV95), Int16 heights
let G = [];                 // glaciers
let cells;                  // Int16Array thickness cells
let thMeta;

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
// bilinear terrain height in metres at LV95 E/N (NaN outside Switzerland)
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

// ------------------------------------------------------------------ renderer
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setClearColor(BG, 1);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // shaders write display colours directly
const scene = new THREE.Scene();
scene.background = BG;
// Narrow perspective camera (20 degrees, like a long lens): depth without strong distortion.
// The rest of the code thinks in "viewing distance" of the former 34-degree camera: vDist()
// converts, so label density, picking steps and zoom limits keep their meaning.
const FOV = 20, TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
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
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.screenSpacePanning = false;
controls.minDistance = 2.5 / DK;
controls.maxDistance = 900 / DK;
controls.maxPolarAngle = 1.28;
controls.zoomToCursor = true;
controls.rotateSpeed = 0.6;

// ------------------------------------------------------------------ shaders
const terrainVS = /* glsl */`
  attribute float aIce; attribute float aSh; attribute float aAO; uniform float uCarve; uniform float uIceX;
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO;
  void main() {
    vec3 p = position;
    p.y -= aIce * uIceX * uCarve;          // bedrock = surface - reference ice thickness
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz; vN = normal; vH = p.y; vIce = aIce * uCarve; vSh = aSh; vAO = aAO;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
// shared by the relief top and the side walls: warm matte clay, cool soft shadows
const CLAY_GLSL = /* glsl */`
  vec3 clay(float light) {
    vec3 shadowC = vec3(0.585, 0.615, 0.670), litC = vec3(0.948, 0.932, 0.900);
    return mix(shadowC, litC, smoothstep(0.06, 0.96, light));
  }
  vec3 aerial(vec3 col, vec3 W, vec3 haze, vec2 R) {     // far parts a little lighter and cooler, never gone
    float d = length(cameraPosition - W);
    return mix(col, haze, 0.55 * smoothstep(R.x, R.y, d));
  }
  vec4 islAt(sampler2D t, vec4 g, vec2 sz, vec3 W) {
    return texture2D(t, vec2(((W.x - g.x) / g.z + 0.5) / sz.x, ((W.z - g.y) / g.z + 0.5) / sz.y));
  }`;
const terrainFS = /* glsl */`
  uniform sampler2D uTex; uniform vec4 uB;      // x0, zNorth, x1, zSouth
  uniform sampler2D uIsl; uniform vec4 uIG; uniform vec2 uIS;
  uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE; uniform float uTime; uniform float uScan;
  varying vec3 vW; varying vec3 vN; varying float vH; varying float vIce; varying float vSh; varying float vAO;
  ${CLAY_GLSL}
  void main() {
    vec4 isl = islAt(uIsl, uIG, uIS, vW);
    if (isl.r < 0.5) discard;                            // the cut edge of the model
    vec3 n = normalize(vN);
    if (vIce > 0.0005) n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.35));
    vec3 L = ${SUN_GLSL};
    float dif = max(dot(n, L), 0.0) * mix(0.28, 1.0, vSh);
    float sky = 0.5 + 0.5 * n.y;
    float light = (0.70 * dif + 0.30 * sky) * mix(0.42, 1.0, vAO);
    vec3 col = clay(light);
    // bedrock seen through the ice: deeper blue where the modelled ice is thick
    float ice = smoothstep(0.0, 0.9, vIce);
    col = mix(col, col * vec3(0.50, 0.66, 0.86), ice * 0.85);
    vec2 uv = vec2((vW.x - uB.x) / (uB.z - uB.x), (uB.w - vW.z) / (uB.w - uB.y));
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec4 g = texture2D(uTex, uv);
      col = mix(col, g.rgb * (0.80 + 0.28 * dif), g.a * 0.85);
    }
    // neighbouring countries: a touch greyer; the national border as a fine engraved line
    col *= mix(0.93, 1.0, isl.g);
    float fw = max(fwidth(isl.g), 1e-4);
    col *= 1.0 - 0.16 * (1.0 - smoothstep(0.5, 1.5, abs(isl.g - 0.5) / fw));
    gl_FragColor = vec4(aerial(col, vW, uFog, uFogR), 1.0);
  }`;
// the cut sides of the model, from the relief down to the base
const wallVS = /* glsl */`
  varying vec3 vW; varying vec3 vN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normal;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const wallFS = /* glsl */`
  uniform vec3 uFog; uniform vec2 uFogR; uniform float uBase; uniform float uVE;
  varying vec3 vW; varying vec3 vN;
  ${CLAY_GLSL}
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 L = ${SUN_GLSL};
    float light = 0.30 + 0.62 * max(dot(n, L), 0.0) + 0.10 * max(n.z, 0.0);
    vec3 col = clay(light) * 0.95;
    // fine layers every 250 m of height, like a cut contour-layer model
    float hm = vW.y / uVE * 1000.0, fw = max(fwidth(hm), 1e-3);
    float lay = 1.0 - smoothstep(0.4, 1.4, abs(fract(hm / 250.0 + 0.5) - 0.5) * 250.0 / fw);
    col *= 1.0 - 0.06 * lay;
    col *= mix(0.80, 1.0, smoothstep(uBase, uBase + 2.5, vW.y));   // darker towards the table
    gl_FragColor = vec4(aerial(col, vW, uFog, uFogR), 1.0);
  }`;
// the table: background colour with the model's soft contact shadow
const groundVS = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const groundFS = /* glsl */`
  uniform sampler2D uSh; uniform vec3 uBG;
  varying vec2 vUv;
  void main() {
    float s = texture2D(uSh, vUv).r;
    gl_FragColor = vec4(uBG * (1.0 - 0.40 * s), 1.0);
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
    float fr = pow(1.0 - abs(dot(normalize(vN), v)), 3.0);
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
  const a = blurField(f, T.nx, T.ny);
  HN = blurField(blurField(a, T.nx, T.ny), T.nx, T.ny);
  return a;
}
const hN = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? NaN : HN[r * T.nx + c]);
// ------------------------------------------------------------------ the model's outline
// The model is cut from DHM200 like a physical relief model: Switzerland plus up to ISL_KM of
// the real neighbouring relief that DHM200 contains, kept 1.6 km away from where the data
// stops, with rounded corners. ISL: 1 inside the model, 0 outside (smooth, cut at 0.5).
// CHM: 1 inside Switzerland (the swisstopo mask of prepare_data.py). HF: heights with the
// no-data holes next to the model filled, only so the triangles at the cut have corners.
const ISL_KM = 6;
let ISL, CHM, HF, islTex;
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
  const dCH = chamfer(CHM, nx, ny), dNo = chamfer(noData, nx, ny);
  const reach = ISL_KM * 1000 / T.cell_m, keep = 1200 / T.cell_m;
  let f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = !noData[i] && dCH[i] <= reach && dNo[i] >= keep ? 1 : 0;
  f = boxBlur(f, nx, ny, 5, 3);                 // rounds the corners of the DHM200 map sheets (~2 km)
  // Switzerland is always inside; a softened mask keeps the cut smooth where the data ends at the border
  const chSoft = boxBlur(Float32Array.from(CHM), nx, ny, 1, 2);
  for (let i = 0; i < n; i++) {
    if (noData[i]) f[i] = 0;
    else f[i] = Math.max(f[i], CHM[i] ? Math.max(0.52, chSoft[i]) : chSoft[i]);
  }
  ISL = f;
  // fill the no-data cells next to the model (mean of known neighbours, 6 rings)
  HF = Float32Array.from(H);
  for (let pass = 0; pass < 6; pass++) {
    const nf = Float32Array.from(HF);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c; if (!isNaN(HF[i])) continue;
      let s = 0, w = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= nx || rr >= ny) continue;
        const v = HF[rr * nx + cc]; if (!isNaN(v)) { s += v; w++; }
      }
      if (w) nf[i] = s / w;
    }
    HF = nf;
  }
  // texture: R = model outline field, G = Switzerland (lightly softened, for the engraved border)
  const chs = boxBlur(Float32Array.from(CHM), nx, ny, 1, 1);
  const px = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    px[i * 4] = Math.round(Math.min(1, Math.max(0, ISL[i])) * 255);
    px[i * 4 + 1] = Math.round(chs[i] * 255);
    px[i * 4 + 3] = 255;
  }
  islTex = new THREE.DataTexture(px, nx, ny, THREE.RGBAFormat);
  islTex.magFilter = islTex.minFilter = THREE.LinearFilter;
  islTex.needsUpdate = true;
}
const isl = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? 0 : ISL[r * T.nx + c]);
const hF = (c, r) => (c < 0 || r < 0 || c >= T.nx || r >= T.ny ? NaN : HF[r * T.nx + c]);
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
function buildTerrain(c0, r0, c1, r1, step) {
  const cols = Math.floor((c1 - c0) / step) + 1, rows = Math.floor((r1 - r0) / step) + 1;
  const pos = new Float32Array(cols * rows * 3), nor = new Float32Array(cols * rows * 3);
  const valid = new Uint8Array(cols * rows);
  const ice = new Float32Array(cols * rows);
  const sh = new Float32Array(cols * rows), ao = new Float32Array(cols * rows), inside = new Uint8Array(cols * rows);
  const cs = T.cell_m;
  const hn = step > 1 ? hN : hRaw;             // overview: shading normals from the softer field
  for (let j = 0; j < rows; j++) {
    const r = r0 + j * step;
    for (let i = 0; i < cols; i++) {
      const c = c0 + i * step, k = j * cols + i;
      let h = hF(c, r);                         // filled heights: the cut edge needs both sides
      const E = T.x_first_centre + c * cs, N = T.y_first_centre - r * cs;
      valid[k] = isNaN(h) ? 0 : 1;
      inside[k] = isl(c, r) > 0.02 ? 1 : 0;
      if (Hice) ice[k] = ySc(Hice[r * T.nx + c]);
      if (isNaN(h)) h = 0;
      pos[k * 3] = sx(E); pos[k * 3 + 1] = ySc(h); pos[k * 3 + 2] = sz(N);
      const s = Math.max(1, step >> 1);
      const hc = isNaN(hn(c, r)) ? h : hn(c, r);
      const hl = hn(c - s, r), hr = hn(c + s, r), hu = hn(c, r - s), hd = hn(c, r + s);
      const gx = ((isNaN(hr) ? hc : hr) - (isNaN(hl) ? hc : hl)) / (2 * s * cs) * VE;
      const gn = ((isNaN(hu) ? hc : hu) - (isNaN(hd) ? hc : hd)) / (2 * s * cs) * VE;  // dh/dN
      // y = f(x, z); z = -N  ->  normal = (-fx, 1, -fz) = (-gx, 1, gn)
      const l = Math.hypot(gx, 1, gn);
      nor[k * 3] = -gx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = gn / l;
      const lit = valid[k] && (inside[k] || isl(c - step, r) > 0 || isl(c + step, r) > 0 || isl(c, r - step) > 0 || isl(c, r + step) > 0);
      sh[k] = lit ? shadowAt(c, r, h) : 1;
      ao[k] = lit ? aoAt(c, r, h) : 1;
    }
  }
  const idx = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;   // far outside the model
    const n = valid[a] + valid[b] + valid[c] + valid[d];
    if (n === 4) idx.push(a, c, b, b, c, d);
    else if (n === 3) {
      if (!valid[a]) idx.push(b, c, d); else if (!valid[b]) idx.push(a, c, d);
      else if (!valid[c]) idx.push(a, d, b); else idx.push(a, c, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aIce', new THREE.BufferAttribute(ice, 1));
  g.setAttribute('aSh', new THREE.BufferAttribute(sh, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

const fogU = { value: new THREE.Color(0xe9ebee) }, fogR = { value: new THREE.Vector2(400, 900) };
const islGeo = { value: new THREE.Vector4() }, islSize = { value: new THREE.Vector2() };   // filled in init
const timeU = { value: 0 }, scanU = { value: 0 };
const carveU = { value: 1 }, iceXU = { value: 1 }, iceOnU = { value: 1 };
const ratioU = { value: new Array(12).fill(1) };
function terrainMaterial(tex, bounds, offset = false) {
  return new THREE.ShaderMaterial({
    vertexShader: terrainVS, fragmentShader: terrainFS,
    uniforms: { uTex: { value: tex }, uB: { value: bounds }, uFog: fogU, uFogR: fogR, uVE: { value: VE }, uTime: timeU, uScan: scanU,
      uCarve: carveU, uIceX: iceXU, uIsl: { value: islTex }, uIG: islGeo, uIS: islSize },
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

// ------------------------------------------------------------------ the model's sides and the table
// Marching squares on the outline field (cell centres, cut at 0.5): one vertical quad per
// segment, from the relief down to BASE. Then a soft contact shadow on the table.
function hFbil(cf, rf) {
  const c = Math.floor(cf), r = Math.floor(rf), dx = cf - c, dy = rf - r;
  let s = 0, w = 0;
  for (const [cc, rr, ww] of [[c, r, (1 - dx) * (1 - dy)], [c + 1, r, dx * (1 - dy)], [c, r + 1, (1 - dx) * dy], [c + 1, r + 1, dx * dy]]) {
    const v = hF(cc, rr); if (!isNaN(v)) { s += v * ww; w += ww; }
  }
  return w ? s / w : 0;
}
function buildSides() {
  const nx = T.nx, ny = T.ny, cs = T.cell_m, th = 0.5;
  const pos = [], nor = [];
  const FS = boxBlur(ISL, nx, ny, 2, 2);        // a softer copy of the outline, only for the wall normals
  const fs = (cf, rf) => {
    const c = Math.max(0, Math.min(nx - 2, Math.floor(cf))), r = Math.max(0, Math.min(ny - 2, Math.floor(rf))), dx = cf - c, dy = rf - r;
    return FS[r * nx + c] * (1 - dx) * (1 - dy) + FS[r * nx + c + 1] * dx * (1 - dy) + FS[(r + 1) * nx + c] * (1 - dx) * dy + FS[(r + 1) * nx + c + 1] * dx * dy;
  };
  const P = (cf, rf) => [sx(T.x_first_centre + cf * cs), sz(T.y_first_centre - rf * cs)];
  const seg = (c1, r1, c2, r2) => {
    const mc = (c1 + c2) / 2, mr = (r1 + r2) / 2;
    const gc = fs(mc + 1.5, mr) - fs(mc - 1.5, mr), gr = fs(mc, mr + 1.5) - fs(mc, mr - 1.5);
    // outward = down the field; grid +c = +x, +r = +z
    let nxw = -gc, nzw = -gr; const l = Math.hypot(nxw, nzw) || 1; nxw /= l; nzw /= l;
    const [x1, z1] = P(c1, r1), [x2, z2] = P(c2, r2);
    const y1 = ySc(hFbil(c1, r1)) + 0.01, y2 = ySc(hFbil(c2, r2)) + 0.01;
    pos.push(x1, y1, z1, x1, BASE, z1, x2, y2, z2, x2, y2, z2, x1, BASE, z1, x2, BASE, z2);
    for (let k = 0; k < 6; k++) nor.push(nxw, 0, nzw);
  };
  for (let r = 0; r < ny - 1; r++) for (let c = 0; c < nx - 1; c++) {
    const v0 = isl(c, r), v1 = isl(c + 1, r), v2 = isl(c + 1, r + 1), v3 = isl(c, r + 1);
    const b0 = v0 >= th, b1 = v1 >= th, b2 = v2 >= th, b3 = v3 >= th;
    if (b0 === b1 && b1 === b2 && b2 === b3) continue;
    const t = (a, b) => (th - a) / (b - a);
    const e = [
      b0 !== b1 ? [c + t(v0, v1), r] : null,          // top
      b1 !== b2 ? [c + 1, r + t(v1, v2)] : null,      // right
      b2 !== b3 ? [c + 1 - t(v2, v3), r + 1] : null,  // bottom
      b3 !== b0 ? [c, r + 1 - t(v3, v0)] : null,      // left
    ];
    const pts = e.map((q, i) => (q ? i : -1)).filter((i) => i >= 0);
    if (pts.length === 2) seg(...e[pts[0]], ...e[pts[1]]);
    else if (pts.length === 4) {
      const ctr = (v0 + v1 + v2 + v3) / 4 >= th;
      if (b0 === ctr) { seg(...e[0], ...e[1]); seg(...e[2], ...e[3]); }
      else { seg(...e[3], ...e[0]); seg(...e[1], ...e[2]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  const walls = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: wallVS, fragmentShader: wallFS, side: THREE.DoubleSide,
    uniforms: { uFog: fogU, uFogR: fogR, uBase: { value: BASE }, uVE: { value: VE } },
  }));
  walls.frustumCulled = false;
  scene.add(walls);

  // contact shadow: the outline at 800 m, a tight dark core + a wide soft shadow away from the sun
  const k = 4, M = 30, w = Math.ceil(nx / k) + 2 * M, h = Math.ceil(ny / k) + 2 * M;
  const m = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) m[j * w + i] = isl((i - M) * k, (j - M) * k) >= th ? 1 : 0;
  const near = boxBlur(m, w, h, 1, 2), far = boxBlur(m, w, h, 6, 3);
  const sc = Math.round(-SUN_DC * 3), sr = Math.round(-SUN_DR * 3);   // the wide shadow falls away from the sun
  const px = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const fi = i - sc, fj = j - sr;
    const fv = fi >= 0 && fj >= 0 && fi < w && fj < h ? far[fj * w + fi] : 0;
    const v = Math.min(1, 0.75 * near[j * w + i] + 0.6 * fv);
    const o = ((h - 1 - j) * w + i) * 4;          // texture row 0 = south (v = 0)
    px[o] = Math.round(v * 255); px[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const [gx0, gz0] = P(-M * k - k / 2, -M * k - k / 2), [gx1, gz1] = P((w - M) * k - k / 2, (h - M) * k - k / 2);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0), new THREE.ShaderMaterial({
    vertexShader: groundVS, fragmentShader: groundFS, uniforms: { uSh: { value: tex }, uBG: { value: BG } },
  }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.set((gx0 + gx1) / 2, BASE - 0.002, (gz0 + gz1) / 2);
  scene.add(plane);
}

// ------------------------------------------------------------------ glacier painting
// One routine paints glaciers into any canvas window (overview or detail).
function hatchPattern(ctx, sp) {
  const c = document.createElement('canvas');
  c.width = c.height = sp;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(40,105,175,0.38)';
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
    for (const g of list) { pathFor(ctx, g, X, Y); ctx.fillStyle = 'rgba(70,140,210,0.20)'; ctx.fill('evenodd'); }
    const ms0 = mask.width / W; mctx.fillStyle = '#fff';
    for (const g of list) { pathFor(mctx, g, (E) => X(E) * ms0, (N) => Y(N) * ms0); mctx.fill('evenodd'); }
    return { color, mask };
  }
  for (const g of list) {
    pathFor(ctx, g, X, Y);
    ctx.fillStyle = S.layers.nodata ? 'rgba(120,170,220,0.30)' : 'rgba(120,170,220,0.10)';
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
  ctx.strokeStyle = 'rgba(25,95,170,0.9)';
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
  const geo = buildTerrain(0, 0, T.nx - 1, T.ny - 1, 2);
  overview.terrain = new THREE.Mesh(geo, terrainMaterial(overview.tex, boundsOf(overview.win)));
  scene.add(overview.terrain);
  // ice layer: same grid, only where glaciers exist (cells in glacier window)
  const shellGeo = geo.clone();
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
  overview.cut = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);
  overview.shell = new THREE.Mesh(shellGeo, shellMaterial(overview.maskTex, b, overview.cut));
  overview.shell.renderOrder = 2;
  scene.add(overview.shell);

  // the model's cut sides, the table and its contact shadow
  buildSides();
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
  const col = new THREE.Color(), lost = new THREE.Color(0x7d858f);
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
  uniform float uOn; uniform float uTime; uniform vec3 uFog; uniform vec2 uFogR;
  varying vec3 vW; varying vec3 vN; varying float vT;
  void main() {
    if (vT < 0.5) discard;
    vec3 n = vN;
    // slow liquid shimmer on the surface (lighting only, geometry untouched)
    float t = uTime * 0.35;
    n = normalize(n + 0.035 * vec3(sin(vW.x * 47.0 + t) + sin(vW.z * 31.0 - t * 1.3), 0.0,
                                   cos(vW.z * 43.0 + t * 0.8) + sin((vW.x + vW.z) * 23.0 + t)));
    vec3 v = normalize(cameraPosition - vW);
    vec3 L = ${SUN_GLSL};
    // Beer-Lambert: deeper ice absorbs more -> deeper blue, less see-through
    float ab = 1.0 - exp(-vT / 160.0);
    vec3 thin = vec3(0.56, 0.80, 0.97), deep = vec3(0.05, 0.33, 0.72);
    vec3 col = mix(thin, deep, ab) * (0.76 + 0.36 * max(dot(n, L), 0.0));
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float spec = pow(max(dot(n, normalize(L + v)), 0.0), 80.0);
    float a = clamp(0.46 + 0.46 * ab + 0.15 * fr, 0.0, 0.94);
    float rim = smoothstep(30.0, 2.0, vT);                 // thin margins: lighter, glassy edge
    vec3 rgb = col * a + vec3(0.80, 0.92, 1.0) * (rim * 0.26 + fr * 0.18) * a + vec3(1.0) * spec * 0.30;
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.6 * smoothstep(uFogR.x, uFogR.y, d)) * uOn;
    gl_FragColor = vec4(rgb * f, a * f);
  }`;
// the same model at 1915: a delicate glassy shell over the ice that is gone (modelled)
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
  uniform float uOn; uniform vec3 uFog; uniform vec2 uFogR; uniform float uVE;
  varying vec3 vW; varying vec3 vN; varying float vGap;
  void main() {
    if (vGap < 3.0) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    if (!gl_FrontFacing) n = -n;
    vec3 L = ${SUN_GLSL};
    float fr = pow(1.0 - abs(dot(n, v)), 2.5);
    float spec = pow(max(dot(n, normalize(L + v)), 0.0), 60.0);
    float a = (0.07 + 0.30 * fr) * smoothstep(3.0, 60.0, vGap);
    vec3 col = mix(vec3(0.62, 0.78, 0.94), vec3(0.92, 0.96, 1.0), fr);
    float d = length(cameraPosition - vW);
    float f = (1.0 - 0.7 * smoothstep(uFogR.x, uFogR.y, d)) * uOn;
    a *= f;
    gl_FragColor = vec4(col * a + vec3(1.0) * spec * 0.12 * f * smoothstep(3.0, 60.0, vGap), a);
  }`;
let iceMesh, ghostMesh;
const ghostU = { value: new Array(12).fill(1) };
function buildIce() {
  const C = ICE.cell_m, [gx0, gy0] = ICE.grid_origin_lv95;
  // thickness and catchment per 100 m cell
  const Hc = new Map(), Cc = new Map(), key = (i, j) => i * 100000 + j;
  for (let i = 0; i < iceCells.length; i += 5) {
    const k = key(iceCells[i], iceCells[i + 1]);
    Hc.set(k, iceCells[i + 2] / 10); Cc.set(k, iceCells[i + 4] >> 2);
  }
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
  iceMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: iceVS, fragmentShader: iceFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uOn: iceOnU, uVE: { value: VE }, uTime: timeU, uFog: fogU, uFogR: fogR },
  }));
  iceMesh.frustumCulled = false;
  iceMesh.renderOrder = 1;
  ghostMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: ghostVS, fragmentShader: ghostFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uR: ratioU, uG: ghostU, uOn: iceOnU, uVE: { value: VE }, uFog: fogU, uFogR: fogR },
  }));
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
function renderYear(yr) {
  const r = rowAt(yr), v0 = V1915();
  $('year-out').textContent = yr; $('s-year').textContent = yr;
  if ($('year').value != yr && !S.dragging) $('year').value = yr;
  $('s-vol').textContent = fmt(r[3], 1);
  $('s-bar').style.width = (r[3] / v0 * 100).toFixed(1) + '%';
  const lost = v0 - r[3];
  $('s-loss').textContent = lost >= 0 ? fmt(lost, 1) : '+' + fmt(-lost, 1);
  $('s-pct').textContent = lost > 0.05 ? '−' + fmt(lost / v0 * 100) + '%' : lost < -0.05 ? 'more than 1915' : '0%';
  $('s-mb').textContent = r[2] == null ? 'not given' : `${r[2] > 0 ? '+' : r[2] < 0 ? '−' : ''}${fmt(Math.abs(r[2]), 2)} m w.e.`;
  $('s-area').textContent = fmt(r[1]);
  const yrs = lost * 0.9 / 0.931;
  $('s-water').innerHTML = lost > 0.05
    ? `The ice lost since 1915 equals <b>${fmt(yrs)} ${Math.round(yrs) === 1 ? 'year' : 'years'}</b> of Switzerland's public water supply.`
    : 'Reference: the GLAMOS ice volume for 1915.';
  drawCursor(yr);
  if (S.selected) renderModelInfo(S.selected, yr);
}

// timeline chart: annual mass balance bars + remaining volume
let TL = null;
function drawTimeline() {
  const svg = $('tl-chart'), W = svg.clientWidth || 800, Hh = 64;
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  const rows = MB.catchments.Switzerland;
  const X = (y) => 7 + (y - Y0) / (Y1 - Y0) * (W - 14);
  const z0 = 16, k = 12, bw = Math.max(1, (W - 14) / (Y1 - Y0) - 1.2);
  const vmax = V1915() * 1.02, VY = (v) => Hh - v / vmax * (Hh - 6);
  let bars = '';
  for (const r of rows) {
    if (r[2] == null) continue;
    const h = Math.abs(r[2]) * k;
    bars += `<rect data-y="${r[0]}" x="${(X(r[0]) - bw / 2).toFixed(1)}" y="${(r[2] < 0 ? z0 : z0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, h).toFixed(1)}" fill="${r[2] < 0 ? '#d4733a' : '#3d84cc'}"/>`;
  }
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${X(r[0]).toFixed(1)},${VY(r[3]).toFixed(1)}`).join('');
  let ax = '';
  for (let y = 1920; y <= 2020; y += 10) ax += `<text class="tl-ax" x="${X(y)}" y="${Hh + 14}" text-anchor="middle">${y}</text><line x1="${X(y)}" x2="${X(y)}" y1="${Hh + 2}" y2="${Hh + 5}" stroke="rgba(20,30,40,.25)"/>`;
  svg.innerHTML = `<path d="${line}L${X(Y1)},${Hh}L${X(Y0)},${Hh}Z" fill="rgba(40,110,180,.07)"/>
    <line x1="0" x2="${W}" y1="${z0}" y2="${z0}" stroke="rgba(20,30,40,.2)"/>
    <g id="tl-bars">${bars}</g>
    <path d="${line}" fill="none" stroke="#1f5f99" stroke-width="1.3"/>
    ${ax}
    <line id="tl-cur" y1="-4" y2="${Hh + 2}" stroke="#14191d" stroke-width="1"/>
    <circle id="tl-dot" r="3" fill="#14191d"/>`;
  TL = { X, VY, W };
  drawCursor(Math.round(S.year));
}
function drawCursor(yr) {
  if (!TL) return;
  const x = TL.X(Math.max(Y0, Math.min(Y1, S.year)));
  const c = $('tl-cur'), d = $('tl-dot');
  c.setAttribute('x1', x); c.setAttribute('x2', x);
  d.setAttribute('cx', x); d.setAttribute('cy', TL.VY(volAt('Switzerland', S.year)));
  for (const el of $('tl-bars').children) el.setAttribute('opacity', +el.dataset.y <= yr ? 1 : 0.22);
}

// detail patch at full 200 m resolution with a sharp local texture
function buildDetail(g) {
  clearDetail();
  const w = g.bb[2] - g.bb[0], h = g.bb[3] - g.bb[1];
  const m = Math.max(4500, 0.7 * Math.max(w, h));
  let win = { E0: g.bb[0] - m, E1: g.bb[2] + m, N0: g.bb[1] - m, N1: g.bb[3] + m };
  const side = Math.max(win.E1 - win.E0, win.N1 - win.N0);
  const ce = (win.E0 + win.E1) / 2, cn = (win.N0 + win.N1) / 2;
  win = { E0: ce - side / 2, E1: ce + side / 2, N0: cn - side / 2, N1: cn + side / 2 };
  const px = 2048;
  const { color, mask } = paintWindow(win, px, px, { maskW: 1024, hatch: 9, line: 1.6, blur: 1.5 });
  const tex = canvasTex(color), mtex = canvasTex(mask);
  const c0 = Math.max(0, Math.floor((win.E0 - T.x_first_centre) / T.cell_m));
  const c1 = Math.min(T.nx - 1, Math.ceil((win.E1 - T.x_first_centre) / T.cell_m));
  const r0 = Math.max(0, Math.floor((T.y_first_centre - win.N1) / T.cell_m));
  const r1 = Math.min(T.ny - 1, Math.ceil((T.y_first_centre - win.N0) / T.cell_m));
  const geo = buildTerrain(c0, r0, c1, r1, 1);
  const b = boundsOf(win);
  const mesh = new THREE.Mesh(geo, terrainMaterial(tex, b, true));
  const inner = new THREE.Vector4(b.x + 0.4, b.y + 0.4, b.z - 0.4, b.w - 0.4);
  const shell = new THREE.Mesh(geo, shellMaterial(mtex, b, new THREE.Vector4(1e9, 1e9, -1e9, -1e9)));
  shell.material.uniforms.uLift.value = 0.035;
  shell.renderOrder = 2;
  overview.cut.copy(inner);
  scene.add(mesh, shell);
  S.detail = { mesh, shell, tex, mtex, g };
}
function clearDetail() {
  if (!S.detail) return;
  const d = S.detail;
  scene.remove(d.mesh, d.shell);
  d.mesh.geometry.dispose(); d.mesh.material.dispose(); d.shell.material.dispose();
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
  if (hoverLine) { scene.remove(hoverLine); hoverLine.geometry.dispose(); hoverLine = null; }
  if (g && g !== S.selected && S.mode !== 'model') { hoverLine = outlineOf(g, 0x0f5fa8, 0.75, 0.07); scene.add(hoverLine); }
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
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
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
// home: a low three-quarter view from the south-west along the Alps (Valais in front)
const HOME_AZ = -0.62, HOME_POLAR = 1.02;
function homeView() {
  const wKm = T.nx * T.cell_m / 1000;
  const hf = 2 * Math.atan(TAN * aspect);
  const target = S.mode3d ? new THREE.Vector3(2, 1.5, 22) : new THREE.Vector3(8, 0, 2);
  const dist = S.mode3d
    ? Math.max((wKm * 0.40) / Math.tan(hf / 2), 190 / TAN * 0.5)
    : Math.max((wKm * 0.56) / Math.tan(hf / 2), (T.ny * T.cell_m / 1000 * 0.62) / TAN);
  return { target, pos: S.mode3d ? viewFor(target, dist, HOME_POLAR, HOME_AZ) : viewFor(target, dist, 0.0001, 0) };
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
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); }
  selLine = outlineOf(g, 0x0f5fa8, 1, 0.08);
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
  const pos = S.mode3d ? viewFor(target, dist, 0.98, az) : viewFor(target, dist, 0.0001, 0);
  pos.y = Math.max(pos.y, surfaceY(lvE(pos.x), lvN(pos.z), 0) + 1.2);
  flyTo(target, pos, fromSearch ? 2600 : 2200, 0.35);
  showInfo(g);
}
function clearSelection() {
  S.selected = null;
  if (selLine) { scene.remove(selLine); selLine.geometry.dispose(); selLine = null; }
  clearDetail();
  $('info').hidden = true;
}

function setMode(is3d) {
  S.mode3d = is3d;
  $('v3d').classList.toggle('on', is3d); $('v2d').classList.toggle('on', !is3d);
  $('v3d').setAttribute('aria-pressed', is3d); $('v2d').setAttribute('aria-pressed', !is3d);
  controls.minPolarAngle = 0;
  controls.maxPolarAngle = is3d ? 1.28 : 0.0001;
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
    const x = ci.getContext('2d'), sh = new THREE.Color(0.56, 0.80, 0.97), dp = new THREE.Color(0.05, 0.33, 0.72);
    for (let i = 0; i < ci.width; i++) {
      const ab = 1 - Math.exp(-(i / (ci.width - 1) * RAMP_MAX) / 160);
      col.copy(sh).lerp(dp, ab);
      x.fillStyle = css(col, 0.46 + 0.46 * ab); x.clearRect(i, 0, 1, ci.height); x.fillRect(i, 0, 1, ci.height);
    }
  }
  document.querySelectorAll('.ramp-ax').forEach((ax) => {
    ax.innerHTML = [0, 150, 300, 450, 600].map((v) => `<span style="left:${v / RAMP_MAX * 100}%">${v === 600 ? '600+' : v}</span>`).join('');
  });
}

// labels for the largest glaciers (greedy, no overlaps)
const labelEls = new Map();
const v3 = new THREE.Vector3();
function updateLabels() {
  const W = canvas.clientWidth, Hh = canvas.clientHeight;
  const dist = vDist();
  const minArea = dist > 250 ? 15 : dist > 120 ? 4 : dist > 40 ? 1.5 : 0.6;
  const blocks = ['info', 'legend-box', 'stats-box', 'top-box', 'tools-box'].map((id) => $(id)).filter((el) => el && !el.hidden).map((el) => el.getBoundingClientRect());
  const placed = [];
  const used = new Set();
  for (const g of G) {
    if (g.p.area_km2 < minArea && g !== S.selected) break;
    if (!g.p.name) continue;
    v3.set(sx(g.label[0]), g.labelY + 0.1, sz(g.label[1])).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) continue;
    const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * Hh;
    const w = g.p.name.length * 6.2 + 8;
    if (x - w / 2 < 4 || x + w / 2 > W - 4 || y < 24 || y > Hh - 150) continue;
    if (placed.some((r) => Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < 16)) continue;
    if (blocks.some((b) => x + w / 2 > b.left - 8 && x - w / 2 < b.right + 8 && y > b.top - 8 && y - 18 < b.bottom + 8)) continue;
    placed.push({ x, y, w });
    used.add(g);
    let el = labelEls.get(g);
    if (!el) {
      el = document.createElement('div'); el.className = 'lbl'; el.textContent = g.p.name;
      $('labels').appendChild(el); labelEls.set(g, el);
    }
    el.classList.toggle('sel', g === S.selected);
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.opacity = 1;
    if (placed.length > 12) break;
  }
  for (const [g, el] of labelEls) if (!used.has(g)) el.style.opacity = 0;
}

// ------------------------------------------------------------------ events
function wire() {
  $('v3d').onclick = () => setMode(true);
  $('v2d').onclick = () => setMode(false);
  $('reset').onclick = () => { clearSelection(); goHome(); };
  $('info-close').onclick = () => clearSelection();
  $('src-btn').onclick = () => { $('sources').hidden = !$('sources').hidden; };
  $('src-close').onclick = () => { $('sources').hidden = true; };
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
    tip.innerHTML = `${y} · ${r[2] == null ? '–' : (r[2] > 0 ? '+' : '') + r[2].toFixed(2) + ' m w.e.'} · ${r[3].toFixed(1)} km³`;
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
  aspect = w / h;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  if (MB) drawTimeline();
}

// ------------------------------------------------------------------ loop
let last = performance.now(), labelTick = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  timeU.value += dt;
  if (S.fly) flyFrame(now);
  // time: playback, smooth year, ratios, smooth mode / depth changes
  if (S.playing) {
    S.target = Math.min(Y1, S.target + dt * 8);
    if (S.target >= Y1) setPlaying(false);
    S.year = S.target;
  } else S.year += (S.target - S.year) * Math.min(1, dt * 6);
  if (Math.abs(S.target - S.year) < 0.002) S.year = S.target;
  updateRatios(S.year);
  const model = S.mode === 'model';
  carveU.value += ((model ? 1 : 0) - carveU.value) * Math.min(1, dt * 4);
  iceOnU.value += ((model ? 1 : 0) - iceOnU.value) * Math.min(1, dt * 4);
  shellOn.value = 1 - carveU.value;
  const yr = Math.round(S.year);
  if (yr !== S.shownYear) { S.shownYear = yr; renderYear(yr); } else drawCursor(yr);
  controls.update();
  // never let the camera dip into the relief
  const ground = surfaceY(lvE(camera.position.x), lvN(camera.position.z), BASE) + 0.25;
  if (camera.position.y < ground) camera.position.y = ground;
  const d = controls.getDistance();
  camera.near = Math.max(0.05, d * 0.01); camera.far = d * 4 + 600;
  camera.updateProjectionMatrix();
  // points keep their ground size: pixels per km at distance 1
  if (ptsMesh) ptsMesh.material.uniforms.uScale.value = canvas.clientHeight * renderer.getPixelRatio() / (2 * TAN);
  fogR.value.set(d * 1.0, d * 2.6);
  composer.render();
  if (++labelTick % 3 === 0) updateLabels();
}

// ------------------------------------------------------------------ init
(async function init() {
  try {
    const [manifest, extMeta, terrainBuf, chBuf, border, glaciers, cellBuf, mb, iceMeta, iceBuf] = await load();
    MB = mb; ICE = iceMeta; iceCells = new Int16Array(iceBuf);
    T = extMeta;             // full DHM200 extent, including the strip outside Switzerland
    thMeta = manifest.thickness;
    H = smoothTerrain(new Int16Array(terrainBuf));
    buildIsland(new Int16Array(chBuf), manifest.terrain);
    cells = new Int16Array(cellBuf);
    E0 = T.x_first_centre + (T.nx - 1) * T.cell_m / 2;
    N0 = T.y_first_centre - (T.ny - 1) * T.cell_m / 2;
    islGeo.value.set(sx(T.x_first_centre), sz(T.y_first_centre), T.cell_m / 1000, 0);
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
    buildOverview(border);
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
    window.__map = { S, G, focusGlacier, setMode, goHome, camera, controls, setYear, setPlaying, setDataMode };
  } catch (err) {
    console.error(err);
    loadTxt.textContent = location.protocol === 'file:'
      ? 'Open this page through a local server (see README): browsers block data files on file://'
      : 'Could not load the map data: ' + err.message;
  }
})();
