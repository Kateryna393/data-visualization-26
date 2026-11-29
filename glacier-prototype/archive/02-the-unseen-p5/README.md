# Prototype Specification: Swiss Glaciers — THE UNSEEN · Glacier X-Ray

## General

- **Project:** An experimental "scientific X-ray instrument" about Swiss glacier loss: how much ice is gone, what that volume means at a human scale, and the summer heat behind it. One continuous scrolling page:
  1. **01 The Disappearing Ice:** an interactive 3D X-ray glacier (p5.js WEBGL), ice-loss indicators and data layers.
  2. **02 The Missing Years:** the lost ice as stacked 3D Switzerland layers. One layer = one year of Switzerland's public water supply.
  3. **03 The Rising Heat:** Swiss and global summer temperature anomalies, plus annual / seasonal glacier mass balance (D3).
  4. **04 Data & Methodology:** live data status, formulas, constants, limitations and sources.
- **Technology:** plain HTML, CSS and JavaScript; **p5.js (WEBGL, instance mode)** for both 3D scenes; **D3.js v7** for charts, the timeline and the GeoJSON projection. No build tools. Libraries are kept locally in `lib/`, so the page works offline and on GitHub Pages.
- **Data:** All data files are in the `data/` folder. Use only this data; do not invent values. Measured, estimated and symbolic information are labelled as such.

## How this specification is organized

- Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …).
- Each screen folder contains a `README.md` with the description of that screen, plus one or more photos of the paper prototype.
- **All images in a screen folder belong to that screen.** `screen.jpg` is the main photo; additional photos show other states of the same screen (e.g. `state_no-data.jpg`).

> The screen folders still contain the template placeholders. Replace them with the paper prototype for THE UNSEEN.
> The previous concept ("The Unraveling", light editorial version) is preserved and still runs at `archive/01-the-unraveling/`.

---

## Run it

1. Put **`p5.min.js`** (p5.js v1.x, from https://p5js.org/download) into `glacier-prototype/lib/`. `d3.min.js` is already there.
2. In VS Code, right-click `glacier-prototype/index.html` → **Open with Live Server**. Opening the file directly from disk does not work, because browsers block the data requests.
3. **No data yet?** Section 01 lists the missing files and offers **Preview with synthetic data** (or open `index.html?preview=synthetic`). That mode uses invented numbers, fictional glacier names and a rough hand-drawn outline, with a red banner and a watermark. Never use it as a finding.

GitHub Pages: everything is static. With Pages on `main`, the page is at `https://<user>.github.io/data-visualization-26/glacier-prototype/`.

### Controls
| Where | Control |
|---|---|
| Timeline (fixed at the bottom, drives every section) | drag / click the track · ‹ › previous/next · ▶ play/pause · keyboard ← → (Shift ±10), Home/End, Space · **Baseline** = reference year for all cumulative values |
| 01 Glacier | drag to rotate · Ctrl/⌘ + scroll or + / − to zoom · ⟲ reset · **3D / 2D** toggle (2D = orthographic plan view) |
| 01 Data layers | Volume (default) · Thickness · Mass Balance · Temperature. These open an overlay. A layer whose dataset is missing says so instead of drawing anything. |
| 02 Missing years | "Since baseline" vs "In year only" · drag to rotate the stack · hover or ↑ ↓ on the layer list to lift out and inspect a single layer |
| 03 Charts | hover for values, click to select a year · Annual / Winter & summer toggle |

---

## Data to put in `data/` (originals stay untouched)

| File | Source | Used for |
|---|---|---|
| `massbalance_swisswide.csv` | **GLAMOS Swisswide Glacier Mass Balance** (doi.glamos.ch → massbalance_swisswide, CC BY 4.0). Unzip the release and save the Switzerland-total table under this name. A table with regions is fine: the row matching "Switzerland/CH/total" is picked. | Remaining volume, cumulative and annual loss, the glacier X-ray volume, Missing Years, annual mass balance |
| `massbalance_observation.csv` (or `massbalance_fixdate.csv`) | GLAMOS Swiss Glacier Mass Balance, glacier-wide | Winter & summer mass balance, fallback annual mass balance (mean of monitored glaciers) |
| `volumechange.csv` | GLAMOS Swiss Glacier Volume Change | Thickness layer: mean thickness change per glacier and survey period |
| `swiss_temperature.csv` / `.txt` | MeteoSwiss Swiss temperature mean, monthly (`data.geo.admin.ch/ch.meteoschweiz.klima/temperaturmittel-schweiz/data.zip`) | Swiss summer curve, temperature layer |
| `global_temperature.csv` or `GLB.Ts+dSST.csv` | NASA GISTEMP v4 (has a JJA column), or a monthly Copernicus ERA5 file | Global summer curve |
| `switzerland.geojson` | e.g. swisstopo swissBOUNDARIES3D national border as GeoJSON (WGS84 or LV95) | Stacked Switzerland layers |

File names and column patterns can be changed in `js/config.js`. After adding files, check **section 04 → Data status**. It shows which columns, units, regions and years were actually read. The readers follow the published GLAMOS / MeteoSwiss / GISTEMP layouts, but they have only been tested on synthetic files so far.

**Current status (25 Nov 2026):** `data/` contains only its README → the page runs in synthetic preview until the files are added.

---

## Methodology (summary — the full text is in section 04 of the page)

**Glacier X-ray (symbolic shape, data-driven amount).**
- The mountain and the ice outline are procedural. No historical glacier geometry or spatial thickness is used, and none is invented.
- Each grid point carries an ice "potential" P (high in high, concave basins). Thickness = max(0, P − c). The threshold c is solved exactly so that drawn volume ÷ first-year drawn volume = GLAMOS volume(year) ÷ volume(first year).
- The terrain never changes.
- White outline = baseline extent. Hatched veil = ice lost since the baseline. Bright margin = current edge.
- Air temperature is **not** used to colour the ice.

**Indicators.**
- Remaining volume (km³).
- Cumulative loss = V(baseline) − V(year), also as a % of V(baseline).
- Annual change = V(year) − V(year − 1), or the published change.
- Annual mass balance in m w.e.: Swisswide if available, otherwise the mean of monitored glaciers, labelled.

**The Missing Years.**
```
water equivalent (km³) = lost ice volume (km³) × 0.9
equivalent years       = water equivalent ÷ 0.931 km³ per year
```
- 0.9 = ice-to-water factor from the brief (ice ≈ 900 kg/m³). GLAMOS uses 850 kg/m³ for geodetic volume change, which gives ~6 % less water.
- 0.931 km³ per year = **fixed reference**: SVGW water statistics, operating year **2022**. 931 million m³ of drinking and service water were supplied, of which ~12 million m³ was service water without drinking-water quality.
- Layers: one full layer = one year; a remainder is a proportionally thinner layer; layers are stacked in groups of 10.
- A comparison of equal volumes only. Meltwater is not drinking water, and these are not "lost years" of future supply.

**The Rising Heat.**
- Both curves are June–August means, each re-baselined to **1991–2020** by subtracting its own mean over that period. GISTEMP is published against 1951–1980; MeteoSwiss values are absolute.
- Mass balance bars: positive = accumulation, negative = net loss, with a zero line. "Winter & summer" shows the mean of glaciers measured each year.

**Limitations.**
- Swisswide volumes are GLAMOS extrapolations from ~20 measured glaciers.
- Nothing is interpolated here; gaps stay gaps.
- Thickness is per glacier, not spatial.

## File structure
```
glacier-prototype/
├── index.html            four sections + fixed timeline
├── style.css             X-ray visual system
├── script.js             controller: state, indicators, timeline, section 02/03/04
├── js/config.js          file names, column patterns, constants (0.9, 0.931 km³ / 2022, 1991–2020)
├── js/data.js            tolerant parsers (Swisswide, per-glacier MB, volume change, JJA temps, GeoJSON)
├── js/glacier3d.js       p5 WEBGL X-ray glacier (terrain + shader-driven ice)
├── js/stack3d.js         p5 WEBGL stacked Switzerland layers
├── js/charts.js          D3 charts (temperature, mass balance, overlays, sparkline)
├── demo/demo-data.js     SYNTHETIC preview generator — not real data
├── data-templates/       swiss_ice_volume.csv (fallback if you transcribe national volumes yourself)
├── lib/                  d3.min.js (v7.9.0) · p5.min.js (add v1.x)
├── archive/01-the-unraveling/   previous concept, still runnable
├── data/                 your downloaded datasets (unchanged)
└── screens/              paper prototype specification (unchanged)
```

## Sources
- GLAMOS — Glacier Monitoring Switzerland: Swisswide Glacier Mass Balance; Swiss Glacier Mass Balance, release 2025, doi:10.18750/massbalance.2025.r2025; Swiss Glacier Volume Change, release 2025, doi:10.18750/volumechange.2025.r2025 (CC BY 4.0).
- MeteoSwiss — Swiss temperature mean, doi:10.18751/Climate/Timeseries/CHTM/1.4.
- NASA GISS — GISTEMP v4, GLB.Ts+dSST (anomalies vs 1951–1980).
- SVGW — Wasserstatistik, operating year 2022 (media release, 28 Feb 2024).
- Huss, M. (2013): Density assumptions for converting geodetic glacier volume change to mass change. *The Cryosphere* 7, 877–887.
