/* =========================================================================
   THE UNRAVELING — strand field (Canvas 2D)
   -------------------------------------------------------------------------
   A fixed pool of strands forms a glacier-like body flowing from an upper
   basin (left) to a tongue (right). Each strand has a rank; for a given year
   the first N ranks are visible, N coming from the data (see data.js).
   Ranks are ordered so the tongue and the outer margins disappear first,
   which reads as retreat and thinning — but the COUNT is always the data.
   Lost strands remain as faint traces coloured by the summer in which they
   disappeared: the empty space keeps a memory of the heat.
   ========================================================================= */

(function () {
  const U = (GL.unravel = {});
  const S = GL.config.strands;
  let canvas, ctx, W = 0, H = 0, dpr = 1;
  let strands = [];
  let target = { visible: 0, color: null, lostColor: null, show: false };
  let colorNow = d3.rgb("#15181c");
  let running = false, lastT = 0;
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // deterministic randomness so the structure is identical on each load
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  /* ---- geometry ---- */
  const P = [[0.05, 0.30], [0.36, 0.10], [0.52, 0.74], [0.985, 0.84]];
  function bez(t) {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]];
  }
  function bezD(t) {
    const u = 1 - t;
    const dx = 3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]);
    const dy = 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1]);
    return [dx, dy];
  }
  const halfWidth = (t) => 0.27 * Math.pow(1 - t, 1.5) + 0.016;

  function buildStrands() {
    seed = 7;
    strands = [];
    for (let i = 0; i < S.pool; i++) {
      const s = (rnd() * 2 - 1) * (0.55 + 0.45 * rnd());        // across-flow position
      const t0 = rnd() * 0.10 + Math.abs(s) * 0.06;
      const reach = Math.pow(Math.max(0, 1 - s * s), 0.55);
      const t1 = 0.30 + 0.68 * reach * (0.62 + 0.38 * rnd());
      strands.push({
        s, t0, t1,
        ph: rnd() * Math.PI * 2, fr: 2 + rnd() * 5, amp: 0.02 + rnd() * 0.05,
        light: (rnd() - 0.5) * 0.5,
        w: 0.3 + rnd() * rnd() * 0.9,
        score: 0.62 * ((t1 - 0.3) / 0.68) + 0.55 * Math.abs(s) + 0.22 * rnd(),
        a: 0, ga: 0, lostColor: null
      });
    }
    // rank: lowest score stays longest
    strands.sort((a, b) => a.score - b.score);
    strands.forEach((d, i) => (d.rank = i));
  }

  function strandPath(d, time) {
    const K = 26;
    const pts = [];
    const breathe = reduced ? 0 : Math.sin(time * 0.00035 + d.ph) * 0.004;
    for (let k = 0; k <= K; k++) {
      const t = d.t0 + ((d.t1 - d.t0) * k) / K;
      const c = bez(t), dv = bezD(t);
      const len = Math.hypot(dv[0] * W, dv[1] * H) || 1;
      const nx = (-dv[1] * H) / len, ny = (dv[0] * W) / len;
      const hw = halfWidth(t) * Math.min(H, W * 0.62);
      const wob = d.s + Math.sin(d.ph + t * d.fr * Math.PI) * d.amp * (0.4 + t) + breathe;
      pts.push([c[0] * W + nx * wob * hw, c[1] * H + ny * wob * hw]);
    }
    return pts;
  }

  /* ---- public ---- */
  U.init = function (el) {
    canvas = el;
    ctx = canvas.getContext("2d");
    buildStrands();
    U.resize();
    window.addEventListener("resize", U.resize);
  };

  U.resize = function () {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(10, r.width); H = Math.max(10, r.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    kick();
  };

  /*  state = {
        visible: number|null  — strands visible (data)
        color:   d3 color     — current summer colour (or null = neutral ink)
        lostColorFor: rank -> colour string | null
      } */
  U.update = function (state) {
    target = state;
    strands.forEach((d) => { d.lostColor = state.lostColorFor ? state.lostColorFor(d.rank) : null; });
    kick();
  };

  function kick() { if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(frame); } }

  function frame(now) {
    const dt = Math.min(64, now - lastT); lastT = now;
    const k = reduced ? 1 : 1 - Math.pow(0.0035, dt / 1000);  // ~ 600 ms easing
    const vis = target.visible == null ? 0 : target.visible;
    const full = Math.floor(vis), part = vis - full;
    let moving = false;

    // colour easing
    const tc = target.color ? d3.rgb(target.color) : d3.rgb("#15181c");
    colorNow = d3.rgb(colorNow.r + (tc.r - colorNow.r) * k, colorNow.g + (tc.g - colorNow.g) * k, colorNow.b + (tc.b - colorNow.b) * k);
    if (Math.abs(tc.r - colorNow.r) + Math.abs(tc.g - colorNow.g) + Math.abs(tc.b - colorNow.b) > 1.5) moving = true;

    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "round";

    // ghosts first (lost ice)
    for (const d of strands) {
      const ta = target.visible == null ? 0 : d.rank < full ? 1 : d.rank === full ? part : 0;
      const tg = target.visible != null && d.rank >= full && d.rank < S.baseline && d.lostColor ? 1 : 0;
      d.a += (ta - d.a) * k; d.ga += (tg - d.ga) * k;
      if (Math.abs(ta - d.a) > 0.004 || Math.abs(tg - d.ga) > 0.004) moving = true;
      if (d.ga > 0.01 && d.a < 0.98) {
        const pts = strandPath(d, now);
        ctx.globalAlpha = 0.13 * d.ga * (1 - d.a);
        ctx.strokeStyle = d.lostColor;
        ctx.lineWidth = 0.6;
        ctx.setLineDash([1.5, 3.5]);
        draw(pts);
      }
    }
    ctx.setLineDash([]);
    // visible strands
    for (const d of strands) {
      if (d.a < 0.01) continue;
      const pts = strandPath(d, now);
      const c = d3.hsl(colorNow);
      c.l = Math.max(0.08, Math.min(0.75, c.l + d.light * 0.35));
      ctx.globalAlpha = d.a * 0.42;
      ctx.strokeStyle = c.toString();
      ctx.lineWidth = d.w;
      draw(pts);
    }
    ctx.globalAlpha = 1;

    if (moving || !reduced) requestAnimationFrame(frame);
    else running = false;
  }

  function draw(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    ctx.lineTo(l[0], l[1]);
    ctx.stroke();
  }

  /* For a selection, which year did each rank disappear in (as of year Y)?
     Returns rank -> year | null. */
  U.lostYears = function (sel, Y) {
    const out = new Array(S.pool).fill(null);
    let prev = null;
    for (const y of sel.years) {
      if (y > Y) break;
      const n = sel.strandsAt(y);
      if (n == null) continue;
      const cur = Math.floor(n);
      if (prev != null && cur < prev) for (let r = cur; r < prev; r++) out[r] = y;
      if (prev != null && cur > prev) for (let r = prev; r < cur; r++) out[r] = null; // regained
      prev = cur;
    }
    return out;
  };
})();
