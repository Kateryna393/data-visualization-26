/* =========================================================================
   X-RAY MAP — raw WebGL, no library.
   - Point-cloud relief of Switzerland (additive glow, X-ray look).
   - Remaining ice: bright points, colour = relative ice thickness.
   - Lost ice since the baseline: turquoise "water" glow, brighter where
     more was lost.
   - 3D orbit view ↔ 2D plan view (bathymetry-style contours + graticule).
   - Click a glacier to fly in; a high-resolution local model fades in.
   The ice volume drawn per glacier is proportional to its (demo) volume.
   ========================================================================= */

(function () {
  const M = (GL.map = {});
  const SW = GL.swiss;

  /* ---------------- small mat4 helpers (column-major) ---------------- */
  const m4 = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f); return o; },
    trans(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    rx(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    rz(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
    id() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; }
  };

  /* ---------------- shaders ---------------- */
  const PTS_VS = `
attribute vec3 aPos; attribute float aVal; attribute float aRnd; attribute float aShade;
uniform mat4 uMVP; uniform float uSize; uniform float uDist; uniform float uDpr; uniform float uFog;
varying float vVal; varying float vShade; varying float vFog;
void main(){ vec4 q = uMVP * vec4(aPos,1.0); gl_Position = q;
  gl_PointSize = clamp(uSize * uDist / max(q.w, 0.001), 0.6, 90.0) * uDpr * (0.65 + 0.7 * aRnd); vVal = aVal; vShade = aShade;
  vFog = 1.0 - uFog * clamp((q.w - uDist * 0.75) / (uDist * 0.8), 0.0, 1.0); }`;
  const PTS_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uColA; uniform vec3 uColB; uniform float uAlpha; uniform float uShadeAmt; uniform float uHeat;
varying float vVal; varying float vShade; varying float vFog;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard;
  float a = exp(-d * d * 3.2); vec3 col = mix(uColA, uColB, clamp(vVal, 0.0, 1.0));
  col *= mix(1.0, 0.25 + 1.35 * vShade, uShadeAmt);
  float lum = dot(col, vec3(0.3, 0.5, 0.2));
  col = mix(col, vec3(1.0, 0.42, 0.12) * (lum * 2.2 + 0.03), clamp(uHeat, 0.0, 1.0) * 0.75);
  col = mix(col, vec3(0.20, 0.42, 1.0) * (lum * 2.0 + 0.02), clamp(-uHeat, 0.0, 1.0) * 0.6);
  float al = uAlpha * vFog;
  gl_FragColor = vec4(col * a * al, a * al); }`;

  const ICE_VS = `
attribute vec3 aPos; attribute float aCur; attribute float aRef; attribute float aAux; attribute float aRnd;
uniform mat4 uMVP; uniform float uSize; uniform float uDist; uniform float uDpr; uniform float uZ; uniform float uLayer;
varying float vCur; varying float vRef; varying float vAux; varying float vRnd;
void main(){ vec3 p = aPos; p.z += aCur * uZ; vec4 q = uMVP * vec4(p, 1.0); gl_Position = q;
  float vis = (aCur > 0.0005 || aRef > 0.0005) ? 1.0 : 0.0;
  if (uLayer > 0.5 && uLayer < 1.5 && aCur <= 0.0005) vis = 0.0;
  gl_PointSize = vis * clamp(uSize * uDist / max(q.w, 0.001), 0.6, 80.0) * uDpr * (0.55 + 0.9 * aRnd);
  vCur = aCur; vRef = aRef; vAux = aAux; vRnd = aRnd; }`;
  const ICE_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float uAlpha; uniform float uLayer; uniform float uMaxT; uniform float uWater; uniform float uTime;
varying float vCur; varying float vRef; varying float vAux; varying float vRnd;
vec3 ramp(float t){
  vec3 c0 = vec3(0.03,0.16,0.24), c1 = vec3(0.04,0.33,0.48), c2 = vec3(0.17,0.62,0.83), c3 = vec3(0.66,0.92,1.0), c4 = vec3(0.95,1.0,1.0);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25); }
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0; if (d > 1.0) discard;
  float a = exp(-d * d * 2.6); vec3 col; float al;
  if (vCur > 0.0005) {
    float t = clamp(vCur / uMaxT, 0.0, 1.0);
    col = ramp(0.15 + 0.85 * t); al = 0.30 + 0.70 * t;
    if (uLayer > 1.5 && uLayer < 2.5) { float m = clamp(-vAux / 3.0, 0.0, 1.0);
      col = vAux >= 0.0 ? vec3(0.25, 0.55, 1.0) : mix(vec3(0.35, 0.70, 0.95), vec3(0.95, 1.0, 1.0), m); al = 0.35 + 0.65 * (vAux >= 0.0 ? 0.6 : m); }
  } else {
    float t = clamp(vRef / uMaxT, 0.0, 1.0);
    col = vec3(0.09, 0.85, 0.80); al = (0.30 + 0.70 * t) * uWater * (0.55 + 0.45 * sin(uTime * 1.7 + vRnd * 40.0));
  }
  gl_FragColor = vec4(col * a * al * uAlpha, a * al * uAlpha); }`;

  const LINE_VS = `attribute vec3 aPos; uniform mat4 uMVP; uniform float uLift; void main(){ gl_Position = uMVP * vec4(aPos + vec3(0.0,0.0,uLift), 1.0); }`;
  const LINE_FS = `precision highp float; uniform vec4 uCol; void main(){ gl_FragColor = vec4(uCol.rgb * uCol.a, uCol.a); }`;

  /* ---------------- state ---------------- */
  let gl, canvas, dpr = 1, W = 0, H = 0;
  let P = {}, B = {};                      // programs, buffers
  let model = null, year = null, ref = null, first = null;
  let layer = 0;                           // 0 volume · 1 thickness · 2 mass balance · 3 temperature
  const cam = { tx: 0, ty: -6, tz: 0, dist: 300, yaw: -0.28, pitch: 0.9, fov: 0.70 };
  const goal = { ...cam };
  let mode2d = 0, mode2dGoal = 0;          // 0 = 3D, 1 = 2D (animated)
  let focusId = null, detailA = 0, detailGoal = 0, detail = null;
  let ice = null;                          // overview ice point data
  let glState = [];                        // per glacier {f, fRef, fGoal, fRefGoal}
  let callbacks = {};
  let dirtyIce = true, lastContour = 0;
  let mvp = m4.id();
  let detailContourBusy = false;
  let heat = 0, heatGoal = 0, lastInteract = 0;

  /* ---------------- GL setup ---------------- */
  function compile(vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const info = { p, a: {}, u: {} };
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); for (let i = 0; i < na; i++) { const n = gl.getActiveAttrib(p, i).name; info.a[n] = gl.getAttribLocation(p, n); }
    const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < nu; i++) { const n = gl.getActiveUniform(p, i).name; info.u[n] = gl.getUniformLocation(p, n); }
    return info;
  }
  function buf(data, usage) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; }
  function attr(prog, name, b, size) { const loc = prog.a[name]; if (loc === undefined || loc < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); }
  function disableAll() { const n = gl.getParameter(gl.MAX_VERTEX_ATTRIBS); for (let i = 0; i < Math.min(n, 8); i++) gl.disableVertexAttribArray(i); }

  /* ---------------- geometry: overview ---------------- */
  function buildOverview() {
    const bb = SW.bbox;
    const nx = 340, ny = Math.round(nx * ((bb.lat1 - bb.lat0) / ((bb.lon1 - bb.lon0) * Math.cos(46.8 * Math.PI / 180))));
    const hgrid = new Float32Array(nx * ny), inside = new Uint8Array(nx * ny);
    const LON = (i) => bb.lon0 + (i / (nx - 1)) * (bb.lon1 - bb.lon0), LAT = (j) => bb.lat0 + (j / (ny - 1)) * (bb.lat1 - bb.lat0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const lon = LON(i), lat = LAT(j);
      if (!SW.inside(lon, lat)) continue;
      inside[j * nx + i] = SW.inLake(lon, lat) ? 2 : 1;
      hgrid[j * nx + i] = SW.height(lon, lat, 5);
    }
    // hillshade (light from north-west, like a printed relief map)
    const cell = (SW.toXY(LON(1), LAT(0))[0] - SW.toXY(LON(0), LAT(0))[0]);
    const Lx = -0.55, Ly = 0.55, Lz = 0.63;
    const shadeAt = (i, j) => {
      const h = (ii, jj) => hgrid[Math.min(ny - 1, Math.max(0, jj)) * nx + Math.min(nx - 1, Math.max(0, ii))] * SW.Z;
      const dx = (h(i + 1, j) - h(i - 1, j)) / (2 * cell), dy = (h(i, j + 1) - h(i, j - 1)) / (2 * cell);
      const nl = Math.hypot(dx, dy, 1);
      return Math.max(0, (-dx * Lx - dy * Ly + Lz) / nl);
    };
    const pos = [], val = [], rnd = [], shd = [], lpos = [], lval = [], lrnd = [], lshd = [];
    let seed = 5; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i; if (!inside[k]) continue;
      const lon = LON(i) + (r() - 0.5) * (bb.lon1 - bb.lon0) / nx, lat = LAT(j) + (r() - 0.5) * (bb.lat1 - bb.lat0) / ny;
      const [x, y] = SW.toXY(lon, lat);
      if (inside[k] === 2) { if (r() < 0.5) { lpos.push(x, y, 0.4); lval.push(0); lrnd.push(r()); lshd.push(0.6); } continue; }
      const h = hgrid[k];
      pos.push(x, y, h * SW.Z); val.push(h); rnd.push(r()); shd.push(shadeAt(i, j));
    }
    B.terr = { pos: buf(new Float32Array(pos)), val: buf(new Float32Array(val)), rnd: buf(new Float32Array(rnd)), shade: buf(new Float32Array(shd)), n: val.length };
    B.lakePts = { pos: buf(new Float32Array(lpos)), val: buf(new Float32Array(lval)), rnd: buf(new Float32Array(lrnd)), shade: buf(new Float32Array(lshd)), n: lval.length };

    // elevation contours
    const thresholds = d3.range(0.2, 0.97, 0.05);
    const cont = d3.contours().size([nx, ny]).smooth(true).thresholds(thresholds)(hgrid);
    const lp = [];
    cont.forEach((c) => c.coordinates.forEach((poly) => poly.forEach((ring) => {
      for (let k = 0; k < ring.length - 1; k++) {
        const a = gridToXY(ring[k], nx, ny), b = gridToXY(ring[k + 1], nx, ny);
        lp.push(a[0], a[1], c.value * SW.Z, b[0], b[1], c.value * SW.Z);
      }
    })));
    B.cont = { pos: buf(new Float32Array(lp)), n: lp.length / 3 };

    // border + lakes
    const seg = (ring, z, out) => { for (let k = 0; k < ring.length - 1; k++) { const a = SW.toXY(...ring[k]), b = SW.toXY(...ring[k + 1]); out.push(a[0], a[1], z, b[0], b[1], z); } };
    const op = []; seg(SW.outline, 0, op);
    B.border = { pos: buf(new Float32Array(op)), n: op.length / 3 };
    const lk = []; SW.lakes.forEach((l) => seg(l.pts.concat([l.pts[0]]), 0.5, lk));
    B.lakes = { pos: buf(new Float32Array(lk)), n: lk.length / 3 };

    // instrument base grid under the map (3D)
    const gp = [], z0 = -3;
    for (let lo = 5.75; lo <= 10.75 + 1e-9; lo += 0.25) { const a = SW.toXY(lo, 45.6), b = SW.toXY(lo, 48.0); gp.push(a[0], a[1], z0, b[0], b[1], z0); }
    for (let la = 45.6; la <= 48.0 + 1e-9; la += 0.2) { const a = SW.toXY(5.75, la), b = SW.toXY(10.75, la); gp.push(a[0], a[1], z0, b[0], b[1], z0); }
    B.grid = { pos: buf(new Float32Array(gp)), n: gp.length / 3 };
    // drop lines from the border down to the base (a "specimen" plinth)
    const dp = [];
    for (let k = 0; k < SW.outline.length - 1; k += 2) { const a = SW.toXY(...SW.outline[k]); dp.push(a[0], a[1], 0, a[0], a[1], z0); }
    B.drops = { pos: buf(new Float32Array(dp)), n: dp.length / 3 };
  }
  function gridToXY([gi, gj], nx, ny) {
    const bb = SW.bbox;
    return SW.toXY(bb.lon0 + (gi / (nx - 1)) * (bb.lon1 - bb.lon0), bb.lat0 + (gj / (ny - 1)) * (bb.lat1 - bb.lat0));
  }

  /* ---------------- overview ice points ---------------- */
  function buildIce() {
    let seed = 17; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pos = [], base = [], gidx = [], rnd = [];
    const ranges = [];
    SW.glaciers.forEach((g) => {
      const n = g.named ? Math.round(320 + 2600 * g.size) : Math.round(70 + 1600 * g.size);
      const start = base.length;
      // downhill direction for the tongue
      const e = 0.02, h0 = SW.height(g.lon, g.lat, 3);
      const gx = SW.height(g.lon + e, g.lat, 3) - SW.height(g.lon - e, g.lat, 3), gy = SW.height(g.lon, g.lat + e, 3) - SW.height(g.lon, g.lat - e, 3);
      let dl = Math.hypot(gx, gy) || 1; const dx = -gx / dl, dy = -gy / dl;
      const lobes = [r() * 6.28, r() * 6.28, r() * 6.28];
      for (let k = 0; k < n; k++) {
        let lon, lat, b;
        if (r() < 0.72) {
          const th = r() * Math.PI * 2;
          const shape = 0.62 + 0.22 * Math.cos(th * 2 + lobes[0]) + 0.16 * Math.cos(th * 3 + lobes[1]);
          const rr = Math.sqrt(r());
          lon = g.lon + Math.cos(th) * rr * shape * g.r; lat = g.lat + Math.sin(th) * rr * shape * g.r * 0.72;
          b = Math.pow(1 - rr * rr, 1.2);
        } else {
          const s = r(), L = g.r * 1.7, w = g.r * 0.32 * (1 - s * 0.75);
          const off = (r() - 0.5) * 2 * w;
          lon = g.lon + dx * s * L - dy * off; lat = g.lat + (dy * s * L + dx * off) * 0.72;
          b = (1 - s) * 0.55 * (1 - Math.abs(off) / w);
        }
        b *= (0.7 + 0.5 * SW.ridged(lon * 40, lat * 40, 2)) * Math.pow(g.size, 0.3);
        if (!SW.inside(lon, lat)) continue;
        const [x, y] = SW.toXY(lon, lat);
        pos.push(x, y, SW.height(lon, lat, 4) * SW.Z + 0.3); base.push(b); gidx.push(g.id); rnd.push(r());
      }
      ranges[g.id] = [start, base.length];
    });
    const N = base.length;
    ice = { n: N, base: Float32Array.from(base), g: Int32Array.from(gidx), cur: new Float32Array(N), ref: new Float32Array(N), aux: new Float32Array(N), ranges, sorted: [], xy: Float32Array.from(pos) };
    // sorted bases per glacier for exact volume threshold
    SW.glaciers.forEach((g) => {
      const [a, b] = ranges[g.id];
      const s = Float64Array.from(ice.base.subarray(a, b)).sort().reverse();
      const pre = new Float64Array(s.length + 1); for (let k = 0; k < s.length; k++) pre[k + 1] = pre[k] + s[k];
      ice.sorted[g.id] = { s, pre };
    });
    ice.maxT = d3.max(ice.base);
    B.ice = {
      pos: buf(Float32Array.from(pos)), rnd: buf(Float32Array.from(rnd)),
      cur: buf(ice.cur, gl.DYNAMIC_DRAW), ref: buf(ice.ref, gl.DYNAMIC_DRAW), aux: buf(ice.aux, gl.DYNAMIC_DRAW), n: N
    };
  }

  /* threshold c such that Σ max(0, b − c) = f · Σ b  (exact) */
  function solveCut(sp, f) {
    if (!sp || !sp.s.length) return 1e9;
    if (f >= 1) return 0;
    if (f <= 0) return 1e9;
    const target = f * sp.pre[sp.s.length];
    for (let k = 1; k <= sp.s.length; k++) {
      const c = (sp.pre[k] - target) / k, up = sp.s[k - 1], lo = k < sp.s.length ? sp.s[k] : 0;
      if (c <= up && c >= lo) return c;
    }
    return 0;
  }

  /* ---------------- detail model for one glacier ---------------- */
  const DZ = () => SW.Z * 0.42;   // gentler relief in the close-up
  function buildDetail(g) {
    const R = Math.max(0.05, g.r * 1.25);
    const n = 150, latR = R * 0.72;
    const hg = new Float32Array(n * n), hb = new Float32Array(n * n), pos = [], val = [], rnd = [];
    let seed = 100 + g.id; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const nn = SW.noise.makeNoise(300 + g.id);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const lon = g.lon - R + (2 * R * i) / (n - 1), lat = g.lat - latR + (2 * latR * j) / (n - 1);
      let h = SW.height(lon, lat, 4);
      hb[j * n + i] = h;
      let a = 0.5, f = 1, rd = 0; for (let o = 0; o < 4; o++) { rd += a * Math.pow(1 - Math.abs(nn(lon * 26 * f, lat * 26 * f)), 2.2); a *= 0.5; f *= 2.1; }
      h = h + 0.22 * rd * SW.ss(0.3, 0.6, h);
      hg[j * n + i] = h;
    }
    const cellD = (2 * R / (n - 1)) * 100 * Math.cos(46.8 * Math.PI / 180), shd = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const rr = Math.hypot(i / (n - 1) - 0.5, j / (n - 1) - 0.5) * 2;
      if (rr > 1 || r() > 1 - Math.pow(rr, 4)) continue;
      const lon = g.lon - R + (2 * R * i) / (n - 1), lat = g.lat - latR + (2 * latR * j) / (n - 1), h = hg[j * n + i];
      const H = (ii, jj) => hg[Math.min(n - 1, Math.max(0, jj)) * n + Math.min(n - 1, Math.max(0, ii))] * DZ();
      const dx = (H(i + 1, j) - H(i - 1, j)) / (2 * cellD), dy = (H(i, j + 1) - H(i, j - 1)) / (2 * cellD), nl = Math.hypot(dx, dy, 1);
      const [x, y] = SW.toXY(lon + (r() - 0.5) * 2 * R / n, lat + (r() - 0.5) * 2 * latR / n);
      pos.push(x, y, h * DZ()); val.push(Math.min(1, h)); rnd.push(r()); shd.push(Math.max(0, (0.55 * dx - 0.55 * dy + 0.63) / nl));
    }
    // ice potential = basin fill near the glacier centre
    let S = Float32Array.from(hb);
    const blur = (src, rad) => {
      const t = new Float32Array(src.length), o = new Float32Array(src.length);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -rad; k <= rad; k++) { const ii = Math.min(n - 1, Math.max(0, i + k)); s += src[j * n + ii]; c++; } t[j * n + i] = s / c; }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -rad; k <= rad; k++) { const jj = Math.min(n - 1, Math.max(0, j + k)); s += t[jj * n + i]; c++; } o[j * n + i] = s / c; }
      return o;
    };
    for (let k = 0; k < 3; k++) S = blur(S, 7);
    /* organic glacier body: warped lobed basin + branches + a tongue down-valley */
    const Pot = new Float32Array(n * n);
    const e = 0.02;
    const gx = SW.height(g.lon + e, g.lat, 3) - SW.height(g.lon - e, g.lat, 3), gy = SW.height(g.lon, g.lat + e, 3) - SW.height(g.lon, g.lat - e, 3);
    const gl0 = Math.hypot(gx, gy) || 1, tx = -gx / gl0, ty = -gy / gl0;
    const l0 = r() * 6.28, l1 = r() * 6.28, l2 = r() * 6.28;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let du = (i / (n - 1) - 0.5) * 2, dv = (j / (n - 1) - 0.5) * 2;
      // domain warp for ragged, organic margins
      du += 0.16 * nn(du * 2.3 + 7, dv * 2.3) + 0.05 * nn(du * 9, dv * 9 + 3);
      dv += 0.16 * nn(du * 2.3, dv * 2.3 + 11) + 0.05 * nn(du * 9 + 5, dv * 9);
      const rho = Math.hypot(du, dv), th = Math.atan2(dv, du);
      const Rb = 0.50 * (0.70 + 0.20 * Math.cos(2 * th + l0) + 0.14 * Math.cos(3 * th + l1) + 0.10 * Math.cos(5 * th + l2));
      let body = Math.max(0, 1 - rho / Rb);
      // tongue along the down-valley direction
      const along = du * tx + dv * ty, across = -du * ty + dv * tx;
      const tw = 0.13 * (1 - Math.min(1, Math.max(0, along) / 0.95));
      const tongue = along > 0 && along < 0.95 ? Math.max(0, 1 - Math.abs(across + 0.06 * Math.sin(along * 6)) / Math.max(0.01, tw)) * (1 - along / 0.95) * 0.6 : 0;
      // valley branches feeding the body
      const branches = Math.pow(Math.max(0, 1 - Math.abs(nn(du * 3.2 + 20, dv * 3.2)) * 2.2), 3) * Math.max(0, 1 - rho / 0.85) * 0.55;
      const relief = 0.75 + 0.25 * (1 - Math.abs(nn(du * 14, dv * 14)));
      Pot[k] = Math.max(Math.pow(body, 0.7), tongue, branches) * relief;
    }
    const pmax = d3.max(Pot);
    for (let k = 0; k < Pot.length; k++) { const v = Pot[k] / pmax; Pot[k] = v < 0.05 ? 0 : (v - 0.05) / 0.95; }
    // ice points
    const ip = [], ib = [], ir = [], idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (Pot[k] < 0.01) continue;
      for (let rep = 0; rep < 3; rep++) {
        const lon = g.lon - R + (2 * R * (i + r() - 0.5)) / (n - 1), lat = g.lat - latR + (2 * latR * (j + r() - 0.5)) / (n - 1);
        const [x, y] = SW.toXY(lon, lat);
        ip.push(x, y, hg[k] * DZ() + 0.05); ib.push(Pot[k]); ir.push(r()); idx.push(k);
      }
    }
    const s = Float64Array.from(Pot.filter((v) => v > 0)).sort().reverse();
    const pre = new Float64Array(s.length + 1); for (let k = 0; k < s.length; k++) pre[k + 1] = pre[k] + s[k];
    // terrain contours
    const ct = d3.contours().size([n, n]).smooth(true).thresholds(d3.range(0.2, 1.3, 0.025))(hg);
    const toXY = ([gi, gj]) => SW.toXY(g.lon - R + (2 * R * gi) / (n - 1), g.lat - latR + (2 * latR * gj) / (n - 1));
    const lp = [];
    const inC = (p) => Math.hypot(p[0] / (n - 1) - 0.5, p[1] / (n - 1) - 0.5) * 2 < 0.92;
    ct.forEach((c) => c.coordinates.forEach((poly) => poly.forEach((ring) => { for (let k = 0; k < ring.length - 1; k++) { if (!inC(ring[k]) || !inC(ring[k + 1])) continue; const a = toXY(ring[k]), b = toXY(ring[k + 1]); lp.push(a[0], a[1], c.value * DZ(), b[0], b[1], c.value * DZ()); } })));
    if (detail) ["terr", "ice", "cont"].forEach((k) => detail[k] && Object.values(detail[k]).forEach((b) => b instanceof WebGLBuffer && gl.deleteBuffer(b)));
    const N = ib.length;
    detail = {
      g, R, latR, n, hg, Pot, sp: { s, pre }, toXY, xy: Float32Array.from(ip), idx: Int32Array.from(idx), base: Float32Array.from(ib),
      cur: new Float32Array(N), ref: new Float32Array(N), aux: new Float32Array(N),
      terr: { pos: buf(new Float32Array(pos)), val: buf(new Float32Array(val)), rnd: buf(new Float32Array(rnd)), shade: buf(new Float32Array(shd)), n: val.length },
      ice: { pos: buf(new Float32Array(ip)), rnd: buf(new Float32Array(ir)), cur: null, ref: null, aux: null, n: N },
      cont: { pos: buf(new Float32Array(lp)), n: lp.length / 3 },
      extent: null, center: [...SW.toXY(g.lon, g.lat), SW.height(g.lon, g.lat, 4) * DZ()]
    };
    detail.ice.cur = buf(detail.cur, gl.DYNAMIC_DRAW); detail.ice.ref = buf(detail.ref, gl.DYNAMIC_DRAW); detail.ice.aux = buf(detail.aux, gl.DYNAMIC_DRAW);
    detail.lastF = -1;
  }

  function updateDetailExtent(cut, cutRef) {
    const d = detail, n = d.n;
    const cur = new Float32Array(n * n), rf = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) { cur[k] = Math.max(0, d.Pot[k] - cut); rf[k] = Math.max(0, d.Pot[k] - cutRef); }
    const mk = (grid, dashed) => {
      const c = d3.contours().size([n, n]).smooth(true).thresholds([0.0008])(grid)[0];
      const out = []; let seg = 0;
      c.coordinates.forEach((poly) => poly.forEach((ring) => ring.forEach((pt, k) => {
        if (k === 0) return; seg++;
        if (dashed && seg % 4 < 2) return;
        const a = d.toXY(ring[k - 1]), b = d.toXY(pt);
        const z = (p) => { const i = Math.round(Math.max(0, Math.min(n - 1, p[0]))), j = Math.round(Math.max(0, Math.min(n - 1, p[1]))); return d.hg[j * n + i] * DZ() + 0.4; };
        out.push(a[0], a[1], z(ring[k - 1]), b[0], b[1], z(pt));
      })));
      return out;
    };
    if (d.extent) { gl.deleteBuffer(d.extent.ref); gl.deleteBuffer(d.extent.cur); }
    const r = mk(rf, false), c = mk(cur, true);
    d.extent = { ref: buf(new Float32Array(r)), nRef: r.length / 3, cur: buf(new Float32Array(c)), nCur: c.length / 3 };
  }

  /* ---------------- per-frame ice update ---------------- */
  function fracFor(g, y) { const v0 = g.vol.get(first); const v = g.vol.get(y); return v0 > 0 && isFinite(v) ? v / v0 : NaN; }

  function updateIce() {
    if (!ice || !model) return;
    let moving = false;
    model.glaciers.forEach((g) => {
      const st = glState[g.id];
      st.f += (st.fGoal - st.f) * 0.12; st.fRef += (st.fRefGoal - st.fRef) * 0.12;
      if (Math.abs(st.fGoal - st.f) > 0.0005 || Math.abs(st.fRefGoal - st.fRef) > 0.0005) moving = true; else { st.f = st.fGoal; st.fRef = st.fRefGoal; }
    });
    if (!moving && !dirtyIce) return false;
    dirtyIce = false;
    model.glaciers.forEach((g) => {
      const st = glState[g.id], [a, b] = ice.ranges[g.id];
      const c = solveCut(ice.sorted[g.id], st.f), cr = solveCut(ice.sorted[g.id], st.fRef);
      const fade = focusId === g.id ? 1 - detailA : 1;
      const aux = g.mb.get(year) || 0;
      for (let k = a; k < b; k++) { ice.cur[k] = Math.max(0, ice.base[k] - c) * fade; ice.ref[k] = Math.max(0, ice.base[k] - cr) * fade; ice.aux[k] = aux; }
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, B.ice.cur); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ice.cur);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.ice.ref); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ice.ref);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.ice.aux); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ice.aux);

    if (detail && focusId != null) {
      const st = glState[focusId];
      const c = solveCut(detail.sp, st.f), cr = solveCut(detail.sp, st.fRef);
      const aux = model.glaciers[focusId].mb.get(year) || 0;
      for (let k = 0; k < detail.base.length; k++) { detail.cur[k] = Math.max(0, detail.base[k] - c); detail.ref[k] = Math.max(0, detail.base[k] - cr); detail.aux[k] = aux; }
      gl.bindBuffer(gl.ARRAY_BUFFER, detail.ice.cur); gl.bufferSubData(gl.ARRAY_BUFFER, 0, detail.cur);
      gl.bindBuffer(gl.ARRAY_BUFFER, detail.ice.ref); gl.bufferSubData(gl.ARRAY_BUFFER, 0, detail.ref);
      gl.bindBuffer(gl.ARRAY_BUFFER, detail.ice.aux); gl.bufferSubData(gl.ARRAY_BUFFER, 0, detail.aux);
      const now = performance.now();
      if (!moving || now - lastContour > 140) { updateDetailExtent(c, cr); lastContour = now; }
      detail.cut = c; detail.cutRef = cr;
    }
    return true;
  }

  /* ---------------- camera ---------------- */
  function computeMVP() {
    const asp = W / H;
    const V = m4.mul(m4.trans(0, 0, -cam.dist), m4.mul(m4.rx(-cam.pitch), m4.mul(m4.rz(-cam.yaw), m4.trans(-cam.tx, -cam.ty, -cam.tz))));
    const Pm = m4.persp(cam.fov, asp, cam.dist * 0.05, cam.dist * 6);
    mvp = m4.mul(Pm, V);
  }
  function project(x, y, z) {
    const m = mvp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0) return null;
    return [(cx / cw * 0.5 + 0.5) * W, (1 - (cy / cw * 0.5 + 0.5)) * H];
  }
  M.project = project;

  function overviewGoal() {
    const fit2d = 1.0 / Math.tan(goalFov() / 2);
    Object.assign(goal, { tx: 0, ty: mode2dGoal ? 1.5 : -5, tz: 0, yaw: mode2dGoal ? 0 : -0.30, pitch: mode2dGoal ? 0.0 : 0.98, fov: goalFov(), dist: mode2dGoal ? 112 * fit2d * Math.max(1, (W / H) < 1.45 ? 1.45 / (W / H) : 1) : 330 * Math.max(1, 1.35 / (W / H)) });
  }
  function focusGoal(g) {
    const [x, y] = SW.toXY(g.lon, g.lat);
    const R = Math.max(0.05, g.r * 1.25) * 100 * Math.cos(46.8 * Math.PI / 180);
    const fov = goalFov();
    Object.assign(goal, { tx: x, ty: y - (mode2dGoal ? 0 : R * 0.15), tz: SW.height(g.lon, g.lat, 3) * DZ() * 0.6, fov, yaw: mode2dGoal ? 0 : goal.yaw, pitch: mode2dGoal ? 0 : 0.78, dist: (R * (mode2dGoal ? 1.05 : 0.72)) / Math.tan(fov / 2) * Math.max(1, 1.3 / (W / H)) });
  }
  const goalFov = () => (mode2dGoal ? 0.22 : 0.70);

  /* ---------------- drawing ---------------- */
  function drawPts(b, size, alpha, colA, colB, shadeAmt = 1, fog = 1) {
    const p = P.pts; gl.useProgram(p.p); disableAll();
    attr(p, "aPos", b.pos, 3); attr(p, "aVal", b.val, 1); attr(p, "aRnd", b.rnd, 1); attr(p, "aShade", b.shade, 1);
    gl.uniform1f(p.u.uShadeAmt, shadeAmt); gl.uniform1f(p.u.uFog, fog); gl.uniform1f(p.u.uHeat, heat);
    gl.uniformMatrix4fv(p.u.uMVP, false, mvp); gl.uniform1f(p.u.uSize, size); gl.uniform1f(p.u.uDist, cam.dist); gl.uniform1f(p.u.uDpr, dpr);
    gl.uniform3fv(p.u.uColA, colA); gl.uniform3fv(p.u.uColB, colB); gl.uniform1f(p.u.uAlpha, alpha);
    gl.drawArrays(gl.POINTS, 0, b.n);
  }
  function drawIce(b, size, alpha, water) {
    const p = P.ice; gl.useProgram(p.p); disableAll();
    attr(p, "aPos", b.pos, 3); attr(p, "aCur", b.cur, 1); attr(p, "aRef", b.ref, 1); attr(p, "aAux", b.aux, 1); attr(p, "aRnd", b.rnd, 1);
    gl.uniformMatrix4fv(p.u.uMVP, false, mvp); gl.uniform1f(p.u.uSize, size); gl.uniform1f(p.u.uDist, cam.dist); gl.uniform1f(p.u.uDpr, dpr);
    gl.uniform1f(p.u.uZ, SW.Z * 0.35); gl.uniform1f(p.u.uLayer, layer); gl.uniform1f(p.u.uMaxT, ice.maxT * 0.85); gl.uniform1f(p.u.uAlpha, alpha); gl.uniform1f(p.u.uWater, water); gl.uniform1f(p.u.uTime, performance.now() / 1000);
    gl.drawArrays(gl.POINTS, 0, b.n);
  }
  function drawLines(b, n, col, lift) {
    if (!n) return;
    const p = P.line; gl.useProgram(p.p); disableAll();
    attr(p, "aPos", b, 3);
    gl.uniformMatrix4fv(p.u.uMVP, false, mvp); gl.uniform4fv(p.u.uCol, col); gl.uniform1f(p.u.uLift, lift || 0);
    gl.drawArrays(gl.LINES, 0, n);
  }
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

  function frame() {
    requestAnimationFrame(frame);
    if (!gl || !model) return;
    // animate camera & modes
    const k = 0.085;
    mode2d += (mode2dGoal - mode2d) * 0.09;
    detailA += (detailGoal - detailA) * 0.07;
    let camMoving = false;
    for (const key of ["tx", "ty", "tz", "dist", "yaw", "pitch", "fov"]) {
      if (dragging && (key === "yaw" || key === "pitch")) continue;
      const d = goal[key] - cam[key]; cam[key] += d * k; if (Math.abs(d) > 1e-3) camMoving = true;
    }
    if (!dragging && focusId == null && !mode2dGoal && performance.now() - lastInteract > 5000) {
      goal.yaw = -0.30 + 0.22 * Math.sin((performance.now() - lastInteract - 5000) / 9000);
    }
    const iceChanged = updateIce();
    if (focusId != null && Math.abs(detailGoal - detailA) > 0.002) dirtyIce = true;
    computeMVP();

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);

    const m = mode2d, dA = detailA;
    const over = 1 - 0.75 * dA;
    heat += (heatGoal - heat) * 0.08;
    const hw = Math.max(0, heat), hc = Math.max(0, -heat);
    const tint = (c) => [c[0] + (1.0 - c[0]) * hw * 0.55 - c[0] * hc * 0.2, c[1] + (0.55 - c[1]) * hw * 0.5, c[2] + (0.25 - c[2]) * hw * 0.6 + (1 - c[2]) * hc * 0.3, c[3]];
    // base grid + plinth (3D only)
    if (m < 0.98) {
      drawLines(B.grid.pos, B.grid.n, tint([0.55, 0.80, 0.90, 0.07 * (1 - m) * over]));
      drawLines(B.drops.pos, B.drops.n, tint([0.70, 0.90, 1.0, 0.16 * (1 - m) * over]));
    }
    // relief: hill-shaded points + a soft glow pass
    drawPts(B.terr, mix(2.1, 12, m) * (1 - 0.5 * dA), mix(0.42, 0.032, m) * over, mix3([0.06, 0.20, 0.27], [0.30, 0.52, 0.90], m), mix3([0.42, 0.78, 0.92], [0.10, 0.16, 0.62], m), mix(1, 0.5, m), 1 - m);
    if (m < 0.98) drawPts(B.terr, 15, 0.018 * (1 - m) * over, [0.02, 0.20, 0.28], [0.08, 0.50, 0.62], 0.6, 1);
    drawPts(B.lakePts, mix(1.6, 9, m), mix(0.35, 0.10, m) * over, [0.10, 0.25, 0.75], [0.10, 0.25, 0.75], 0, 1 - m);
    drawLines(B.cont.pos, B.cont.n, tint([0.62, 0.86, 0.95, mix(0.14, 0.42, m) * over * (1 - 0.7 * dA)]));
    drawLines(B.lakes.pos, B.lakes.n, [0.55, 0.70, 1.0, mix(0.45, 0.85, m) * (1 - 0.85 * dA)]);
    drawLines(B.border.pos, B.border.n, tint([1, 1, 1, mix(0.7, 0.95, m) * (1 - 0.85 * dA)]));
    drawIce(B.ice, mix(3.4, 2.6, m) * (1 - 0.6 * dA), 0.95 * (1 - 0.8 * dA), layer === 1 ? 0 : 1);
    drawIce(B.ice, mix(11, 8, m) * (1 - 0.7 * dA), 0.08 * (1 - dA), 0);

    if (detail && dA > 0.01) {
      drawPts(detail.terr, 1.0, 0.30 * dA, mix3([0.07, 0.20, 0.27], [0.5, 0.74, 0.98], m), mix3([0.45, 0.80, 0.92], [0.12, 0.22, 0.72], m), mix(1, 0.4, m), 0.5 * (1 - m));
      drawLines(detail.cont.pos, detail.cont.n, tint([0.62, 0.86, 0.95, mix(0.12, 0.35, m) * dA]));
      drawIce(detail.ice, 2.6, 1.0 * dA, layer === 1 ? 0 : 1);
      drawIce(detail.ice, 9, 0.07 * dA, 0);
      if (detail.extent) {
        drawLines(detail.extent.ref, detail.extent.nRef, [1, 1, 1, 0.9 * dA], 0);
        drawLines(detail.extent.cur, detail.extent.nCur, [0.85, 0.97, 1, 0.9 * dA], 0);
      }
    }
    if (callbacks.onFrame) callbacks.onFrame({ project, W, H, mode2d: m, detailA: dA, focusId, cam, detail, ice });
  }

  /* ---------------- input ---------------- */
  let dragging = false;
  function bindInput() {
    let last = null, moved = 0;
    canvas.addEventListener("pointerdown", (e) => { lastInteract = performance.now(); dragging = true; moved = 0; last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy);
      if (mode2dGoal) {
        const s = (2 * cam.dist * Math.tan(cam.fov / 2)) / H;
        goal.tx -= dx * s; goal.ty += dy * s; cam.tx = goal.tx; cam.ty = goal.ty;
      } else {
        cam.yaw -= dx * 0.005; goal.yaw = cam.yaw;
        cam.pitch = Math.max(0.12, Math.min(1.32, cam.pitch - dy * 0.004)); goal.pitch = cam.pitch;
      }
    });
    const up = (e) => {
      dragging = false;
      if (moved < 4 && callbacks.onClick) callbacks.onClick(e);
    };
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", () => (dragging = false));
    canvas.addEventListener("wheel", (e) => { lastInteract = performance.now(); e.preventDefault(); M.zoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12); }, { passive: false });
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(50, r.width); H = Math.max(50, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    if (focusId == null) overviewGoal(); else focusGoal(SW.glaciers[focusId]);
  }

  /* ---------------- public API ---------------- */
  M.init = function (cv, cb) {
    canvas = cv; callbacks = cb || {};
    gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
    if (!gl) throw new Error("WebGL is not available in this browser.");
    P.pts = compile(PTS_VS, PTS_FS); P.ice = compile(ICE_VS, ICE_FS); P.line = compile(LINE_VS, LINE_FS);
    buildOverview(); buildIce();
    resize(); Object.assign(cam, goal);
    window.addEventListener("resize", resize);
    bindInput();
    requestAnimationFrame(frame);
  };
  M.setModel = function (m) {
    model = m; first = m.years[0];
    glState = m.glaciers.map(() => ({ f: 1, fRef: 1, fGoal: 1, fRefGoal: 1 }));
  };
  M.setYear = function (y, r) {
    year = y; ref = r;
    model.glaciers.forEach((g) => { const st = glState[g.id]; const f = fracFor(g, y), fr = fracFor(g, r); if (isFinite(f)) st.fGoal = f; if (isFinite(fr)) st.fRefGoal = fr; });
    dirtyIce = true;
  };
  M.setLayer = (l) => { layer = { volume: 0, thickness: 1, mb: 2, temp: 3 }[l] || 0; };
  M.set2D = function (on) { mode2dGoal = on ? 1 : 0; if (focusId == null) overviewGoal(); else focusGoal(SW.glaciers[focusId]); };
  M.focus = function (id) {
    if (id == null) { focusId = null; detailGoal = 0; overviewGoal(); dirtyIce = true; return; }
    const g = SW.glaciers[id];
    if (!detail || detail.g.id !== id) { detailA = 0; buildDetail(g); }
    focusId = id; detailGoal = 1; focusGoal(g); dirtyIce = true;
  };
  M.zoomBy = (f) => { goal.dist = Math.max(8, Math.min(2600, goal.dist * f)); };
  M.reset = () => { if (focusId == null) overviewGoal(); else focusGoal(SW.glaciers[focusId]); };
  M.state = () => ({ focusId, mode2d: mode2dGoal, detail, ice });
  /* temperature tint of the relief: −1 (cold) … +1 (hot) */
  M.setHeat = (h) => { heatGoal = Math.max(-1, Math.min(1, h || 0)); };
  M.touch = () => { lastInteract = performance.now(); };
})();
