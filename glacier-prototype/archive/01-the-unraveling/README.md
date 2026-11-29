# Prototype Specification: Swiss Glaciers — THE UNRAVELING

## General

- **Project:** An interactive data visualization that makes the scale and speed of Swiss glacier loss physically understandable. Two modes share one timeline:
  - **The Unraveling:** a glacier-like body of up to 2,600 thin strands. Strands disappear in proportion to measured ice loss and come back in years of ice gain. Their colour is that summer's temperature anomaly (cold blue → warm orange/red).
  - **Water Equivalence:** turns one year of ice loss into "years of drinking water for the Swiss population". One Switzerland outline equals one year of that need.
- **Technology:** Web prototype using **d3.js v7** (plain HTML, CSS and JavaScript, no build tools). Canvas 2D for the strands, SVG for timeline, layers and the water grid. D3 is included locally in `lib/`, so the page works offline and on GitHub Pages.
- **Data:** All data files are in the `data/` folder. Use only this data; do not invent values. Nothing is interpolated or extrapolated; years without data are marked as missing.

## How this specification is organized

- Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …).
- Each screen folder contains a `README.md` with the description of that screen, plus one or more photos of the paper prototype.
- **All images in a screen folder belong to that screen.** `screen.jpg` is the main photo; additional photos show other states of the same screen (e.g. `state_no-data.jpg`).

> Note: the screen folders still hold the template placeholders (map + sidebar list based on length change). The implemented concept is the one described in this README. Update the screen READMEs and photos when your paper prototype for The Unraveling is ready.

---

## Run the prototype

1. Open the `data-visualization-26` folder in VS Code.
2. Right-click `glacier-prototype/index.html` → **Open with Live Server**.
   Opening the file directly (`file://`) does not work, because browsers block loading the data files that way. The page will tell you if this happens.
3. **No data yet?** The page lists exactly which files are missing and offers **"Preview the interface with synthetic data"** (or open `index.html?preview=synthetic`). The preview uses invented values from `demo/demo-data.js`, with fictional glacier names, a red banner and a "NOT REAL DATA" watermark. It never mixes with real files. Do not use preview screenshots as findings.

**GitHub Pages:** the folder is static. With Pages enabled on `main`, the prototype is at `https://<user>.github.io/data-visualization-26/glacier-prototype/`.

### Controls

| Control | What it does |
|---|---|
| Timeline (bottom) | Click or drag to change the year. Keyboard: ← → (±1), Shift+← → (±10), Home/End, Space = play/pause. Hatched marks = years with no measurement. |
| Play / pause | Animates through the available years of the current selection. |
| Mode switch (top right) | The Unraveling ↔ Water Equivalence; the year is shared. |
| Glacier (side panel) | Switzerland total · mean of monitored glaciers · each measured glacier, sorted by record length. |
| Data layers | Mass balance (blue = positive year, red = negative), Swiss summer temperature, global temperature. These appear as strips aligned with the timeline. A temperature layer also shows a scatter of temperature against mass balance, with r. |
| Per person (Water mode) | Drinking-water intake · household use · total public supply. |
| Method & data | Live status of every file (loaded / missing / error, columns used), formulas, constants and sources. |

---

## Data: what to put in `data/`

The original files stay untouched. File names and column patterns can be changed in `js/config.js`.

| File in `data/` | Source | Needed for |
|---|---|---|
| `massbalance_observation.csv` (or `massbalance_fixdate.csv`) | GLAMOS Swiss Glacier Mass Balance, https://www.glamos.ch/en/downloads (CC BY 4.0) | Individual glaciers, the monitored-glacier mean, the mass balance layer, per-glacier water equivalence (needs an area column) |
| `swiss_ice_volume.csv` | **You transcribe it** from GLAMOS *Ice Volume Evolution* / the annual *Swiss Glacier Bulletin*. GLAMOS publishes this series only as a figure/report, not as a CSV. Template: `data-templates/swiss_ice_volume.csv` (`year,volume_km3,volume_change_km3,source_note`) | Switzerland-total strands (∝ volume) and the national Water Equivalence |
| `swiss_temperature.csv` / `.txt` | MeteoSwiss Swiss temperature mean, https://data.geo.admin.ch/ch.meteoschweiz.klima/temperaturmittel-schweiz/data.zip. Unzip, then rename the monthly (or seasonal) file. | Strand colour, temperature layer |
| `global_temperature.csv` | e.g. NASA GISTEMP `GLB.Ts+dSST.csv` (column `J-D`) or HadCRUT5 annual | Global temperature layer |
| `population.csv` | BFS/FSO permanent resident population per year. Template: `data-templates/population.csv` | Water Equivalence |
| `switzerland.geojson` | e.g. swisstopo swissBOUNDARIES3D national border exported as GeoJSON (WGS84 or LV95) | Water Equivalence outlines |

Not used, and deliberately so: glacier **length** change says nothing about volume, so it is not used as a proxy.

### Current status (25 Nov 2026)

`data/` contains only its README, so the prototype runs in synthetic preview until the files above are added. After adding them, open **Method & data** and check that the *What was read* column (columns, units, year range) matches what you expect.

---

## Methodology

### The Unraveling
- **Switzerland total:** first year = 2,200 strands. Each year shows `2200 × V(year) / V(first year)`, so strands are proportional to the remaining ice volume.
- **Monitored mean / single glacier:** the mass balance file has no absolute volume per glacier, so strands are a **relative index**. The start of the record is 2,200 strands. Each strand stands for a fixed amount of cumulative mass balance (mm w.e.), and that amount is the same for every glacier so they can be compared. Ice gain brings strands back (up to a reserve of 400).
- **Mean of monitored glaciers** = mean annual balance of the glaciers measured in that year. The set of glaciers changes over time, so this is a sample, not the national total.
- Years without a measurement keep the last measured state, labelled as such. Cumulative values add up measured years only.
- *How many* strands disappear is data. *Which* ones disappear first (tongue and margins, which reads as retreat and thinning) is a design decision.
- Lost strands stay as faint dotted traces, coloured by the summer in which they disappeared.
- Colour = Swiss June–August temperature anomaly. If the file holds absolute temperatures, the anomaly is computed against 1991–2020; if that period is not covered, it falls back to the mean of all years in the file, and the panel says so.

### Water Equivalence
```
liquid water (L) = ice loss (km³) × 10¹² L/km³ × 850 / 1000
need per year (L) = population(year) × litres per person per day × 365
years = liquid water / need per year

single glacier / monitored glaciers:
water (L) = −annual balance (mm w.e.) × area (km²) × 10⁶   (already water equivalent)
```

| Constant | Value | Source |
|---|---|---|
| Volume → mass density | 850 kg/m³ | GLAMOS convention; Huss (2013), *The Cryosphere* 7, 877–887 (850 ± 60 kg/m³). Pure ice (~900–917) would give ~6–8 % more water. |
| 1 km³ | 10¹² L | unit definition |
| **Drinking-water intake** (default) | 1.8 L/person/day | Mean of EFSA (2010) adequate *fluid* intake for adult women 1.6 L and men 2.0 L. Excludes water in food; covers adults only, a simplification. |
| Household use (comparison) | 142 L/person/day | Swiss household average (Canton of Valais water strategy) |
| Total public supply (comparison) | 287 L/person/day | SVGW water statistics, 2022 |
| Days per year | 365 | — |

The three per-person bases are kept separate on purpose: drinking-water intake is not household consumption. The result is a **theoretical volume equivalence**. Glacier meltwater is not stored, treated or available as drinking water. If population or volume is missing for a year, the page shows which file is needed; no value is estimated.

---

## File structure

```
glacier-prototype/
├── index.html          layout
├── style.css           visual system
├── script.js           controller: state, panel, timeline, method overlay
├── js/config.js        file names, column patterns, constants (edit here)
├── js/data.js          tolerant parsers + selections; no interpolation
├── js/unraveling.js    canvas strand field
├── js/layers.js        layer strips + temperature/mass-balance scatter
├── js/water.js         water calculation + Switzerland outline grid
├── demo/demo-data.js   SYNTHETIC preview generator (not real data)
├── data-templates/     empty CSV templates you fill in, then copy to data/
├── lib/d3.min.js       D3 v7.9.0 (ISC licence)
├── data/               your downloaded datasets (unchanged)
└── screens/            paper prototype specification (unchanged)
```

## Sources
- GLAMOS — Glacier Monitoring Switzerland: data portal doi.glamos.ch; Swiss Glacier Mass Balance, release 2025, doi:10.18750/massbalance.2025.r2025; Swiss Glacier Volume Change, release 2025, doi:10.18750/volumechange.2025.r2025; Swiss Glacier Bulletin (annual).
- MeteoSwiss — Area-mean temperatures of Switzerland, doi:10.18751/Climate/Timeseries/CHTM/1.4.
- BFS/FSO — Permanent resident population.
- Huss, M. (2013): Density assumptions for converting geodetic glacier volume change to mass change. *The Cryosphere* 7, 877–887, doi:10.5194/tc-7-877-2013.
- EFSA (2010): Scientific Opinion on Dietary Reference Values for water.
- SVGW: Wasserstatistik, media release on operating year 2022.
