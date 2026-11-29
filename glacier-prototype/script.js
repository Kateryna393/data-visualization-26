/* =========================================================================
   DATA VISUALIZATION — Glacier X-Ray · controller
   One state (year, comparison year, focus, layer, 2D/3D) drives everything.
   ========================================================================= */

(function () {
  const K = GL.config.constants;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const f = (v, d = 1) => (isFinite(v) ? d3.format(`,.${d}f`)(v) : "—");
  const sf = (v, d = 1) => (isFinite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + d3.format(`,.${d}f`)(Math.abs(v)) : "—");

  GL.swiss.addMinorGlaciers(70);
  const model = GL.makeDemoModel();
  const S = { year: 2025, ref: 2000, focus: null, layer: "volume", mode2d: false, playing: false, timer: null, mb: "annual", hover: null };
  const Y0 = model.years[0], Y1 = model.years[model.years.length - 1];
  const named = model.glaciers.filter((g) => g.named);

  /* ---------------- helpers ---------------- */
  const natVol = (y) => model.volume.get(y).volume;
  function nums() {
    const g = S.focus != null ? model.glaciers[S.focus] : null;
    const v = g ? g.vol.get(S.year) : natVol(S.year), v0 = g ? g.vol.get(S.ref) : natVol(S.ref);
    const loss = v0 - v;                                  // km³ ice, positive = loss
    const water = loss * K.iceToWater;                     // km³ water
    const years = water / K.supply.km3;
    // mean thickness change ≈ cumulative mass balance / 0.9 (m ice)
    let cum = 0; const lo = Math.min(S.ref, S.year), hi = Math.max(S.ref, S.year);
    for (let y = lo + 1; y <= hi; y++) cum += (g ? g.mb.get(y) : model.mb.get(y).ba);
    if (S.year < S.ref) cum = -cum;
    const mb = g ? g.mb.get(S.year) : model.mb.get(S.year).ba;
    return { g, v, v0, loss, pct: (loss / v0) * 100, water, years, thick: cum / 0.9, mb };
  }

  /* ---------------- wiring ---------------- */
  function wire() {
    $("#play").addEventListener("click", () => (S.playing ? stop() : play()));
    $("#prev").addEventListener("click", () => { stop(); setYear(S.year - 1); });
    $("#next").addEventListener("click", () => { stop(); setYear(S.year + 1); });
    $("#ref-select").addEventListener("change", (e) => { S.ref = +e.target.value; update(); });
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => {
      S.mode2d = b.dataset.view === "2d";
      $$("[data-view]").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", x === b); });
      GL.map.set2D(S.mode2d);
      $(".map-hint").textContent = S.mode2d ? "Drag to pan · scroll to zoom · click a glacier" : "Drag to rotate · scroll to zoom · click a glacier";
    }));
    $("#zoom-in").addEventListener("click", () => GL.map.zoomBy(1 / 1.25));
    $("#zoom-out").addEventListener("click", () => GL.map.zoomBy(1.25));
    $("#reset").addEventListener("click", () => GL.map.reset());
    $("#back").addEventListener("click", () => setFocus(null));
    $$("[data-layer]").forEach((b) => b.addEventListener("click", () => { S.layer = b.dataset.layer; GL.map.setLayer(S.layer); update(); }));
    $$("[data-mb]").forEach((b) => b.addEventListener("click", () => { S.mb = b.dataset.mb; $$("[data-mb]").forEach((x) => x.classList.toggle("is-active", x === b)); renderCharts(); }));
    $("#nav-glaciers").addEventListener("click", (e) => { e.preventDefault(); $("#overview").scrollIntoView(); setFocus(0); });

    const track = $("#track");
    const pick = (ev) => setYear(Math.round(trackX().invert(d3.pointer(ev, track)[0])));
    track.addEventListener("pointerdown", (ev) => {
      stop(); track.setPointerCapture(ev.pointerId); pick(ev);
      const mv = (e) => pick(e), up = () => { track.removeEventListener("pointermove", mv); track.removeEventListener("pointerup", up); };
      track.addEventListener("pointermove", mv); track.addEventListener("pointerup", up);
    });
    track.addEventListener("keydown", (e) => {
      const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (k) { stop(); setYear(S.year + k * (e.shiftKey ? 10 : 1)); e.preventDefault(); }
      if (e.key === " ") { S.playing ? stop() : play(); e.preventDefault(); }
    });
    // hover a year on the timeline → preview it on the map (ice + summer heat)
    track.addEventListener("pointermove", (ev) => {
      if (ev.buttons) return;
      const y = Math.max(Y0, Math.min(Y1, Math.round(trackX().invert(d3.pointer(ev, track)[0]))));
      if (y !== S.hover) preview(y);
    });
    track.addEventListener("pointerleave", () => preview(null));

    $("#glacier-select").addEventListener("change", (e) => setFocus(e.target.value === "" ? null : +e.target.value));
    $("#open-water").addEventListener("click", openWater);
    $("#w-icons").addEventListener("click", openWater);
    $("#close-water").addEventListener("click", () => ($("#water-modal").hidden = true));
    $("#water-modal").addEventListener("click", (e) => { if (e.target.id === "water-modal") $("#water-modal").hidden = true; });
    $("#close-intro").addEventListener("click", closeIntro);
    $("#open-intro").addEventListener("click", () => ($("#intro").hidden = false));
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!$("#water-modal").hidden) { $("#water-modal").hidden = true; return; }
      if (!$("#intro").hidden) { closeIntro(); return; }
      if (S.focus != null) setFocus(null);
    });
    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { renderTimeline(); renderCharts(); renderRight(); }, 150); });
  }

  function setYear(y) { S.year = Math.max(Y0, Math.min(Y1, y)); update(); }
  function play() {
    if (S.year >= Y1) S.year = Math.max(Y0, S.ref);
    S.playing = true; $("#play").classList.add("is-playing"); $("#play").setAttribute("aria-label", "Pause");
    S.timer = setInterval(() => (S.year >= Y1 ? stop() : setYear(S.year + 1)), 260);
  }
  function stop() { S.playing = false; clearInterval(S.timer); $("#play").classList.remove("is-playing"); $("#play").setAttribute("aria-label", "Play"); }

  function setFocus(id) {
    S.focus = id;
    GL.map.focus(id);
    $("#back").hidden = id == null;
    $$(".gmark").forEach((m) => m.classList.toggle("is-on", +m.dataset.id === id));
    const ft = $("#focus-title");
    if (id == null) { ft.hidden = true; $("#title").innerHTML = "From glacier<br>to water."; }
    else {
      const g = model.glaciers[id];
      ft.hidden = false;
      ft.innerHTML = `<b>${g.name}</b><span>${g.lat.toFixed(2)}° N · ${g.lon.toFixed(2)}° E · approx. location</span>`;
      $("#title").innerHTML = `${g.name.replace(/^Grosser /, "")}<br>up close.`;
    }
    update();
  }

  /* ---------------- update ---------------- */
  function update() {
    $$('[data-bind="year"]').forEach((e) => (e.textContent = S.year));
    $$('[data-bind="ref"]').forEach((e) => (e.textContent = S.ref));
    $("#year-box").textContent = S.year;
    $$("[data-layer]").forEach((b) => b.classList.toggle("is-active", b.dataset.layer === S.layer));
    if (S.hover == null) GL.map.setYear && GL.map.setYear(S.year, S.ref);
    renderRight();
    renderList();
    renderLayerPanel();
    applyHeat();
    renderTimeline();
    renderTotal();
    renderCharts();
  }

  /* ---------------- right column: the story in two steps ---------------- */
  const yrsFmt = (y) => (y >= 100 ? f(y, 0) : y >= 10 ? f(y, 1) : f(y, 2));
  function share(p) {
    const w = [[10, "a tenth"], [20, "a fifth"], [25, "a quarter"], [33.3, "a third"], [50, "half"], [66.7, "two thirds"], [75, "three quarters"]];
    const hit = w.find(([v]) => Math.abs(p - v) <= 2.2);
    return hit ? hit[1] : `${f(p, 0)} %`;
  }
  function renderRight() {
    const n = nums();
    const scope = n.g ? n.g.name : "Switzerland";
    $("#r-label").textContent = `Ice lost · ${scope} · ${S.ref} → ${S.year}`;
    const yrs = Math.max(0, n.years);
    if (n.loss > 0) {
      $("#r-ice").innerHTML = `${f(n.loss, n.loss < 10 ? 2 : 1)}<small>km³</small>`;
      $("#r-ice-cap").textContent = `${share(n.pct)} of ${n.g ? "this glacier's" : "all Swiss glacier"} ice`;
      const left = Math.max(0, Math.min(100, (n.v / n.v0) * 100));
      $(".v-left").style.width = left + "%"; $(".v-lost").style.width = 100 - left + "%";
      $("#r-years").innerHTML = `${yrsFmt(yrs)}<small>years</small>`;
      $("#r-years-cap").textContent = "of water for everyone in Switzerland";
    } else {
      $("#r-ice").innerHTML = `0<small>km³</small>`;
      $("#r-ice-cap").textContent = S.year < S.ref ? `pick a year after ${S.ref}` : "no net ice loss in this period";
      $(".v-left").style.width = "100%"; $(".v-lost").style.width = "0%";
      $("#r-years").innerHTML = `0<small>years</small>`;
      $("#r-years-cap").textContent = "no ice lost, nothing to compare";
    }
    renderIcons(yrs);
  }

  /* Switzerland icons: one per year of public water supply */
  let iconPath = "", iconW = 26, iconH = 17;
  function buildIconTemplate() {
    const feat = { type: "Feature", geometry: { type: "Polygon", coordinates: [GL.swiss.outline] } };
    if (d3.geoArea(feat) > 2 * Math.PI) feat.geometry.coordinates[0] = GL.swiss.outline.slice().reverse();
    const proj = d3.geoMercator().fitSize([iconW, iconH], feat);
    iconPath = d3.geoPath(proj)(feat);
  }
  function renderIcons(years) {
    const box = $("#w-icons");
    const per = years > 400 ? 10 : years > 40 ? 5 : 1;
    const units = years / per, full = Math.floor(units), frac = units - full;
    const n = Math.min(80, full + (frac > 0.01 ? 1 : 0));
    let html = "";
    for (let i = 0; i < n; i++) {
      const fill = i < full ? 1 : frac;
      const id = `clip-${i}`;
      html += `<svg width="${iconW}" height="${iconH}" viewBox="0 0 ${iconW} ${iconH}" aria-hidden="true">
        <defs><clipPath id="${id}"><rect x="0" y="${iconH * (1 - fill)}" width="${iconW}" height="${iconH * fill}"/></clipPath></defs>
        <path class="ch-fill ${fill === 1 ? "ch-glow" : ""}" d="${iconPath}" clip-path="url(#${id})"/><path class="ch-out" d="${iconPath}"/></svg>`;
    }
    box.innerHTML = html;
    box.title = `1 map = ${per === 1 ? "1 year" : per + " years"} of Switzerland's water supply`;
  }

  /* ---------------- glacier list + markers ---------------- */
  function renderList() {
    const rows = named.slice().sort((a, b) => b.size - a.size).map((g) => {
      const v = g.vol.get(S.year), v0 = g.vol.get(S.ref);
      return `<option value="${g.id}" ${g.id === S.focus ? "selected" : ""}>${g.name} · ${sf(-((v0 - v) / v0) * 100, 0)} %</option>`;
    });
    $("#glacier-select").innerHTML = `<option value="" ${S.focus == null ? "selected" : ""}>All of Switzerland</option>` + rows.join("");
  }
  function buildMarkers() {
    $("#markers").innerHTML = named.map((g) => `<button type="button" class="gmark ${[0, 1, 4, 6, 9, 16].includes(g.id) ? "" : "nolabel"}" data-id="${g.id}" aria-label="Zoom to ${g.name}"><i></i><span>${g.name}</span></button>`).join("");
    $$(".gmark").forEach((m) => m.addEventListener("click", () => setFocus(+m.dataset.id)));
  }
  function onMapClick(e) {
    const r = $("#gl").getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 26;
    named.forEach((g) => { const p = projectGlacier(g); if (!p) return; const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = g; } });
    if (best) setFocus(best.id);
  }
  function projectGlacier(g) { const [x, y] = GL.swiss.toXY(g.lon, g.lat); return GL.map.project(x, y, GL.swiss.height(g.lon, g.lat, 3) * GL.swiss.Z + 1); }

  /* ---------------- per frame: markers, annotations, graticule ---------------- */
  let annCache = { key: "", ref: null, cur: null };
  function onFrame(fr) {
    // markers
    $$(".gmark").forEach((m) => {
      const g = model.glaciers[+m.dataset.id];
      const p = projectGlacier(g);
      const hide = !p || p[0] < 0 || p[1] < 0 || p[0] > fr.W || p[1] > fr.H || (fr.detailA > 0.5 && g.id !== S.focus);
      m.style.display = hide ? "none" : "";
      if (!hide) { m.style.left = p[0] + "px"; m.style.top = p[1] + "px"; m.style.opacity = g.id === S.focus ? 0.4 : 1; }
    });

    const svg = d3.select("#overlay");
    // annotations: outline of the comparison year and of the selected year
    const anchors = findAnchors(fr);
    const n = nums();
    const items = [];
    if (S.hover != null) { svg.selectAll("g.ann").remove(); drawFrame(svg, fr); return; }
    if (anchors.ref && S.ref !== S.year) items.push({ k: "r", p: fr.project(...anchors.ref), dx: 90, dy: -80, t: `${S.ref}`, s: `≈ ${f(n.v0, n.v0 < 10 ? 2 : 1)} km³` });
    if (anchors.cur) items.push({ k: "c", p: fr.project(...anchors.cur), dx: 90, dy: 70, t: `${S.year}`, s: `≈ ${f(n.v, n.v < 10 ? 2 : 1)} km³` });
    const nm = n.g ? n.g.name : "all Swiss glaciers";
    const g = svg.selectAll("g.ann").data(items.filter((d) => d.p), (d) => d.k)
      .join((e) => { const a = e.append("g").attr("class", "ann"); a.append("line"); a.append("circle").attr("r", 4); a.append("text").attr("class", "t"); a.append("text").attr("class", "sub"); a.append("text").attr("class", "nm"); return a; });
    g.each(function (d) {
      const [x, y] = d.p, lx = Math.max(10, Math.min(fr.W - 150, x + d.dx)), ly = Math.max(28, Math.min(fr.H - 30, y + d.dy));
      const s = d3.select(this);
      s.select("line").attr("x1", x).attr("y1", y).attr("x2", lx - 6).attr("y2", ly + (d.dy < 0 ? 6 : -18));
      s.select("circle").attr("cx", x).attr("cy", y);
      s.select("text.t").attr("x", lx).attr("y", ly + (d.dy < 0 ? -4 : -6)).text(d.t);
      s.select("text.sub").attr("x", lx).attr("y", ly + (d.dy < 0 ? 16 : 14)).text(d.s);
      s.select("text.nm").attr("x", lx).attr("y", ly + (d.dy < 0 ? 31 : 29)).text(nm);
    });

    // graticule frame (2D)
    drawFrame(svg, fr);
  }

  function findAnchors(fr) {
    const key = `${S.year}|${S.ref}|${S.focus}|${fr.detailA > 0.5}|${Math.round(performance.now() / 300)}`;
    if (annCache.key === key) return annCache;
    annCache.key = key;
    let xy, cur, ref, a, b;
    if (fr.detailA > 0.5 && fr.detail) { xy = fr.detail.xy; cur = fr.detail.cur; ref = fr.detail.ref; a = 0; b = fr.detail.cur.length; }
    else if (S.focus == null) {
      const P = (lo, la) => [...GL.swiss.toXY(lo, la), 0];
      annCache.ref = P(9.03, 47.68); annCache.cur = P(10.13, 46.23);
      return annCache;
    }
    else if (fr.ice) { const gid = S.focus; xy = fr.ice.xy; cur = fr.ice.cur; ref = fr.ice.ref; [a, b] = fr.ice.ranges[gid]; }
    else return annCache;
    let bestR = null, sr = -Infinity, bestC = null, sc = -Infinity;
    for (let k = a; k < b; k++) {
      const x = xy[k * 3], y = xy[k * 3 + 1], z = xy[k * 3 + 2];
      if (ref[k] > 0.0005 && cur[k] <= 0.0005) { const s = x * 0.8 + y; if (s > sr) { sr = s; bestR = [x, y, z]; } }
      if (cur[k] > 0.0005) { const s = x - y * 0.6; if (s > sc) { sc = s; bestC = [x, y, z + cur[k] * GL.swiss.Z * 0.35]; } }
    }
    annCache.ref = bestR; annCache.cur = bestC;
    return annCache;
  }

  function drawFrame(svg, fr) {
    const op = Math.max(0, (fr.mode2d - 0.6) / 0.4);
    let fg = svg.selectAll("g.frame").data([0]).join("g").attr("class", "frame");
    if (op <= 0.01) { fg.selectAll("*").remove(); return; }
    fg.attr("opacity", op);
    let lon0, lon1, lat0, lat1, step;
    if (fr.detailA > 0.5 && fr.detail) { const d = fr.detail; lon0 = d.g.lon - d.R; lon1 = d.g.lon + d.R; lat0 = d.g.lat - d.latR; lat1 = d.g.lat + d.latR; step = [0.01, 0.02, 0.05, 0.1, 0.2].find((s) => (lon1 - lon0) / s <= 7) || 0.5; }
    else { lon0 = 5.85; lon1 = 10.6; lat0 = 45.75; lat1 = 47.9; step = 1; }
    const P = (lo, la) => { const [x, y] = GL.swiss.toXY(lo, la); return fr.project(x, y, 0); };
    const tl = P(lon0, lat1), br = P(lon1, lat0);
    if (!tl || !br) return;
    const items = [];
    for (let lo = Math.ceil(lon0 / step) * step; lo <= lon1 + 1e-9; lo += step) items.push({ t: "x", v: lo, p: P(lo, lat0) });
    for (let la = Math.ceil(lat0 / step) * step; la <= lat1 + 1e-9; la += step) items.push({ t: "y", v: la, p: P(lon0, la) });
    fg.selectAll("rect").data([0]).join("rect").attr("x", tl[0]).attr("y", tl[1]).attr("width", br[0] - tl[0]).attr("height", br[1] - tl[1]);
    fg.selectAll("rect.inner").data([0]).join("rect").attr("class", "inner").attr("x", tl[0] + 5).attr("y", tl[1] + 5).attr("width", Math.max(0, br[0] - tl[0] - 10)).attr("height", Math.max(0, br[1] - tl[1] - 10)).style("stroke-width", 0.6);
    const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    const t = fg.selectAll("g.tk").data(items).join((e) => { const g = e.append("g").attr("class", "tk"); g.append("line").attr("class", "tick"); g.append("line").attr("class", "tick t2"); g.append("text"); g.append("text").attr("class", "t2"); return g; });
    t.each(function (d) {
      const s = d3.select(this);
      if (d.t === "x") {
        s.select("line").attr("x1", d.p[0]).attr("x2", d.p[0]).attr("y1", br[1]).attr("y2", br[1] - 8);
        s.select("line.t2").attr("x1", d.p[0]).attr("x2", d.p[0]).attr("y1", tl[1]).attr("y2", tl[1] + 8);
        s.select("text").attr("x", d.p[0]).attr("y", tl[1] - 8).attr("text-anchor", "middle").text(`${d.v.toFixed(dec)}°`);
        s.select("text.t2").attr("x", d.p[0]).attr("y", br[1] + 18).attr("text-anchor", "middle").text(`${d.v.toFixed(dec)}°`);
      } else {
        s.select("line").attr("x1", tl[0]).attr("x2", tl[0] + 8).attr("y1", d.p[1]).attr("y2", d.p[1]);
        s.select("line.t2").attr("x1", br[0]).attr("x2", br[0] - 8).attr("y1", d.p[1]).attr("y2", d.p[1]);
        s.select("text").attr("x", tl[0] - 8).attr("y", d.p[1] + 4).attr("text-anchor", "end").text(`${d.v.toFixed(dec)}°`);
        s.select("text.t2").attr("x", br[0] + 8).attr("y", d.p[1] + 4).attr("text-anchor", "start").text(`${d.v.toFixed(dec)}°`);
      }
    });
  }

  /* ---------------- layer panel (on the map) ---------------- */
  function renderLayerPanel() {
    const lp = $("#layer-panel");
    if (S.layer === "volume") { lp.hidden = true; return; }
    lp.hidden = false;
    const n = nums();
    if (S.layer === "thickness") {
      lp.innerHTML = `<p class="eyebrow">Thickness</p><p class="small">Only remaining ice is shown; brightness = relative ice thickness. Lost-ice glow is hidden.</p><div class="lp-vals"><div class="ice">${sf(n.thick, 1)} m<small>mean thickness change since ${S.ref}</small></div></div>`;
    } else if (S.layer === "mb") {
      lp.innerHTML = `<p class="eyebrow">Mass balance · ${S.year}</p><div class="lp-vals"><div class="ice">${sf(n.mb, 2)} m w.e.<small>${n.g ? n.g.name : "all glaciers"}</small></div></div><p class="small">Each glacier glows by its own balance: deep blue = gain, bright white = strong loss.</p><div id="lp-chart"></div>`;
      const series = model.years.map((y) => [y, n.g ? n.g.mb.get(y) : model.mb.get(y).ba]);
      GL.charts.miniSeries($("#lp-chart"), { data: series, year: S.year, kind: "bars", color: (v) => (v >= 0 ? "#4f8cff" : "#d9ecf3"), height: 70 });
    } else if (S.layer === "temp") {
      lp.hidden = true;
    } else {
      const ch = model.swiss.get(S.year).anom, gl = model.global.get(S.year).anom;
      lp.innerHTML = `<p class="eyebrow">Summer temperature · ${S.year}</p><div class="lp-vals"><div class="orange">${sf(ch, 1)} °C<small>Switzerland</small></div><div class="muted-v">${sf(gl, 1)} °C<small>Global</small></div></div><div id="lp-chart"></div><p class="small muted">Jun–Aug anomaly vs 1991–2020 (air temperature, not ice colour).</p>`;
      const el = $("#lp-chart");
      GL.charts.miniSeries(el, { data: model.years.map((y) => [y, model.swiss.get(y).anom]), year: S.year, kind: "line", color: () => "#ff8a3d", height: 80 });
      const g2 = d3.select(el).select("svg");
      const w = el.getBoundingClientRect().width, x = d3.scaleLinear([Y0, Y1], [6, w - 6]);
      const all = model.years.flatMap((y) => [model.swiss.get(y).anom, model.global.get(y).anom]);
      const yS = d3.scaleLinear(d3.extent(all.concat([0])), [80 - 16, 8]).nice();
      g2.append("path").datum(model.years).attr("fill", "none").attr("stroke", "#9fb2bb").attr("stroke-width", 1.1).attr("d", d3.line().x((y) => x(y)).y((y) => yS(model.global.get(y).anom)));
    }
  }

  /* ---------------- timeline: MB bars + warming stripes ---------------- */
  function trackX() { const w = $("#track").getBoundingClientRect().width || 800; return d3.scaleLinear([Y0, Y1], [86, w - 14]); }
  const stripe = d3.scaleLinear().domain([-1.6, -0.5, 0, 0.8, 2.2]).range(["#1d5f9e", "#163a52", "#13242c", "#c46226", "#ff8a3d"]).clamp(true);
  function renderTimeline() {
    const x = trackX(), svg = d3.select("#track-svg");
    const bw = Math.max(1, x(Y0 + 1) - x(Y0));
    svg.selectAll("*").remove();
    // warming stripes
    [["CH SUMMER", model.swiss, 2], ["GLOBAL", model.global, 11]].forEach(([lab, m, y0]) => {
      svg.append("text").attr("class", "lab").attr("x", 0).attr("y", y0 + 7).text(lab);
      svg.append("g").selectAll("rect").data(model.years).join("rect").attr("x", (y) => x(y) - bw / 2).attr("width", bw + 0.4).attr("y", y0).attr("height", 7).attr("fill", (y) => stripe(m.get(y).anom))
        .append("title").text((y) => `${lab.toLowerCase()} ${y}: ${sf(m.get(y).anom, 2)} °C`);
    });
    // mass balance bars
    const mbv = model.years.map((y) => model.mb.get(y).ba);
    const ym = d3.scaleLinear([d3.min(mbv), Math.max(0.6, d3.max(mbv))], [44, 22]);
    svg.append("text").attr("class", "lab").attr("x", 0).attr("y", ym(0) + 3).text("MASS BAL.");
    svg.append("g").selectAll("rect").data(model.years).join("rect")
      .attr("x", (y) => x(y) - bw * 0.35).attr("width", Math.max(0.8, bw * 0.7))
      .attr("y", (y) => Math.min(ym(0), ym(model.mb.get(y).ba))).attr("height", (y) => Math.max(0.6, Math.abs(ym(model.mb.get(y).ba) - ym(0))))
      .attr("fill", (y) => (model.mb.get(y).ba >= 0 ? "#4f8cff" : "#cfe8f2")).attr("opacity", (y) => (y === S.year ? 1 : y > S.year ? 0.22 : 0.55));
    // axis + dots + labels
    const ay = 58;
    svg.append("line").attr("class", "axis").attr("x1", x(Y0)).attr("x2", x(Y1)).attr("y1", ay).attr("y2", ay);
    model.years.filter((y) => y % 5 === 0).forEach((y) => svg.append("circle").attr("class", "dot").attr("cx", x(y)).attr("cy", ay).attr("r", y % 20 === 0 ? 2.2 : 1.4));
    model.years.filter((y) => y % 20 === 0).forEach((y) => svg.append("text").attr("x", x(y)).attr("y", ay + 26).attr("text-anchor", "middle").text(y));
    // comparison year marker
    svg.append("line").attr("x1", x(S.ref)).attr("x2", x(S.ref)).attr("y1", 20).attr("y2", ay + 8).attr("stroke", "#fff").attr("stroke-dasharray", "2 2").attr("opacity", 0.6);
    svg.append("text").attr("class", "lab").attr("x", x(S.ref) + 4).attr("y", ay + 12).text(`COMPARE ${S.ref}`);
    svg.append("circle").attr("class", "handle").attr("cx", x(S.year)).attr("cy", ay).attr("r", 11);
    svg.append("g").attr("class", "hover-g");
    drawHoverMark();
    const tr = $("#track"); tr.setAttribute("aria-valuemin", Y0); tr.setAttribute("aria-valuemax", Y1); tr.setAttribute("aria-valuenow", S.year);
  }

  function renderTotal() {
    GL.charts.volumeSpark($("#spark"), { volume: model.volume, ref: S.ref, year: S.year });
    $("#total-v").innerHTML = `${f(natVol(S.ref), 1)} km³ <small>(${S.ref})</small> &nbsp;→&nbsp; ${f(natVol(S.year), 1)} km³ <small>(${S.year})</small>`;
  }

  /* ---------------- climate section ---------------- */
  function renderCharts() {
    GL.charts.temperature($("#temp-chart"), { swiss: model.swiss, global: model.global, year: S.year, height: 300, onPick: (y) => { stop(); setYear(y); } });
    const series = new Map(model.years.map((y) => [y, model.mb.get(y)]));
    GL.charts.massBalance($("#mb-chart"), { series, mode: S.mb, year: S.year, height: 260, onPick: (y) => { stop(); setYear(y); } });
  }
  /* ---------------- summer heat: preview on hover, temperature layer ---------------- */
  const heatOf = (y) => model.swiss.get(y).anom / 1.6;
  function heatLabel(y, isPreview) {
    const el = $("#heat-label");
    if (y == null) { el.hidden = true; return; }
    const a = model.swiss.get(y).anom, g = model.global.get(y).anom, mb = model.mb.get(y).ba;
    const word = a > 0.15 ? "hotter" : a < -0.15 ? "cooler" : "about as warm";
    el.classList.toggle("cold", a < 0);
    el.innerHTML = `<span class="hl-year">Summer ${y}</span>
      <span class="hl-t" style="color:${a >= 0 ? "#ff8a3d" : "#6aa6ff"}">${sf(a, 1)} °C</span>
      <span class="hl-s">${word}${word === "about as warm" ? " as" : " than"} the 1991–2020 average in Switzerland · world ${sf(g, 1)} °C</span>
      <span class="hl-s">Glaciers that year: ${mb >= 0 ? "gained" : "lost"} ${f(Math.abs(mb), 1)} m of water equivalent</span>
      ${isPreview ? `<span class="hl-hint">Preview · click the timeline to select</span>` : `<span class="hl-hint">Map tinted by summer heat · orange = hotter · blue = cooler</span>`}`;
    el.hidden = false;
  }
  function applyHeat() {
    if (S.hover != null) return;
    if (S.layer === "temp") { GL.map.setHeat && GL.map.setHeat(heatOf(S.year)); heatLabel(S.year, false); }
    else { GL.map.setHeat && GL.map.setHeat(0); heatLabel(null); }
  }
  function preview(y) {
    S.hover = y;
    if (y == null) { GL.map.setYear(S.year, S.ref); applyHeat(); drawHoverMark(); return; }
    GL.map.setYear(y, S.ref);
    GL.map.setHeat(heatOf(y));
    heatLabel(y, true);
    drawHoverMark();
  }
  function drawHoverMark() {
    const g = d3.select("#track-svg .hover-g");
    if (g.empty()) return;
    g.selectAll("*").remove();
    if (S.hover == null) return;
    const x = trackX()(S.hover);
    g.append("line").attr("x1", x).attr("x2", x).attr("y1", 0).attr("y2", 66).attr("stroke", "#fff").attr("stroke-width", 1);
    g.append("text").attr("x", x).attr("y", 80).attr("text-anchor", "middle").attr("style", "font-size:11px;fill:#fff").text(S.hover);
  }

  /* ---------------- pop-ups ---------------- */
  function closeIntro() { $("#intro").hidden = true; try { localStorage.setItem("unseen-intro-v1", "1"); } catch (e) {} }
  function showIntroOnce() { let seen = false; try { seen = localStorage.getItem("unseen-intro-v1") === "1"; } catch (e) {} if (!seen) $("#intro").hidden = false; }

  function cube(size, cls) {
    const s = size, h = s * 0.5;
    return `<svg width="${s * 1.9}" height="${s * 1.6}" viewBox="${-s * 0.95} ${-s * 0.15} ${s * 1.9} ${s * 1.6}" aria-hidden="true">
      <path d="M0 0 L${s * 0.9} ${h * 0.5} L0 ${h} L${-s * 0.9} ${h * 0.5}Z" class="${cls}-top"/>
      <path d="M${-s * 0.9} ${h * 0.5} L0 ${h} L0 ${h + s * 0.75} L${-s * 0.9} ${h * 0.5 + s * 0.75}Z" class="${cls}-l"/>
      <path d="M${s * 0.9} ${h * 0.5} L0 ${h} L0 ${h + s * 0.75} L${s * 0.9} ${h * 0.5 + s * 0.75}Z" class="${cls}-r"/></svg>`;
  }
  function chIcons(n, max, w = 22, h = 14) {
    const full = Math.floor(n), frac = n - full, out = [];
    for (let i = 0; i < Math.min(max, Math.ceil(n - 1e-9)); i++) {
      const fill = i < full ? 1 : frac, id = `wm-clip-${i}`;
      out.push(`<svg width="${w}" height="${h}" viewBox="0 0 ${iconW} ${iconH}" aria-hidden="true"><defs><clipPath id="${id}"><rect y="${iconH * (1 - fill)}" width="${iconW}" height="${iconH * fill}"/></clipPath></defs><path class="ch-fill" d="${iconPath}" clip-path="url(#${id})"/><path class="ch-out" d="${iconPath}"/></svg>`);
    }
    return `<div class="icons">${out.join("")}${n > max ? `<span class="tiny muted">+ ${f(n - max, 0)} more</span>` : ""}</div>`;
  }
  function openWater() {
    const n = nums(), yrs = Math.max(0, n.years);
    const who = n.g ? n.g.name : "Swiss glaciers";
    $("#wm-title").innerHTML = yrs > 0
      ? `The ice ${who} lost between ${S.ref} and ${S.year} equals <span class="big">${yrsFmt(yrs)} years</span> of water for all of Switzerland.`
      : `No ice was lost between ${S.ref} and ${S.year}.`;
    const perDay = (K.supply.km3 * 1e12) / K.population2022 / 365;
    $("#wm-steps").innerHTML = `
      <div class="wm-step"><span class="n">1 · Ice lost</span><span class="v ice">${f(n.loss, n.loss < 10 ? 2 : 1)} km³</span>
        <p>${who}, ${S.ref} → ${S.year}. One km³ is a cube 1 km wide, 1 km long and 1 km high.</p>${cube(30, "cb-ice")}</div>
      <div class="wm-step"><span class="op">×</span><span class="n">2 · Melted into water</span><span class="v w">${f(n.water, n.water < 10 ? 2 : 1)} km³</span>
        <p>Ice is lighter than water: 1 m³ of ice gives about ${K.iceToWater} m³ of water.</p>${cube(27, "cb-w")}</div>
      <div class="wm-step"><span class="op">÷</span><span class="n">3 · Switzerland uses per year</span><span class="v">${f(K.supply.km3, 3)} km³</span>
        <p>${f(K.supply.km3 * 1000, 0)} million m³ of public water supply in ${K.supply.year} — about <b>${f(perDay, 0)} litres per person per day</b> for ${f(K.population2022 / 1e6, 1)} million people (homes, businesses, public use and losses).</p>${chIcons(1, 1, 44, 28)}</div>
      <div class="wm-step"><span class="op">=</span><span class="n">4 · Years of supply</span><span class="v y">${yrsFmt(yrs)} years</span>
        <p>Every map is one full year of water for the whole country.</p>${chIcons(yrs, 60)}</div>`;
    // lakes
    const L = K.lakes, max = Math.max(n.water, d3.max(L, (l) => l.km3)) * 1.02;
    const row = (name, v, cls = "") => `<div class="lake-row ${cls}"><span>${name}</span><div class="bar" style="width:${Math.min(100, (v / max) * 100)}%"></div><span>${f(v, 1)} km³</span></div>`;
    const zurich = L.find((l) => l.name === "Lake Zurich");
    $("#wm-lakes").innerHTML = row("Lost ice, as water", n.water, "lost") + L.map((l) => row(l.name, l.km3)).join("") +
      (n.water > 0 ? `<p class="lake-note">The water from the lost ice would fill <b>Lake Zurich ${f(n.water / zurich.km3, 1)} times</b>.</p>` : "");
    // per person
    const perPerson = (n.water * 1e12) / K.population2022, tubs = perPerson / K.bathtubLitres;
    const tubIcons = Math.min(40, Math.round(tubs / 1000));
    $("#wm-person").innerHTML = n.water > 0 ? `<div class="person">If shared out, every person living in Switzerland would get
      <span class="pv">${f(perPerson / 1000, 0)} m³</span>of water — about <b>${f(tubs, 0)} full bathtubs</b> each.
      <div class="tubs" aria-hidden="true">${"<i></i>".repeat(tubIcons)}</div><p class="tiny muted">1 symbol = 1,000 bathtubs (${K.bathtubLitres} L each)</p></div>` : "";
    $("#wm-foot").textContent = `Demo ice volumes (random). Fixed references: SVGW public water supply ${K.supply.year} (931 million m³); BFS population 31 Dec 2022 (8,815,400); BFE lake volumes. Water = ice × ${K.iceToWater}. This compares volumes only — glacier meltwater is not drinking water, and these are not "lost years" of future supply.`;
    $("#water-modal").hidden = false;
    $("#close-water").focus();
  }

  /* ---------------- init ---------------- */
  try {
    GL.map.init($("#gl"), { onFrame, onClick: onMapClick });
    GL.map.setModel(model);
  } catch (e) {
    $("#map").insertAdjacentHTML("beforeend", `<p style="position:absolute;inset:40% 10%;color:#ff8a3d">${e.message}</p>`);
  }

  $("#ref-select").innerHTML = model.years.map((y) => `<option ${y === S.ref ? "selected" : ""}>${y}</option>`).join("");
  buildMarkers();
  buildIconTemplate();
  wire();
  update();
  showIntroOnce();

})();
