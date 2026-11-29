/* =========================================================================
   THE MISSING YEARS — stacked Switzerland layers (p5.js WEBGL)
   One complete translucent layer = one year of Switzerland's public water
   supply (fixed reference volume, see config). A fractional remainder is a
   layer of proportional thickness. Layers stack in towers of 10 so large
   values stay countable.
   ========================================================================= */

(function () {
  const S = (GL.stack = {});
  const per = GL.config.stack.perTower;

  S.create = function (container, opts) {
    const st = { years: 0, shown: 0, rz: -0.6, rx: 1.0, rzT: -0.6, rxT: 1.0, zoom: 1, inspect: -1, dragging: false, ring: null, onLayout: opts.onLayout || (() => {}) };
    let slab = null, unit = 1;

    const sketch = (p) => {
      p.setup = function () {
        const r = container.getBoundingClientRect();
        const c = p.createCanvas(Math.max(200, r.width), Math.max(200, r.height), p.WEBGL);
        c.elt.setAttribute("role", "img");
        c.elt.setAttribute("aria-label", "Stacked Switzerland layers, one per year of public water supply. Drag to rotate.");
        p.setAttributes && p.setAttributes("alpha", true);
        p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
        bind(c.elt);
      };
      p.windowResized = function () { const r = container.getBoundingClientRect(); p.resizeCanvas(Math.max(200, r.width), Math.max(200, r.height)); };

      function buildSlab(ring) {
        slab = p.buildGeometry(() => {
          p.beginShape(); ring.forEach(([x, y]) => p.vertex(x, y, 0.5)); p.endShape(p.CLOSE);
          p.beginShape(); ring.slice().reverse().forEach(([x, y]) => p.vertex(x, y, -0.5)); p.endShape(p.CLOSE);
          p.beginShape(p.QUADS);
          for (let i = 0; i < ring.length - 1; i++) {
            const a = ring[i], b = ring[i + 1];
            p.vertex(a[0], a[1], -0.5); p.vertex(b[0], b[1], -0.5); p.vertex(b[0], b[1], 0.5); p.vertex(a[0], a[1], 0.5);
          }
          p.endShape();
        });
      }
      function drawEdge(ring, z) {
        p.beginShape();
        for (const [x, y] of ring) p.vertex(x, y, z);
        p.endShape(p.CLOSE);
      }

      p.draw = function () {
        p.clear();
        st.shown += (st.years - st.shown) * 0.06;
        if (Math.abs(st.years - st.shown) < 0.002) st.shown = st.years;
        st.rx += (st.rxT - st.rx) * 0.1; if (!st.dragging) st.rz += (st.rzT - st.rz) * 0.1;
        if (st.ring && !slab) buildSlab(st.ring);
        if (!slab || !(st.shown > 0)) return;

        const eyeZ = p.height / 2 / Math.tan(Math.PI / 6);
        p.perspective(Math.PI / 3, p.width / p.height, eyeZ / 20, eyeZ * 20);

        const full = Math.floor(st.shown + 1e-9), frac = st.shown - full;
        const count = Math.min(full + (frac > 0.004 ? 1 : 0), GL.config.stack.maxLayersDrawn);
        const towers = Math.max(1, Math.ceil(count / per));
        const cols = Math.ceil(Math.sqrt(towers * 1.6)), rows = Math.ceil(towers / cols);
        // layout in unit space, then scale to fit
        const gap = 1.18, thick = 0.032, step = thick * 1.9;
        const spanX = cols * gap, spanY = rows * gap * 0.75, spanZ = Math.min(count, per) * step;
        unit = Math.min(p.width / (spanX + 0.4), p.height / (spanY * 0.6 + spanZ * 2.4 + 0.6)) * 0.86 * st.zoom;

        p.push();
        p.rotateX(st.rx);
        p.rotateZ(st.rz);
        p.scale(unit);
        p.translate(-(cols - 1) * gap / 2, -(rows - 1) * gap * 0.75 / 2, -spanZ / 2);
        const gl = p.drawingContext;
        gl.depthMask(false);
        p.blendMode(p.ADD);

        // base plate grid
        p.stroke(120, 200, 230, 40); p.strokeWeight(1 / unit);
        for (let t = 0; t < towers; t++) {
          const cx = (t % cols) * gap, cy = Math.floor(t / cols) * gap * 0.75;
          p.push(); p.translate(cx, cy, -thick); p.noFill(); p.rectMode(p.CENTER); p.rect(0, 0, 1.06, 0.72); p.pop();
        }

        for (let i = 0; i < count; i++) {
          const t = Math.floor(i / per), li = i % per;
          const cx = (t % cols) * gap, cy = Math.floor(t / cols) * gap * 0.75;
          const isPartial = i === full && frac > 0;
          const h = isPartial ? thick * frac : thick;
          const insp = i === st.inspect;
          const lift = insp ? step * 2.2 : 0;
          // fade-in of the newest layer while animating
          const appear = Math.min(1, Math.max(0.15, st.shown - i));
          p.push();
          p.translate(cx, cy, li * step + h / 2 + lift);
          p.push(); p.scale(1, 1, h);
          p.noStroke();
          const a = (insp ? 70 : 34) * appear;
          p.fill(40 * a / 34, 160 * a / 34, 215 * a / 34, 255);
          p.model(slab);
          p.pop();
          p.noFill();
          p.stroke(insp ? 255 : 150, insp ? 255 : 225, 255, (insp ? 255 : isPartial ? 150 : 120) * appear);
          p.strokeWeight(insp ? 1.6 : 1);
          drawEdge(st.ring, h / 2);
          p.pop();
        }
        gl.depthMask(true);
        p.blendMode(p.BLEND);
        p.pop();
        st.onLayout({ count, towers, full, frac });
      };

      function bind(el) {
        let last = null;
        el.addEventListener("pointerdown", (e) => { st.dragging = true; last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
        el.addEventListener("pointermove", (e) => {
          if (!st.dragging) return;
          st.rz -= (e.clientX - last[0]) * 0.006; st.rzT = st.rz;
          st.rxT = Math.max(0.2, Math.min(1.45, st.rxT - (e.clientY - last[1]) * 0.005)); st.rx = st.rxT;
          last = [e.clientX, e.clientY];
        });
        const up = () => { st.dragging = false; };
        el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
        el.addEventListener("wheel", (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); st.zoom = Math.max(0.5, Math.min(2.5, st.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); }, { passive: false });
      }
    };

    S.instance = new p5(sketch, container);
    S.state = st;
    S.setOutline = (ring) => { st.ring = ring; slab = null; };
    S.setYears = (y) => { st.years = Math.max(0, y || 0); if (st.inspect >= Math.ceil(st.years)) st.inspect = -1; };
    S.inspect = (i) => { st.inspect = i; };
    S.resetView = () => { st.rzT = -0.6; st.rxT = 1.0; st.zoom = 1; };
  };

  /* GeoJSON → largest ring, projected into a unit box, simplified */
  S.ringFromBoundary = function (b) {
    if (!b) return null;
    const fc = JSON.parse(JSON.stringify(b.fc));
    let proj;
    if (b.projected) proj = d3.geoIdentity().reflectY(true);
    else {
      fc.features.forEach((f) => { if (f.geometry && d3.geoArea(f) > 2 * Math.PI) rewind(f.geometry); });
      proj = d3.geoMercator();
    }
    proj.fitExtent([[-0.5, -0.34], [0.5, 0.34]], fc);
    // collect rings, keep the largest
    let rings = [];
    fc.features.forEach((f) => {
      const g = f.geometry; if (!g) return;
      if (g.type === "Polygon") rings.push(g.coordinates[0]);
      if (g.type === "MultiPolygon") g.coordinates.forEach((poly) => rings.push(poly[0]));
    });
    const proj2 = rings.map((r) => r.map((c) => proj(c)));
    const area = (r) => Math.abs(d3.polygonArea(r));
    let ring = proj2.sort((a, b) => area(b) - area(a))[0];
    if (!ring) return null;
    // simplify to ≤ 260 points by distance
    const minD = 0.004;
    const out = [ring[0]];
    for (const pt of ring) { const l = out[out.length - 1]; if (Math.hypot(pt[0] - l[0], pt[1] - l[1]) >= minD) out.push(pt); }
    if (out.length > 1 && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0]);
    return out;
  };
  function rewind(g) {
    const rev = (r) => r.reverse();
    if (g.type === "Polygon") g.coordinates.forEach(rev);
    if (g.type === "MultiPolygon") g.coordinates.forEach((p) => p.forEach(rev));
  }
})();
