/* =========================================================================
   THE UNSEEN — data loading
   Tolerant parsers for GLAMOS, MeteoSwiss, GISTEMP/ERA5 and GeoJSON files.
   Rules: nothing is interpolated or extrapolated; every dataset reports what
   it read (columns, units, years) so it can be checked in section 04.
   ========================================================================= */

(function () {
  const C = GL.config;
  const D = (GL.data = {});

  /* ---------------- text helpers ---------------- */
  function num(v) {
    if (v === undefined || v === null) return NaN;
    const s = String(v).trim().replace(/['’  ]/g, "").replace(/^"|"$/g, "");
    if (s === "" || /^(nan|na|null|-|—|\*+|-999+(\.0+)?|9999+)$/i.test(s)) return NaN;
    return +s.replace(/,(\d+)$/, ".$1");
  }
  function parseDate(s) {
    if (!s) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/); if (m) return { y: +m[3], m: +m[2], d: +m[1] };
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    return null;
  }
  function detectDelimiter(lines) {
    const sample = lines.filter((l) => l && !l.startsWith("#")).slice(0, 60).join("\n");
    const c = { ";": sample.split(";").length, ",": sample.split(",").length, "\t": sample.split("\t").length };
    const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    return best[1] > 1 ? best[0] : "ws";
  }
  function splitLine(line, delim) {
    if (delim === "ws") return line.trim().split(/\s+/);
    const out = []; let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') { q = !q; continue; }
      if (ch === delim && !q) { out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  const yearish = (c) => /^\d{4}([-./]\d{1,2}([-./]\d{1,2})?)?$/.test(c) || /^\d{6}$/.test(c) || /^\d{8}$/.test(c) || /^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(c);

  /* generic table: data block = rows whose first or second cell is a year/date */
  function parseTable(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const delim = detectDelimiter(lines);
    const rows = lines.map((l) => (l.trim() === "" || l.trim().startsWith("#") ? null : splitLine(l, delim)));
    const keyCol = (r) => (r && yearish(r[0] || "") ? 0 : r && yearish(r[1] || "") ? 1 : -1);
    let start = -1, kc = -1;
    for (let i = 0; i < rows.length; i++) {
      const k = keyCol(rows[i]);
      if (k < 0) continue;
      const next = rows.slice(i + 1, i + 4).filter(Boolean);
      if (next.length && next.every((n) => keyCol(n) === k)) { start = i; kc = k; break; }
    }
    if (start < 0) return { header: [], rows: [], delim };
    let header = [];
    for (let i = start - 1; i >= 0; i--) {
      const r = rows[i];
      if (r && r.length >= 2 && r.some((c) => /[a-z]/i.test(c))) { header = r; break; }
    }
    return { header, rows: rows.slice(start).filter((r) => r && keyCol(r) === kc), delim, keyCol: kc };
  }
  function findCol(header, pats) {
    for (const p of pats) { const i = header.findIndex((h) => p.test(String(h).trim())); if (i >= 0) return i; }
    return -1;
  }
  const median = (a) => { const s = a.filter(isFinite).map(Math.abs).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

  async function fetchFirst(spec) {
    for (const name of spec.candidates) {
      try {
        const res = await fetch(C.dataDir + name, { cache: "no-cache" });
        if (!res.ok) continue;
        const text = await res.text();
        if (/^\s*<!doctype html|^\s*<html/i.test(text)) continue;
        return { name, text };
      } catch (e) {
        if (location.protocol === "file:") throw new Error("file-protocol");
      }
    }
    return { name: null };
  }

  /* ---------------- dataset parsers ---------------- */

  /* Swiss total volume / mass balance per year */
  function parseSwisswide(text) {
    const t = parseTable(text);
    if (!t.rows.length) throw new Error("No rows starting with a year were found (template still empty?).");
    const h = t.header;
    let yi = findCol(h, C.columns.year); if (yi < 0) yi = t.keyCol;
    const ri = findCol(h, C.columns.region);
    let rows = t.rows;
    let regionNote = "no region column (file treated as Switzerland total)";
    if (ri >= 0 && ri !== yi) {
      const regions = [...new Set(rows.map((r) => r[ri]))];
      const pick = regions.find((r) => C.columns.swissTotalRegion.test(String(r).trim()));
      if (regions.length > 1) {
        if (!pick) throw new Error(`Several regions found (${regions.slice(0, 6).join(", ")}…) but none recognised as Switzerland total — adjust columns.swissTotalRegion in config.js.`);
        rows = rows.filter((r) => r[ri] === pick);
        regionNote = `region "${pick}" selected out of ${regions.length}`;
      }
    }
    const vi = findCol(h, C.columns.volume), ci = findCol(h, C.columns.volumeChange), mi = findCol(h, C.columns.massBalance), ai = findCol(h, C.columns.area);
    if (vi < 0 && ci < 0) throw new Error(`No volume column found. Header: ${h.join(" | ")}`);
    const raw = rows.map((r) => ({
      year: parseInt(String(r[yi]).match(/\d{4}/) ? String(r[yi]).match(/\d{4}/g).pop() : r[yi], 10),
      v: vi >= 0 ? num(r[vi]) : NaN, c: ci >= 0 ? num(r[ci]) : NaN, mb: mi >= 0 ? num(r[mi]) : NaN, a: ai >= 0 ? num(r[ai]) : NaN
    })).filter((d) => isFinite(d.year));

    // unit sanity
    let vScale = 1, vNote = "km³";
    const mv = median(raw.map((d) => d.v));
    if (mv > 1e6) { vScale = 1e-9; vNote = "converted m³ → km³"; } else if (mv > 1000) { vScale = 1e-3; vNote = "converted million m³ → km³"; }
    let mbScale = 1, mbNote = "m w.e.";
    if (median(raw.map((d) => d.mb)) > 20) { mbScale = 1e-3; mbNote = "converted mm w.e. → m w.e."; }

    const map = new Map();
    raw.forEach((d) => map.set(d.year, { volume: d.v * vScale, change: d.c * vScale, mb: d.mb * mbScale, area: d.a }));
    // annual change from consecutive volumes when not given
    map.forEach((r, y) => {
      if (!isFinite(r.change) && isFinite(r.volume) && map.has(y - 1) && isFinite(map.get(y - 1).volume)) { r.change = r.volume - map.get(y - 1).volume; r.changeDerived = true; }
    });
    const ys = [...map.keys()].sort((a, b) => a - b);
    return {
      value: map,
      info: {
        columns: [vi, ci, mi, ai].filter((i) => i >= 0).map((i) => `"${h[i]}"`).join(", "),
        region: regionNote, volume: vNote, massBalance: mi >= 0 ? mbNote : "no mass balance column",
        years: `${ys[0]}–${ys[ys.length - 1]}`, rows: map.size
      }
    };
  }

  /* GLAMOS per-glacier mass balance (ragged file, header row + units row) */
  function parseMassBalance(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const delim = detectDelimiter(lines);
    const rows = lines.map((l) => splitLine(l, delim === "ws" ? "," : delim));
    const P = C.columns.mbGlacier;
    let col = { ...C.columns.mbGlacierFallback }, byHeader = false;
    const hIdx = rows.findIndex((r) => r.some((c) => /annual/i.test(c)) && r.some((c) => /glacier|name/i.test(c)));
    if (hIdx >= 0) {
      const h = rows[hIdx], map = {};
      Object.keys(P).forEach((k) => (map[k] = findCol(h, P[k])));
      if (map.end >= 0 && /winter/i.test(h[map.end])) map.end = -1;
      Object.keys(map).forEach((k) => { if (map[k] >= 0) col[k] = map[k]; });
      if (map.area < 0) col.area = null;
      byHeader = map.ba >= 0;
    }
    const recs = [];
    for (const r of rows) {
      const ds = parseDate(r[col.start]), de = parseDate(r[col.end]);
      if (!ds || !de) continue;
      recs.push({ name: (r[col.name] || "").trim(), id: (r[col.id] || r[col.name] || "").trim(), year: de.y, bw: num(r[col.bw]), bs: num(r[col.bs]), ba: num(r[col.ba]), area: col.area != null ? num(r[col.area]) : NaN });
    }
    if (!recs.length) throw new Error("No rows with valid start/end dates.");
    const scale = median(recs.map((d) => d.ba)) > 20 ? 1e-3 : 1; // GLAMOS: mm w.e. → m w.e.
    recs.forEach((d) => { d.ba *= scale; d.bw *= scale; d.bs *= scale; });
    const byGl = new Map();
    recs.forEach((d) => { if (!byGl.has(d.id)) byGl.set(d.id, { id: d.id, name: d.name, years: new Map() }); byGl.get(d.id).years.set(d.year, d); });
    // mean of glaciers measured each year
    const yearMap = new Map();
    recs.forEach((d) => { if (!yearMap.has(d.year)) yearMap.set(d.year, []); yearMap.get(d.year).push(d); });
    const mean = new Map();
    [...yearMap.keys()].sort((a, b) => a - b).forEach((y) => {
      const L = yearMap.get(y);
      const m = (k) => { const v = L.map((d) => d[k]).filter(isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
      mean.set(y, { ba: m("ba"), bw: m("bw"), bs: m("bs"), n: L.filter((d) => isFinite(d.ba)).length, nSeasonal: L.filter((d) => isFinite(d.bw) && isFinite(d.bs)).length });
    });
    const ys = [...mean.keys()];
    return {
      value: { glaciers: byGl, mean },
      info: { glaciers: byGl.size, rows: recs.length, columns: byHeader ? "matched by header names" : "GLAMOS positional layout", unit: scale === 1 ? "m w.e." : "converted mm w.e. → m w.e.", years: `${Math.min(...ys)}–${Math.max(...ys)}` }
    };
  }

  /* GLAMOS geodetic volume change: per glacier & period, mean thickness change */
  function parseVolumeChange(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const delim = detectDelimiter(lines);
    const rows = lines.map((l) => splitLine(l, delim === "ws" ? "," : delim));
    const hIdx = rows.findIndex((r) => r.some((c) => /thickness/i.test(c)));
    if (hIdx < 0) throw new Error("No column containing 'thickness' found.");
    const h = rows[hIdx], P = C.columns.volChange, col = {};
    Object.keys(P).forEach((k) => (col[k] = findCol(h, P[k])));
    if (col.start < 0 || col.end < 0 || col.thickness < 0) throw new Error(`Could not match start/end/thickness columns in: ${h.join(" | ")}`);
    const out = [];
    rows.slice(hIdx + 1).forEach((r) => {
      const ds = parseDate(r[col.start]) || (yearish(r[col.start] || "") ? { y: +String(r[col.start]).slice(0, 4) } : null);
      const de = parseDate(r[col.end]) || (yearish(r[col.end] || "") ? { y: +String(r[col.end]).slice(0, 4) } : null);
      const dh = num(r[col.thickness]);
      if (!ds || !de || !isFinite(dh) || de.y <= ds.y) return;
      out.push({ name: (r[col.name] || r[col.id] || "").trim(), y0: ds.y, y1: de.y, dh, rate: dh / (de.y - ds.y) });
    });
    if (!out.length) throw new Error("No complete rows (start, end, thickness change).");
    return { value: out, info: { periods: out.length, glaciers: new Set(out.map((d) => d.name)).size, column: `"${h[col.thickness]}" (m)`, years: `${Math.min(...out.map((d) => d.y0))}–${Math.max(...out.map((d) => d.y1))}` } };
  }

  /* June–August series from a yearly-with-JJA or monthly file */
  function parseSummer(text, label) {
    const t = parseTable(text);
    if (!t.rows.length) throw new Error("No rows starting with a year/date.");
    const h = t.header;
    const si = findCol(h, C.columns.summer);
    const yi = Math.max(0, findCol(h, C.columns.year));
    const raw = new Map();
    let method;
    if (si >= 0) {
      t.rows.forEach((r) => { const y = parseInt(String(r[yi]).slice(0, 4), 10), v = num(r[si]); if (isFinite(y) && isFinite(v)) raw.set(y, v); });
      method = `seasonal column "${h[si]}"`;
    } else {
      const mi = findCol(h, C.columns.month);
      let vi = findCol(h, C.columns.tempValue);
      if (vi < 0 || vi === yi || vi === mi) vi = h.length - 1;
      const months = new Map();
      t.rows.forEach((r) => {
        let y, m;
        if (mi >= 0) { y = parseInt(r[yi], 10); m = parseInt(r[mi], 10); }
        else { const mm = String(r[yi]).match(/^(\d{4})[-./]?(\d{2})/); if (!mm) return; y = +mm[1]; m = +mm[2]; }
        const v = num(r[vi]);
        if (isFinite(y) && m >= 6 && m <= 8 && isFinite(v)) { if (!months.has(y)) months.set(y, {}); months.get(y)[m] = v; }
      });
      months.forEach((o, y) => { if ([6, 7, 8].every((k) => isFinite(o[k]))) raw.set(y, (o[6] + o[7] + o[8]) / 3); });
      method = `June–August mean of monthly column "${h[vi] || "#" + vi}" (complete summers only)`;
    }
    if (!raw.size) throw new Error("No June–August values could be derived.");
    // re-baseline to the common reference period
    const R = C.constants.tempReference;
    const ref = [...raw].filter(([y]) => y >= R.from && y <= R.to).map(([, v]) => v);
    const absolute = [...raw.values()].reduce((a, b) => a + b, 0) / raw.size > 4;
    let base, baseNote;
    if (ref.length >= R.minYears) { base = ref.reduce((a, b) => a + b, 0) / ref.length; baseNote = `re-baselined to ${R.from}–${R.to} (offset ${base.toFixed(2)} °C, ${ref.length} yrs)`; }
    else throw new Error(`Fewer than ${R.minYears} summers in ${R.from}–${R.to}; the two series cannot be put on the same reference period.`);
    const series = new Map([...raw].map(([y, v]) => [y, { anom: v - base, abs: absolute ? v : NaN }]));
    const ys = [...raw.keys()];
    return { value: series, info: { method, reference: baseNote, values: absolute ? "absolute °C in file" : "anomalies in file", years: `${Math.min(...ys)}–${Math.max(...ys)}` } };
  }

  function parseBoundary(text) {
    const g = JSON.parse(text);
    if (g.type === "Topology") throw new Error("TopoJSON is not supported — export GeoJSON.");
    const fc = g.type === "FeatureCollection" ? g : g.type === "Feature" ? { type: "FeatureCollection", features: [g] } : { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: g }] };
    let s = fc.features[0] && fc.features[0].geometry && fc.features[0].geometry.coordinates;
    while (Array.isArray(s) && Array.isArray(s[0])) s = s[0];
    const projected = Array.isArray(s) && Math.abs(s[0]) > 400;
    return { value: { fc, projected }, info: { features: fc.features.length, crs: projected ? "projected metres (LV95/LV03)" : "lon/lat (WGS84)" } };
  }

  const parsers = {
    swisswide: parseSwisswide,
    massBalance: parseMassBalance,
    volumeChange: parseVolumeChange,
    swissTemperature: (t) => parseSummer(t, "swiss"),
    globalTemperature: (t) => parseSummer(t, "global"),
    boundary: parseBoundary
  };

  D.loadAll = async function (sources) {
    const db = { status: {}, synthetic: !!sources };
    for (const key of Object.keys(parsers)) {
      const spec = C.files[key];
      const st = { key, label: spec.label, source: spec.source, candidates: spec.candidates };
      try {
        const file = sources ? (sources[key] ? { name: "synthetic:" + key, text: sources[key] } : { name: null }) : await fetchFirst(spec);
        if (!file.name) st.state = "missing";
        else { const p = parsers[key](file.text); db[key] = p.value; Object.assign(st, { state: "loaded", file: file.name, info: p.info }); }
      } catch (e) {
        if (e.message === "file-protocol") { db.fileProtocol = true; st.state = "missing"; }
        else { st.state = "error"; st.error = e.message; }
      }
      db.status[key] = st;
    }
    return db;
  };

  D.fmt = (v, d = 1) => (isFinite(v) ? d3.format(`,.${d}f`)(v) : "—");
  D.sfmt = (v, d = 1) => (isFinite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + d3.format(`,.${d}f`)(Math.abs(v)) : "—");
  D._t = { parseTable, parseSwisswide, parseMassBalance, parseVolumeChange, parseSummer };
})();
