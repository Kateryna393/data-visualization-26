/* =========================================================================
   GLACIER X-RAY — p5.js WEBGL (instance mode)
   -------------------------------------------------------------------------
   SYMBOLIC volumetric glacier. The terrain and the shape of the ice are
   procedural (not a real glacier). What is data-driven is the AMOUNT of ice:
   the rendered ice volume is exactly proportional to the GLAMOS Swiss ice
   volume of the selected year (relative to the first year of the series).

   How: every vertex carries an ice "potential" P (high in high, concave
   basins). Ice thickness = max(0, P − c). For a target fraction f of the
   full volume, c is solved exactly from the sorted potentials, so
   Σ thickness(c) = f · Σ P. The terrain never changes.
   ========================================================================= */

(function () {
  const G = (GL.glacier = {});
  const N = 150;                    // grid resolution
  let P = null, T = null;           // potential, terrain height (0..1)
  let sortedP = null, prefix = null, totalP = 0;

  /* ---------------- procedural terrain (seeded) ---------------- */
  function makeNoise(seed) {
    const perm = new Uint8Array(512);
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const grad = (h, x, y) => ((h & 1 ? -x : x) + (h & 2 ? -y : y));
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
      x -= Math.floor(x); y -= Math.floor(y);
      const u = fade(x), v = fade(y);
      const a = perm[X] + Y, b = perm[X + 1] + Y;
      const l1 = grad(perm[a], x, y) + u * (grad(perm[b], x - 1, y) - grad(perm[a], x, y));
      const l2 = grad(perm[a + 1], x, y - 1) + u * (grad(perm[b + 1], x - 1, y - 1) - grad(perm[a + 1], x, y - 1));
      return l1 + v * (l2 - l1); // ~[-1,1]
    };
  }

  function buildFields() {
    const n = makeNoise(1873), n2 = makeNoise(77);
    const W = N + 1;
    T = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const u = i / N, v = j / N;
      // ridged multifractal for alpine crests
      let amp = 0.5, f = 2.2, ridged = 0, fbm = 0;
      for (let o = 0; o < 6; o++) {
        ridged += amp * Math.pow(1 - Math.abs(n(u * f + 3.1, v * f - 1.7)), 2.2);
        fbm += amp * n2(u * f * 0.8, v * f * 0.8);
        amp *= 0.5; f *= 2.05;
      }
      // a massif whose main crest runs diagonally
      const dx = u - 0.48, dy = v - 0.5;
      const along = dx * 0.75 + dy * 0.66, across = -dx * 0.66 + dy * 0.75;
      const env = Math.exp(-(along * along) / 0.11 - (across * across) / 0.05);
      T[j * W + i] = env * (0.62 * ridged + 0.25 * (fbm * 0.5 + 0.5)) + 0.08 * (fbm * 0.5 + 0.5);
    }
    const tmax = Math.max(...T), tmin = Math.min(...T);
    for (let k = 0; k < T.length; k++) T[k] = (T[k] - tmin) / (tmax - tmin);

    // smoothed surface S (separable box blur ×3)
    let S = Float32Array.from(T);
    const blur = (src, rad) => {
      const out = new Float32Array(src.length), tmp = new Float32Array(src.length);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        let s = 0, c = 0; for (let k = -rad; k <= rad; k++) { const ii = Math.min(W - 1, Math.max(0, i + k)); s += src[j * W + ii]; c++; } tmp[j * W + i] = s / c;
      }
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        let s = 0, c = 0; for (let k = -rad; k <= rad; k++) { const jj = Math.min(W - 1, Math.max(0, j + k)); s += tmp[jj * W + i]; c++; } out[j * W + i] = s / c;
      }
      return out;
    };
    for (let k = 0; k < 3; k++) S = blur(S, 6);

    // ice potential: fills basins, more at altitude
    P = new Float32Array(W * W);
    for (let k = 0; k < P.length; k++) {
      const basin = Math.max(0, S[k] + 0.05 - T[k]);
      const alt = Math.pow(Math.max(0, T[k] - 0.18) / 0.82, 0.9);
      P[k] = basin * (0.15 + 1.8 * alt) * (T[k] > 0.2 ? 1 : 0);
    }
    const pmax = Math.max(...P);
    for (let k = 0; k < P.length; k++) P[k] /= pmax;

    sortedP = Float64Array.from(P).sort().reverse();
    prefix = new Float64Array(sortedP.length + 1);
    for (let k = 0; k < sortedP.length; k++) prefix[k + 1] = prefix[k] + sortedP[k];
    totalP = prefix[sortedP.length];
  }

  /* exact threshold c so that Σ max(0, P − c) = f · Σ P */
  function solveC(f) {
    f = Math.max(0, Math.min(1, f));
    if (f >= 1) return 0;
    if (f <= 0) return 1.0001;
    const target = f * totalP;
    let lo = 0, hi = sortedP.length; // g(c) for c in [sortedP[k], sortedP[k-1]] = prefix[k] - k*c
    // find k: number of P strictly above c
    for (let k = 1; k <= sortedP.length; k++) {
      // candidate c from this segment
      const c = (prefix[k] - target) / k;
      const upper = sortedP[k - 1], lower = k < sortedP.length ? sortedP[k] : 0;
      if (c <= upper && c >= lower) return c;
    }
    return 0;
  }
  G.solveC = (f) => solveC(f);

  /* ---------------- shaders ---------------- */
  const VERT = `
precision highp float;
attribute vec3 aPosition; attribute vec3 aNormal; attribute vec2 aTexCoord;
uniform mat4 uModelViewMatrix; uniform mat4 uProjectionMatrix; uniform mat3 uNormalMatrix;
uniform float uC; uniform float uCref; uniform float uLayer; uniform float uScale; uniform float uMode; uniform float uLift;
varying float vThick; varying float vRef; varying float vH; varying vec3 vN; varying vec3 vWN; varying vec3 vPos; varying vec2 vXY;
void main(){
  float P = aTexCoord.x;
  float th = max(P - uC, 0.0);
  float rf = max(P - uCref, 0.0);
  float t = (uMode > 1.5) ? rf : th;
  vec3 p = aPosition;
  if (uMode > 0.5 || uMode < -0.5) {}
  if (uMode >= 0.0) p.z += t * uScale * uLayer + uLift;
  vThick = th; vRef = rf; vH = aTexCoord.y; vXY = aPosition.xy;
  vN = normalize(uNormalMatrix * aNormal); vWN = aNormal;
  vec4 mv = uModelViewMatrix * vec4(p, 1.0);
  vPos = mv.xyz;
  gl_Position = uProjectionMatrix * mv;
}`;

  const FRAG = `
precision highp float;
varying float vThick; varying float vRef; varying float vH; varying vec3 vN; varying vec3 vWN; varying vec3 vPos; varying vec2 vXY;
uniform float uMode; uniform float uAlpha; uniform float uSize; uniform float uEdge; uniform float uTime;
float band(float x, float w){ float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(0.5 - w, 0.5, d) ; }
void main(){
  vec3 n = normalize(vN);
  float rim = 1.0 - abs(dot(n, normalize(-vPos)));
  if (uMode < -0.5) {
    /* terrain: dark rock, faint contours and survey grid */
    float light = clamp(dot(normalize(vWN), normalize(vec3(-0.45, -0.55, 0.7))), 0.0, 1.0);
    float contour = 1.0 - smoothstep(0.0, 0.06, abs(fract(vH * 26.0) - 0.5) - 0.44);
    vec2 g = fract((vXY / uSize + 0.5) * 14.0);
    float grid = (1.0 - smoothstep(0.0, 0.025, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y))));
    vec3 col = vec3(0.010, 0.028, 0.040) + light * vec3(0.030, 0.055, 0.070) + contour * vec3(0.06, 0.15, 0.20) * (0.35 + vH) + grid * vec3(0.03, 0.06, 0.07);
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  if (uMode < 0.5) {
    /* current ice, additive X-ray */
    if (vThick <= 0.0008) discard;
    float rel = clamp(vThick / 0.45, 0.0, 1.0);
    float edge = 1.0 - smoothstep(0.0, uEdge, vThick);
    float strata = smoothstep(0.80, 1.0, abs(fract(vThick * 22.0 + vH * 6.0) - 0.5) * 2.0);
    vec3 deep = vec3(0.04, 0.30, 0.48), bright = vec3(0.70, 0.96, 1.0);
    vec3 col = mix(deep, bright, pow(rel, 0.8));
    float a = uAlpha * (0.20 + 0.80 * rel) + edge * 0.85 + rim * 0.22 * rel + strata * 0.10;
    gl_FragColor = vec4(col * a, a);
    return;
  }
  if (uMode < 1.5) {
    /* reference outline: thin white margin of the reference-year ice */
    if (vRef <= 0.0) discard;
    float e = 1.0 - smoothstep(0.0, uEdge * 0.55, vRef);
    if (e < 0.05) discard;
    gl_FragColor = vec4(vec3(0.92, 0.97, 1.0) * e * uAlpha, e * uAlpha);
    return;
  }
  /* lost ice: ice present in the reference year but not now */
  if (vRef <= 0.0008 || vThick > 0.0008) discard;
  float c2 = 1.0 - smoothstep(0.0, 0.08, abs(fract(vRef * 60.0) - 0.5) - 0.40);
  float a2 = uAlpha * (0.25 + 0.75 * c2);
  gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * a2, a2);
}`;

  /* ---------------- sketch ---------------- */
  G.create = function (container, opts) {
    const state = {
      f: 1, fTarget: 1, fRef: 1, fRefTarget: 1,
      rx: 1.02, rz: -0.55, zoom: 1, zoomTarget: 1, rxTarget: 1.02, rzTarget: -0.55,
      mode2d: false, dragging: false, hasData: false, onAnchors: opts.onAnchors || (() => {})
    };
    let geom, sh, size = 600, H = 120, particles = [];

    const sketch = (p) => {
      p.setup = function () {
        const r = container.getBoundingClientRect();
        const c = p.createCanvas(Math.max(200, r.width), Math.max(200, r.height), p.WEBGL);
        c.elt.setAttribute("aria-label", "Symbolic 3D X-ray glacier. Drag to rotate.");
        c.elt.setAttribute("role", "img");
        p.setAttributes && p.setAttributes("alpha", true);
        p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
        sh = p.createShader(VERT, FRAG);
        if (!P) buildFields();
        buildGeom();
        initParticles();
        bindInput(c.elt);
      };

      function buildGeom() {
        size = Math.min(p.width, p.height) * 1.05;
        H = size * 0.22;
        const W = N + 1;
        geom = new p5.Geometry(N, N, function () {
          for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
            const k = j * W + i;
            this.vertices.push(new p5.Vector((i / N - 0.5) * size, (j / N - 0.5) * size, T[k] * H));
            this.uvs.push(P[k], T[k]);
          }
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
            this.faces.push([a, b, d]); this.faces.push([a, d, c]);
          }
          this.computeNormals();
        });
        geom.gid = "unseen-glacier-" + Math.round(size);
      }

      function initParticles() {
        particles = [];
        const W = N + 1;
        for (let k = 0; k < 520; k++) {
          const idx = Math.floor(Math.random() * W * W);
          particles.push({ idx, ph: Math.random() * 6.28, sp: 0.2 + Math.random() * 0.8 });
        }
      }

      p.windowResized = function () {
        const r = container.getBoundingClientRect();
        p.resizeCanvas(Math.max(200, r.width), Math.max(200, r.height));
        buildGeom();
      };

      p.draw = function () {
        const k = 0.085;
        state.f += (state.fTarget - state.f) * k;
        state.fRef += (state.fRefTarget - state.fRef) * k;
        state.zoom += (state.zoomTarget - state.zoom) * 0.12;
        state.rx += (state.rxTarget - state.rx) * 0.1;
        if (!state.dragging) state.rz += (state.rzTarget - state.rz) * 0.1;

        p.clear();
        const eyeZ = p.height / 2 / Math.tan(Math.PI / 6);
        if (state.mode2d && Math.abs(state.rx) < 0.02) p.ortho(-p.width / 2, p.width / 2, -p.height / 2, p.height / 2, -5000, 5000);
        else p.perspective(Math.PI / 3, p.width / p.height, eyeZ / 10, eyeZ * 10);

        p.push();
        p.scale(state.zoom);
        p.rotateX(state.rx);
        p.rotateZ(state.rz);
        p.translate(0, 0, -H * 0.35);
        p.noStroke();
        p.shader(sh);
        sh.setUniform("uSize", size);
        sh.setUniform("uScale", H * 0.55);
        sh.setUniform("uTime", p.millis() / 1000);
        sh.setUniform("uEdge", 0.035);
        const c = state.hasData ? solveC(state.f) : 1.0001;
        const cRef = state.hasData ? solveC(state.fRef) : 1.0001;
        sh.setUniform("uC", c);
        sh.setUniform("uCref", cRef);
        sh.setUniform("uLift", 0.0);

        // 1 terrain (opaque)
        const gl = p.drawingContext;
        p.blendMode(p.BLEND);
        gl.depthMask(true);
        sh.setUniform("uMode", -1.0);
        sh.setUniform("uLayer", 0.0);
        p.model(geom);

        // 2 translucent passes (additive, no depth write)
        p.blendMode(p.ADD);
        gl.depthMask(false);
        if (state.hasData) {
          // lost ice ghost (reference surface where no ice is left)
          sh.setUniform("uMode", 2.0); sh.setUniform("uLayer", 1.0); sh.setUniform("uAlpha", 0.10); sh.setUniform("uLift", 0.8);
          p.model(geom);
          // reference outline
          sh.setUniform("uMode", 1.0); sh.setUniform("uLayer", 1.0); sh.setUniform("uAlpha", 0.9); sh.setUniform("uLift", 1.2);
          p.model(geom);
          // internal strata + surface of current ice
          [[0.34, 0.16], [0.67, 0.22], [1.0, 0.42]].forEach(([layer, alpha]) => {
            sh.setUniform("uMode", 0.0); sh.setUniform("uLayer", layer); sh.setUniform("uAlpha", alpha); sh.setUniform("uLift", 0.6);
            p.model(geom);
          });
        }
        p.resetShader();

        // drifting particles on the ice
        if (state.hasData) {
          p.stroke(170, 230, 255, 110);
          p.strokeWeight(1.6);
          p.beginShape(p.POINTS);
          const t = p.millis() / 1000, W = N + 1;
          for (const q of particles) {
            const th = P[q.idx] - c;
            if (th <= 0.002) continue;
            const i = q.idx % W, j = Math.floor(q.idx / W);
            const z = T[q.idx] * H + th * H * 0.55 + 4 + Math.sin(t * q.sp + q.ph) * 6;
            p.vertex((i / N - 0.5) * size + Math.sin(t * 0.3 + q.ph) * 3, (j / N - 0.5) * size, z);
          }
          p.endShape();
        }
        gl.depthMask(true);
        p.blendMode(p.BLEND);
        p.pop();

        if (state.hasData) emitAnchors(c, cRef);
      };

      /* screen position of a model-space point (replicates the transforms above) */
      function project(x, y, z) {
        z -= H * 0.35;
        const cz = Math.cos(state.rz), sz = Math.sin(state.rz), cx = Math.cos(state.rx), sx = Math.sin(state.rx);
        let X = x * cz - y * sz, Y = x * sz + y * cz, Z = z;
        const Y2 = Y * cx - Z * sx, Z2 = Y * sx + Z * cx;
        X *= state.zoom; const Yz = Y2 * state.zoom, Zz = Z2 * state.zoom;
        if (state.mode2d && Math.abs(state.rx) < 0.02) return [p.width / 2 + X, p.height / 2 + Yz];
        const eyeZ = p.height / 2 / Math.tan(Math.PI / 6);
        const s = eyeZ / (eyeZ - Zz);
        return [p.width / 2 + X * s, p.height / 2 + Yz * s];
      }

      let anchorCache = { c: -1, cr: -1, cur: null, ref: null };
      function emitAnchors(c, cRef) {
        const W = N + 1;
        if (Math.abs(anchorCache.c - c) > 0.002 || Math.abs(anchorCache.cr - cRef) > 0.002) {
          // margin vertices of each extent; pick the most "upper-right" one in plan view
          const pick = (cc, score) => {
            let best = null, bs = -Infinity;
            for (let j = 2; j < N - 1; j += 2) for (let i = 2; i < N - 1; i += 2) {
              const k = j * W + i;
              if (P[k] <= cc) continue;
              const nb = [k - 2, k + 2, k - 2 * W, k + 2 * W];
              if (!nb.some((m) => P[m] <= cc)) continue; // not on the margin
              const s = score(i / N, j / N);
              if (s > bs) { bs = s; best = k; }
            }
            return best;
          };
          anchorCache = { c, cr: cRef, ref: pick(cRef, (u, v) => u - v * 0.9), cur: pick(c, (u, v) => u * 0.6 + v) };
        }
        const pos = (k, cc) => {
          if (k == null) return null;
          const i = k % W, j = Math.floor(k / W);
          return project((i / N - 0.5) * size, (j / N - 0.5) * size, T[k] * H + Math.max(0, P[k] - cc) * H * 0.55);
        };
        state.onAnchors({ ref: pos(anchorCache.ref, cRef), cur: pos(anchorCache.cur, c), w: p.width, h: p.height });
      }

      function bindInput(el) {
        let last = null;
        el.addEventListener("pointerdown", (e) => { if (state.mode2d) return; state.dragging = true; last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
        el.addEventListener("pointermove", (e) => {
          if (!state.dragging || !last) return;
          const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY];
          state.rz -= dx * 0.006; state.rzTarget = state.rz;
          state.rxTarget = Math.max(0.15, Math.min(1.45, state.rxTarget - dy * 0.005)); state.rx = state.rxTarget;
        });
        const up = () => { state.dragging = false; last = null; };
        el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
        el.addEventListener("wheel", (e) => {
          if (!(e.ctrlKey || e.metaKey)) return; // keep normal page scrolling
          e.preventDefault();
          G.zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
        }, { passive: false });
      }
    };

    G.instance = new p5(sketch, container);
    G.state = state;
    G.zoomBy = (k) => { state.zoomTarget = Math.max(0.55, Math.min(2.6, state.zoomTarget * k)); };
    G.resetView = () => { state.zoomTarget = 1; state.rzTarget = state.mode2d ? 0 : -0.55; state.rxTarget = state.mode2d ? 0 : 1.02; };
    G.set2D = (on) => {
      state.mode2d = on;
      state.rxTarget = on ? 0 : 1.02; state.rzTarget = on ? 0 : -0.55;
      if (on) state.rz = state.rz % (2 * Math.PI);
    };
    /* f, fRef = remaining volume as a fraction of the first year's volume */
    G.setVolume = (f, fRef) => { state.hasData = isFinite(f); if (isFinite(f)) state.fTarget = f; if (isFinite(fRef)) state.fRefTarget = fRef; };
  };
})();
