/* =========================================================================
   THE UNSEEN — controller
   One state (year, baseline, layer…) drives every view simultaneously.
   ========================================================================= */

(function () {
  const C = GL.config, K = C.constants;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const { fmt, sfmt } = GL.data;

  const S = {
    db: null, years: [], year: null, ref: null, first: null,
    layer: "volume", loss: "cumulative", mb: "annual", playing: false, timer: null, synthetic: false, inspect: -1
  };

  /* ------------------------------------------------------------------ */
  async function start() {
    S.synthetic = new URLSearchParams(location.search).get("preview") === "synthetic";
    $("#synthetic-banner").hidden = !S.synthetic;
    document.body.classList.toggle("is-synthetic", S.synthetic);
    $("#watermark").hidden = !S.synthetic;
    S.db = await GL.data.loadAll(S.synthetic ? GL.makeSyntheticSources() : undefined);
    const db = S.db;

    // time range from the actual datasets: Swiss volume first, else mass balance, else temperature
    const yrs = db.swisswide ? [...db.swisswide.keys()]
      : db.massBalance ? [...db.massBalance.mean.keys()]
      : db.swissTemperature ? [...db.swissTemperature.keys()] : [];
    if (yrs.length) S.years = d3.range(d3.min(yrs), d3.max(yrs) + 1);
    if (db.swisswide) {
      const withVol = S.years.filter((y) => vol(y) != null);
      S.first = withVol[0];
      S.ref = withVol[0];
    } else S.ref = S.years[0];
    S.year = S.years[S.years.length - 1];

    initViews();
    renderMethod();
    wire();
    if (!S.years.length) return renderEmpty();
    buildRefSelect();
    update();
  }

  const vol = (y) => { const r = S.db.swisswide && S.db.swisswide.get(y); return r && isFinite(r.volume) ? r.volume : null; };
  const mbAt = (y) => {
    const r = S.db.swisswide && S.db.swisswide.get(y);
    if (r && isFinite(r.mb)) return { v: r.mb, src: "all Swiss glaciers (GLAMOS Swisswide)" };
    const m = S.db.massBalance && S.db.massBalance.mean.get(y);
    if (m && isFinite(m.ba)) return { v: m.ba, src: `mean of ${m.n} monitored glaciers` };
    return null;
  };

  /* ------------------------------------------------------------------ */
  function initViews() {
    const p5ok = typeof window.p5 === "function";
    if (!p5ok) {
      ["#ice-state", "#years-state"].forEach((id) => {
        const el = $(id); el.hidden = false;
        el.innerHTML = `<h3>p5.js is missing.</h3><p>Place <code>p5.min.js</code> (v1.x, from p5js.org) in <code>glacier-prototype/lib/</code> and reload. The charts below still work.</p>`;
      });
      return;
    }
    GL.glacier.create($("#glacier-canvas"), { onAnchors: drawAnchors });
    GL.stack.create($("#stack-canvas"), { onLayout: () => {} });
    const ring = GL.stack.ringFromBoundary(S.db.boundary);
    if (ring) GL.stack.setOutline(ring);
  }

  function renderEmpty() {
    const el = $("#ice-state"); el.hidden = false;
    const rows = Object.values(S.db.status).map((s) => `<li><code>data/${s.candidates[0]}</code> — ${s.state === "error" ? "could not be read: " + s.error : s.state}</li>`).join("");
    el.innerHTML = `
      <h3>${S.db.fileProtocol ? "Open this page through a local server (VS Code → Open with Live Server)." : "No datasets in data/ yet."}</h3>
      <p>The X-ray only draws measured values. Add the GLAMOS files listed below to <code>glacier-prototype/data/</code> and reload. Section 04 explains each file.</p>
      <ul class="small">${rows}</ul>
      <button type="button" class="btn-line" id="go-synthetic">Preview with synthetic data</button>
      <p class="small muted">Invented values, clearly marked, never mixed with real files.</p>`;
    $("#go-synthetic").addEventListener("click", () => (location.search = "?preview=synthetic"));
    $("#years-state").hidden = false;
    $("#years-state").innerHTML = `<h3>Waiting for data.</h3><p>Needs the GLAMOS Swisswide volume series and a Switzerland boundary.</p>`;
    $$(".timeline button, #track").forEach((b) => (b.disabled = true));
  }

  function buildRefSelect() {
    const opts = S.years.filter((y) => !S.db.swisswide || vol(y) != null);
    $("#ref-select").innerHTML = opts.map((y) => `<option value="${y}">${y}</option>`).join("");
    $("#ref-select").value = S.ref;
  }

  /* ------------------------------------------------------------------ */
  function wire() {
    $("#exit-synthetic").addEventListener("click", () => (location.search = ""));
    $("#play").addEventListener("click", togglePlay);
    $("#prev").addEventListener("click", () => { stop(); setYear(S.year - 1); });
    $("#next").addEventListener("click", () => { stop(); setYear(S.year + 1); });
    $("#ref-select").addEventListener("change", (e) => { S.ref = +e.target.value; update(); });
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => {
      $$("[data-view]").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", x === b); });
      GL.glacier.set2D && GL.glacier.set2D(b.dataset.view === "2d");
    }));
    $("#zoom-in").addEventListener("click", () => GL.glacier.zoomBy && GL.glacier.zoomBy(1.15));
    $("#zoom-out").addEventListener("click", () => GL.glacier.zoomBy && GL.glacier.zoomBy(1 / 1.15));
    $("#view-reset").addEventListener("click", () => GL.glacier.resetView && GL.glacier.resetView());
    $$("[data-layer]").forEach((b) => b.addEventListener("click", () => { S.layer = b.dataset.layer; update(); }));
    $$("[data-loss]").forEach((b) => b.addEventListener("click", () => { S.loss = b.dataset.loss; update(); }));
    $$("[data-mb]").forEach((b) => b.addEventListener("click", () => { S.mb = b.dataset.mb; update(); }));

    const track = $("#track");
    const pick = (ev) => setYear(Math.round(trackX().invert(d3.pointer(ev, track)[0])));
    track.addEventListener("pointerdown", (ev) => {
      if (!S.years.length) return;
      stop(); track.setPointerCapture(ev.pointerId); pick(ev);
      const mv = (e) => pick(e), up = () => { track.removeEventListener("pointermove", mv); track.removeEventListener("pointerup", up); };
      track.addEventListener("pointermove", mv); track.addEventListener("pointerup", up);
    });
    track.addEventListener("keydown", (e) => {
      const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (k) { setYear(S.year + k * (e.shiftKey ? 10 : 1)); e.preventDefault(); }
      if (e.key === "Home") { setYear(S.years[0]); e.preventDefault(); }
      if (e.key === "End") { setYear(S.years[S.years.length - 1]); e.preventDefault(); }
      if (e.key === " ") { togglePlay(); e.preventDefault(); }
    });
    // layer inspection with keys when the ruler has focus
    $("#ruler").addEventListener("keydown", (e) => {
      const n = $$("#ruler button").length;
      if (e.key === "ArrowUp") { inspect(Math.min(n - 1, S.inspect + 1)); e.preventDefault(); }
      if (e.key === "ArrowDown") { inspect(Math.max(0, S.inspect - 1)); e.preventDefault(); }
    });

    // active nav
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (en.isIntersecting) $$("[data-nav]").forEach((a) => a.classList.toggle("is-active", a.dataset.nav === en.target.id));
    }), { rootMargin: "-45% 0px -50% 0px" });
    $$("main .sec").forEach((s) => io.observe(s));

    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(update, 150); });
  }

  function setYear(y) {
    if (!S.years.length) return;
    S.year = Math.max(S.years[0], Math.min(S.years[S.years.length - 1], y));
    update();
  }
  function togglePlay() { S.playing ? stop() : play(); }
  function play() {
    if (S.year >= S.years[S.years.length - 1]) S.year = S.years[0];
    S.playing = true; $("#play").classList.add("is-playing"); $("#play").setAttribute("aria-label", "Pause");
    update();
    S.timer = setInterval(() => (S.year >= S.years[S.years.length - 1] ? stop() : setYear(S.year + 1)), C.playIntervalMs);
  }
  function stop() { S.playing = false; clearInterval(S.timer); $("#play").classList.remove("is-playing"); $("#play").setAttribute("aria-label", "Play"); }

  /* ------------------------------------------------------------------ */
  function update() {
    if (!S.years.length) return;
    const y = S.year;
    $$('[data-bind="year"]').forEach((e) => (e.textContent = y));
    $$('[data-bind="refYear"]').forEach((e) => (e.textContent = S.ref));
    $$('[data-bind="rangeLabel"]').forEach((e) => (e.textContent = `${S.ref} – ${y}`));
    $("#year-box").textContent = y;
    $$("[data-layer]").forEach((b) => { b.classList.toggle("is-active", b.dataset.layer === S.layer); b.setAttribute("aria-pressed", b.dataset.layer === S.layer); });
    $$("[data-loss]").forEach((b) => { b.classList.toggle("is-active", b.dataset.loss === S.loss); b.setAttribute("aria-checked", b.dataset.loss === S.loss); });
    $$("[data-mb]").forEach((b) => { b.classList.toggle("is-active", b.dataset.mb === S.mb); b.setAttribute("aria-checked", b.dataset.mb === S.mb); });

    renderIndicators();
    renderGlacier();
    renderLayerOverlay();
    renderYears();
    renderHeat();
    renderTimeline();
  }

  /* ---------------- 01 indicators ---------------- */
  function lossNumbers() {
    const v = vol(S.year), v0 = vol(S.ref);
    const r = S.db.swisswide && S.db.swisswide.get(S.year);
    return {
      v, v0,
      cum: v != null && v0 != null ? v0 - v : NaN,                    // km³ lost since baseline (positive = loss)
      pct: v != null && v0 != null ? ((v0 - v) / v0) * 100 : NaN,
      annual: r && isFinite(r.change) ? r.change : NaN,              // km³, negative = loss
      annualDerived: r && r.changeDerived
    };
  }

  function renderIndicators() {
    const L = lossNumbers();
    const na = (t) => `<span class="na">${t}</span>`;
    $("#hero-loss").innerHTML = isFinite(L.cum) ? `${sfmt(-L.cum, 1)} km<sup>3</sup>` : "—";
    $("#hero-pct").textContent = isFinite(L.pct) ? `${sfmt(-L.pct, 0)} %` : "—";
    const mb = mbAt(S.year);
    const rows = [
      ["Remaining ice volume", `${S.year}`, L.v != null ? `${fmt(L.v, 1)} km³` : na(S.db.swisswide ? "no value this year" : "dataset missing"), "ice"],
      ["Cumulative loss", `since baseline ${S.ref}`, isFinite(L.cum) ? `${sfmt(-L.cum, 2)} km³<small>${fmt(L.pct, 1)} % of ${S.ref} volume</small>` : na("—")],
      ["Annual volume change", `${S.year - 1}/${String(S.year).slice(2)} only`, isFinite(L.annual) ? `${sfmt(L.annual, 2)} km³<small>${L.annualDerived ? "difference of consecutive volumes" : "as published"}</small>` : na("no value")],
      ["Annual mass balance", mb ? mb.src : "", mb ? `${sfmt(mb.v, 2)} m w.e.<small>${mb.v >= 0 ? "gain" : "net loss"}</small>` : na("not available")]
    ];
    $("#indicators").innerHTML = rows.map(([k, sub, v, cls]) => `<div><dt>${k}<small>${sub}</small></dt><dd class="${cls || ""}">${v}</dd></div>`).join("");
    const w = waterNumbers("cumulative");
    $("#teaser-years").textContent = isFinite(w.years) ? `≈ ${yearsFmt(w.years)}` : "—";

    if (S.db.swisswide) GL.charts.volumeSpark($("#spark"), { volume: S.db.swisswide, ref: S.ref, year: S.year });
    $("#spark-vals").innerHTML = L.v0 != null && L.v != null ? `${fmt(L.v0, 1)} km³ <small>(${S.ref})</small> → ${fmt(L.v, 1)} km³ <small>(${S.year})</small>` : "volume series unavailable";
  }

  /* ---------------- 01 glacier ---------------- */
  let lastFrac = null;
  function renderGlacier() {
    if (!GL.glacier.setVolume) return;
    const st = $("#ice-state");
    if (!S.db.swisswide) {
      GL.glacier.setVolume(NaN);
      st.hidden = false;
      st.innerHTML = `<h3>Ice volume unavailable.</h3><p>The X-ray glacier needs the GLAMOS Swisswide volume series (<code>data/massbalance_swisswide.csv</code>). Only the terrain is shown; no ice is invented.</p>`;
      return;
    }
    st.hidden = true;
    const v = vol(S.year), v1 = vol(S.first), vr = vol(S.ref);
    if (v != null) lastFrac = v / v1;
    GL.glacier.setVolume(lastFrac, vr / v1);
  }

  function drawAnchors(a) {
    const svg = d3.select("#annotations");
    const L = lossNumbers();
    const items = [];
    if (a.ref && S.ref !== S.year && L.v0 != null) items.push({ p: a.ref, dx: 70, dy: -70, t: `${S.ref}`, s: `≈ ${fmt(L.v0, 1)} km³` });
    if (a.cur && L.v != null) items.push({ p: a.cur, dx: 70, dy: 60, t: `${S.year}`, s: `≈ ${fmt(L.v, 1)} km³` });
    const g = svg.selectAll("g.an").data(items, (d) => d.t).join((e) => { const g = e.append("g").attr("class", "an"); g.append("line"); g.append("circle").attr("r", 3.5); g.append("text").attr("class", "t"); g.append("text").attr("class", "sub"); return g; });
    g.each(function (d) {
      const [x, y] = d.p;
      const lx = Math.min(a.w - 90, x + d.dx), ly = Math.max(20, Math.min(a.h - 30, y + d.dy));
      const s = d3.select(this);
      s.select("line").attr("x1", x).attr("y1", y).attr("x2", lx - 4).attr("y2", ly + (d.dy < 0 ? 8 : -16));
      s.select("circle").attr("cx", x).attr("cy", y);
      s.select("text.t").attr("x", lx).attr("y", ly + (d.dy < 0 ? 0 : -4)).text(d.t);
      s.select("text.sub").attr("x", lx).attr("y", ly + (d.dy < 0 ? 18 : 14)).text(d.s);
    });
  }

  function renderLayerOverlay() {
    const ov = $("#layer-overlay");
    const avail = { volume: !!S.db.swisswide, thickness: !!S.db.volumeChange, mb: !!(S.db.swisswide && [...S.db.swisswide.values()].some((r) => isFinite(r.mb))) || !!S.db.massBalance, temp: !!S.db.swissTemperature };
    $$("[data-layer]").forEach((b) => b.classList.toggle("is-na", !avail[b.dataset.layer]));
    if (S.layer === "volume") { ov.hidden = true; return; }
    ov.hidden = false;
    const unavailable = (what, file) => `<p class="eyebrow">${what}</p><p class="small">Unavailable — needs <code>data/${file}</code>. No values are generated in its place.</p>`;
    if (S.layer === "thickness") {
      if (!avail.thickness) { ov.innerHTML = unavailable("Thickness", C.files.volumeChange.candidates[0]); return; }
      ov.innerHTML = `<p class="eyebrow">Mean thickness change · measured glaciers</p><p class="small muted">Geodetic survey periods; brighter = faster thinning (m/yr). Outlined = period containing ${S.year}. Per glacier, not spatial.</p><div class="ov-chart"></div>`;
      GL.charts.thickness(ov.querySelector(".ov-chart"), { data: S.db.volumeChange, year: S.year });
    } else if (S.layer === "mb") {
      if (!avail.mb) { ov.innerHTML = unavailable("Mass balance", C.files.massBalance.candidates[0]); return; }
      const m = mbAt(S.year);
      const series = [...S.years].map((yy) => { const x = mbAt(yy); return [yy, x ? x.v : NaN]; });
      ov.innerHTML = `<p class="eyebrow">Annual mass balance · ${S.year}</p><p class="ov-big ice">${m ? sfmt(m.v, 2) + " m w.e." : "—"}</p><p class="small muted">${m ? m.src : "no value this year"}</p><div class="ov-chart"></div>`;
      GL.charts.miniSeries(ov.querySelector(".ov-chart"), { data: series, year: S.year, kind: "bars", color: (v) => (v >= 0 ? GL.charts.colors.ICE : GL.charts.colors.ICE_NEG), domain: [S.years[0], S.years[S.years.length - 1]] });
    } else if (S.layer === "temp") {
      if (!avail.temp) { ov.innerHTML = unavailable("Temperature", C.files.swissTemperature.candidates[0]); return; }
      const t = S.db.swissTemperature.get(S.year);
      const series = [...S.db.swissTemperature].map(([yy, d]) => [yy, d.anom]);
      ov.innerHTML = `<p class="eyebrow">Swiss summer air temperature · ${S.year}</p><p class="ov-big orange">${t ? sfmt(t.anom, 1) + " °C" : "—"}</p><p class="small muted">Jun–Aug anomaly vs ${K.tempReference.from}–${K.tempReference.to}. Air temperature — the glacier is not coloured by it.</p><div class="ov-chart"></div>`;
      GL.charts.miniSeries(ov.querySelector(".ov-chart"), { data: series, year: S.year, kind: "line", color: () => GL.charts.colors.ORANGE });
    }
  }

  /* ---------------- 02 missing years ---------------- */
  function waterNumbers(mode) {
    const L = lossNumbers();
    const ice = mode === "annual" ? (isFinite(L.annual) ? -L.annual : NaN) : L.cum;
    const water = ice * K.iceToWater;
    return { ice, water, years: water / K.supply.km3 };
  }
  const yearsFmt = (y) => (y >= 100 ? d3.format(",.0f")(y) : y >= 10 ? d3.format(".1f")(y) : d3.format(".2f")(y));

  function renderYears() {
    const w = waterNumbers(S.loss);
    const st = $("#years-state");
    const msgs = [];
    if (!S.db.swisswide) msgs.push("the GLAMOS Swisswide ice-volume series");
    if (!S.db.boundary) msgs.push("a Switzerland boundary GeoJSON (<code>data/switzerland.geojson</code>)");
    if (typeof window.p5 === "function") {
      st.hidden = !msgs.length;
      if (msgs.length) st.innerHTML = `<h3>Unavailable.</h3><p>The stacked map needs ${msgs.join(" and ")}. Nothing is drawn in its place.</p>`;
    }
    const ok = isFinite(w.years);
    const neg = ok && w.years < 0;
    $("#years-num").textContent = ok ? (neg ? "0" : yearsFmt(w.years)) : "—";
    $("#years-sub").innerHTML = !ok ? (S.loss === "annual" ? `No annual volume change for ${S.year}.` : "Choose a year with a volume value.")
      : neg ? `Between ${S.ref} and ${S.year} the ice volume grew — there is no loss to compare.`
      : S.loss === "annual" ? `of public water supply equal the ice lost in ${S.year - 1}/${String(S.year).slice(2)} alone.`
      : `of public water supply equal the ice lost between ${S.ref} and ${S.year}.`;
    $("#unit-label").textContent = `${fmt(K.supply.km3 * 1000, 0)} million m³ (${K.supply.label})`;
    $("#chain").innerHTML = ok && !neg ? `
      <li><span class="c-op">ice</span><span class="c-val">${fmt(w.ice, 2)} km³</span><span class="c-lab">lost glacier ice<span class="c-tag">measured · GLAMOS</span></span></li>
      <li><span class="c-op">× ${K.iceToWater}</span><span class="c-val">${fmt(w.water, 2)} km³</span><span class="c-lab">liquid-water equivalent<span class="c-tag">estimated · conversion</span></span></li>
      <li><span class="c-op">÷ ${K.supply.km3}</span><span class="c-val">${yearsFmt(w.years)} yrs</span><span class="c-lab">years of public water supply<span class="c-tag">reference ${K.supply.year} · SVGW</span></span></li>` : "";
    if (GL.stack.setYears) GL.stack.setYears(ok && !neg && S.db.boundary ? w.years : 0);

    // ruler
    const n = ok && !neg ? Math.ceil(w.years - 1e-9) : 0;
    const show = Math.min(n, 80);
    const r = $("#ruler");
    r.innerHTML = d3.range(show).map((i) => {
      const frac = i === n - 1 && w.years % 1 > 1e-9 ? w.years % 1 : 1;
      return `<button type="button" role="option" data-i="${i}" class="${i === S.inspect ? "is-on" : ""}"><span>${i + 1}${frac < 1 ? ` · ${(frac * 100).toFixed(0)} %` : ""}</span><i style="width:${Math.max(8, frac * 36)}px"></i></button>`;
    }).join("") + (n > show ? `<span class="more">+ ${n - show} more layers</span>` : "");
    r.querySelectorAll("button").forEach((b) => {
      b.addEventListener("pointerenter", () => inspect(+b.dataset.i));
      b.addEventListener("focus", () => inspect(+b.dataset.i));
      b.addEventListener("click", () => inspect(+b.dataset.i));
    });
    r.tabIndex = 0;
    const towers = Math.ceil(n / C.stack.perTower);
    $("#stack-caption").textContent = n ? `${n} layer${n > 1 ? "s" : ""}${towers > 1 ? ` in ${towers} stacks of ${C.stack.perTower}` : ""} · 1 layer = 1 year of supply${n > C.stack.maxLayersDrawn ? ` · first ${C.stack.maxLayersDrawn} drawn` : ""}${S.synthetic ? " · SYNTHETIC" : ""}` : "";
  }

  function inspect(i) {
    S.inspect = i;
    $$("#ruler button").forEach((b) => b.classList.toggle("is-on", +b.dataset.i === i));
    GL.stack.inspect && GL.stack.inspect(i);
    const w = waterNumbers(S.loss);
    const frac = i === Math.ceil(w.years) - 1 && w.years % 1 > 0 ? w.years % 1 : 1;
    $("#inspect-label").innerHTML = i >= 0 ? `Layer ${i + 1}: ${fmt(frac * K.supply.km3 * 1000, 0)} million m³ — ${frac < 1 ? `${(frac * 100).toFixed(0)} % of ` : ""}one year of Switzerland's public water supply.` : "Hover or use ↑ ↓ to inspect a layer.";
  }

  /* ---------------- 03 heat ---------------- */
  function renderHeat() {
    const db = S.db;
    GL.charts.temperature($("#temp-chart"), { swiss: db.swissTemperature, global: db.globalTemperature, year: S.year, onPick: (y) => { stop(); setYear(y); } });
    const ts = db.status;
    $("#temp-source").innerHTML = [
      ts.swissTemperature.state === "loaded" ? "Switzerland: MeteoSwiss Swiss temperature mean" : "Switzerland: unavailable",
      ts.globalTemperature.state === "loaded" ? `Global: ${ts.globalTemperature.file}` : "Global: unavailable"
    ].join(" · ") + ` · both re-baselined to ${K.tempReference.from}–${K.tempReference.to}${S.synthetic ? " · SYNTHETIC" : ""}`;

    let series = new Map(), src;
    if (S.mb === "seasonal") {
      if (db.massBalance) { db.massBalance.mean.forEach((d, y) => series.set(y, d)); src = "Mean of monitored glaciers measured each year (GLAMOS mass balance). Bars: winter accumulation (above) and summer ablation (below); white tick = annual net."; }
      else src = "Winter & summer balances need the GLAMOS per-glacier mass balance file — unavailable.";
    } else if (db.swisswide && [...db.swisswide.values()].some((r) => isFinite(r.mb))) {
      db.swisswide.forEach((d, y) => series.set(y, { ba: d.mb })); src = "All Swiss glaciers, GLAMOS Swisswide (extrapolated from ~20 measured glaciers).";
    } else if (db.massBalance) {
      db.massBalance.mean.forEach((d, y) => series.set(y, d)); src = "Mean of monitored glaciers measured each year (GLAMOS). Not the Swiss total.";
    } else src = "Mass balance unavailable.";
    GL.charts.massBalance($("#mb-chart"), { series, mode: S.mb, year: S.year, onPick: (y) => { stop(); setYear(y); } });
    $("#mb-source").textContent = src + (S.synthetic ? " · SYNTHETIC" : "");
  }

  /* ---------------- timeline ---------------- */
  function trackX() {
    const w = $("#track").getBoundingClientRect().width || 600;
    return d3.scaleLinear([S.years[0], S.years[S.years.length - 1]], [10, w - 12]);
  }
  function renderTimeline() {
    const x = trackX(), svg = d3.select("#track-svg");
    svg.selectAll("*").remove();
    const mid = 24;
    svg.append("line").attr("class", "t-axis").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", mid).attr("y2", mid);
    svg.append("line").attr("x1", x.range()[0]).attr("x2", x(S.year)).attr("y1", mid).attr("y2", mid).attr("stroke", "#9fe6ff").attr("stroke-width", 2);
    const span = S.years.length;
    const step = span > 90 ? 10 : span > 40 ? 5 : 1;
    const labelStep = span > 90 ? 20 : 10;
    S.years.forEach((y) => {
      const has = !S.db.swisswide || vol(y) != null;
      if (y % step === 0 || y === S.ref) svg.append("circle").attr("class", has ? "t-tick" : "t-gap").attr("cx", x(y)).attr("cy", mid).attr("r", y === S.ref ? 3.2 : 2);
      if (y % labelStep === 0) svg.append("text").attr("x", x(y)).attr("y", mid + 26).attr("text-anchor", "middle").text(y);
    });
    svg.append("text").attr("x", x(S.ref)).attr("y", mid - 10).attr("text-anchor", "middle").attr("style", "font-size:9px;letter-spacing:.1em").text("BASELINE");
    svg.append("circle").attr("class", "t-handle").attr("cx", x(S.year)).attr("cy", mid).attr("r", 10);
    const tr = $("#track");
    tr.setAttribute("aria-valuemin", S.years[0]); tr.setAttribute("aria-valuemax", S.years[S.years.length - 1]); tr.setAttribute("aria-valuenow", S.year);
  }

  /* ---------------- 04 method ---------------- */
  function renderMethod() {
    const st = S.db.status;
    const info = (i) => (i ? Object.entries(i).map(([k, v]) => `${k}: ${v}`).join("<br>") : "");
    const rows = Object.values(st).map((s) => `<tr><td>${s.label}<br><span class="muted">${s.source}</span></td><td><span class="state state-${s.state}">${s.state}</span><br><code>${s.file || s.candidates.map((c) => "data/" + c).join("<br>")}</code></td><td>${s.state === "error" ? s.error : info(s.info)}</td></tr>`).join("");
    $("#method-content").innerHTML = `
      ${S.synthetic ? `<p><strong>Synthetic preview is active — every number on this page is invented.</strong></p>` : ""}
      <h3>What kind of information is shown</h3>
      <div class="kinds"><span>Measured — GLAMOS, MeteoSwiss, global record</span><span>Estimated — ice → water conversion, Swisswide extrapolation by GLAMOS</span><span>Symbolic — 3D glacier shape and terrain</span></div>

      <h3>Data status</h3>
      <table><thead><tr><th>Dataset</th><th>File</th><th>What was read</th></tr></thead><tbody>${rows}</tbody></table>

      <h3>01 · Glacier X-ray</h3>
      <ul>
        <li>The terrain and the outline of the ice are <strong>procedural and symbolic</strong>. No historical glacier geometry or spatial thickness is used, and none is invented.</li>
        <li>The <strong>amount</strong> of ice is data. Every grid point has an ice "potential" P. Thickness = max(0, P − c), with c solved exactly so that the drawn ice volume ÷ the first year's drawn volume = GLAMOS volume(year) ÷ volume(first year). The terrain stays unchanged.</li>
        <li>White outline = ice extent in the baseline year. Hatched veil = ice present at baseline but gone in the selected year. "Ice thickness (relative)" brightness is relative within the symbolic shape.</li>
        <li>Cumulative values use the <strong>baseline year</strong> chosen in the timeline. Annual values compare the selected year with the year before.</li>
        <li>The 2D view is the same model seen from above in orthographic projection.</li>
      </ul>

      <h3>02 · The missing years</h3>
      <div class="formula">water equivalent (km³) = lost ice volume (km³) × ${K.iceToWater}
equivalent years     = water equivalent ÷ ${K.supply.km3} km³ per year</div>
      <ul>
        <li><strong>${K.iceToWater}</strong>: ice-to-water factor (ice ≈ 900 kg/m³). GLAMOS converts geodetic volume change with 850 kg/m³ (Huss 2013), which would give about 6 % less water.</li>
        <li><strong>${K.supply.km3} km³ per year</strong>: ${K.supply.source}. This fixed reference applies to every year, so every layer is the same volume.</li>
        <li>One full Switzerland layer = one year of supply. A remainder is a thinner layer, e.g. 4.5 years = 4 full layers + 1 half-thick layer. Layers stack in groups of ${C.stack.perTower}.</li>
        <li>This is a comparison of equal volumes. Meltwater is not treated drinking water, and the comparison says nothing about future water availability.</li>
      </ul>

      <h3>03 · The rising heat</h3>
      <ul>
        <li>Both curves are June–August means. Each series is re-baselined to ${K.tempReference.from}–${K.tempReference.to} by subtracting its own mean over that period. GISTEMP is published against 1951–1980 and MeteoSwiss data are absolute; after re-baselining they are comparable.</li>
        <li>Mass balance is in metres of water equivalent (m w.e.). Annual = winter accumulation + summer ablation. The "Winter &amp; summer" view uses the mean of the glaciers measured each year. That set of glaciers changes over time.</li>
        <li>Air temperature is not used to colour the glacier, because air temperature and ice temperature are different measurements.</li>
      </ul>

      <h3>Limitations</h3>
      <ul>
        <li>GLAMOS Swisswide volumes are themselves extrapolated from about 20 measured glaciers. Their uncertainty is not drawn.</li>
        <li>Nothing is interpolated or extrapolated here. Years without a value are shown as gaps or "no value".</li>
        <li>The thickness layer lists per-glacier mean thickness change from geodetic surveys. It is not a spatial thickness map.</li>
      </ul>

      <h3>Sources</h3>
      <ul>
        <li>GLAMOS — Glacier Monitoring Switzerland: Swisswide Glacier Mass Balance; Swiss Glacier Mass Balance (doi:10.18750/massbalance.2025.r2025); Swiss Glacier Volume Change (doi:10.18750/volumechange.2025.r2025). CC BY 4.0. doi.glamos.ch</li>
        <li>MeteoSwiss — Swiss temperature mean, doi:10.18751/Climate/Timeseries/CHTM/1.4</li>
        <li>NASA GISS — GISTEMP v4, GLB.Ts+dSST (or Copernicus ERA5, as named in the data table)</li>
        <li>SVGW — Wasserstatistik, operating year 2022 (media release, 28 Feb 2024)</li>
        <li>Switzerland boundary — as listed in the data table (e.g. swisstopo swissBOUNDARIES3D)</li>
        <li>Huss, M. (2013): Density assumptions for converting geodetic glacier volume change to mass change. The Cryosphere 7, 877–887.</li>
      </ul>`;
  }

  start();
})();
