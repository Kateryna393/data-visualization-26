/* =========================================================================
   THE UNRAVELING — application controller
   State → views. Both modes share the selected year and selection.
   ========================================================================= */

(function () {
  const C = GL.config;
  const K = C.constants;
  const $ = (s) => document.querySelector(s);
  const fmt = GL.data.fmt;
  const sfmt = GL.layers.fmt;

  const state = {
    db: null, sels: [], sel: null, year: null,
    mode: "unravel", layers: { swiss: false, global: false, mb: false },
    basis: "drinking", playing: false, timer: null, synthetic: false
  };

  /* Summer temperature colour: cold blue → neutral grey → orange → red */
  const tempColor = d3.scaleLinear()
    .domain([-2.5, -1, 0, 1.25, 2.5])
    .range(["#1d4f7c", "#4f86b4", "#9aa3aa", "#d9772f", "#a61e17"])
    .interpolate(d3.interpolateLab).clamp(true);

  /* ------------------------------------------------------------------ */
  async function start() {
    const params = new URLSearchParams(location.search);
    state.synthetic = params.get("preview") === "synthetic";
    document.body.classList.add("is-loading");

    GL.unravel.init($("#strands"));
    state.db = await GL.data.loadAll(state.synthetic ? GL.makeSyntheticSources() : undefined);
    state.sels = GL.data.buildSelections(state.db);
    GL.water.setBoundary(state.db.boundary);

    $("#synthetic-banner").hidden = !state.synthetic;
    $("#watermark").hidden = !state.synthetic;
    document.body.classList.remove("is-loading");

    renderMethod();
    if (!state.sels.length) return renderEmpty();

    // default: national volume if strands can use it, else the monitored mean
    state.sel = state.sels.find((s) => s.kind === "national" && s.strandMetric) || state.sels.find((s) => s.kind === "sample") || state.sels[0];
    state.year = state.sel.lastYear;
    buildSelect();
    buildBasis();
    wire();
    update();
  }

  /* ------------------------------------------------------------------ */
  function renderEmpty() {
    const st = state.db.status;
    const el = $("#empty-state");
    el.hidden = false;
    document.body.classList.add("is-empty");
    const rows = Object.values(st).map((s) => `<li><span>${s.label}</span><span><code>data/${s.candidates[0]}</code> — ${s.state === "error" ? "could not be read: " + s.error : "not found"}</span></li>`).join("");
    el.innerHTML = `
      <h2>${state.db.fileProtocol ? "Open this page through a local server." : "No glacier data in <code>data/</code> yet."}</h2>
      <p>${state.db.fileProtocol
        ? "Browsers block loading data files from a page opened directly from disk. In VS Code, right-click <code>index.html</code> → “Open with Live Server”."
        : "The visualization only draws measured values. Add at least the GLAMOS mass balance file (or your national volume table) to <code>glacier-prototype/data/</code>, then reload. Templates are in <code>data-templates/</code>."}</p>
      <ul>${rows}</ul>
      <button type="button" class="btn-line" id="go-synthetic">Preview the interface with synthetic data</button>
      <p class="hint">The preview uses invented values, clearly marked, and never mixes them with real files.</p>`;
    $("#go-synthetic").addEventListener("click", () => { location.search = "?preview=synthetic"; });
    $("#open-method").addEventListener("click", openMethod);
    $("#close-method").addEventListener("click", closeMethod);
    document.querySelectorAll(".mode-btn").forEach((b) => (b.disabled = true));
  }

  function buildSelect() {
    const sel = $("#glacier-select");
    const groups = [
      ["Overview", state.sels.filter((s) => s.kind !== "glacier")],
      ["Individual glaciers (by length of record)", state.sels.filter((s) => s.kind === "glacier")]
    ].filter((g) => g[1].length);
    sel.innerHTML = groups.map(([label, list]) =>
      `<optgroup label="${label}">${list.map((s) => `<option value="${s.id}">${s.label}${s.coverage ? " — " + s.firstYear + "–" + s.lastYear : ""}</option>`).join("")}</optgroup>`
    ).join("");
    sel.value = state.sel.id;
  }

  function buildBasis() {
    $("#water-basis").innerHTML = `<span class="wb-label">Per person</span>` + Object.entries(K.bases).map(([k, b]) =>
      `<button type="button" role="radio" data-basis="${k}" aria-checked="${k === state.basis}" class="${k === state.basis ? "is-active" : ""}">${b.label}<small>${b.litresPerDay} L/day</small></button>`).join("");
  }

  /* ------------------------------------------------------------------ */
  function wire() {
    document.querySelectorAll(".mode-btn").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    $("#glacier-select").addEventListener("change", (e) => {
      state.sel = state.sels.find((s) => s.id === e.target.value);
      update();
    });
    document.querySelectorAll("[data-layer]").forEach((cb) => {
      const has = { swiss: !!state.db.swissTemperature, global: !!state.db.globalTemperature, mb: !!mbSeries() }[cb.dataset.layer];
      if (!has) { cb.disabled = true; cb.parentElement.classList.add("is-missing"); }
      cb.addEventListener("change", () => { state.layers[cb.dataset.layer] = cb.checked; update(); requestAnimationFrame(() => GL.unravel.resize()); });
    });
    $("#water-basis").addEventListener("click", (e) => {
      const b = e.target.closest("[data-basis]"); if (!b) return;
      state.basis = b.dataset.basis;
      document.querySelectorAll("[data-basis]").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-checked", x === b); });
      update();
    });
    $("#play").addEventListener("click", togglePlay);
    $("#open-method").addEventListener("click", openMethod);
    $("#close-method").addEventListener("click", closeMethod);
    $("#exit-synthetic").addEventListener("click", () => { location.search = ""; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#method").hidden) closeMethod(); });

    // timeline interaction
    const track = $("#track");
    const pick = (ev) => {
      const x = trackScale();
      const px = d3.pointer(ev, track)[0];
      setYear(Math.round(x.invert(px)));
    };
    track.addEventListener("pointerdown", (ev) => {
      track.setPointerCapture(ev.pointerId); pick(ev); stopPlay();
      const mv = (e) => pick(e);
      const up = () => { track.removeEventListener("pointermove", mv); track.removeEventListener("pointerup", up); };
      track.addEventListener("pointermove", mv); track.addEventListener("pointerup", up);
    });
    track.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { setYear(state.year + step); e.preventDefault(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { setYear(state.year - step); e.preventDefault(); }
      else if (e.key === "Home") { setYear(state.sel.firstYear); e.preventDefault(); }
      else if (e.key === "End") { setYear(state.sel.lastYear); e.preventDefault(); }
      else if (e.key === " ") { togglePlay(); e.preventDefault(); }
    });

    let rt;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(update, 120); });
  }

  function setMode(m) {
    state.mode = m;
    document.body.classList.toggle("mode-unravel", m === "unravel");
    document.body.classList.toggle("mode-water", m === "water");
    document.querySelectorAll(".mode-btn").forEach((b) => { b.classList.toggle("is-active", b.dataset.mode === m); b.setAttribute("aria-pressed", b.dataset.mode === m); });
    $("#view-unravel").hidden = m !== "unravel";
    $("#view-water").hidden = m !== "water";
    update();
    if (m === "unravel") GL.unravel.resize();
  }

  function setYear(y) {
    const s = state.sel;
    state.year = Math.max(s.firstYear, Math.min(s.lastYear, y));
    update();
  }

  function togglePlay() { state.playing ? stopPlay() : startPlay(); }
  function startPlay() {
    if (state.year >= state.sel.lastYear) state.year = state.sel.firstYear;
    state.playing = true;
    $("#play").classList.add("is-playing"); $("#play").setAttribute("aria-label", "Pause");
    update();
    state.timer = setInterval(() => {
      if (state.year >= state.sel.lastYear) return stopPlay();
      setYear(state.year + 1);
    }, C.playIntervalMs);
  }
  function stopPlay() {
    state.playing = false; clearInterval(state.timer);
    $("#play").classList.remove("is-playing"); $("#play").setAttribute("aria-label", "Play");
  }

  /* ------------------------------------------------------------------ */
  /* Derived series                                                      */
  /* ------------------------------------------------------------------ */
  const summerAt = (y) => { const t = state.db.swissTemperature && state.db.swissTemperature.get(y); return t ? t : null; };
  const globalAt = (y) => (state.db.globalTemperature ? state.db.globalTemperature.get(y) : undefined);

  /* Mass balance series for the strip: the selection's own; for the national
     view, the monitored-glacier mean (labelled as such). */
  function mbSeries() {
    const s = state.sel && state.sel.kind !== "national" ? state.sel : state.sels.find((x) => x.kind === "sample");
    if (!s) return null;
    const m = new Map();
    s.rows.forEach((r, y) => { if (r.observed && isFinite(r.ba)) m.set(y, r.ba); });
    return { map: m, label: s.kind === "glacier" ? s.label : "Monitored glaciers — mean" };
  }

  function trackScale() {
    const w = $("#track").getBoundingClientRect().width || 600;
    return d3.scaleLinear([state.sel.firstYear, state.sel.lastYear], [10, Math.max(20, w - 10)]);
  }

  /* ------------------------------------------------------------------ */
  /* Update everything                                                   */
  /* ------------------------------------------------------------------ */
  function update() {
    const s = state.sel, y = state.year;
    if (y < s.firstYear || y > s.lastYear) state.year = Math.max(s.firstYear, Math.min(s.lastYear, y));
    const year = state.year;
    const row = s.rows.get(year) || { observed: false };
    const t = summerAt(year);

    $("#panel-year").textContent = year;
    $("#panel-selection").textContent = s.label + (state.synthetic ? " · synthetic" : "");
    $("#glacier-coverage").textContent = s.coverage || (s.kind === "national" ? "National totals" : "Mean of glaciers measured each year");
    $("#panel-note").textContent = s.note;

    renderReadout(s, row, year, t);
    renderUnravel(s, row, year, t);
    renderStrips(year);
    renderRelation(year);
    renderTimeline();
    if (state.mode === "water") renderWater();
  }

  function renderReadout(s, row, year, t) {
    const items = [];
    const miss = (txt) => `<span class="missing">${txt}</span>`;
    if (!row.observed) items.push(["Measurement", miss(`none for ${year}`)]);

    if (s.kind === "national") {
      const prev = s.rows.get(year - 1);
      const pct = row.observed && isFinite(row.change) && prev && isFinite(prev.volume) ? (row.change / prev.volume) * 100 : NaN;
      items.push(["Remaining ice volume", row.observed && isFinite(row.volume) ? `${fmt(row.volume, 1)} km³` : miss("no value")]);
      items.push(["Annual volume change", row.observed && isFinite(row.change)
        ? `<span class="${row.change >= 0 ? "pos" : "neg"}">${sfmt(row.change, 2)} km³</span><small>${isFinite(pct) ? sfmt(pct, 1) + " %" : ""}${row.changeDerived ? " · from volume difference" : ""}</small>`
        : miss("no value")]);
    } else {
      items.push(["Annual mass balance", row.observed && isFinite(row.ba)
        ? `<span class="${row.ba >= 0 ? "pos" : "neg"}">${sfmt(row.ba, 0)} mm w.e.</span><small>${row.ba >= 0 ? "positive year — ice gained" : "negative year — ice lost"}${s.kind === "sample" ? ` · ${row.nGlaciers} glaciers` : ""}</small>`
        : miss("no measurement")]);
      items.push([`Cumulative since ${s.firstYear}`, isFinite(row.cum) ? `${sfmt(row.cum, 2)} m w.e.<small>${row.observed ? "sum of measured years" : "held at last measured year"}</small>` : miss("—")]);
      if (s.kind === "glacier") items.push(["Glacier area", isFinite(row.area) ? `${fmt(row.area, 2)} km²` : miss("not in file")]);
    }
    items.push(["Swiss summer temperature", t ? `<span style="color:${tempColor(t.anom)}">${sfmt(t.anom, 1)} °C</span><small>${isFinite(t.abs) ? fmt(t.abs, 1) + " °C Jun–Aug mean · " : ""}anomaly</small>` : miss(state.db.swissTemperature ? `no value for ${year}` : "dataset missing")]);
    const g = globalAt(year);
    items.push(["Global temperature", isFinite(g) ? `${sfmt(g, 2)} °C<small>annual anomaly</small>` : miss(state.db.globalTemperature ? `no value for ${year}` : "dataset missing")]);
    const n = s.strandsAt(year);
    items.push(["Strands", n != null ? `${d3.format(",")(Math.floor(n))}<small>of ${d3.format(",")(C.strands.baseline)} at start</small>` : miss("not drawable")]);

    $("#readout").innerHTML = items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  }

  function renderUnravel(s, row, year, t) {
    const n = s.strandsAt(year);
    const lost = GL.unravel.lostYears(s, year);
    GL.unravel.update({
      visible: n,
      color: t ? tempColor(t.anom) : null,
      lostColorFor: (r) => { const ly = lost[r]; if (ly == null) return null; const tt = summerAt(ly); return tt ? tempColor(tt.anom) : "#15181c"; }
    });

    const notes = [];
    if (n == null) notes.push(s.kind === "national" ? "The national file has no absolute volume, so strands cannot be scaled. Choose “Monitored glaciers — mean” or fill <em>volume_km3</em>." : "No data to draw.");
    if (!row.observed && n != null) {
      let ly = null; for (let yy = year - 1; yy >= s.firstYear; yy--) if (s.rows.get(yy).observed) { ly = yy; break; }
      notes.push(`No measurement for ${year}. The strands hold the last measured state${ly ? ` (${ly})` : ""}; nothing is interpolated.`);
    }
    if (!t) notes.push(state.db.swissTemperature ? `No summer temperature for ${year}: strands drawn in neutral ink.` : "Summer temperature dataset missing: strands drawn in neutral ink.");
    const note = $("#unravel-note");
    note.hidden = !notes.length;
    note.innerHTML = notes.join("<br>");

    // legend
    const stops = d3.range(0, 1.0001, 0.1).map((p) => `${tempColor(-2.5 + 5 * p)} ${p * 100}%`).join(",");
    $("#legend").innerHTML = `
      <div>Summer temperature (Jun–Aug anomaly)</div>
      <div class="ramp" style="background:linear-gradient(90deg,${stops})"></div>
      <div class="ramp-labels"><span>−2.5 °C</span><span>0</span><span>+2.5 °C</span></div>
      <div class="unit">${s.unitLabel || ""}<br>Dotted traces: lost strands, coloured by the summer they disappeared.</div>`;
  }

  function renderStrips(year) {
    const defs = [];
    const xs = trackScale();
    if (state.layers.mb) {
      const mb = mbSeries();
      if (mb) defs.push({ key: "mb", label: "Mass<br>balance", kind: "bars", series: mb.map, unit: "mm w.e.",
        color: (v) => (v >= 0 ? "#1d4f7c" : "#a61e17"), format: (v) => sfmt(v, 0) });
    }
    if (state.layers.swiss && state.db.swissTemperature) {
      const m = new Map([...state.db.swissTemperature].map(([k, v]) => [k, v.anom]));
      defs.push({ key: "swiss", label: "Swiss summer<br>°C anomaly", kind: "bars", series: m, unit: "°C Jun–Aug", color: (v) => tempColor(v), format: (v) => sfmt(v, 1) });
    }
    if (state.layers.global && state.db.globalTemperature) {
      defs.push({ key: "global", label: "Global<br>°C anomaly", kind: "line", series: state.db.globalTemperature, unit: "°C annual", format: (v) => sfmt(v, 2) });
    }
    GL.layers.renderStrips($("#strips"), defs, xs, year, (yy) => { stopPlay(); setYear(yy); });
  }

  function renderRelation(year) {
    const fig = $("#relation");
    const mb = mbSeries();
    const useSwiss = state.layers.swiss && state.db.swissTemperature;
    const useGlobal = !useSwiss && state.layers.global && state.db.globalTemperature;
    if (!mb || (!useSwiss && !useGlobal)) { fig.hidden = true; return; }
    const pts = [];
    mb.map.forEach((v, y) => {
      const tv = useSwiss ? (state.db.swissTemperature.get(y) || {}).anom : state.db.globalTemperature.get(y);
      if (isFinite(tv)) pts.push({ y, t: tv, mb: v });
    });
    if (pts.length < 3) { fig.hidden = true; return; }
    fig.hidden = false;
    const res = GL.layers.renderRelation($("#relation-svg"), pts, year, useSwiss ? "summer °C" : "global °C", useSwiss ? tempColor : () => "#15181c");
    $("#relation-caption").innerHTML = `${useSwiss ? "Swiss summer" : "Global"} temperature anomaly vs. annual mass balance (${mb.label}). Each ring is one year; filled = ${year}. r = ${isFinite(res.r) ? d3.format(".2f")(res.r) : "—"}, n = ${res.n} years. A correlation, not a model of cause.`;
  }

  function renderTimeline() {
    const s = state.sel, x = trackScale();
    const svg = d3.select("#track-svg");
    const h = 64, mid = 34;
    svg.selectAll("*").remove();
    const defs = svg.append("defs");
    const p = defs.append("pattern").attr("id", "hatch").attr("width", 4).attr("height", 4).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
    p.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 4).attr("stroke", "#8a8e93").attr("stroke-width", 1);

    svg.append("line").attr("class", "axis-line").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", mid).attr("y2", mid);
    const step = (x.range()[1] - x.range()[0]) / Math.max(1, s.years.length - 1);
    svg.append("g").selectAll("g").data(s.years).join("g").each(function (yy) {
      const g = d3.select(this);
      const obs = s.rows.get(yy).observed;
      if (obs) g.append("line").attr("x1", x(yy)).attr("x2", x(yy)).attr("y1", mid - (yy % 10 === 0 ? 7 : 3)).attr("y2", mid).attr("stroke", "#15181c").attr("stroke-width", 0.8).attr("opacity", yy <= state.year ? 0.9 : 0.35);
      else g.append("rect").attr("class", "gap-mark").attr("x", x(yy) - step / 2).attr("width", Math.max(2, step)).attr("y", mid - 6).attr("height", 6);
      if (yy % (s.years.length > 70 ? 20 : 10) === 0) g.append("text").attr("x", x(yy)).attr("y", mid + 16).attr("text-anchor", "middle").text(yy);
    });
    // progress line
    svg.append("line").attr("x1", x.range()[0]).attr("x2", x(state.year)).attr("y1", mid).attr("y2", mid).attr("stroke", "#15181c").attr("stroke-width", 2);
    const hd = svg.append("g").attr("transform", `translate(${x(state.year)},0)`);
    hd.append("line").attr("y1", 6).attr("y2", mid + 6).attr("stroke", "#15181c");
    hd.append("circle").attr("cy", mid).attr("r", 5.5).attr("fill", "#f2f1ed").attr("stroke", "#15181c").attr("stroke-width", 1.5);
    hd.append("text").attr("y", 4).attr("text-anchor", "middle").attr("style", "fill:#15181c;font-size:11px").text(state.year);

    const tr = $("#track");
    tr.setAttribute("aria-valuemin", s.firstYear); tr.setAttribute("aria-valuemax", s.lastYear); tr.setAttribute("aria-valuenow", state.year);
    const gaps = s.years.filter((yy) => !s.rows.get(yy).observed).length;
    $("#track-range").innerHTML = `${s.firstYear}–${s.lastYear}${gaps ? `<br>${gaps} yrs no data` : ""}`;
  }

  function renderWater() {
    const res = GL.water.compute({ sel: state.sel, year: state.year, population: state.db.population, basis: state.basis });
    $("#water-statement").innerHTML = GL.water.statement(res, { sel: state.sel, year: state.year, basis: state.basis });
    GL.water.render($("#water-svg"), res, state.synthetic);
  }

  /* ------------------------------------------------------------------ */
  /* Method & data overlay                                               */
  /* ------------------------------------------------------------------ */
  function openMethod() { $("#method").hidden = false; $("#close-method").focus(); }
  function closeMethod() { $("#method").hidden = true; $("#open-method").focus(); }

  function renderMethod() {
    const st = state.db.status;
    const infoTxt = (i) => (i ? Object.entries(i).filter(([k]) => k !== "label").map(([k, v]) => `${k}: ${v}`).join("<br>") : "");
    const rows = Object.values(st).map((s) => `
      <tr><td>${s.label}<br><span class="hint">${s.source}</span></td>
      <td><span class="state state-${s.state}">${s.state}</span><br><code>${s.file || s.candidates.map((c) => "data/" + c).join("<br>")}</code></td>
      <td>${s.state === "error" ? s.error : infoTxt(s.info)}</td></tr>`).join("");
    const b = K.bases;
    $("#method-content").innerHTML = `
      ${state.synthetic ? `<p><strong>Synthetic preview is active.</strong> Every number on screen is invented and must not be used as a finding.</p>` : ""}
      <h3>Data status</h3>
      <table><thead><tr><th>Dataset</th><th>File</th><th>What was read</th></tr></thead><tbody>${rows}</tbody></table>

      <h3>The Unraveling — encoding</h3>
      <ul>
        <li><strong>Switzerland — all glaciers:</strong> strands ∝ remaining ice volume. The first year is ${C.strands.baseline} strands; each later year shows <code>${C.strands.baseline} × V(year) / V(first year)</code>. Years without a value hold the last value and are marked; nothing is interpolated.</li>
        <li><strong>Monitored glaciers / single glacier:</strong> there is no absolute volume per glacier in the mass balance file, so strands are a <em>relative index</em>: start of record = ${C.strands.baseline} strands, and each strand stands for a fixed amount of cumulative mass balance (shared by all glaciers so they are comparable — ${GL.data.strandUnitMwe ? fmt(GL.data.strandUnitMwe * 1000, 0) : "—"} mm w.e.). Positive years bring strands back.</li>
        <li><strong>Monitored glaciers — mean:</strong> mean of the annual balance of all glaciers measured in a year. The set of glaciers grows over time, so this is a sample, not the national total.</li>
        <li><strong>Colour:</strong> Swiss summer (June–August) temperature anomaly. Which strands disappear first (tongue and margins) is a design choice; <em>how many</em> disappear is data.</li>
        <li><strong>Mass balance</strong> is the change in a glacier's mass over a year, in millimetres of water equivalent spread over its area. It is not the remaining ice volume.</li>
      </ul>

      <h3>Water Equivalence — calculation</h3>
      <div class="formula">water (L)          = ice loss (km³) × 1 000 000 000 000 L/km³ × ${K.densityKgM3} / ${K.waterDensityKgM3}
water per year (L) = population × litres per person per day × ${K.daysPerYear}
years              = water / water per year

single glacier:  water (L) = −annual balance (mm w.e.) × area (km²) × 1 000 000</div>
      <ul>
        <li><strong>Density ${K.densityKgM3} kg/m³</strong> — the factor GLAMOS uses to convert geodetic volume change to mass (Huss 2013, <em>The Cryosphere</em> 7, 877–887: 850 ± 60 kg/m³). Pure ice (~900–917 kg/m³) would give ~6–8 % more water.</li>
        <li><strong>${b.drinking.label}: ${b.drinking.litresPerDay} L/person/day</strong> — ${b.drinking.note}</li>
        <li><strong>${b.household.label}: ${b.household.litresPerDay} L</strong> — ${b.household.note}</li>
        <li><strong>${b.total.label}: ${b.total.litresPerDay} L</strong> — ${b.total.note}</li>
        <li><strong>Population</strong> — the value for the same year from <code>population.csv</code>; years without a value show a message instead of an estimate.</li>
        <li>Mass balance years run October–September (hydrological year), labelled by the year in which they end. Population is end-of-year. ${K.daysPerYear} days per year.</li>
        <li>This is a theoretical comparison of volumes. Glacier meltwater is not stored, treated or delivered as drinking water.</li>
      </ul>

      <h3>Not to be confused</h3>
      <ul>
        <li>Glacier length ≠ volume · thickness change ≠ volume change · annual loss ≠ cumulative loss · mass balance ≠ remaining volume · ice volume ≠ water volume · drinking-water intake ≠ household use.</li>
      </ul>

      <h3>Sources</h3>
      <ul>
        <li>GLAMOS — Glacier Monitoring Switzerland, data portal doi.glamos.ch and glamos.ch/en/downloads (CC BY 4.0).</li>
        <li>GLAMOS, Swiss Glacier Bulletin (annual) — national volume evolution.</li>
        <li>MeteoSwiss, Swiss temperature mean, doi:10.18751/Climate/Timeseries/CHTM/1.4.</li>
        <li>BFS / FSO, permanent resident population.</li>
        <li>Huss, M. (2013): Density assumptions for converting geodetic glacier volume change to mass change. The Cryosphere 7, 877–887, doi:10.5194/tc-7-877-2013.</li>
        <li>EFSA (2010): Scientific Opinion on Dietary Reference Values for water.</li>
        <li>SVGW, Wasserstatistik (media release for 2022) · Canton of Valais water strategy (household use).</li>
      </ul>`;
  }

  start();
})();
