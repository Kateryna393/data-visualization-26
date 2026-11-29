/* =========================================================================
   SYNTHETIC PREVIEW DATA — NOT REAL DATA
   Invented with a fixed random seed so the interface can be tested before
   the real files are in ./data/. Written in the same layouts as the real
   downloads, so the preview also exercises the real parsers.
   Glacier names are fictional. Never present these numbers as findings.
   ========================================================================= */

window.GL = window.GL || {};

GL.makeSyntheticSources = function () {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const Y0 = 1950, Y1 = 2025, years = d3.range(Y0, Y1 + 1);

  const swissJJA = new Map(years.map((y) => [y, 14.6 + Math.max(0, y - 1982) * 0.042 + gauss() * 0.75]));
  const globalJJA = new Map(years.map((y) => [y, 0.0 + Math.max(0, y - 1970) * 0.019 + gauss() * 0.07]));

  // MeteoSwiss-like: monthly, whitespace separated
  let t = "# SYNTHETIC PREVIEW — NOT REAL DATA\nyear month temperature\n";
  years.forEach((y) => { for (let m = 1; m <= 12; m++) t += `${y} ${m} ${(m >= 6 && m <= 8 ? swissJJA.get(y) + (m - 7) * 0.6 : 5 + 9 * Math.sin(((m - 4) / 12) * 2 * Math.PI) + gauss()).toFixed(2)}\n`; });

  // GISTEMP-like: one title line, header with seasonal columns
  let g = "SYNTHETIC PREVIEW — NOT REAL DATA (layout imitates GLB.Ts+dSST.csv)\nYear,Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec,J-D,D-N,DJF,MAM,JJA,SON\n";
  years.forEach((y) => { const v = globalJJA.get(y); g += `${y},${Array(12).fill((v + gauss() * 0.05).toFixed(2)).join(",")},${v.toFixed(2)},***,${v.toFixed(2)},${v.toFixed(2)},${v.toFixed(2)},${v.toFixed(2)}\n`; });

  // GLAMOS-like per-glacier mass balance (mm w.e.)
  const names = ["Demo glacier A", "Demo glacier B", "Demo glacier C", "Demo glacier D", "Demo glacier E"];
  let mb = "# SYNTHETIC PREVIEW — NOT REAL DATA\n\nglacier name,glacier id,start date of observation,end date of winter observation,end date of observation,winter mass balance,summer mass balance,annual mass balance,area,observer\n-,-,yyyy-mm-dd,yyyy-mm-dd,yyyy-mm-dd,mm w.e.,mm w.e.,mm w.e.,km2,-\n";
  const meanBa = new Map();
  names.forEach((n, i) => {
    const start = [1950, 1955, 1966, 1980, 1995][i];
    years.filter((y) => y >= start).forEach((y) => {
      if (i === 3 && y >= 1998 && y <= 2001) return;
      const bw = 1350 + gauss() * 300, bs = -(1750 + (swissJJA.get(y) - 15) * 600 + gauss() * 250), ba = Math.round(bw + bs);
      if (!meanBa.has(y)) meanBa.set(y, []); meanBa.get(y).push(ba);
      mb += `${n},DEMO-${i + 1},${y - 1}-10-01,${y}-04-28,${y}-09-24,${Math.round(bw)},${Math.round(bs)},${ba},${(6 - i).toFixed(2)},"synthetic, observer"\n`;
    });
  });

  // Swisswide-like: long format with regions (tests region filtering)
  let sw = "# SYNTHETIC PREVIEW — NOT REAL DATA\nyear,region,ice volume (km3),mass balance (m w.e.),area (km2)\n";
  let vol = 132, area = 1300;
  d3.range(1980, Y1 + 1).forEach((y) => {
    const m = meanBa.get(y); const b = (m ? d3.mean(m) : -800) / 1000 * (0.9 + gauss() * 0.05);
    vol = Math.max(5, vol + (b * area) / 1000 / 0.9);  // m w.e. × km² → km³ ice (approx)
    area *= 1 + b / 200;
    sw += `${y},Switzerland,${vol.toFixed(2)},${b.toFixed(2)},${area.toFixed(0)}\n`;
    sw += `${y},Rhone (demo),${(vol * 0.4).toFixed(2)},${(b * 1.05).toFixed(2)},${(area * 0.4).toFixed(0)}\n`;
  });

  // GLAMOS-like volume change with thickness
  let vc = "# SYNTHETIC PREVIEW — NOT REAL DATA\nglacier name,glacier id,date start,date end,area start,area end,volume change,mean thickness change\n-,-,yyyy-mm-dd,yyyy-mm-dd,km2,km2,km3,m\n";
  names.forEach((n, i) => {
    [[1980, 1999], [1999, 2010], [2010, 2017], [2017, 2023]].forEach(([a, b]) => {
      const rate = -(0.25 + (a - 1980) * 0.022 + rnd() * 0.3) * (1 + i * 0.12);
      vc += `${n},DEMO-${i + 1},${a}-09-01,${b}-09-01,${(6 - i).toFixed(2)},${(5.6 - i).toFixed(2)},${(rate * (b - a) * (6 - i) / 1000).toFixed(4)},${(rate * (b - a)).toFixed(2)}\n`;
    });
  });

  // rough hand-traced outline (preview only)
  const outline = [[5.96,46.13],[6.12,46.31],[6.07,46.47],[6.43,46.77],[6.46,46.96],[6.92,47.26],[6.99,47.45],[7.17,47.49],[7.53,47.47],[7.59,47.59],[8.15,47.6],[8.43,47.57],[8.57,47.81],[8.8,47.7],[9.04,47.68],[9.57,47.54],[9.67,47.38],[9.47,47.18],[9.53,47.05],[9.88,46.94],[10.13,46.85],[10.39,47.0],[10.49,46.86],[10.45,46.54],[10.16,46.62],[10.08,46.42],[10.17,46.25],[9.94,46.31],[9.68,46.3],[9.47,46.5],[9.26,46.44],[9.27,46.25],[9.0,46.05],[9.07,45.88],[8.96,45.83],[8.85,45.98],[8.72,46.12],[8.43,46.25],[8.45,46.46],[8.31,46.41],[8.08,46.26],[7.86,45.92],[7.56,45.98],[7.04,45.93],[6.84,46.13],[6.79,46.41],[6.52,46.45],[6.24,46.3],[5.96,46.13]];
  const boundary = JSON.stringify({ type: "Feature", properties: { note: "SYNTHETIC PREVIEW — rough hand-traced outline" }, geometry: { type: "Polygon", coordinates: [outline] } });

  return { swisswide: sw, massBalance: mb, volumeChange: vc, swissTemperature: t, globalTemperature: g, boundary };
};
