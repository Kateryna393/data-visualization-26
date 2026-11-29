/* =========================================================================
   THE UNRAVELING — configuration
   -------------------------------------------------------------------------
   Everything that depends on *which* files you downloaded and *which*
   assumptions the calculations use lives here, so it can be checked and
   changed without touching the visualization code.

   Files are looked up in ./data/ in the order listed; the first file that
   exists is used. Column names are matched case-insensitively against the
   patterns; the column actually used is shown in "Method & data".
   ========================================================================= */

window.GL = window.GL || {};

GL.config = {
  dataDir: "../../data/",

  files: {
    /* GLAMOS — Swiss Glacier Mass Balance, glacier-wide, observation period
       https://doi.glamos.ch/data/massbalance/massbalance_observation.csv
       (the hydrological-year "fixdate" file works too) */
    massBalance: {
      candidates: ["massbalance_observation.csv", "massbalance_fixdate.csv"],
      required: false,
      label: "GLAMOS glacier mass balance",
      source: "GLAMOS (2025). Swiss Glacier Mass Balance, release 2025. doi:10.18750/massbalance.2025.r2025"
    },

    /* Switzerland-wide glacier ice volume per year.
       GLAMOS publishes this series as a figure (Ice Volume Evolution, and in
       the yearly Swiss Glacier Bulletin), not as a CSV. Fill in the template
       data-templates/swiss_ice_volume.csv from that source and copy it here.
       Columns: year, volume_km3 (remaining ice), volume_change_km3 (annual,
       negative = loss). Either column can be left empty. */
    nationalVolume: {
      candidates: ["swiss_ice_volume.csv"],
      label: "Swiss total glacier ice volume",
      source: "GLAMOS Ice Volume Evolution / Swiss Glacier Bulletin (transcribed by you)"
    },

    /* MeteoSwiss — Swiss temperature mean (area mean of Switzerland).
       https://data.geo.admin.ch/ch.meteoschweiz.klima/temperaturmittel-schweiz/data.zip
       Unzip, then save/rename the monthly or seasonal temperature file as
       one of these names. Monthly files are aggregated to June–August. */
    swissTemperature: {
      candidates: ["swiss_temperature.csv", "swiss_temperature.txt", "swiss_summer_temperature.csv"],
      label: "MeteoSwiss Swiss temperature mean",
      source: "MeteoSwiss. Area-mean temperatures of Switzerland. doi:10.18751/Climate/Timeseries/CHTM/1.4"
    },

    /* Global mean temperature anomaly, e.g. NASA GISTEMP "GLB.Ts+dSST.csv"
       (column J-D) or HadCRUT5 annual (column "Anomaly"). */
    globalTemperature: {
      candidates: ["global_temperature.csv", "GLB.Ts+dSST.csv"],
      label: "Global temperature anomaly",
      source: "e.g. NASA GISTEMP v4 or Met Office HadCRUT5 — name the file you used in README"
    },

    /* Swiss Federal Statistical Office (BFS/FSO) — permanent resident
       population on 31 December, per year. Template: data-templates/population.csv */
    population: {
      candidates: ["population.csv", "swiss_population.csv"],
      label: "Swiss population",
      source: "BFS / FSO — Permanent resident population (STATPOP / ESPOP)"
    },

    /* Switzerland outline as GeoJSON (WGS84 lon/lat or Swiss LV95 metres),
       e.g. swisstopo swissBOUNDARIES3D (national border) exported to GeoJSON. */
    boundary: {
      candidates: ["switzerland.geojson", "switzerland.json"],
      label: "Switzerland boundary",
      source: "swisstopo swissBOUNDARIES3D (or Natural Earth admin-0)"
    }
  },

  /* Column patterns (regular expressions, tested in order). */
  columns: {
    massBalance: {
      name:  [/glacier\s*name/i, /^name$/i],
      id:    [/glacier\s*id/i, /^id$/i, /sgi/i],
      start: [/start/i],
      end:   [/^end\s*date\s*of\s*obs/i, /end\s*date(?!.*winter)/i, /date_?end/i],
      bw:    [/winter\s*mass\s*balance/i, /^bw$/i],
      bs:    [/summer\s*mass\s*balance/i, /^bs$/i],
      ba:    [/annual\s*mass\s*balance/i, /^ba$/i],
      area:  [/^area/i, /surface\s*area/i]
    },
    /* positional fallback for GLAMOS files whose header row cannot be read */
    massBalanceFallback: { name: 0, id: 1, start: 2, end: 4, bw: 5, bs: 6, ba: 7, area: null },

    year:        [/^year$/i, /^jahr$/i, /^ann[ée]e$/i, /^yyyy$/i, /^time$/i, /^date$/i, /year/i],
    month:       [/^month$/i, /^monat$/i, /^mm$/i, /^mo$/i],
    summer:      [/^jja$/i, /summer/i, /sommer/i, /^jja/i],
    tempValue:   [/^value$/i, /temp/i, /^tm/i, /anom/i, /^t$/i, /mean/i],
    globalValue: [/^j-d$/i, /^anomaly/i, /annual/i, /^value$/i, /anom/i, /temp/i],
    volume:      [/^volume_km3$/i, /^volume/i, /remaining/i],
    volumeChange:[/^volume_change_km3$/i, /change/i, /loss/i],
    population:  [/^population$/i, /population/i, /bev[öo]lkerung/i, /^value$/i]
  },

  /* ---------------------------------------------------------------------
     Constants for WATER EQUIVALENCE — every value is documented in README.
     --------------------------------------------------------------------- */
  constants: {
    /* Density used to convert ice volume change into liquid water.
       GLAMOS converts geodetic volume change to mass with 850 kg/m³
       (Huss 2013, The Cryosphere 7, 877–887: 850 ± 60 kg/m³).
       Pure glacier ice is ~900–917 kg/m³. */
    densityKgM3: 850,
    waterDensityKgM3: 1000,
    litresPerKm3: 1e12,          // 1 km³ = 1e9 m³ = 1e12 L
    daysPerYear: 365,

    /* Per-person bases. Only "drinking" is drinking-water intake;
       the other two are shown so the difference is explicit. */
    bases: {
      drinking: {
        label: "Drinking water intake",
        short: "drinking",
        litresPerDay: 1.8,
        note: "Mean of EFSA adequate fluid intake for adult women (1.6 L) and men (2.0 L) — water drunk, excluding water in food. Adults only; children need less, so this is a simplification."
      },
      household: {
        label: "Household use",
        short: "household",
        litresPerDay: 142,
        note: "Average household drinking-water use in Switzerland (toilet, shower, kitchen, laundry): ~142 L per person per day (Canton of Valais water strategy, citing Swiss averages)."
      },
      total: {
        label: "Total public supply",
        short: "total supply",
        litresPerDay: 287,
        note: "Total public drinking-water supply per inhabitant incl. industry, trade, public use and losses: 287 L per person per day in 2022 (SVGW water statistics)."
      }
    }
  },

  /* Temperature anomaly reference period (used if the file holds absolute
     temperatures). If fewer than minRefYears are present, the mean of the
     whole series is used instead — the panel says which. */
  tempReference: { from: 1991, to: 2020, minRefYears: 20 },

  /* Strand system */
  strands: {
    pool: 2600,        // total strands drawn (includes reserve for ice gain)
    baseline: 2200,    // strands representing the first year of the record
    lossShare: 0.92    // largest loss in the data removes this share of the baseline
  },

  playIntervalMs: 650
};
