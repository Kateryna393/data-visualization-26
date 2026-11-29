/* =========================================================================
   THE UNRAVELING — data layers (strips under the main view) and the
   temperature ↔ mass balance relation plot in the side panel.
   Strips share the timeline's x-scale so years line up exactly.
   ========================================================================= */

(function () {
  const L = (GL.layers = {});
  const fmt = (v, d = 1, sign = true) => (isFinite(v) ? (sign && v > 0 ? "+" : "") + d3.format(`,.${d}f`)(v) : "—");

  /* strip definitions: series is Map year -> value */
  L.renderStrips = function (container, defs, x, year, onPick) {
    const root = d3.select(container);
    const rows = root.selectAll(".strip").data(defs, (d) => d.key);
    rows.exit().remove();
    const enter = rows.enter().append("div").attr("class", "strip");
    enter.append("div").attr("class", "strip-label");
    const svgE = enter.append("svg");
    svgE.append("g").attr("class", "marks");
    svgE.append("line").attr("class", "zero axis-line");
    svgE.append("line").attr("class", "cursor tick-line");
    svgE.append("rect").attr("class", "hit").attr("fill", "transparent");
    enter.append("div").attr("class", "strip-value");
    const all = enter.merge(rows).order();

    all.each(function (def) {
      const row = d3.select(this);
      row.select(".strip-label").html(def.label);
      const svg = row.select("svg");
      const w = svg.node().getBoundingClientRect().width || 600;
      const h = 58, pad = 7;
      const vals = [...def.series].filter(([yy]) => yy >= x.domain()[0] && yy <= x.domain()[1]);
      const ext = d3.extent(vals, (d) => d[1]);
      const m = Math.max(Math.abs(ext[0] || 0), Math.abs(ext[1] || 0)) || 1;
      const y = d3.scaleLinear([-m, m], [h - pad, pad]);
      const bw = Math.max(1, Math.min(8, (x(x.domain()[0] + 1) - x(x.domain()[0])) * 0.72));
      svg.select(".zero").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", y(0)).attr("y2", y(0));

      const g = svg.select(".marks");
      if (def.kind === "bars") {
        const bars = g.selectAll("rect").data(vals, (d) => d[0]);
        bars.exit().remove();
        bars.enter().append("rect").merge(bars)
          .attr("x", (d) => x(d[0]) - bw / 2).attr("width", bw)
          .attr("y", (d) => Math.min(y(0), y(d[1]))).attr("height", (d) => Math.max(0.5, Math.abs(y(d[1]) - y(0))))
          .attr("fill", (d) => def.color(d[1]))
          .attr("opacity", (d) => (d[0] === year ? 1 : 0.55));
        g.selectAll("path").remove();
      } else {
        g.selectAll("rect").remove();
        const line = d3.line().defined((d) => isFinite(d[1])).x((d) => x(d[0])).y((d) => y(d[1]));
        g.selectAll("path").data([vals]).join("path").attr("d", line).attr("fill", "none").attr("stroke", "#15181c").attr("stroke-width", 1);
        g.selectAll("circle").data(vals.filter((d) => d[0] === year)).join("circle").attr("cx", (d) => x(d[0])).attr("cy", (d) => y(d[1])).attr("r", 3).attr("fill", "#15181c");
      }
      if (def.kind === "bars") g.selectAll("circle").remove();

      svg.select(".cursor").attr("x1", x(year)).attr("x2", x(year)).attr("y1", 2).attr("y2", h - 2).attr("opacity", 0.6);
      svg.select(".hit").attr("x", x.range()[0] - 6).attr("width", Math.max(0, x.range()[1] - x.range()[0] + 12)).attr("height", h)
        .on("click", (ev) => onPick(Math.round(x.invert(d3.pointer(ev)[0]))));

      const v = def.series.get(year);
      row.select(".strip-value").html(isFinite(v) ? `${def.format(v)}<small>${def.unit}</small>` : `<span>—</span><small>no data ${year}</small>`);
    });
  };

  /* Scatter: x = temperature anomaly, y = annual mass balance */
  L.renderRelation = function (svgEl, points, year, xLabel, color) {
    const svg = d3.select(svgEl);
    const w = svgEl.getBoundingClientRect().width || 280, h = 170;
    const m = { l: 34, r: 6, t: 8, b: 26 };
    const x = d3.scaleLinear(d3.extent(points, (d) => d.t), [m.l, w - m.r]).nice();
    const y = d3.scaleLinear(d3.extent(points.map((d) => d.mb).concat([0])), [h - m.b, m.t]).nice();

    svg.selectAll("*").remove();
    const ax = svg.append("g");
    ax.append("line").attr("class", "axis-line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0));
    ax.append("line").attr("class", "axis-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", h - m.b).attr("stroke-dasharray", "2 3");
    x.ticks(4).forEach((t) => ax.append("text").attr("x", x(t)).attr("y", h - m.b + 13).attr("text-anchor", "middle").text((t > 0 ? "+" : "") + t));
    y.ticks(4).forEach((t) => ax.append("text").attr("x", m.l - 5).attr("y", y(t) + 3).attr("text-anchor", "end").text(d3.format("~s")(t)));
    ax.append("text").attr("x", w - m.r).attr("y", h - 2).attr("text-anchor", "end").text(xLabel);
    ax.append("text").attr("x", m.l - 30).attr("y", m.t - 0).attr("text-anchor", "start").text("mm w.e.");

    svg.append("g").selectAll("circle").data(points).join("circle")
      .attr("cx", (d) => x(d.t)).attr("cy", (d) => y(d.mb)).attr("r", (d) => (d.y === year ? 4.5 : 2.2))
      .attr("fill", (d) => (d.y === year ? color(d.t) : "none"))
      .attr("stroke", (d) => color(d.t)).attr("stroke-width", (d) => (d.y === year ? 1.5 : 0.9))
      .attr("opacity", (d) => (d.y === year ? 1 : 0.75));

    // least-squares line, only as a visual guide (reported with r)
    const n = points.length;
    if (n >= 5) {
      const mx = d3.mean(points, (d) => d.t), my = d3.mean(points, (d) => d.mb);
      const sxy = d3.sum(points, (d) => (d.t - mx) * (d.mb - my)), sxx = d3.sum(points, (d) => (d.t - mx) ** 2), syy = d3.sum(points, (d) => (d.mb - my) ** 2);
      const b = sxy / sxx, a = my - b * mx;
      const [x0, x1] = x.domain();
      svg.append("line").attr("x1", x(x0)).attr("x2", x(x1)).attr("y1", y(a + b * x0)).attr("y2", y(a + b * x1)).attr("stroke", "#15181c").attr("stroke-width", 0.8).attr("opacity", 0.6);
      return { r: sxy / Math.sqrt(sxx * syy), slope: b, n };
    }
    return { r: NaN, n };
  };

  L.fmt = fmt;
})();
