/* =========================================================================
   THE UNRAVELING — data loading and model building
   -------------------------------------------------------------------------
   - Tolerant parsers for GLAMOS / MeteoSwiss / BFS / GISTEMP style files.
   - Nothing is interpolated or extrapolated. Missing values stay missing.
   - Every dataset reports a status (loaded / missing / error) and the
     columns it used, shown in "Method & data".
   ========================================================================= */

(function () {
  const C = GL.config;
  const D = (GL.data = {});

  /* ------------------------------------------------------------------ */
  /* Low-level text helpers                                              */
  /* ------------------------------------------------------------------ */

  function num(v) {
    if (v === undefined || v === null) return NaN;
    const s = String(v).trim().replace(/['’  ]/g, "").replace(/^"|"$/g, "");
    if (s === "" || /^(nan|na|null|-|—|\*+|-999+(\.0+)?|9999+)$/i.test(s)) return NaN;
    return +s.replace(/,(\d+)$/, ".$1"); // decimal comma
  }

  function parseDate(s) {
    if (!s) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (m) return { y: +m[3], m: +m[2], d: +m[1] };
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    return null;
  }

  function detectDelimiter(lines) {
    const sample = lines.slice(0, 60).join("\n");
    const counts = { ";": 0, ",": 0, "\t": 0 };
    for (const ch of Object.keys(counts)) counts[ch] = sample.split(ch).length - 1;
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best[1] > 0 ? best[0] : "ws";
  }

  function splitLine(line, delim) {
    if (delim === "ws") return line.trim().split(/\s+/);
    // minimal quoted-field support
    const out = [];
    let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { q = !q; continue; }
      if (ch === delim && !q) { out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  /* A generic table: finds the first block of rows whose first cells look
     like years or dates, and takes the nearest text row above as header. */
  function parseTable(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const delim = detectDelimiter(lines.filter((l) => l && !l.startsWith("#")));
    const rows = lines.map((l) => (l.trim() === "" || l.trim().startsWith("#") ? null : splitLine(l, delim)));
    const looksYearish = (c) => /^\d{4}([-./]\d{1,2}([-./]\d{1,2})?)?$/.test(c) || /^\d{6}$/.test(c) || /^\d{8}$/.test(c);
    let start = -1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !looksYearish(r[0] || "")) continue;
      const next = rows.slice(i + 1, i + 4).filter(Boolean);
      if (next.length && next.every((n) => looksYearish(n[0] || ""))) { start = i; break; }
    }
    if (start < 0) return { header: [], rows: [], delim };
    let header = [];
    for (let i = start - 1; i >= 0; i--) {
      const r = rows[i];
      if (r && r.filter((c) => /[a-z]/i.test(c)).length >= 1 && r.length >= 2) { header = r; break; }
    }
    const data = rows.slice(start).filter((r) => r && looksYearish(r[0] || ""));
    return { header, rows: data, delim };
  }

  function findCol(header, patterns) {
    for (const p of patterns) {
      const i = header.findIndex((h) => p.test(String(h).trim()));
      if (i >= 0) return i;
    }
    return -1;
  }

  async function fetchFirst(spec) {
    const tried = [];
    for (const name of spec.candidates) {
      const url = C.dataDir + name;
      tried.push(name);
      try {
        const res = await fetch(url, { cache: "no-cache" });
        if (res.ok) {
          const text = await res.text();
          // Live Server / GitHub Pages may answer unknown files with an HTML page
          if (/^\s*<!doctype html|^\s*<html/i.test(text)) continue;
          return { name, text };
        }
      } catch (e) {
        if (location.protocol === "file:") throw new Error("file-protocol");
      }
    }
    return { name: null, tried };
  }

  /* ------------------------------------------------------------------ */
  /* Dataset parsers. Each returns { value, info } or throws.            */
  /* ------------------------------------------------------------------ */

  /* GLAMOS mass balance: ragged comma file, metadata rows on top, a header
     row, a units row, then data rows whose start/end dates parse. */
  function parseMassBalance(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const delim = detectDelimiter(lines);
    const rows = lines.map((l) => splitLine(l, delim === "ws" ? "," : delim));

    const fb = C.columns.massBalanceFallback;
    // find header row: contains an "annual" field
    let hIdx = rows.findIndex((r) => r.some((c) => /annual/i.test(c)) && r.some((c) => /glacier|name/i.test(c)));
    let col = { ...fb };
    let usedHeader = false;
    if (hIdx >= 0) {
      const h = rows[hIdx];
      const pats = C.columns.massBalance;
      const map = {};
      for (const k of Object.keys(pats)) map[k] = findCol(h, pats[k]);
      // the "end" pattern must not hit the winter column
      if (map.end >= 0 && /winter/i.test(h[map.end])) map.end = -1;
      for (const k of Object.keys(map)) if (map[k] >= 0) col[k] = map[k];
      if (map.area < 0) col.area = null;
      usedHeader = map.ba >= 0;
    }
    // units row (if any) tells us km² vs m²
    let areaScale = 1; // to km²
    if (col.area != null && hIdx >= 0) {
      const unitRow = rows.slice(hIdx + 1, hIdx + 3).find((r) => r.some((c) => /mm|km|m2|w\.e/i.test(c)));
      const u = unitRow ? String(unitRow[col.area] || "") : "";
      if (/^m2|^m²/i.test(u.trim())) areaScale = 1e-6;
    }

    const records = [];
    for (const r of rows) {
      const ds = parseDate(r[col.start]);
      const de = parseDate(r[col.end]);
      if (!ds || !de) continue;
      const ba = num(r[col.ba]);
      records.push({
        name: (r[col.name] || "").trim(),
        id: (r[col.id] || "").trim() || (r[col.name] || "").trim(),
        start: ds, end: de,
        year: de.y,                     // balance year = year in which it ends
        bw: num(r[col.bw]), bs: num(r[col.bs]), ba,
        area: col.area != null ? num(r[col.area]) * areaScale : NaN
      });
    }
    if (!records.length) throw new Error("No data rows with valid start/end dates were found.");

    // unit sanity: GLAMOS publishes mm w.e.; if values look like m w.e., scale.
    const abs = records.map((d) => Math.abs(d.ba)).filter(isFinite).sort(d3.ascending);
    const med = abs[Math.floor(abs.length / 2)] || 0;
    const scale = med > 0 && med < 20 ? 1000 : 1;
    if (scale !== 1) records.forEach((d) => { d.ba *= scale; d.bw *= scale; d.bs *= scale; });

    // group by glacier, one value per year (last row wins if duplicated)
    const glaciers = new Map();
    for (const d of records) {
      if (!glaciers.has(d.id)) glaciers.set(d.id, { id: d.id, name: d.name || d.id, byYear: new Map() });
      glaciers.get(d.id).byYear.set(d.year, d);
    }
    return {
      value: glaciers,
      info: {
        rows: records.length,
        glaciers: glaciers.size,
        columns: usedHeader ? "matched by header names" : "GLAMOS positional layout (header not recognised)",
        unit: scale === 1 ? "mm w.e. (as published)" : "converted from m w.e. to mm w.e.",
        area: col.area != null ? "area column found (km²)" : "no area column — per-glacier water volume unavailable",
        years: d3.extent(records, (d) => d.year).join("–")
      }
    };
  }

  /* Simple year → value series (volume, population, global temp) */
  function parseYearSeries(text, valuePatterns, label) {
    const t = parseTable(text);
    if (!t.rows.length) throw new Error("No rows starting with a year were found.");
    let yi = findCol(t.header, C.columns.year);
    if (yi < 0) yi = 0;
    let vi = findCol(t.header, valuePatterns);
    if (vi < 0 || vi === yi) vi = t.header.length > 1 ? (yi === 0 ? 1 : 0) : 1;
    const map = new Map();
    for (const r of t.rows) {
      const y = parseInt(String(r[yi]).slice(0, 4), 10);
      const v = num(r[vi]);
      if (isFinite(y) && isFinite(v)) map.set(y, v);
    }
    if (!map.size) throw new Error(`No numeric values in column "${t.header[vi] || vi}".`);
    return {
      value: map,
      info: { column: `${t.header[vi] || "#" + vi}`, years: d3.extent([...map.keys()]).join("–"), rows: map.size, label }
    };
  }

  /* National volume file: two optional columns */
  function parseNationalVolume(text) {
    const t = parseTable(text);
    if (!t.rows.length) throw new Error("No rows starting with a year were found (the template may still be empty).");
    let yi = findCol(t.header, C.columns.year); if (yi < 0) yi = 0;
    const vi = findCol(t.header, C.columns.volume);
    const ci = findCol(t.header, C.columns.volumeChange);
    const map = new Map();
    for (const r of t.rows) {
      const y = parseInt(r[yi], 10);
      const v = vi >= 0 ? num(r[vi]) : NaN;
      const c = ci >= 0 ? num(r[ci]) : NaN;
      if (isFinite(y) && (isFinite(v) || isFinite(c))) map.set(y, { volume: v, change: c });
    }
    if (!map.size) throw new Error("The file has a header but no values yet.");
    return {
      value: map,
      info: {
        columns: [vi >= 0 ? t.header[vi] : null, ci >= 0 ? t.header[ci] : null].filter(Boolean).join(", "),
        years: d3.extent([...map.keys()]).join("–"), rows: map.size
      }
    };
  }

  /* Swiss temperature: yearly-with-summer-column OR monthly (aggregated to JJA). */
  function parseSwissTemperature(text) {
    const t = parseTable(text);
    if (!t.rows.length) throw new Error("No rows starting with a year/date were found.");
    const h = t.header;
    const si = findCol(h, C.columns.summer);
    const yi = Math.max(0, findCol(h, C.columns.year));
    const raw = new Map();
    let method;

    if (si >= 0) {
      for (const r of t.rows) {
        const y = parseInt(String(r[yi]).slice(0, 4), 10), v = num(r[si]);
        if (isFinite(y) && isFinite(v)) raw.set(y, v);
      }
      method = `seasonal column "${h[si]}"`;
    } else {
      const mi = findCol(h, C.columns.month);
      let vi = findCol(h, C.columns.tempValue);
      if (vi < 0 || vi === yi || vi === mi) vi = h.length - 1;
      const months = new Map(); // year -> {6:..,7:..,8:..}
      for (const r of t.rows) {
        let y, m;
        const first = String(r[yi]);
        if (mi >= 0) { y = parseInt(first, 10); m = parseInt(r[mi], 10); }
        else {
          const mm = first.match(/^(\d{4})[-./]?(\d{2})/);
          if (!mm) continue;
          y = +mm[1]; m = +mm[2];
        }
        const v = num(r[vi]);
        if (!isFinite(y) || !isFinite(m) || !isFinite(v)) continue;
        if (m >= 6 && m <= 8) {
          if (!months.has(y)) months.set(y, {});
          months.get(y)[m] = v;
        }
      }
      for (const [y, o] of months) if ([6, 7, 8].every((k) => isFinite(o[k]))) raw.set(y, (o[6] + o[7] + o[8]) / 3);
      method = `June–August mean of monthly column "${h[vi] || "#" + vi}" (years with all three months only)`;
    }
    if (!raw.size) throw new Error("Could not derive any summer (June–August) values.");

    // anomaly vs reference
    const ref = C.tempReference;
    const refVals = [...raw].filter(([y]) => y >= ref.from && y <= ref.to).map(([, v]) => v);
    const looksAbsolute = d3.mean([...raw.values()]) > 4; // Swiss summer mean is ~ 13–18 °C
    let base = 0, baseLabel = "values used as published (already anomalies)";
    if (looksAbsolute) {
      if (refVals.length >= ref.minRefYears) { base = d3.mean(refVals); baseLabel = `anomaly vs ${ref.from}–${ref.to} mean (${base.toFixed(2)} °C)`; }
      else { base = d3.mean([...raw.values()]); baseLabel = `anomaly vs mean of all years in file (${base.toFixed(2)} °C) — reference period ${ref.from}–${ref.to} not covered`; }
    }
    const series = new Map([...raw].map(([y, v]) => [y, { abs: looksAbsolute ? v : NaN, anom: v - base }]));
    return { value: series, info: { method, baseline: baseLabel, years: d3.extent([...raw.keys()]).join("–"), rows: raw.size } };
  }

  function parseBoundary(text) {
    const g = JSON.parse(text);
    let fc = g.type === "FeatureCollection" ? g : g.type === "Feature" ? { type: "FeatureCollection", features: [g] } : { type: "FeatureCollection", features: [{ type: "Feature", geometry: g, properties: {} }] };
    if (g.type === "Topology") throw new Error("TopoJSON is not supported — export GeoJSON instead.");
    // projected (LV95 / LV03) coordinates are large numbers
    let sample = fc.features[0] && fc.features[0].geometry && fc.features[0].geometry.coordinates;
    while (Array.isArray(sample) && Array.isArray(sample[0])) sample = sample[0];
    const projected = Array.isArray(sample) && Math.abs(sample[0]) > 400;
    return { value: { fc, projected }, info: { features: fc.features.length, crs: projected ? "projected (metres) — drawn without reprojection" : "geographic (lon/lat)" } };
  }

  /* ------------------------------------------------------------------ */
  /* Loader                                                              */
  /* ------------------------------------------------------------------ */

  const parsers = {
    massBalance: parseMassBalance,
    nationalVolume: parseNationalVolume,
    swissTemperature: parseSwissTemperature,
    globalTemperature: (t) => parseYearSeries(t, C.columns.globalValue, "global"),
    population: (t) => parseYearSeries(t, C.columns.population, "population"),
    boundary: parseBoundary
  };

  /* sources: optional { key: text } — used by the synthetic preview so it
     runs through exactly the same parsers as real files. */
  D.loadAll = async function (sources) {
    const out = { status: {}, synthetic: !!sources };
    for (const key of Object.keys(parsers)) {
      const spec = C.files[key];
      const st = { key, label: spec.label, source: spec.source, candidates: spec.candidates };
      try {
        let file;
        if (sources) file = sources[key] ? { name: `synthetic:${key}`, text: sources[key] } : { name: null };
        else file = await fetchFirst(spec);
        if (!file.name) { st.state = "missing"; out.status[key] = st; continue; }
        const parsed = parsers[key](file.text);
        out[key] = parsed.value;
        Object.assign(st, { state: "loaded", file: file.name, info: parsed.info });
      } catch (e) {
        if (e.message === "file-protocol") { out.fileProtocol = true; st.state = "missing"; }
        else { st.state = "error"; st.error = e.message; }
      }
      out.status[key] = st;
    }
    return out;
  };

  /* ------------------------------------------------------------------ */
  /* Selections: a uniform shape the views can draw from                 */
  /* ------------------------------------------------------------------ */
  /*
    selection = {
      id, label, kind: "national" | "sample" | "glacier",
      years: [y0..y1] (continuous range),
      rows:  Map year -> {
        observed: bool, ba, nGlaciers, cum (m w.e.), volume, change,
        waterL (liquid water lost that year, L) }
      strandMetric: "volume" | "cumulative",
      firstYear, lastYear, note
    }
  */

  D.buildSelections = function (db) {
    const sels = [];

    // 1. National volume
    if (db.nationalVolume) {
      const m = db.nationalVolume;
      const ys = [...m.keys()].sort(d3.ascending);
      const rows = new Map();
      for (let y = ys[0]; y <= ys[ys.length - 1]; y++) {
        const r = m.get(y);
        if (!r) { rows.set(y, { observed: false }); continue; }
        let change = r.change;
        let changeDerived = false;
        if (!isFinite(change) && isFinite(r.volume) && m.get(y - 1) && isFinite(m.get(y - 1).volume)) {
          change = r.volume - m.get(y - 1).volume; changeDerived = true;
        }
        const d = C.constants;
        const waterL = isFinite(change) ? -change * d.litresPerKm3 * (d.densityKgM3 / d.waterDensityKgM3) : NaN;
        rows.set(y, { observed: true, volume: r.volume, change, changeDerived, waterL, iceKm3: isFinite(change) ? -change : NaN });
      }
      const hasVolume = ys.some((y) => isFinite(m.get(y).volume));
      sels.push({
        id: "national", label: "Switzerland — all glaciers", kind: "national",
        years: d3.range(ys[0], ys[ys.length - 1] + 1), rows,
        strandMetric: hasVolume ? "volume" : null,
        note: hasVolume ? "Strands ∝ total remaining ice volume (km³)." : "Volume column empty — strands need absolute volume; water equivalence still works."
      });
    }

    // 2. Sample of monitored glaciers + 3. individual glaciers
    if (db.massBalance) {
      const gl = [...db.massBalance.values()];
      const all = new Map();
      gl.forEach((g) => g.byYear.forEach((d, y) => { if (!all.has(y)) all.set(y, []); all.get(y).push({ g, d }); }));
      const ys = [...all.keys()].sort(d3.ascending);
      const rows = new Map();
      let cum = 0;
      for (let y = ys[0]; y <= ys[ys.length - 1]; y++) {
        const list = (all.get(y) || []).filter((o) => isFinite(o.d.ba));
        if (!list.length) { rows.set(y, { observed: false, cum }); continue; }
        const ba = d3.mean(list, (o) => o.d.ba);
        cum += ba / 1000;
        const withArea = list.filter((o) => isFinite(o.d.area));
        const waterL = withArea.length ? d3.sum(withArea, (o) => -o.d.ba * o.d.area * 1e6) : NaN;
        rows.set(y, { observed: true, ba, nGlaciers: list.length, cum, waterL, nArea: withArea.length,
          iceKm3: isFinite(waterL) ? waterL / C.constants.litresPerKm3 / (C.constants.densityKgM3 / 1000) : NaN });
      }
      sels.push({
        id: "sample", label: "Monitored glaciers — mean", kind: "sample",
        years: d3.range(ys[0], ys[ys.length - 1] + 1), rows, strandMetric: "cumulative",
        note: "Strands = relative index of cumulative mean mass balance of all glaciers measured in each year. The sample changes over time."
      });

      gl.sort((a, b) => d3.descending(a.byYear.size, b.byYear.size) || d3.ascending(a.name, b.name)).forEach((g) => {
        const ys = [...g.byYear.keys()].sort(d3.ascending);
        const rows = new Map();
        let cum = 0, lastObs = null;
        for (let y = ys[0]; y <= ys[ys.length - 1]; y++) {
          const d = g.byYear.get(y);
          if (!d || !isFinite(d.ba)) { rows.set(y, { observed: false, cum, lastObserved: lastObs }); continue; }
          cum += d.ba / 1000; lastObs = y;
          const waterL = isFinite(d.area) ? -d.ba * d.area * 1e6 : NaN;
          rows.set(y, { observed: true, ba: d.ba, bw: d.bw, bs: d.bs, area: d.area, cum, waterL,
            iceKm3: isFinite(waterL) ? waterL / C.constants.litresPerKm3 / (C.constants.densityKgM3 / 1000) : NaN });
        }
        const gaps = d3.range(ys[0], ys[ys.length - 1] + 1).filter((y) => !rows.get(y).observed).length;
        sels.push({
          id: "g:" + g.id, label: g.name, kind: "glacier",
          years: d3.range(ys[0], ys[ys.length - 1] + 1), rows, strandMetric: "cumulative",
          coverage: `${ys[0]}–${ys[ys.length - 1]} · ${ys.length} yrs${gaps ? ` · ${gaps} missing` : ""}`,
          note: "Strands = relative index of this glacier's cumulative mass balance since its first measurement."
        });
      });
    }

    /* A single, shared strand unit for all mass-balance selections, so a
       strand means the same amount of ice everywhere (comparability). */
    const S = C.strands;
    let maxLoss = 0;
    sels.filter((s) => s.strandMetric === "cumulative").forEach((s) => s.rows.forEach((r) => { if (isFinite(r.cum)) maxLoss = Math.max(maxLoss, -r.cum); }));
    D.strandUnitMwe = maxLoss > 0 ? maxLoss / (S.baseline * S.lossShare) : 0.01; // m w.e. per strand

    sels.forEach((s) => {
      s.firstYear = s.years[0]; s.lastYear = s.years[s.years.length - 1];
      s.strandsAt = strandCounter(s);
    });
    return sels;
  };

  /* Returns a function year -> number of visible strands (float), or null. */
  function strandCounter(s) {
    const S = C.strands;
    if (s.strandMetric === "volume") {
      const first = s.years.map((y) => s.rows.get(y)).find((r) => r.observed && isFinite(r.volume));
      const v0 = first ? first.volume : NaN;
      s.unitLabel = `1 strand ≈ ${fmt(v0 / S.baseline, 3)} km³ of ice (first year = ${S.baseline} strands)`;
      return (y) => {
        let r = s.rows.get(y);
        // no interpolation: if this year has no volume, hold the last observed value
        let yy = y;
        while (r && !(r.observed && isFinite(r.volume)) && yy > s.firstYear) r = s.rows.get(--yy);
        if (!r || !isFinite(r.volume)) return null;
        return Math.min(S.pool, (S.baseline * r.volume) / v0);
      };
    }
    if (s.strandMetric === "cumulative") {
      const u = D.strandUnitMwe;
      s.unitLabel = `1 strand = ${fmt(u * 1000, 0)} mm w.e. of cumulative mass balance (relative index; start of record = ${S.baseline} strands)`;
      return (y) => {
        const r = s.rows.get(y);
        if (!r) return null;
        // cumulative is computed at the END of year y (includes y)
        return Math.max(0, Math.min(S.pool, S.baseline + r.cum / u));
      };
    }
    return () => null;
  }

  function fmt(v, d) { return isFinite(v) ? d3.format(`,.${d}f`)(v) : "—"; }
  D.fmt = fmt;
  D.num = num;
  D._test = { parseTable, parseMassBalance, parseSwissTemperature, parseNationalVolume, parseYearSeries, parseDate };
})();
