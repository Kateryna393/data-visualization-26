/* =========================================================================
   WATER EQUIVALENCE
   -------------------------------------------------------------------------
   One Switzerland outline = the drinking water (or chosen basis) the whole
   Swiss population needs for one year. The outlines filled with water show
   how many such years one year of glacier loss equals.

     ice (km³) × 1e12 L/km³ × (850 / 1000)          = liquid water (L)
     population × litres per person per day × 365   = litres per year
     years = liquid water / litres per year

   For individual glaciers the mass balance is already water equivalent:
     water (L) = −Ba (mm w.e.) × area (km²) × 1e6
   ========================================================================= */

(function () {
  const Wt = (GL.water = {});
  const K = GL.config.constants;
  let outline = null; // { d: path string in unit box, w, h }

  Wt.setBoundary = function (b) {
    outline = null;
    if (!b) return;
    let fc = JSON.parse(JSON.stringify(b.fc));
    let proj;
    if (b.projected) proj = d3.geoIdentity().reflectY(true);
    else {
      // d3-geo expects clockwise exterior rings; RFC 7946 files are anticlockwise
      fc.features.forEach((f) => { if (f.geometry && d3.geoArea(f) > 2 * Math.PI) rewind(f.geometry); });
      proj = d3.geoMercator();
    }
    const W0 = 100;
    proj.fitWidth(W0, fc);
    const path = d3.geoPath(proj);
    const [[x0, y0], [x1, y1]] = path.bounds(fc);
    outline = { d: path(fc), w: x1 - x0, h: y1 - y0, x0, y0 };
  };

  function rewind(g) {
    const rev = (ring) => ring.reverse();
    if (g.type === "Polygon") g.coordinates.forEach(rev);
    if (g.type === "MultiPolygon") g.coordinates.forEach((p) => p.forEach(rev));
  }

  /* Calculation — returns everything needed for display, or {missing:[...]}. */
  Wt.compute = function ({ sel, year, population, basis }) {
    const r = sel && sel.rows.get(year);
    const missing = [];
    if (!r || !r.observed) missing.push(`No ${sel && sel.kind === "national" ? "volume" : "mass balance"} measurement for ${year}.`);
    let waterL = r ? r.waterL : NaN;
    if (r && r.observed && !isFinite(waterL)) {
      if (sel.kind === "national") missing.push("Annual volume change is needed: fill volume_change_km3 (or volume_km3 for two consecutive years) in swiss_ice_volume.csv.");
      else missing.push("Glacier area is needed to turn mass balance (mm w.e.) into a water volume; the mass balance file has no usable area column for this year.");
    }
    const pop = population ? population.get(year) : undefined;
    if (!population) missing.push("population.csv is missing (BFS permanent resident population per year).");
    else if (!isFinite(pop)) missing.push(`population.csv has no value for ${year} — values are not interpolated.`);
    if (missing.length) return { missing };

    const perDay = K.bases[basis].litresPerDay;
    const perYearL = pop * perDay * K.daysPerYear;
    const years = waterL / perYearL;
    return { waterL, iceKm3: r.iceKm3, perYearL, perDay, pop, years, gain: waterL < 0, r, basis };
  };

  /* Draw the outline grid */
  Wt.render = function (svgEl, res, synthetic) {
    const svg = d3.select(svgEl);
    const box = svgEl.getBoundingClientRect();
    const W = Math.max(50, box.width), H = Math.max(50, box.height);
    svg.attr("viewBox", `0 0 ${W} ${H}`);

    let defs = svg.select("defs");
    if (defs.empty()) {
      defs = svg.append("defs");
      const pat = defs.append("pattern").attr("id", "water-tex").attr("patternUnits", "userSpaceOnUse").attr("width", 12).attr("height", 3.2);
      pat.append("rect").attr("width", 12).attr("height", 3.2).attr("fill", "#2f6f9f").attr("opacity", 0.16);
      pat.append("path").attr("d", "M0 1.6 Q3 0.6 6 1.6 T12 1.6").attr("fill", "none").attr("stroke", "#2f6f9f").attr("stroke-width", 0.7).attr("opacity", 0.9);
      defs.append("clipPath").attr("id", "ch-clip").append("path");
    }

    const layer = svg.selectAll("g.grid").data([0]).join("g").attr("class", "grid");
    const label = svg.selectAll("text.grid-label").data([0]).join("text").attr("class", "grid-label").attr("x", 0).attr("y", H - 4);

    if (!outline) {
      layer.selectAll("*").remove();
      label.text("Switzerland outline missing: add data/switzerland.geojson");
      return;
    }
    defs.select("#ch-clip path").attr("d", outline.d).attr("transform", `translate(${-outline.x0},${-outline.y0})`);

    if (!res || res.missing || res.gain || !(res.years > 0)) {
      layer.selectAll("g.cell").remove();
      // show a single empty outline as a quiet reference
      const s = Math.min((W * 0.6) / outline.w, (H * 0.75) / outline.h);
      layer.selectAll("g.ref").data([0]).join((e) => { const g = e.append("g").attr("class", "ref"); g.append("path").attr("class", "outline-stroke"); return g; })
        .attr("transform", `translate(${(W - outline.w * s) / 2},${(H - outline.h * s) / 2 - 10}) scale(${s})`)
        .select("path").attr("d", outline.d).attr("transform", `translate(${-outline.x0},${-outline.y0})`).attr("opacity", 0.35);
      label.text(res && res.gain ? "Mass gain this year — no loss to translate." : "");
      return;
    }
    layer.selectAll("g.ref").remove();

    // how many years per outline (keep the grid legible)
    const MAX = 640;
    let per = 1;
    while (res.years / per > MAX) per *= 10;
    const units = res.years / per;
    const cells = Math.max(1, Math.ceil(units - 1e-9));
    const aspect = outline.w / outline.h;
    const usableH = H - 22;
    let best = { s: 0, cols: 1 };
    for (let cols = 1; cols <= cells; cols++) {
      const rows = Math.ceil(cells / cols);
      const cw = W / cols, ch = usableH / rows;
      const s = Math.min(cw / (outline.w * 1.12), ch / (outline.h * 1.14));
      if (s > best.s) best = { s, cols };
    }
    const s = Math.min(best.s, (W * 0.8) / outline.w);
    const cw = outline.w * s * 1.12, chh = outline.h * s * 1.14;
    const rowsN = Math.ceil(cells / best.cols);
    const offX = (W - Math.min(cells, best.cols) * cw) / 2;
    const offY = Math.max(0, (usableH - rowsN * chh) / 2);

    const data = d3.range(cells).map((i) => ({ i, fill: Math.max(0, Math.min(1, units - i)) }));
    const g = layer.selectAll("g.cell").data(data, (d) => d.i);
    g.exit().transition().duration(250).attr("opacity", 0).remove();
    const ge = g.enter().append("g").attr("class", "cell").attr("opacity", 0);
    ge.append("g").attr("clip-path", "url(#ch-clip)").append("rect").attr("class", "water").attr("fill", "url(#water-tex)");
    ge.append("path").attr("class", "outline-stroke");
    const all = ge.merge(g);
    all.attr("transform", (d) => `translate(${offX + (d.i % best.cols) * cw},${offY + Math.floor(d.i / best.cols) * chh}) scale(${s})`);
    all.select("path").attr("d", outline.d).attr("transform", `translate(${-outline.x0},${-outline.y0})`);
    all.select("rect.water")
      .attr("x", 0).attr("width", outline.w)
      .transition().duration(700).delay((d) => Math.min(600, d.i * 4))
      .attr("y", (d) => outline.h * (1 - d.fill)).attr("height", (d) => outline.h * d.fill);
    all.transition().duration(400).delay((d) => Math.min(500, d.i * 3)).attr("opacity", 1);

    const unit = per === 1 ? "1 outline = 1 year" : `1 outline = ${d3.format(",")(per)} years`;
    label.text(`${unit} of ${K.bases[res.basis].label.toLowerCase()} for the Swiss population${synthetic ? " · SYNTHETIC" : ""}`);
  };

  /* Text block */
  Wt.statement = function (res, ctx) {
    const f = (v, d = 1) => d3.format(`,.${d}f`)(v);
    const big = (L) => {
      const u = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"]].find(([v]) => Math.abs(L) >= v);
      return u ? `${f(L / u[0], Math.abs(L / u[0]) < 10 ? 2 : 1)} ${u[1]}` : f(L, 0);
    };
    const yearsTxt = (y) => (y >= 100 ? f(y, 0) : y >= 10 ? f(y, 1) : y >= 1 ? f(y, 2) : y >= 0.01 ? f(y, 3) : d3.format(".2~e")(y));
    const who = ctx.sel.kind === "national" ? "Switzerland" : ctx.sel.kind === "sample" ? `the monitored glaciers with area data (${res.r ? res.r.nArea : "—"})` : ctx.sel.label;

    if (res.missing) {
      return `<h2>${ctx.year}: not enough data for the equivalence.</h2>
        <div class="ws-calc">${res.missing.map((m) => `<p>${m}</p>`).join("")}
        <p>Nothing is estimated to fill the gap. See <em>Method &amp; data</em> for the files required.</p></div>`;
    }
    if (res.gain) {
      return `<p class="ws-lead">In ${ctx.year}, ${who} <strong>gained</strong> ice: ${big(-res.waterL)} litres of water equivalent.</p>
        <div class="ws-calc"><p>There is no loss to translate into drinking water this year.</p></div>`;
    }
    const basis = K.bases[ctx.basis];
    const iceLine = ctx.sel.kind === "national"
      ? `lost <strong>${f(res.iceKm3, 2)} km³</strong> of glacier ice`
      : `lost <strong>${big(res.waterL)} litres</strong> of water equivalent (≈ ${f(res.iceKm3 * 1000, 1)} million m³ of ice)`;
    const scope = ctx.sel.kind === "sample" ? `<p class="ws-caveat">Only the measured glaciers are counted, not all Swiss ice. Switch to “Switzerland — all glaciers” for the national total.</p>` : "";
    return `
      <p class="ws-lead">In ${ctx.year}, ${who} ${iceLine}.</p>
      <p class="ws-big">${yearsTxt(res.years)}</p>
      <p class="ws-big-unit">years of ${basis.short} water for the Swiss population.</p>
      <div class="ws-calc">
        <p>${ctx.sel.kind === "national"
          ? `<code>${f(res.iceKm3, 3)} km³ × 10¹² L/km³ × ${K.densityKgM3}/1000</code> = ${big(res.waterL)} L liquid water`
          : `<code>${f(-res.r.ba, 0)} mm w.e. × ${ctx.sel.kind === "glacier" ? f(res.r.area, 2) + " km²" : "area"} × 10⁶</code> = ${big(res.waterL)} L water equivalent`}</p>
        <p><code>${f(res.pop / 1e6, 2)} M people × ${basis.litresPerDay} L/day × ${K.daysPerYear}</code> = ${big(res.perYearL)} L per year</p>
      </div>
      ${scope}
      <p class="ws-caveat">A theoretical volume equivalence. Meltwater is not drinking water that is available, stored or safe to drink. ${basis.note}</p>`;
  };
})();
