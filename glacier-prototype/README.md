# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## NEW: real-data interactive map (`map.html`)

The first map built only from the real datasets in `data/`. No random positions, no invented thickness.

**Run it:** Live Server → open `glacier-prototype/map.html` (or `python3 -m http.server` in `glacier-prototype/` → http://localhost:8000/map.html). It must run from a server: browsers block the data files when a page is opened as `file://`.

| What you see | Where it comes from |
|---|---|
| Graphite relief of all of Switzerland (×1.5 height) | swisstopo **DHM200**, 200 m grid, masked to the border |
| National border | swisstopo **swissBOUNDARIES3D 1.5** (Switzerland only) |
| 1,291 glacier outlines, names, area, length, elevation | **SGI 2023** outlines + location points |
| Thickness colour + bright dots = **measured** | **GLAMOS ice thickness 2020**: 1.47 million radar points on 235 glaciers, averaged into 50 m cells |
| Softer colour field = **interpolated estimate** | inverse-distance estimate inside the 2023 outline, **only within 250 m of a measured cell** |
| Hatched blue = **no thickness data** | the rest of every outline; nothing is guessed there |
| Grey dots = measured, but now outside the 2023 outline | older surveys where the ice has since retreated |
| Volume line, bottom right | **GLAMOS Swisswide mass balance 2026** (Switzerland, 1915–2026) |

**Interaction:** 3D / 2D toggle · drag to rotate (3D) or pan (2D) · right-drag pans/turns · scroll zooms towards the cursor · hover shows the glacier name · click a glacier (or type its name in *Find a glacier*) to fly there. The info panel then shows its SGI facts and how much of its area is measured, interpolated or without data · **Reset view** (or key `R`) · `Esc` closes the panel · the legend items switch the layers on and off.

### Data preparation (`tools/prepare_data.py`)
Run `python3 tools/prepare_data.py` from `glacier-prototype/` (needs Python 3 + numpy + matplotlib; takes ~10 s). It **only reads** `data/` and writes `data-web/`. It checks an MD5 of every original before and after (recorded in `data-web/manifest.json`).

- **One coordinate system:** CH1903+ / LV95 (EPSG:2056), metres. SGI, the border and the thickness files are already LV95. DHM200 is LV03 and is shifted by +2,000,000 / +1,000,000 m (the exact transformation differs by < 2 m, 1 % of a cell).
- **Shapefiles → GeoJSON:** own small shapefile/dbf reader (no GDAL needed); rings grouped into polygons with holes; Douglas-Peucker simplification (glaciers 5 m, border 25 m); coordinates rounded to 1 m. The GeoJSON keeps LV95 coordinates and says so in its `crs` member.
- **Terrain:** DHM200 cropped to Switzerland, outside-border cells set to no-data, saved as 16-bit integers (`terrain_200m_i16.bin`, 1748 × 1109 cells). The browser builds a 400 m mesh for the whole country and a 200 m patch around a selected glacier.
- **Thickness:** all 270 files are parsed. Points are joined to SGI 2023 by SGI id (233 ids), or by location when the id changed (2). They are averaged into 50 m cells. Per glacier: point count, mean, max, uncertainty, survey years, sources and the share of the 2023 area that is measured / interpolated / without data. Saved as `thickness_cells_i16.bin` (record: x-cell, y-cell, thickness in dm, glacier-index·4 + kind).
- **Mass balance:** CSV → JSON, "None" → null.

```
glacier-prototype/
├── map.html, css/map.css, js/realmap.js   real-data map (Three.js r184)
├── lib/three/                             three.module.min.js, three.core.min.js, OrbitControls.js (MIT)
├── tools/prepare_data.py                  data preparation (originals untouched)
└── data-web/                              generated, browser-ready data
    ├── terrain_200m_i16.bin   3.9 MB      ├── boundary.geojson          0.1 MB
    ├── glaciers_sgi2023.geojson 4.1 MB    ├── thickness_cells_i16.bin   1.4 MB
    ├── massbalance_swisswide.json         └── manifest.json  (CRS, parameters, source MD5s)
```

**Limits to know:** the 200 m relief is coarser than the glacier outlines, so small glaciers sit on a smoothed surface. The interpolation is a simple local estimate, not a glaciological ice-thickness model; most ice stays "no data" on purpose. Thickness surveys date from 1958 to 2019, the outlines from 2021–2024.

---

## General

- **Project:** An X-ray map of Swiss glacier loss. The whole of Switzerland is drawn as a glowing point cloud. Remaining ice shines white-blue; ice lost since the comparison year glows turquoise like water. You can fly into a single glacier, switch between 3D and a 2D plan view, and move through the years.
- **Technology:** plain HTML, CSS and JavaScript. The map is drawn with **raw WebGL** (no p5.js or three.js needed). **D3.js v7** (in `lib/`) is used for the timeline, charts, contours and projections. No build tools. Runs on Live Server and GitHub Pages.
- **Data:** ⚠️ The dashboard (`index.html`) still uses **random demo values** (`js/demo-model.js`, fixed seed) so the visual design can be developed. They are labelled "Demo data · random values" on the page. Nothing here is a measurement yet.

## How this specification is organized

- Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …).
- Each screen folder contains a `README.md` with the description of that screen, plus one or more photos of the paper prototype.
- **All images in a screen folder belong to that screen.** `screen.jpg` is the main photo; additional photos show other states of the same screen (e.g. `state_no-data.jpg`).

Earlier versions are kept and still run:
- `archive/01-the-unraveling/`: the light editorial strand version.
- `archive/02-the-unseen-p5/`: the p5.js version (needs `lib/p5.min.js`; never tested).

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
