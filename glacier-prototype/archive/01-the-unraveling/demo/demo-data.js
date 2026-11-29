/* =========================================================================
   SYNTHETIC PREVIEW DATA — NOT REAL DATA
   -------------------------------------------------------------------------
   Generated in the browser with a fixed random seed so the interface can be
   tested before the real datasets are placed in ./data/.
   - Values are invented. Glacier names are deliberately fictional.
   - The files are written in the same layouts as the real downloads, so the
     preview also exercises the real parsers.
   - Never cite, screenshot or present these numbers as findings.
   ========================================================================= */

window.GL = window.GL || {};

GL.makeSyntheticSources = function () {
  let seed = 20261125;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

  const Y0 = 1950, Y1 = 2025;
  const years = d3.range(Y0, Y1 + 1);

  // synthetic Swiss summer anomaly: slow warming trend + noise
  const summer = new Map(years.map((y) => [y, -0.8 + Math.max(0, y - 1980) * 0.055 + gauss() * 0.7]));

  /* --- Swiss temperature: monthly, whitespace-separated, comment header --- */
  let t = "# SYNTHETIC PREVIEW — NOT REAL DATA\n# layout imitates a monthly area-mean file\nyear month temperature\n";
  years.forEach((y) => {
    for (let m = 1; m <= 12; m++) {
      const clim = 5.5 + 9.5 * Math.sin(((m - 4) / 12) * 2 * Math.PI);
      const v = clim + (m >= 6 && m <= 8 ? summer.get(y) : -0.5 + Math.max(0, y - 1980) * 0.045 + gauss() * 1.1);
      t += `${y} ${m} ${v.toFixed(2)}\n`;
    }
  });

  /* --- Global anomaly: GISTEMP-like layout --- */
  let g = "SYNTHETIC PREVIEW — NOT REAL DATA\nYear,J-D\n";
  years.forEach((y) => (g += `${y},${(-0.05 + Math.max(0, y - 1970) * 0.019 + gauss() * 0.08).toFixed(2)}\n`));

  /* --- Glacier mass balance: GLAMOS-like ragged layout --- */
  const names = ["Demo glacier A", "Demo glacier B", "Demo glacier C", "Demo glacier D", "Demo glacier E", "Demo glacier F"];
  let mb = "# SYNTHETIC PREVIEW — NOT REAL DATA\n# layout imitates GLAMOS massbalance_observation.csv\n\n";
  mb += "glacier name,glacier id,start date of observation,end date of winter observation,end date of observation,winter mass balance,summer mass balance,annual mass balance,equilibrium line altitude,accumulation area ratio,area,observer\n";
  mb += "-,-,yyyy-mm-dd,yyyy-mm-dd,yyyy-mm-dd,mm w.e.,mm w.e.,mm w.e.,m a.s.l.,%,km2,-\n";
  const mbByYear = new Map();
  names.forEach((n, i) => {
    const start = [1955, 1950, 1962, 1980, 1993, 2006][i];
    const sens = 0.8 + rnd() * 0.6;
    let area = [16, 9, 4.2, 2.6, 1.1, 0.4][i] * (1 + rnd() * 0.2);
    years.filter((y) => y >= start).forEach((y) => {
      if (i === 3 && y >= 1998 && y <= 2002) return; // a deliberate data gap
      const bw = 1300 + gauss() * 280;
      const bs = -(1650 + summer.get(y) * 520 * sens + gauss() * 260);
      const ba = Math.round(bw + bs);
      area = Math.max(0.05, area * (1 + ba / 1000 / 120));
      if (!mbByYear.has(y)) mbByYear.set(y, []);
      mbByYear.get(y).push({ ba, area });
      mb += `${n},DEMO-${i + 1},${y - 1}-10-01,${y}-04-25,${y}-09-${20 + (i % 9)},${Math.round(bw)},${Math.round(bs)},${ba},${Math.round(2900 - ba / 4)},${Math.max(0, Math.round(55 + ba / 40))},${area.toFixed(3)},"observer, synthetic"\n`;
    });
  });

  /* --- National volume: template layout --- */
  let v = "year,volume_km3,volume_change_km3,source_note\n";
  let vol = 118;
  years.forEach((y) => {
    const ch = -(0.35 + Math.max(0, summer.get(y)) * 1.15 + gauss() * 0.35);
    const change = y === Y0 ? NaN : ch;
    if (y !== Y0) vol += change;
    v += `${y},${vol.toFixed(2)},${isFinite(change) ? change.toFixed(3) : ""},SYNTHETIC — not real\n`;
  });

  /* --- Population: template layout --- */
  let p = "year,population,source\n";
  years.forEach((y) => (p += `${y},${Math.round(4.7e6 + (y - 1950) * 5.3e4 + Math.max(0, y - 2000) * 1.6e4)},SYNTHETIC — not real\n`));

  /* --- Very rough, hand-traced outline for preview only (lon/lat) --- */
  const outline = [
    [5.96, 46.13], [6.12, 46.31], [6.07, 46.47], [6.43, 46.77], [6.46, 46.96], [6.92, 47.26], [6.99, 47.45], [7.17, 47.49],
    [7.53, 47.47], [7.59, 47.59], [8.15, 47.6], [8.43, 47.57], [8.57, 47.81], [8.8, 47.7], [9.04, 47.68], [9.57, 47.54],
    [9.67, 47.38], [9.47, 47.18], [9.53, 47.05], [9.88, 46.94], [10.13, 46.85], [10.39, 47.0], [10.49, 46.86], [10.45, 46.54],
    [10.16, 46.62], [10.08, 46.42], [10.17, 46.25], [9.94, 46.31], [9.68, 46.3], [9.47, 46.5], [9.26, 46.44], [9.27, 46.25],
    [9.0, 46.05], [9.07, 45.88], [8.96, 45.83], [8.85, 45.98], [8.72, 46.12], [8.43, 46.25], [8.45, 46.46], [8.31, 46.41],
    [8.08, 46.26], [7.86, 45.92], [7.56, 45.98], [7.04, 45.93], [6.84, 46.13], [6.79, 46.41], [6.52, 46.45], [6.24, 46.3],
    [5.96, 46.13]
  ];
  const boundary = JSON.stringify({ type: "Feature", properties: { note: "SYNTHETIC PREVIEW — rough hand-traced outline, not a real boundary" }, geometry: { type: "Polygon", coordinates: [outline] } });

  return { massBalance: mb, nationalVolume: v, swissTemperature: t, globalTemperature: g, population: p, boundary };
};
