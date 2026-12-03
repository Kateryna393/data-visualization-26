// The Unseen · story page. Every number on the page is computed here from the project's data files
// (GLAMOS Swisswide mass balance, MeteoSwiss summer temperature); nothing is typed in by hand.
// The 3D map (index.html?embed) lies behind the page; the scroll position drives its year and camera.
const DATA = 'data-web/';
const $ = (s, r = document) => r.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const fmt = (v, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v), d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ICE = '#3a74a8', WARM = '#cf6a3f';

// the colour scale of the warming stripes, the same as on the map (anomaly in °C)
const STOPS = [[-2, [0.20, 0.42, 0.74]], [-1, [0.43, 0.63, 0.83]], [0, [0.62, 0.63, 0.65]],
  [1.5, [0.91, 0.64, 0.42]], [3, [0.87, 0.41, 0.25]], [5, [0.70, 0.15, 0.14]]];
function stripe(a) {
  let c = STOPS[STOPS.length - 1][1];
  if (a <= STOPS[0][0]) c = STOPS[0][1];
  else for (let i = 1; i < STOPS.length; i++) if (a <= STOPS[i][0]) {
    const [x0, c0] = STOPS[i - 1], [x1, c1] = STOPS[i], k = (a - x0) / (x1 - x0);
    c = c0.map((v, j) => v + (c1[j] - v) * k); break;
  }
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
}

// ------------------------------------------------------------------ svg helpers
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function svgIn(id, h) {
  const box = $('#' + id); box.innerHTML = '';
  const w = box.clientWidth || 600;
  const s = el('svg', { viewBox: `0 0 ${w} ${h}`, height: h, role: 'img' }, box);
  return { s, w, h, box };
}
const tip = $('#tip');
function showTip(html, x, y) { tip.innerHTML = html; tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.hidden = false; }
function hideTip() { tip.hidden = true; }

// ------------------------------------------------------------------ data → figures
let D;
function model(mb, temp) {
  const rows = mb.catchments.Switzerland.map((r) => ({ y: r[0], area: r[1], mb: r[2], vol: r[3] }));
  const V = new Map(rows.map((r) => [r.y, r]));
  const T = temp.values.filter((v) => v[1] != null).map((v) => ({ y: v[0], a: v[1], t: v[2] }));
  const TA = new Map(T.map((v) => [v.y, v]));
  const y0 = rows[0].y, y1 = rows[rows.length - 1].y;
  const v0 = V.get(y0).vol, v1 = V.get(y1).vol, lost = v0 - v1;
  const halfYear = (rows.find((r) => r.vol <= v0 / 2) || {}).y;
  // least-squares fit of mass balance on summer anomaly, every year with both values
  const pts = rows.filter((r) => r.mb != null && TA.has(r.y)).map((r) => ({ y: r.y, x: TA.get(r.y).a, m: r.mb }));
  const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.m, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) { sxy += (p.x - mx) * (p.m - my); sxx += (p.x - mx) ** 2; syy += (p.m - my) ** 2; }
  const slope = sxy / sxx, icpt = my - slope * mx, r = sxy / Math.sqrt(sxx * syy);
  // decades: volume lost per year, mean of each decade (1916–1925, …, 2016–2025)
  const decades = [];
  for (let a = y0; a + 10 <= y1; a += 10) decades.push({ a: a + 1, b: a + 10, rate: (V.get(a).vol - V.get(a + 10).vol) / 10 });
  const recent = (V.get(y1 - 10).vol - v1) / 10;             // 2017–2026
  const longMean = lost / (y1 - y0);
  const anomRecent = T.filter((v) => v.y > y1 - 10 && v.y <= y1).reduce((s, v, _, A) => s + v.a / A.length, 0);
  const basins = Object.entries(mb.catchments).filter(([k]) => k !== 'Switzerland')
    .map(([k, rs]) => ({ k, v0: rs[0][3], v1: rs[rs.length - 1][3] }))
    .filter((c) => c.v0 >= 0.01)
    .map((c) => ({ ...c, pct: (c.v0 - c.v1) / c.v0 }))
    .sort((a, b) => b.pct - a.pct);
  return { rows, V, T, TA, y0, y1, v0, v1, lost, halfYear, pts, slope, icpt, r, n, decades, recent, longMean, anomRecent, basins, refMean: temp.reference_mean_c };
}
function fillNumbers() {
  const { V, y0, y1, v0, v1, lost } = D;
  const a0 = V.get(y0).area, a1 = V.get(y1).area, water = lost * 0.9;
  const k = {
    pctLost: Math.round(lost / v0 * 100) + '%', lostKm3: '−' + fmt(lost, 1), vol0: fmt(v0, 1), vol1: fmt(v1, 1),
    areaPct: '−' + Math.round((a0 - a1) / a0 * 100) + '%', area0: fmt(a0, 0), area1: fmt(a1, 0),
    water: fmt(water, 1), waterYears: fmt(water / 0.931, 0),
    anomRecent: sgn(D.anomRecent, 1), slope: sgn(D.slope, 2), r: fmt(D.r, 2), nFit: D.n,
    rateRecent: fmt(D.recent, 2), factor: fmt(D.recent / D.longMean, 1) + '×',
    perDay: fmt(D.recent * 1e9 / 365.25 / 1e6, 1),
    loss2026: fmt(V.get(y1 - 1).vol - v1, 2), mb2026: sgn(V.get(y1).mb, 2), refMean: fmt(D.refMean, 1),
  };
  document.querySelectorAll('[data-k]').forEach((e) => { if (k[e.dataset.k] != null) e.textContent = k[e.dataset.k]; });
}

// ------------------------------------------------------------------ charts
const PAD = { l: 34, r: 14 };
function xScale(w) { return (y) => PAD.l + (y - D.y0) / (D.y1 - D.y0) * (w - PAD.l - PAD.r); }
function yearAxis(s, w, y, X, step) {
  el('line', { x1: PAD.l, x2: w - PAD.r, y1: y, y2: y, class: 'grid' }, s);
  for (let yr = 1920; yr <= 2020; yr += step) {
    el('line', { x1: X(yr), x2: X(yr), y1: y, y2: y + 4, class: 'grid' }, s);
    el('text', { x: X(yr), y: y + 15, 'text-anchor': 'middle', class: 'ax' }, s).textContent = yr;
  }
}
const yearAt = (X, w, px) => clamp(Math.round(D.y0 + (px - PAD.l) / (w - PAD.l - PAD.r) * (D.y1 - D.y0)), D.y0, D.y1);
function crosshair(s, X, w, top, bot, onYear) {
  const line = el('line', { y1: top, y2: bot, class: 'cross', visibility: 'hidden' }, s);
  const hit = el('rect', { x: PAD.l, y: top, width: w - PAD.l - PAD.r, height: bot - top, class: 'hit' }, s);
  hit.addEventListener('pointermove', (e) => {
    const r = s.getBoundingClientRect(), px = (e.clientX - r.left) * (w / r.width);
    const yr = yearAt(X, w, px);
    line.setAttribute('x1', X(yr)); line.setAttribute('x2', X(yr)); line.setAttribute('visibility', 'visible');
    onYear(yr, r.left + X(yr) * (r.width / w), r.top);
  });
  hit.addEventListener('pointerleave', () => { line.setAttribute('visibility', 'hidden'); hideTip(); onYear(null); });
  return line;
}

function chartVolume() {
  const { s, w } = svgIn('c-volume', 300), h = 300, top = 14, bot = h - 24;
  const X = xScale(w), vmax = Math.ceil(D.v0 / 25) * 25, Y = (v) => bot - v / vmax * (bot - top);
  for (let v = 0; v <= vmax; v += 25) {
    el('line', { x1: PAD.l, x2: w - PAD.r, y1: Y(v), y2: Y(v), class: 'grid' }, s);
    el('text', { x: PAD.l - 8, y: Y(v) + 3, 'text-anchor': 'end', class: 'ax' }, s).textContent = v;
  }
  const line = D.rows.map((r, i) => `${i ? 'L' : 'M'}${X(r.y).toFixed(1)},${Y(r.vol).toFixed(1)}`).join('');
  el('path', { d: `${line}L${X(D.y1)},${bot}L${X(D.y0)},${bot}Z`, fill: ICE, 'fill-opacity': 0.12 }, s);
  el('path', { d: line, fill: 'none', stroke: ICE, 'stroke-width': 2, 'stroke-linejoin': 'round' }, s);
  // half of the 1915 volume, and the year it was crossed
  el('line', { x1: PAD.l, x2: w - PAD.r, y1: Y(D.v0 / 2), y2: Y(D.v0 / 2), stroke: 'rgba(28,30,33,.4)', 'stroke-dasharray': '3 4' }, s);
  el('text', { x: PAD.l + 6, y: Y(D.v0 / 2) - 6, class: 'lab' }, s).textContent = 'half of the 1915 volume';
  if (D.halfYear) {
    el('circle', { cx: X(D.halfYear), cy: Y(D.V.get(D.halfYear).vol), r: 4, fill: '#ecebe8', stroke: 'var(--ink)', 'stroke-width': 1.5 }, s);
    el('text', { x: X(D.halfYear) - 10, y: Y(D.v0 / 2) - 8, 'text-anchor': 'end', class: 'lab-b' }, s).textContent = `${D.halfYear}: half gone`;
  }
  el('text', { x: X(D.y0) + 4, y: Y(D.v0) - 8, class: 'lab-b' }, s).textContent = `${fmt(D.v0, 1)} km³`;
  el('text', { x: X(D.y1), y: Y(D.v1) + 20, 'text-anchor': 'end', class: 'lab-b' }, s).textContent = `${fmt(D.v1, 1)} km³ in ${D.y1}`;
  yearAxis(s, w, bot, X, w < 560 ? 20 : 10);
  const dot = el('circle', { r: 4.5, fill: ICE, stroke: '#ecebe8', 'stroke-width': 2, visibility: 'hidden' }, s);
  crosshair(s, X, w, top, bot, (yr, cx, cy) => {
    if (yr == null) { dot.setAttribute('visibility', 'hidden'); return; }
    const r = D.V.get(yr);
    dot.setAttribute('cx', X(yr)); dot.setAttribute('cy', Y(r.vol)); dot.setAttribute('visibility', 'visible');
    showTip(`<b>${yr}</b> · ${fmt(r.vol, 1)} km³ · area ${fmt(r.area, 0)} km²`, cx, cy + Y(r.vol) * (s.getBoundingClientRect().height / h));
  });
}

function chartStripes() {
  const { s, w } = svgIn('c-stripes', 54), h = 54;
  const X = xScale(w), bw = (w - PAD.l - PAD.r) / (D.y1 - D.y0 + 1);
  for (const v of D.T) if (v.y >= D.y0 && v.y <= D.y1)
    el('rect', { x: (X(v.y) - bw / 2).toFixed(2), y: 0, width: (bw + 0.6).toFixed(2), height: 40, fill: stripe(v.a) }, s);
  el('text', { x: X(D.y0) - bw / 2, y: 52, class: 'ax' }, s).textContent = D.y0;
  el('text', { x: X(D.y1) + bw / 2, y: 52, 'text-anchor': 'end', class: 'ax' }, s).textContent = D.y1;
  crosshair(s, X, w, 0, 40, (yr, cx, cy) => {
    if (yr == null) return;
    const v = D.TA.get(yr);
    showTip(v ? `<b>${yr}</b> · summer ${fmt(v.t, 1)} °C · ${sgn(v.a, 1)} °C vs 1961–1990` : `${yr} · no value`, cx, cy);
  });
}

// two panels on one time axis (not two y-scales on one chart): anomaly line, mass balance bars
let linkA = null, linkM = null;
function chartAnom() {
  const { s, w } = svgIn('c-anom', 150), h = 150, top = 8, bot = h - 10;
  const X = xScale(w), lo = -2, hi = Math.ceil(Math.max(...D.T.map((v) => v.a))), Y = (a) => bot - (a - lo) / (hi - lo) * (bot - top);
  for (let a = lo; a <= hi; a += 2) {
    el('line', { x1: PAD.l, x2: w - PAD.r, y1: Y(a), y2: Y(a), class: a === 0 ? 'zero' : 'grid' }, s);
    el('text', { x: PAD.l - 8, y: Y(a) + 3, 'text-anchor': 'end', class: 'ax' }, s).textContent = (a > 0 ? '+' : '') + a;
  }
  const pts = D.T.filter((v) => v.y >= D.y0);
  el('path', { d: pts.map((v, i) => `${i ? 'L' : 'M'}${X(v.y).toFixed(1)},${Y(v.a).toFixed(1)}`).join(''), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, s);
  const dot = el('circle', { r: 4, fill: 'var(--ink)', stroke: '#ecebe8', 'stroke-width': 2, visibility: 'hidden' }, s);
  linkA = (yr) => {
    const v = yr != null && D.TA.get(yr);
    if (!v) { dot.setAttribute('visibility', 'hidden'); return; }
    dot.setAttribute('cx', X(yr)); dot.setAttribute('cy', Y(v.a)); dot.setAttribute('visibility', 'visible');
  };
  const line = crosshair(s, X, w, top, bot, (yr, cx, cy) => { linkA(yr); if (linkM) linkM(yr); if (yr != null) linkTip(yr, cx, cy); });
  linkA.line = line; linkA.X = X;
}
function chartMB() {
  const { s, w } = svgIn('c-mb', 170), h = 170, top = 8, bot = h - 24;
  const X = xScale(w), hi = 1.5, lo = -3.5, Y = (m) => top + (hi - m) / (hi - lo) * (bot - top);
  for (let m = -3; m <= 1; m += 1) {
    el('line', { x1: PAD.l, x2: w - PAD.r, y1: Y(m), y2: Y(m), class: m === 0 ? 'zero' : 'grid' }, s);
    el('text', { x: PAD.l - 8, y: Y(m) + 3, 'text-anchor': 'end', class: 'ax' }, s).textContent = (m > 0 ? '+' : '') + m;
  }
  const bw = Math.max(1, (w - PAD.l - PAD.r) / (D.y1 - D.y0) - 2);   // 2 px gap between bars
  for (const r of D.rows) if (r.mb != null) {
    const y = Y(Math.max(0, r.mb)), hh = Math.max(1, Math.abs(Y(r.mb) - Y(0)));
    el('rect', { x: (X(r.y) - bw / 2).toFixed(2), y: y.toFixed(1), width: bw.toFixed(2), height: hh.toFixed(1), rx: Math.min(2, bw / 2), fill: r.mb < 0 ? WARM : ICE }, s);
  }
  yearAxis(s, w, bot, X, w < 560 ? 20 : 10);
  const line = crosshair(s, X, w, top, bot, (yr, cx, cy) => { if (linkA) linkA(yr); linkM(yr); if (yr != null) linkTip(yr, cx, cy); });
  linkM = (yr) => {
    if (yr == null) { line.setAttribute('visibility', 'hidden'); if (linkA) linkA.line.setAttribute('visibility', 'hidden'); return; }
    line.setAttribute('x1', X(yr)); line.setAttribute('x2', X(yr)); line.setAttribute('visibility', 'visible');
    if (linkA) { linkA.line.setAttribute('x1', linkA.X(yr)); linkA.line.setAttribute('x2', linkA.X(yr)); linkA.line.setAttribute('visibility', 'visible'); }
  };
}
function linkTip(yr, cx, cy) {
  const v = D.TA.get(yr), r = D.V.get(yr);
  showTip(`<b>${yr}</b> · summer ${v ? sgn(v.a, 1) + ' °C' : '–'} · mass balance ${r.mb == null ? 'not given' : sgn(r.mb, 2) + ' m w.e.'}`, cx, cy);
}

function chartScatter() {
  const box = $('#c-scatter'), w0 = box.clientWidth || 600;
  const h = Math.round(Math.min(420, w0 * 0.72)), { s, w } = svgIn('c-scatter', h);
  const top = 30, bot = h - 30, L = 40, R = w - 12;
  const xl = -2, xh = Math.ceil(Math.max(...D.pts.map((p) => p.x))), yl = -3.5, yh = 1.5;
  const X = (x) => L + (x - xl) / (xh - xl) * (R - L), Y = (m) => top + (yh - m) / (yh - yl) * (bot - top);
  for (let x = xl; x <= xh; x += 1) {
    el('line', { x1: X(x), x2: X(x), y1: top, y2: bot, class: x === 0 ? 'zero' : 'grid' }, s);
    el('text', { x: X(x), y: bot + 15, 'text-anchor': 'middle', class: 'ax' }, s).textContent = (x > 0 ? '+' : '') + x + ' °C';
  }
  for (let m = -3; m <= 1; m += 1) {
    el('line', { x1: L, x2: R, y1: Y(m), y2: Y(m), class: m === 0 ? 'zero' : 'grid' }, s);
    el('text', { x: L - 8, y: Y(m) + 3, 'text-anchor': 'end', class: 'ax' }, s).textContent = (m > 0 ? '+' : '') + m;
  }
  el('text', { x: R, y: bot - 6, 'text-anchor': 'end', class: 'ax' }, s).textContent = 'summer anomaly →';
  el('text', { x: L + 4, y: top - 10, class: 'ax' }, s).textContent = 'mass balance · m w.e.';
  // fit line over the observed range
  const xa = Math.min(...D.pts.map((p) => p.x)), xb = Math.max(...D.pts.map((p) => p.x));
  el('line', { x1: X(xa), y1: Y(D.icpt + D.slope * xa), x2: X(xb), y2: Y(D.icpt + D.slope * xb), stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, s);
  const recent = (p) => p.y > D.y1 - 10;
  for (const p of D.pts) el('circle', { cx: X(p.x), cy: Y(p.m), r: recent(p) ? 4.5 : 3.6, fill: recent(p) ? WARM : 'rgba(28,30,33,.42)', stroke: '#ecebe8', 'stroke-width': 1.5 }, s);
  // selective direct labels: the three years with the most negative mass balance
  for (const p of [...D.pts].sort((a, b) => a.m - b.m).slice(0, 3))
    el('text', { x: X(p.x) - 8, y: Y(p.m) + 4, 'text-anchor': 'end', class: 'lab-b' }, s).textContent = p.y;
  const leg = document.createElement('div'); leg.className = 'legend';
  leg.innerHTML = `<span><i style="background:${WARM}"></i>${D.y1 - 9}–${D.y1}</span><span><i style="background:rgba(28,30,33,.42)"></i>${D.pts[0].y}–${D.y1 - 10}</span><span>– – linear fit</span>`;
  box.prepend(leg);
  const ring = el('circle', { r: 7, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, visibility: 'hidden' }, s);
  const hit = el('rect', { x: L, y: top, width: R - L, height: bot - top, class: 'hit' }, s);
  hit.addEventListener('pointermove', (e) => {
    const r = s.getBoundingClientRect(), k = w / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;
    let best = null, bd = 18 * 18;
    for (const p of D.pts) { const d = (X(p.x) - px) ** 2 + (Y(p.m) - py) ** 2; if (d < bd) { bd = d; best = p; } }
    if (!best) { ring.setAttribute('visibility', 'hidden'); hideTip(); return; }
    ring.setAttribute('cx', X(best.x)); ring.setAttribute('cy', Y(best.m)); ring.setAttribute('visibility', 'visible');
    showTip(`<b>${best.y}</b> · summer ${sgn(best.x, 1)} °C · ${sgn(best.m, 2)} m w.e.`, r.left + X(best.x) / k, r.top + Y(best.m) / k);
  });
  hit.addEventListener('pointerleave', () => { ring.setAttribute('visibility', 'hidden'); hideTip(); });
}

function chartDecades() {
  const { s, w } = svgIn('c-decades', 250), h = 250, top = 22, bot = h - 34;
  const n = D.decades.length, L = PAD.l, R = w - PAD.r, slot = (R - L) / n, bw = Math.min(64, slot - 2);
  const hi = Math.ceil(Math.max(...D.decades.map((d) => d.rate)) * 2) / 2, lo = Math.min(-0.5, Math.floor(Math.min(...D.decades.map((d) => d.rate)) * 2) / 2);
  const Y = (v) => top + (hi - v) / (hi - lo) * (bot - top);
  for (let v = lo; v <= hi + 1e-9; v += 0.5) {
    el('line', { x1: L, x2: R, y1: Y(v), y2: Y(v), class: Math.abs(v) < 1e-9 ? 'zero' : 'grid' }, s);
    el('text', { x: L - 8, y: Y(v) + 3, 'text-anchor': 'end', class: 'ax' }, s).textContent = fmt(v, 1);
  }
  D.decades.forEach((d, i) => {
    const cx = L + slot * (i + 0.5), y = Y(Math.max(0, d.rate)), hh = Math.max(1, Math.abs(Y(d.rate) - Y(0)));
    const bar = el('rect', { x: cx - bw / 2, y, width: bw, height: hh, rx: 3, fill: d.rate >= 0 ? WARM : ICE }, s);
    const lbl = w < 560 ? `’${String(d.a).slice(2)}` : `${d.a}–${String(d.b).slice(2)}`;
    el('text', { x: cx, y: bot + 15, 'text-anchor': 'middle', class: 'ax' }, s).textContent = lbl;
    const hit = el('rect', { x: cx - slot / 2, y: top, width: slot, height: bot - top, class: 'hit' }, s);
    hit.addEventListener('pointermove', () => {
      const r = s.getBoundingClientRect(), k = r.width / w;
      bar.setAttribute('opacity', 0.8);
      showTip(`<b>${d.a}–${d.b}</b> · ${d.rate >= 0 ? 'lost' : 'gained'} ${fmt(Math.abs(d.rate), 2)} km³ a year`, r.left + cx * k, r.top + Math.min(y, Y(0)) * k);
    });
    hit.addEventListener('pointerleave', () => { bar.removeAttribute('opacity'); hideTip(); });
    if (i === n - 1) el('text', { x: cx, y: y - 7, 'text-anchor': 'middle', class: 'lab-b' }, s).textContent = fmt(d.rate, 2);
  });
}

function chartCatch() {
  const rowH = 30, h = D.basins.length * rowH + 6, { s, w } = svgIn('c-catch', h);
  const L = Math.min(150, w * 0.32), R = w - 54;
  D.basins.forEach((c, i) => {
    const y = i * rowH + 6, bw = (R - L) * c.pct;
    el('text', { x: L - 12, y: y + 13, 'text-anchor': 'end', class: 'lab' }, s).textContent = c.k;
    el('rect', { x: L, y: y + 3, width: R - L, height: 14, rx: 3, fill: 'rgba(28,30,33,.07)' }, s);
    const bar = el('rect', { x: L, y: y + 3, width: Math.max(2, bw), height: 14, rx: 3, fill: ICE }, s);
    el('text', { x: L + bw + 8, y: y + 14, class: 'lab-b' }, s).textContent = Math.round(c.pct * 100) + '%';
    const hit = el('rect', { x: 0, y, width: w, height: rowH, class: 'hit' }, s);
    hit.addEventListener('pointermove', (e) => {
      bar.setAttribute('opacity', 0.8);
      showTip(`<b>${c.k}</b> · ${fmt(c.v0, c.v0 < 1 ? 3 : 1)} → ${fmt(c.v1, c.v1 < 1 ? 3 : 1)} km³`, e.clientX, s.getBoundingClientRect().top + y * (s.getBoundingClientRect().width / w));
    });
    hit.addEventListener('pointerleave', () => { bar.removeAttribute('opacity'); hideTip(); });
  });
}

function drawAll() { chartVolume(); chartStripes(); chartAnom(); chartMB(); chartScatter(); chartDecades(); chartCatch(); }

// ------------------------------------------------------------------ the map behind the page
const frame = $('#map');
let M = null, cur = null, aletsch = null;
function mapApi() {
  try { const m = frame.contentWindow.__map; return m && m.ready ? m : null; } catch (e) { return null; }
}
function onMapReady() {
  M = mapApi(); if (!M) return;
  aletsch = M.G.find((g) => g.p.name === 'Grosser Aletschgletscher') || null;
  cur = null; scroll();
}
window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.type === 'map-ready') onMapReady(); });
frame.addEventListener('load', () => { const t = setInterval(() => { if (mapApi()) { clearInterval(t); onMapReady(); } }, 300); });

function enter(ch) {
  if (!M) return;
  if (ch === 'time') { if (aletsch && M.S.selected !== aletsch) M.focusGlacier(aletsch); }
  else if (ch === 'hero' || ch === 'explore') {
    if (M.S.selected) M.clearSelection();
    if (cur !== null) M.goHome(2200);
    M.setYear(D ? D.y1 : 2026);
  }
}

// ------------------------------------------------------------------ scroll
const secs = [...document.querySelectorAll('[data-ch]')];
let ticking = false;
function scroll() {
  ticking = false;
  const vh = window.innerHeight, mid = vh * 0.5;
  // the chapter at the middle of the screen
  let ch = secs[0].dataset.ch;
  for (const s of secs) { const r = s.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) ch = s.dataset.ch; }
  const mapCh = ch === 'hero' || ch === 'time' || ch === 'explore';
  if (ch !== cur && (mapCh || cur === null)) { enter(ch); }
  if (ch !== cur) cur = ch;
  // 01: scroll position → year
  const t = $('#time').getBoundingClientRect(), p = clamp(-t.top / (t.height - vh), 0, 1);
  if (D) {
    const yr = Math.round(D.y0 + p * (D.y1 - D.y0));
    if (ch === 'time' && M) M.setYear(yr);
    const r = D.V.get(yr);
    $('#t-year').textContent = yr;
    $('#t-vol').textContent = fmt(r.vol, 1);
    $('#t-pct').textContent = yr === D.y0 ? 'the reference year' : `${Math.round((D.v0 - r.vol) / D.v0 * 100)}% of the 1915 volume gone`;
    $('#t-bar').style.width = (p * 100) + '%';
  }
  // the map is drawn only while some of it can be seen (it sleeps under the snow chapters)
  if (M) {
    const visible = secs.some((s) => {
      if (!s.classList.contains('on-map')) return false;
      const r = s.getBoundingClientRect();
      return r.top < vh * 1.35 && r.bottom > -vh * 0.35;
    });
    M.setPaused(!visible);
  }
  // header ink: dark over the snow, white over the map
  const snowUnder = [...document.querySelectorAll('.snow')].some((s) => {
    const r = s.getBoundingClientRect(), fadeTop = s.classList.contains('foot') || s.id === 'much' ? vh * 0.3 : 0;
    const fadeBot = s.classList.contains('fade-out') ? vh * 0.3 : 0;
    return r.top + fadeTop < 30 && r.bottom - fadeBot > 30;
  });
  document.body.classList.toggle('ink', snowUnder);
}
window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(scroll); } }, { passive: true });
let rt = 0;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (D) drawAll(); scroll(); }, 150); });

// ------------------------------------------------------------------ start
(async function init() {
  const [mb, temp] = await Promise.all([fetch(DATA + 'massbalance_swisswide.json').then((r) => r.json()), fetch(DATA + 'temperature_ch_summer.json').then((r) => r.json())]);
  D = model(mb, temp);
  fillNumbers();
  drawAll();
  scroll();
})();
