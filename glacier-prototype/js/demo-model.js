/* =========================================================================
   DEMO DATA — random values for visual development only.
   Seeded so it is the same on every load. Replace with GLAMOS / MeteoSwiss
   files (see README) before drawing any conclusion.

   Data model the page expects (a real-data loader must return the same):
   {
     years:   [1900 … 2025],
     volume:  Map(year → { volume: km³, change: km³ })        Switzerland total
     mb:      Map(year → { ba, bw, bs })                       m w.e. (annual, winter, summer)
     swiss:   Map(year → { anom })                             °C, Jun–Aug vs 1991–2020
     global:  Map(year → { anom })                             °C, Jun–Aug vs 1991–2020
     glaciers:[{ ...GL.swiss.glaciers[i], vol: Map(year → km³), mb: Map(year → m w.e.) }]
   }
   ========================================================================= */

window.GL = window.GL || {};

GL.makeDemoModel = function () {
  let seed = 20261125;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const Y0 = 1900, Y1 = 2025, years = d3.range(Y0, Y1 + 1);

  // summer anomalies vs 1991–2020 (°C)
  const swissRaw = years.map((y) => -1.15 + 0.004 * (y - 1900) + 0.045 * Math.max(0, y - 1980) + (y > 1940 && y < 1952 ? 0.5 : 0) + gauss() * 0.62);
  const globRaw = years.map((y) => -0.75 + 0.0035 * (y - 1900) + 0.019 * Math.max(0, y - 1975) + gauss() * 0.08);
  const rebase = (arr) => { const ref = arr.filter((_, i) => years[i] >= 1991 && years[i] <= 2020); const m = d3.mean(ref); return arr.map((v) => v - m); };
  const swiss = rebase(swissRaw), glob = rebase(globRaw);

  // national mass balance (m w.e.) driven by summer heat
  const mb = new Map();
  years.forEach((y, i) => {
    const bw = 1.25 + gauss() * 0.28;
    const bs = -(2.0 + 0.62 * swiss[i] + gauss() * 0.24);
    mb.set(y, { ba: bw + bs, bw, bs });
  });

  // national volume (km³): compounded from mass balance (always positive)
  const volume = new Map();
  const V0 = 128 + rnd() * 8;
  let v = V0;
  years.forEach((y, i) => { if (i > 0) v *= 1 + 0.0105 * mb.get(y).ba; volume.set(y, { volume: v }); });
  volume.forEach((d, y) => { const p = volume.get(y - 1); d.change = p ? d.volume - p.volume : NaN; });

  // per glacier: share of national volume with individual sensitivity
  const glaciers = GL.swiss.glaciers.map((g) => {
    const sens = 0.75 + rnd() * 0.6;              // >1 loses faster than the average
    const share = g.size;
    const vol = new Map();
    years.forEach((y) => {
      const nf = volume.get(y).volume / V0;        // national remaining fraction
      const f = Math.max(0.02, Math.pow(Math.max(0.001, nf), sens));
      vol.set(y, share * f);
    });
    // per-glacier annual mass balance
    const gmb = new Map(years.map((y, i) => [y, mb.get(y).ba * (0.8 + sens * 0.3) + gauss() * 0.25]));
    return { ...g, sens, vol, mb: gmb };
  });
  // scale glacier volumes so that named glaciers ≈ 55 % of the national ice in 1900
  const sum0 = d3.sum(glaciers, (g) => g.vol.get(Y0));
  glaciers.forEach((g) => g.vol.forEach((val, y) => g.vol.set(y, (val / sum0) * V0 * 0.55 * (g.named ? 1 : 0.6))));

  return {
    demo: true, years,
    volume,
    swiss: new Map(years.map((y, i) => [y, { anom: swiss[i] }])),
    global: new Map(years.map((y, i) => [y, { anom: glob[i] }])),
    mb, glaciers
  };
};
