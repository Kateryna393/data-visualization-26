# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## Main page: X-ray map of Swiss glacier ice, 1915–2026 (`index.html`)

Real data only: swisstopo relief and border, the 1,291 glaciers of SGI 2023, GLAMOS ice-thickness measurements and the GLAMOS national ice volume. The earlier demo dashboard with random values is kept in `archive/04-demo-dashboard/`. `map.html` now just forwards to `index.html`.

**Run it:** Live Server → `glacier-prototype/index.html` (or `python3 -m http.server` in `glacier-prototype/` → http://localhost:8000). It needs a server: browsers block the data files on `file://`.

### Two ways to show the ice (switch bottom left)
| Mode | What it shows | Status |
|---|---|---|
| **Ice through time** (default) | A translucent, glossy blue ice **surface** over the carved bedrock: a smooth mesh on a 100 m grid that rises or sinks with the year. The relief under the glaciers is cut down to the bedrock, so the ice sits *inside* the mountain. The colour follows how much light the ice absorbs (thicker = deeper blue). A faint turquoise layer up to the 1915 ice surface shows the ice that is gone. No outlines or contour lines are drawn on the ice in this mode. Thickness is drawn at the **same vertical scale as the relief** (no extra exaggeration). | **Modelled approximation**, labelled on the page and in the glacier panel |
| **Measured thickness** | The GLAMOS radar measurements (dots), the interpolation within 250 m, hatched "no data" areas, older points outside today's outline. | Measured snapshot, surveys 1958–2019. Not changed by the slider |

### How the "ice through time" model works (no yearly thickness maps exist)
1. **What the data allow:** GLAMOS thickness is one survey per glacier (1958–2019), not a yearly series. SGI outlines exist for 2023 only here. The only yearly series is the **GLAMOS Swisswide volume** (national + 10 catchments, 1915–2026).
2. **Reference thickness 2023 (100 m grid):**
   * cells with GLAMOS radar data: the measured / interpolated thickness, brought from the survey year to 2023 with the catchment volume ratio V(2023)/V(survey year);
   * all other glacier cells: a volume–area estimate V = 0.034·A^1.375 (Bahr et al. 1997) per glacier, spread with a dome shape (thicker away from the margin);
   * one factor (k = 0.46) scales the estimated part so the total equals the GLAMOS 2023 volume, **47.6 km³**.
3. **Each year:** thickness of every cell × V_catchment(year) / V_catchment(2023). Catchments come from the SGI river-basin code (A1x Alpenrhein, A50 Linth, A51 Reuss, A54–56 Aare, B Rhone, B16 Saane, C0x–C5x Tessin/Simplon, C8x–C9x Bergell/Poschiavo, E Inn), checked against the GLAMOS catchment areas.
4. **Limits:** outlines stay at 2023, so the larger glaciers of the past appear as thicker ice instead of wider ice. Every glacier in a catchment follows the same curve. This shows the national and regional trend, **not the history of one glacier**. The panel says so when you click a glacier.

### Interface
* **Timeline (bottom):** year slider 1915–2026 over the annual mass-balance bars (orange = loss, blue = gain) and the remaining-volume line; ▶ play / pause (also the space bar), ← → step one year. Bars after the selected year are dimmed.
* **Right card:** remaining volume, loss since 1915 in km³ and %, that year's mass balance and glacier area (all GLAMOS), plus the lost ice as years of Swiss public water supply (×0.9 ice→water, 0.931 km³/year, SVGW 2022).
* **Map:** 3D / 2D, rotate, pan, zoom, glacier search, click a glacier to fly there (shows modelled thickness and volume for the selected year), Reset view (`R`), `Esc` closes the panel.

### Data preparation (`tools/prepare_data.py`)
Run `python3 tools/prepare_data.py` in `glacier-prototype/` (Python 3 + numpy + matplotlib, ~10 s). It only **reads** `data/` and writes `data-web/`, and checks an MD5 of every original before and after (stored in `data-web/manifest.json`).
* One coordinate system: CH1903+ / LV95 (EPSG:2056). DHM200 (LV03) is shifted by +2,000,000 / +1,000,000 m (< 2 m from the exact transformation).
* Shapefiles → simplified GeoJSON with an own reader (no GDAL). DHM200 → 16-bit grid masked to the border.
* 270 thickness files → 1.47 million points → 50 m cells on 235 glaciers; per-glacier statistics and coverage.
* Ice model → `ice_model_100m_i16.bin` (91,632 cells: x, y, reference thickness, glacier, kind + catchment) and `ice_model.json` (parameters, per-glacier modelled volume).

```
glacier-prototype/
├── index.html, css/map.css, js/realmap.js   main page (Three.js r184, no build step)
├── map.html                                 forwards to index.html
├── lib/three/                               three.module.min.js, three.core.min.js, OrbitControls.js, postprocessing/ + shaders/ for the bloom glow (MIT)
├── tools/prepare_data.py                    data preparation (originals untouched)
├── data-web/                                generated browser data (terrain, border, glaciers, thickness, ice model, mass balance, manifest)
└── archive/04-demo-dashboard/               previous dashboard with random demo values
```

---

## General

- **Project:** An X-ray map of Swiss glacier loss. The whole of Switzerland is drawn as a glowing point cloud. Remaining ice shines white-blue; ice lost since the comparison year glows turquoise like water. You can fly into a single glacier, switch between 3D and a 2D plan view, and move through the years.
- **Technology:** plain HTML, CSS and JavaScript. The map is drawn with **raw WebGL** (no p5.js or three.js needed). **D3.js v7** (in `lib/`) is used for the timeline, charts, contours and projections. No build tools. Runs on Live Server and GitHub Pages.
- **Data:** ⚠️ The earlier dashboard (now `archive/04-demo-dashboard/`) uses **random demo values** (`js/demo-model.js`, fixed seed) so the visual design can be developed. They are labelled "Demo data · random values" on the page. Nothing here is a measurement yet.

## How this specification is organized

- Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …).
- Each screen folder contains a `README.md` with the description of that screen, plus one or more photos of the paper prototype.
- **All images in a screen folder belong to that screen.** `screen.jpg` is the main photo; additional photos show other states of the same screen (e.g. `state_no-data.jpg`).

Earlier versions are kept and still run:
- `archive/01-the-unraveling/`: the light editorial strand version.
- `archive/02-the-unseen-p5/`: the p5.js version (needs `lib/p5.min.js`; never tested).
- `archive/04-demo-dashboard/`: the dashboard with random demo values (raw WebGL + D3). The sections below describe it.

---

## Run it
VS Code → right-click `glacier-prototype/index.html` → **Open with Live Server**. Any modern browser with WebGL works.

## What is on the screen
| Area | What it does |
|---|---|
| **Intro card** | Shown on the first visit (and via **?** in the header): three things to know before exploring. |
| **Left: how to read** | Legend (ice still there · ice lost since the comparison year · glacier outlines), 3D/2D, zoom, and **Fly to a glacier** (a dropdown listing glaciers with % loss). |
| **Map, 3D** | Switzerland as an X-ray relief: hill-shaded points (light from the north-west), main valleys and lakes, contours, a measuring grid and a plinth underneath. It rotates slowly when idle. White-blue dots = ice still there; turquoise dots = ice lost since the comparison year. |
| **Map, 2D** | Top view in the style of a bathymetric chart with a degree frame. |
| **Glacier zoom** | Fly-in to a detailed glacier model: solid outline = comparison year, dashed = selected year. |
| **Right: the story** | **01 The ice we lost**: km³, %, a plain sentence and a bar of remaining vs melted ice. **02 What that means in water**: a headline in words ("…water for all of Switzerland for 31 years") + one Switzerland map per year. |
| **Water pop-up** | "How we calculated this" (or click the maps). Four steps: ice → × 0.9 water → ÷ 0.931 km³ per year (≈ 289 L per person per day) → years. Then the same water compared with Lake Zurich, Thun, Lucerne and Geneva, and per person (m³, bathtubs). |
| **Timeline** | Legend above it explains the **warming stripes** (each stripe = one summer, blue cooler / orange hotter than 1991–2020; Switzerland on top, world below) and the **glacier balance bars**. **Hovering a year previews it on the map**: the ice of that year plus a heat tint of the relief and a label with the temperature. Click to select. |
| **Map layers** | Volume · Thickness · Mass Balance · **Temperature** (the relief stays tinted by the selected summer's heat). |
| **Below** | Swiss vs global summer temperatures, and the mass balance chart. |

## What is real and what is a placeholder
| Element | Status |
|---|---|
| All numbers (volumes, mass balance, temperatures) | **Random demo values** |
| Swiss border, lakes, valleys | Hand-traced approximations → replace with swisstopo swissBOUNDARIES3D / swissTLM3D |
| Relief (Alps, Plateau, Jura) | Stylised procedural model → replace with a real DEM (e.g. swisstopo DHM25 / SRTM) |
| Glacier positions | Approximate coordinates of real glaciers |
| Shape of each glacier | Procedural; the amount of ice drawn is exactly proportional to the glacier's (demo) volume |
| Water conversion | Real constants: ice → water × 0.9; 0.931 km³ per year = SVGW public water supply 2022 (931 million m³); population 8,815,400 (BFS, 31 Dec 2022) → ≈ 289 L per person per day; lake volumes from the BFE lake table (Zurich 3.9, Thun 6.5, Lucerne 11.8, Geneva 89.9 km³); bathtub = 150 L (assumption) |
| Temperature reference | Summer = June–August, anomalies vs 1991–2020 |

## Next step: real data
The file readers for GLAMOS (Swiss-wide volume and mass balance, per-glacier mass balance, volume change), MeteoSwiss, GISTEMP and the GeoJSON boundary already exist in `js/data.js` / `js/config.js` (from the previous version). The next step is to replace `GL.makeDemoModel()` in `script.js` with a model built from those files. The data model it must provide is documented at the top of `js/demo-model.js`.

## Files
```
glacier-prototype/
├── index.html / style.css / script.js   page, styles, controller
├── js/map3d.js        WebGL X-ray map (3D/2D, glacier fly-to, detail model)
├── js/swiss.js        outline, glacier list, procedural relief
├── js/demo-model.js   RANDOM DEMO DATA (seeded)
├── js/charts.js       D3 charts
├── js/config.js       constants (0.9, 0.931 km³ / 2022, 1991–2020) + file names
├── js/data.js         real-data parsers (not wired up in this version)
├── lib/d3.min.js
├── archive/           earlier versions
├── data/ · screens/   unchanged
```
