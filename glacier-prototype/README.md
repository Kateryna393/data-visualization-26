# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## Main page: 3D map of Swiss glacier ice, 1915–2026 (`index.html`)

**Look (December 2026):** white clay model: the DHM200 relief, smoothed with a light Gaussian filter (~200 m; removes grid steps and noise, no new landforms, summits a few tens of metres lower), heights ×2.6 (relief and ice alike). Matte white material with soft grey-blue shadows; the background is the same white as the lit relief, so the two merge. One soft sun from the west, with cast shadows and ambient occlusion computed from the relief itself. Orthographic camera. No border line, contours or grid: the relief fades into the background over the last ~4 km before the border. Translucent blue ice. Earlier and alternative looks: dark "X-ray" in `archive/06-dark-map/`, white plaster with contours in `archive/07-light-map/`, sunset colours in `archive/08-sunset-map/`, the same clay version in `archive/09-clay-map/`, and a solid relief model with walls, a base and the neighbouring relief in `archive/10-solid-model/`.

Real data only: swisstopo relief and border, the 1,291 glaciers of SGI 2023, GLAMOS ice-thickness measurements and the GLAMOS national ice volume. The earlier demo dashboard with random values is kept in `archive/04-demo-dashboard/`. `map.html` now just forwards to `index.html`.

**Run it:** Live Server → `glacier-prototype/index.html` (or `python3 -m http.server` in `glacier-prototype/` → http://localhost:8000). It needs a server: browsers block the data files on `file://`.

### Two ways to show the ice (switch bottom left)
| Mode | What it shows | Status |
|---|---|---|
| **Ice through time** (default) | A translucent, glossy blue ice **surface** over the carved bedrock: a smooth mesh on a 100 m grid that rises or sinks with the year. The relief under the glaciers is cut down to the bedrock, so the ice sits *inside* the mountain. The colour follows how much light the ice absorbs (thicker = deeper blue). A faint blue haze up to the 1915 ice surface shows the ice that is gone. No outlines or contour lines are drawn on the ice in this mode. Thickness is drawn at the **same vertical scale as the relief** (no extra exaggeration). | **Modelled approximation**, labelled on the page and in the glacier panel |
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
* `tools/prepare_terrain_ext.py` (standard library only, < 1 s): the full DHM200 extent including the strip outside Switzerland (58,625 km² with data) → `terrain_ext_200m_i16.bin` + `terrain_ext.json`, used only by `archive/10-solid-model/` (the current page uses the masked `terrain_200m_i16.bin`). Originals untouched (MD5 checked).
* Ice model → `ice_model_100m_i16.bin` (91,632 cells: x, y, reference thickness, glacier, kind + catchment) and `ice_model.json` (parameters, per-glacier modelled volume).

```
glacier-prototype/
├── index.html, css/map.css, js/realmap.js   main page (Three.js r184, no build step)
├── atlas.html, css/atlas.css, js/atlas.js   experimental light atlas: white slab map + glacier sculptures (same data)
├── map.html                                 forwards to index.html
├── lib/three/                               three.module.min.js, three.core.min.js, OrbitControls.js, postprocessing/ + shaders/ (MIT; the bloom glow was used by the dark version only)
├── tools/prepare_data.py, prepare_terrain_ext.py   data preparation (originals untouched)
├── data-web/                                generated browser data (terrain, border, glaciers, thickness, ice model, mass balance, manifest)
├── data/                                    original downloads (never modified)
├── screens/                                 paper-prototype photos + description per screen
└── archive/                                 earlier versions (01, 02, 04-demo-dashboard with random values)
```


---

## Experimental page: white slab atlas (`atlas.html`)

A light alternative design using the same `data-web/` files: Switzerland as a white extruded slab with glacier sculptures rising from it (orthographic camera, gentle tilt; previous version in `archive/05-atlas-v1/`).
* **The country is a flat white slab.** It is cut from the national border (swissBOUNDARIES3D) and has no relief; its thickness is decorative. Lakes, main rivers, the border, cities and all 1,291 glacier outlines are drawn on the top. The sheet underneath carries the real CH1903+ / LV95 grid (10 km lines, 50 km crosses).
* **Sculptures.** Seven featured glaciers rise from the slab on the overview (Aletsch, Gorner, Rhone, Morteratsch, Plaine Morte, Clariden, Basòdino). Zooming in raises the next-largest glaciers in view; the selected glacier always rises. Geometry: DHM200 resampled to 100 m with Catmull-Rom bicubic interpolation (smoother, no new landforms), lifted above the local valley floor, so the raised outline follows real valleys and fades into the slab top with no base. Where the relief data ends at the national border the sculpture is cut cleanly, like the slab wall. Heights ×2.2 close up, up to ×9 on the national overview (shown in the footer). Soft shadows and ambient occlusion are computed from the same relief.
* **Ice.** Translucent blue, clipped to the SGI 2023 outlines; colour deepens with thickness. In "ice through time" it is the model (2023 pattern × GLAMOS catchment volume ratio); the faint layer above shows the 1915 model surface.
* **Annotations.** Black name tags with thin leader lines; the number is the glacier's own modelled volume for the selected year. The selected glacier also shows its catchment change since 1915.
* **Derived, not official:** lakes and rivers are computed in the browser from DHM200 (level areas / flow paths draining > 250 km²). The relief ends at the national border, so border lakes and rivers are incomplete. City positions are approximate centre coordinates.
* Not shown because the data is not in the project: canton boundaries, a temperature series (the stripes row says so instead of inventing values), a finer elevation model.

## Data status

| Data | File in `data/` | Used for |
|---|---|---|
| swisstopo DHM200 relief | `terrain/DHM200.asc` | relief, bedrock, derived lakes and rivers (atlas) |
| swissBOUNDARIES3D national border | `boundaries/…LANDESGEBIET.*` | border, terrain mask |
| Swiss Glacier Inventory 2023 | `glaciers/SGI_2023_glaciers.*`, `SGI_2023_locations.*` | outlines, names, area, length, elevation |
| GLAMOS ice thickness 2020 | `ice_thickness/icethickness_2020_r2020/` (270 files) | measured thickness, ice model where measured |
| GLAMOS Swisswide mass balance r2026 | `mass_balance/massbalance_swisswide_2026_r2026.csv` | volume, area, mass balance 1915–2026; ice model through time |

The Swisswide series is GLAMOS's extrapolation of field observations to all Swiss glaciers, not a direct measurement of each glacier.

**Not in the project yet** (would remove the main model limitations or complete the paper-prototype screens):
* GLAMOS gridded ice thickness for *all* glaciers (Grab et al. 2021) → would replace the volume–area estimate (now scaled by k = 0.46).
* Older SGI outlines (1850, 1973, 2010, 2016) → retreat could be drawn as smaller area instead of thicker ice.
* Per-glacier series: GLAMOS length change, mass balance observations, volume change (screen 01 expects `length_change.csv`).
* Temperature: MeteoSwiss Swiss summer temperature, NASA GISTEMP global (screen 02).
* SGI 2023 debris cover (`SGI_2023_debriscover.shp`), canton boundaries, official lakes and rivers (swissTLM3D), a finer DEM for close views.
* Yearly water consumption (SVGW) and population (BFS); only the 2022 value (0.931 km³) is used.

## Screens (paper prototype)

Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …). Each folder has a `README.md` with the description and photos of the paper prototype; `screen.jpg` is the main photo, other images show other states of the same screen.

## Earlier versions (`archive/`)
* `01-the-unraveling/`: light editorial strand version.
* `02-the-unseen-p5/`: p5.js version (needs `lib/p5.min.js`; never tested).
* `04-demo-dashboard/`: dashboard with **random demo values** (raw WebGL + D3); see its own README.
* `05-atlas-v1/`: the first atlas design (snapshot, see its README).
* `06-dark-map/`: the main 3D map in its dark "X-ray" look, before the light redesign (snapshot, see its README).
* `07-light-map/`: the main 3D map as white plaster relief with contours and a border line.
* `08-sunset-map/`: a sunset colour variant of the main 3D map (snapshot, see its README).
* `09-clay-map/`: the main 3D map as white clay fading into the background at the border, orthographic camera (same as the current page).
* `10-solid-model/`: the main 3D map as a solid relief model with the neighbouring relief, walls, base and contact shadow (snapshot, see its README).
