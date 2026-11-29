# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## General

- **Project:** An X-ray map of Swiss glacier loss. The whole of Switzerland is drawn as a glowing point cloud. Remaining ice shines white-blue; ice lost since the comparison year glows turquoise like water. You can fly into a single glacier, switch between 3D and a 2D plan view, and move through the years.
- **Technology:** plain HTML, CSS and JavaScript. The map is drawn with **raw WebGL** (no p5.js or three.js needed). **D3.js v7** (in `lib/`) is used for the timeline, charts, contours and projections. No build tools. Runs on Live Server and GitHub Pages.
- **Data:** ⚠️ This version uses **random demo values** (`js/demo-model.js`, fixed seed) so the visual design can be developed. They are labelled "Demo data · random values" on the page. Nothing here is a measurement yet.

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
