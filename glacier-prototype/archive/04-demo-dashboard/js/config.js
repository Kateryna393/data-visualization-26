/* =========================================================================
   THE UNSEEN — configuration
   File names, column patterns and every constant used in a calculation.
   Change values here, not in the visualization code.
   ========================================================================= */

window.GL = window.GL || {};

GL.config = {
  dataDir: "data/",

  files: {
    /* GLAMOS — Swisswide Glacier Mass Balance (all ~1400 Swiss glaciers,
       extrapolated from ~20 measured glaciers). Unzip the release and save
       the Switzerland-total table under one of these names.
       https://doi.glamos.ch/data/massbalance_swisswide/  (CC BY 4.0)
       Fallback: a hand-made swiss_ice_volume.csv (year, volume_km3, …). */
    swisswide: {
      candidates: ["massbalance_swisswide.csv", "swisswide.csv", "swiss_ice_volume.csv"],
      label: "GLAMOS Swisswide glacier volume & mass balance",
      source: "GLAMOS (2024/2025). Swisswide Glacier Mass Balance. doi:10.18750/massbalance.swisswide"
    },
    /* GLAMOS — glacier-wide mass balance of individual monitored glaciers
       (winter, summer, annual). */
    massBalance: {
      candidates: ["massbalance_observation.csv", "massbalance_fixdate.csv"],
      label: "GLAMOS glacier mass balance (monitored glaciers)",
      source: "GLAMOS (2025). Swiss Glacier Mass Balance, release 2025. doi:10.18750/massbalance.2025.r2025"
    },
    /* GLAMOS — geodetic volume change, incl. mean thickness change, per glacier & period */
    volumeChange: {
      candidates: ["volumechange.csv", "volume_change.csv"],
      label: "GLAMOS glacier volume change (thickness)",
      source: "GLAMOS (2025). Swiss Glacier Volume Change, release 2025. doi:10.18750/volumechange.2025.r2025"
    },
    /* MeteoSwiss — Swiss temperature mean (monthly or seasonal) */
    swissTemperature: {
      candidates: ["swiss_temperature.csv", "swiss_temperature.txt", "swiss_summer_temperature.csv"],
      label: "MeteoSwiss Swiss temperature mean",
      source: "MeteoSwiss. Area-mean temperatures of Switzerland. doi:10.18751/Climate/Timeseries/CHTM/1.4"
    },
    /* Global temperature: NASA GISTEMP GLB.Ts+dSST.csv (has a JJA column), or a
       monthly Copernicus ERA5 / HadCRUT5 file (aggregated to June–August) */
    globalTemperature: {
      candidates: ["global_temperature.csv", "GLB.Ts+dSST.csv"],
      label: "Global temperature anomaly",
      source: "NASA GISTEMP v4 (or Copernicus ERA5) — name the file you used in README"
    },
    /* Switzerland national boundary, GeoJSON (WGS84 or LV95) */
    boundary: {
      candidates: ["switzerland.geojson", "switzerland.json"],
      label: "Switzerland boundary",
      source: "swisstopo swissBOUNDARIES3D (or Natural Earth admin-0)"
    }
  },

  columns: {
    year: [/^year$/i, /^jahr$/i, /hydro.*year/i, /^yyyy$/i, /^time$/i, /^date$/i, /year/i, /^end/i],
    month: [/^month$/i, /^monat$/i, /^mm$/i, /^mo$/i],
    region: [/region|catchment|basin|area_?name|einzugsgebiet|^name$/i],
    swissTotalRegion: /^(ch|switzerland|swiss|schweiz|suisse|svizzera|all|total|all glaciers|alle)/i,
    volume: [/^volume_km3$/i, /^volume(?!.*change)/i, /^ice\s*volume/i, /^v$/i],
    volumeChange: [/^volume_change_km3$/i, /volume\s*change/i, /^dv/i],
    massBalance: [/annual\s*mass\s*balance/i, /mass\s*balance/i, /^ba$/i, /^b$/i, /^mb/i],
    area: [/^area/i],
    summer: [/^jja$/i, /summer/i, /sommer/i],
    tempValue: [/^value$/i, /temp/i, /^tm/i, /anom/i, /^t$/i, /mean/i],
    mbGlacier: {
      name: [/glacier\s*name/i, /^name$/i],
      id: [/glacier\s*id/i, /^id$/i, /sgi/i],
      start: [/start/i],
      end: [/^end\s*date\s*of\s*obs/i, /end\s*date(?!.*winter)/i, /date_?end/i],
      bw: [/winter\s*mass\s*balance/i, /^bw$/i],
      bs: [/summer\s*mass\s*balance/i, /^bs$/i],
      ba: [/annual\s*mass\s*balance/i, /^ba$/i],
      area: [/^area/i]
    },
    mbGlacierFallback: { name: 0, id: 1, start: 2, end: 4, bw: 5, bs: 6, ba: 7, area: null },
    volChange: {
      name: [/glacier\s*name/i, /^name$/i],
      id: [/glacier\s*id/i, /^id$/i],
      start: [/start|date.*0|date_?from/i],
      end: [/end|date.*1|date_?to/i],
      thickness: [/thickness/i, /^dh/i],
      volume: [/volume\s*change/i, /^dv/i]
    }
  },

  constants: {
    /* Brief: water equivalent = lost ice volume × 0.9 (ice ≈ 900 kg/m³).
       GLAMOS itself uses 850 kg/m³ for geodetic volume change → ~6 % less. */
    iceToWater: 0.9,

    /* Fixed annual reference: public water supply of Switzerland.
       SVGW Wasserstatistik, operating year 2022: 931 million m³ of drinking
       and service water supplied, of which ~12 million m³ service water
       without drinking-water quality. One Switzerland layer = this volume. */
    supply: {
      km3: 0.931,
      year: 2022,
      label: "public water supply 2022",
      source: "SVGW Wasserstatistik, operating year 2022 (media release 28 Feb 2024): 931 million m³, incl. ~12 million m³ service water"
    },

    /* For the water pop-up (fixed references, see README):
       BFS: permanent resident population on 31 Dec 2022 = 8 815 400.
       BFE lake statistics: total volume (million m³). */
    population2022: 8815400,
    lakes: [
      { name: "Lake Zurich", km3: 3.9 },
      { name: "Lake Thun", km3: 6.5 },
      { name: "Lake Lucerne", km3: 11.8 },
      { name: "Lake Geneva", km3: 89.9 }
    ],
    bathtubLitres: 150,   // assumption for the per-person picture

    /* one reference period for BOTH temperature series */
    tempReference: { from: 1991, to: 2020, minYears: 20 }
  },

  stack: { perTower: 10, maxLayersDrawn: 400 },
  playIntervalMs: 520
};
