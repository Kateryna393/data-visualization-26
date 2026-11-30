/* =========================================================================
   D3 charts — temperature comparison, mass balance, overlays, sparkline
   ========================================================================= */

(function () {
  const Ch = (GL.charts = {});
  const ORANGE = "#ff8a3d", GLOBAL = "#9fb2bb", ICE = "#58d0f5", ICE_NEG = "#d9ecf3";
  const f1 = (v) => (isFinite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) : "—");
  Ch.colors = { ORANGE, GLOBAL, ICE, ICE_NEG };

  function frame(el, h, m) {
    const w = Math.max(260, el.getBoundingClientRect().width);
    const svg = d3.select(el).selectAll("svg").data([0]).join("svg").attr("width", w).attr("height", h).attr("viewBox", `0 0 ${w} ${h}`);
    return { svg, w, h, m };
  }

  function tip(el) {
    let t = d3.select(el).select(".tip");
    if (t.empty()) t = d3.select(el).append("div").attr("class", "tip").attr("role", "status");
    return t;
  }

  /* -------- THE RISING HEAT: Swiss vs global summer anomaly -------- */
  Ch.temperature = function (el, o) {
    const { svg, w, h, m } = frame(el, o.height || 340, { l: 46, r: 16, t: 18, b: 30 });
    const series = [
      { key: "swiss", label: "Switzerland", color: ORANGE, data: o.swiss ? [...o.swiss].map(([y, v]) => [y, v.anom]) : [] },
      { key: "global", label: "Global", color: GLOBAL, data: o.global ? [...o.global].map(([y, v]) => [y, v.anom]) : [] }
    ].filter((s) => s.data.length);
    const all = series.flatMap((s) => s.data);
    if (!all.length) { svg.selectAll("*").remove(); svg.append("text").attr("x", 0).attr("y", 20).attr("class", "na").text("Temperature data unavailable — see section 04."); return; }
    const x = d3.scaleLinear(o.domain || d3.extent(all, (d) => d[0]), [m.l, w - m.r]);
    const y = d3.scaleLinear(d3.extent(all.map((d) => d[1]).concat([0])), [h - m.b, m.t]).nice();
    svg.selectAll("*").remove();
    const R = GL.config.constants.tempReference;
    svg.append("rect").attr("class", "refband").attr("x", x(R.from)).attr("width", Math.max(0, x(R.to) - x(R.from))).attr("y", m.t).attr("height", h - m.t - m.b);
    svg.append("text").attr("class", "axis-note").attr("x", x(R.from) + 4).attr("y", m.t + 11).text(`reference ${R.from}–${R.to}`);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.b})`).call(d3.axisBottom(x).ticks(Math.min(10, w / 80)).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((d) => (d > 0 ? "+" : "") + d + "°").tickSize(-(w - m.l - m.r)));
    svg.append("line").attr("class", "zero").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0));
    const line = d3.line().defined((d) => isFinite(d[1])).x((d) => x(d[0])).y((d) => y(d[1])).curve(d3.curveMonotoneX);
    series.forEach((s) => svg.append("path").datum(s.data).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", s.key === "swiss" ? 1.8 : 1.3).attr("d", line));

    // selected year marker
    const yr = o.year;
    const mk = svg.append("g").attr("class", "marker");
    mk.append("line").attr("x1", x(yr)).attr("x2", x(yr)).attr("y1", m.t).attr("y2", h - m.b);
    series.forEach((s) => {
      const v = new Map(s.data).get(yr);
      if (!isFinite(v)) return;
      mk.append("circle").attr("cx", x(yr)).attr("cy", y(v)).attr("r", 4).attr("fill", s.color);
      mk.append("text").attr("x", x(yr) + 7).attr("y", y(v) - 6).attr("fill", s.color).attr("class", "val").text(`${f1(v)} °C`);
    });

    // hover + click
    const t = tip(el);
    const hover = svg.append("g").style("display", "none");
    hover.append("line").attr("class", "hover-line").attr("y1", m.t).attr("y2", h - m.b);
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.t - m.b).attr("fill", "transparent").style("cursor", "crosshair")
      .on("pointermove", (ev) => {
        const yy = Math.round(x.invert(d3.pointer(ev)[0]));
        hover.style("display", null).select("line").attr("x1", x(yy)).attr("x2", x(yy));
        const vals = series.map((s) => `<span style="color:${s.color}">${s.label} ${f1(new Map(s.data).get(yy))} °C</span>`).join("<br>");
        t.style("opacity", 1).style("left", `${Math.min(w - 170, x(yy) + 12)}px`).style("top", `${m.t + 4}px`).html(`<b>${yy}</b> · Jun–Aug anomaly<br>${vals}`);
      })
      .on("pointerleave", () => { hover.style("display", "none"); t.style("opacity", 0); })
      .on("click", (ev) => o.onPick(Math.round(x.invert(d3.pointer(ev)[0]))));
  };

  /* -------- Mass balance: diverging bars (annual) or winter/summer -------- */
  Ch.massBalance = function (el, o) {
    const { svg, w, h, m } = frame(el, o.height || 300, { l: 46, r: 16, t: 14, b: 30 });
    svg.selectAll("*").remove();
    const data = [...o.series].filter(([, d]) => isFinite(d.ba) || (o.mode === "seasonal" && isFinite(d.bw)));
    if (!data.length) { svg.append("text").attr("class", "na").attr("x", 0).attr("y", 20).text("Mass balance data unavailable — see section 04."); return; }
    const x = d3.scaleBand(data.map((d) => d[0]), [m.l, w - m.r]).padding(0.18);
    const vals = o.mode === "seasonal" ? data.flatMap(([, d]) => [d.bw, d.bs, d.ba]) : data.map(([, d]) => d.ba);
    const y = d3.scaleLinear(d3.extent(vals.filter(isFinite).concat([0])), [h - m.b, m.t]).nice();
    const xl = d3.scaleLinear(d3.extent(data, (d) => d[0]), [m.l + x.bandwidth() / 2, w - m.r - x.bandwidth() / 2]);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.b})`).call(d3.axisBottom(xl).ticks(Math.min(10, w / 80)).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((d) => (d > 0 ? "+" : "") + d).tickSize(-(w - m.l - m.r)));
    const bar = (sel, key, color) => sel.selectAll(null).data(data.filter(([, d]) => isFinite(d[key]))).join("rect")
      .attr("x", ([yy]) => x(yy)).attr("width", x.bandwidth())
      .attr("y", ([, d]) => Math.min(y(0), y(d[key]))).attr("height", ([, d]) => Math.max(0.5, Math.abs(y(d[key]) - y(0))))
      .attr("fill", typeof color === "function" ? ([, d]) => color(d[key]) : color)
      .attr("opacity", ([yy]) => (yy === o.year ? 1 : 0.55));
    const g = svg.append("g");
    if (o.mode === "seasonal") {
      bar(g, "bw", ICE); bar(g, "bs", ICE_NEG);
      g.selectAll(null).data(data.filter(([, d]) => isFinite(d.ba))).join("rect").attr("class", "net")
        .attr("x", ([yy]) => x(yy) - 1).attr("width", x.bandwidth() + 2).attr("y", ([, d]) => y(d.ba) - 1).attr("height", 2).attr("fill", "#ffffff");
    } else bar(g, "ba", (v) => (v >= 0 ? ICE : ICE_NEG));
    svg.append("line").attr("class", "zero strong").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0));
    svg.append("text").attr("class", "axis-note").attr("x", m.l + 4).attr("y", y(0) - 5).text("0 m w.e.");

    const sel = new Map(data).get(o.year);
    if (x(o.year) != null) {
      svg.append("rect").attr("class", "sel-frame").attr("x", x(o.year) - 2).attr("width", x.bandwidth() + 4).attr("y", m.t).attr("height", h - m.t - m.b);
      if (sel && isFinite(sel.ba)) svg.append("text").attr("class", "val").attr("x", Math.min(w - 90, x(o.year) + x.bandwidth() + 6)).attr("y", y(sel.ba) + (sel.ba < 0 ? 12 : -4)).attr("fill", "#fff").text(`${f1(sel.ba)} m w.e.`);
    }
    const t = tip(el);
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.t - m.b).attr("fill", "transparent").style("cursor", "crosshair")
      .on("pointermove", (ev) => {
        const px = d3.pointer(ev)[0];
        const yy = x.domain().find((d) => px >= x(d) - x.step() * x.paddingInner() / 2 && px <= x(d) + x.bandwidth() + x.step() * x.paddingInner() / 2);
        if (yy == null) return;
        const d = new Map(data).get(yy);
        t.style("opacity", 1).style("left", `${Math.min(w - 190, x(yy) + 12)}px`).style("top", `${m.t}px`)
          .html(`<b>${yy}</b><br>annual ${f1(d.ba)} m w.e.${isFinite(d.bw) ? `<br>winter ${f1(d.bw)} · summer ${f1(d.bs)}` : ""}${d.n ? `<br>${d.n} glaciers measured` : ""}`);
      })
      .on("pointerleave", () => t.style("opacity", 0))
      .on("click", (ev) => {
        const px = d3.pointer(ev)[0];
        const yy = x.domain().reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
        o.onPick(yy);
      });
  };

  /* -------- small overlays for section 01 layers -------- */
  Ch.miniSeries = function (el, o) {
    const { svg, w, h, m } = frame(el, o.height || 110, { l: 6, r: 6, t: 8, b: 16 });
    svg.selectAll("*").remove();
    const data = o.data.filter((d) => isFinite(d[1]));
    if (!data.length) return;
    const x = d3.scaleLinear(o.domain || d3.extent(data, (d) => d[0]), [m.l, w - m.r]);
    const y = d3.scaleLinear(d3.extent(data.map((d) => d[1]).concat([0])), [h - m.b, m.t]).nice();
    svg.append("line").attr("class", "zero").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0));
    if (o.kind === "bars") {
      const bw = Math.max(1, (w - m.l - m.r) / (x.domain()[1] - x.domain()[0] + 1) * 0.7);
      svg.selectAll(null).data(data).join("rect").attr("x", (d) => x(d[0]) - bw / 2).attr("width", bw)
        .attr("y", (d) => Math.min(y(0), y(d[1]))).attr("height", (d) => Math.max(0.5, Math.abs(y(d[1]) - y(0))))
        .attr("fill", (d) => o.color(d[1])).attr("opacity", (d) => (d[0] === o.year ? 1 : 0.5));
    } else {
      svg.append("path").datum(data).attr("fill", "none").attr("stroke", o.color()).attr("stroke-width", 1.4).attr("d", d3.line().x((d) => x(d[0])).y((d) => y(d[1])));
    }
    svg.append("line").attr("class", "marker-line").attr("x1", x(o.year)).attr("x2", x(o.year)).attr("y1", m.t).attr("y2", h - m.b);
    svg.append("text").attr("class", "axis-note").attr("x", m.l).attr("y", h - 3).text(x.domain()[0]);
    svg.append("text").attr("class", "axis-note").attr("x", w - m.r).attr("y", h - 3).attr("text-anchor", "end").text(x.domain()[1]);
  };

  /* thickness: one horizontal segment per glacier & survey period (m/yr) */
  Ch.thickness = function (el, o) {
    const rows = [...new Set(o.data.map((d) => d.name))];
    const { svg, w, h, m } = frame(el, Math.max(110, rows.length * 18 + 30), { l: 110, r: 10, t: 8, b: 18 });
    svg.selectAll("*").remove();
    const x = d3.scaleLinear(d3.extent(o.data.flatMap((d) => [d.y0, d.y1])), [m.l, w - m.r]);
    const yb = d3.scaleBand(rows, [m.t, h - m.b]).padding(0.25);
    const c = d3.scaleLinear([d3.min(o.data, (d) => d.rate), 0], [1, 0.15]).clamp(true);
    svg.selectAll(null).data(rows).join("text").attr("class", "axis-note").attr("x", m.l - 6).attr("y", (r) => yb(r) + yb.bandwidth() / 2 + 3).attr("text-anchor", "end").text((r) => (r.length > 18 ? r.slice(0, 17) + "…" : r));
    svg.selectAll(null).data(o.data).join("rect").attr("x", (d) => x(d.y0)).attr("width", (d) => Math.max(1, x(d.y1) - x(d.y0) - 1))
      .attr("y", (d) => yb(d.name)).attr("height", yb.bandwidth())
      .attr("fill", (d) => `rgba(88,208,245,${c(d.rate)})`).attr("stroke", (d) => (o.year >= d.y0 && o.year <= d.y1 ? "#fff" : "none"))
      .append("title").text((d) => `${d.name} ${d.y0}–${d.y1}: ${d.dh.toFixed(1)} m (${d.rate.toFixed(2)} m/yr)`);
    svg.append("line").attr("class", "marker-line").attr("x1", x(o.year)).attr("x2", x(o.year)).attr("y1", m.t).attr("y2", h - m.b);
    svg.append("text").attr("class", "axis-note").attr("x", m.l).attr("y", h - 4).text(x.domain()[0]);
    svg.append("text").attr("class", "axis-note").attr("x", w - m.r).attr("y", h - 4).attr("text-anchor", "end").text(x.domain()[1]);
  };

  /* total volume sparkline with reference and selected year */
  Ch.volumeSpark = function (el, o) {
    const { svg, w, h, m } = frame(el, 54, { l: 2, r: 2, t: 4, b: 4 });
    svg.selectAll("*").remove();
    const data = [...o.volume].filter(([, d]) => isFinite(d.volume)).map(([y, d]) => [y, d.volume]);
    if (!data.length) return;
    const x = d3.scaleLinear(d3.extent(data, (d) => d[0]), [m.l, w - m.r]);
    const y = d3.scaleLinear([0, d3.max(data, (d) => d[1])], [h - m.b, m.t]);
    svg.append("path").datum(data).attr("fill", "rgba(88,208,245,0.16)").attr("stroke", ICE).attr("stroke-width", 1).attr("d", d3.area().x((d) => x(d[0])).y0(h - m.b).y1((d) => y(d[1])));
    [o.ref, o.year].forEach((yy, i) => svg.append("line").attr("x1", x(yy)).attr("x2", x(yy)).attr("y1", m.t).attr("y2", h - m.b).attr("stroke", "#fff").attr("stroke-dasharray", i ? null : "2 2").attr("opacity", 0.8));
  };
})();
