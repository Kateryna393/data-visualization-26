# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## Main page: 3D map of Swiss glacier ice, 1915–2026 (`index.html`)

**Look (December 2026):** black-and-white photographic terrain ("The Unseen"), an interactive exhibition rather than a dashboard.
* **Relief:** everything DHM200 contains, i.e. Switzerland plus the strip of real neighbouring relief (from `tools/prepare_terrain_ext.py`). Smoothed once (~200 m), heights ×2.0. The overview mesh uses every 200 m DHM200 node. Close-ups are cut into chunks with level of detail: each chunk is meshed at 25, 50 or 100 m depending on how large it appears on screen, and rebuilt as the camera moves. **In the Aletsch pilot area (LV95 E 2635–2653 km, N 1136–1159 km) the relief is swisstopo swissALTI3D** (2 m, survey years 2024/2025, averaged to 25 m). It blends into DHM200 over the last 2 km of its coverage and also replaces DHM200 at 200 m there, so relief, ice and shadows agree. Without a selected glacier the close-up stays on this area, so its fine relief is also seen from the overview. Elsewhere close-ups go down to 50 m with bicubic (Catmull-Rom) interpolation between the DHM200 nodes: this rounds off facets but adds no landforms. The outline follows the national border: the swissBOUNDARIES3D polygon is drawn antialiased in the browser (~94 m per pixel, plus blurred copies), Beyond the border the relief continues as far as DHM200 has data and dissolves into the sky over a wide, rounded band (~1–22 km from the data edge), so the data's rectangular steps are not seen; where the data end at the Swiss border (south of the Alps) the relief fades over ~1–7 km. The camera can zoom out only about 1.3× beyond the start view (1.08× in 2D) and its centre stays over Switzerland, so the end of the relief stays out of sight. Outside Switzerland the relief is paler, less contrasted and cooler, with a soft grey band just outside the border; the national border itself is a smooth dark line from the same vector polygon. DHM200 holds little relief south of the Alps, so there the map ends close to the border.
* **Shading:** toned monochrome, like a split-toned print: lit faces slightly warm, shadows cool blue-grey. Gentle high ground is light, steep faces are dark rock, lower slopes mid to dark grey; this is a rendering of slope and altitude only, not snow-cover data. One hard sun from the west, a weak sky light, soft cast shadows and ambient occlusion computed from the relief, ACES filmic tone mapping. Aerial perspective with distance and a light mist in the low valleys use the same colour as the sky at that height on the screen, so there is no edge between land and sky. A final pass paints the sky (cool blue-grey at the top, warm light mist near the horizon, a soft warm glow of the low western sun in the upper left, over sky and relief alike), a fine animated film grain and a faint darkening of the corners. The stone grain is a surface material only.
* **Aerial image (Aletsch test area):** swisstopo SWISSIMAGE (2 m version, flights 2023/2024) as a grayscale texture on the relief, averaged to 6 m (`tools/prepare_swissimage.py`). It replaces the procedural material there; only part of the computed light is laid over it, because the photo already holds the light of its flight day. It fades in over about 2.5 km at its edge and only on approach (camera closer than ~55–95 km), so it never reads as a rectangle. The photo shows the glaciers as they were on the flight day; the modelled blue ice of the chosen year lies over it as a separate layer.
* **Themes:** dark grey by default (charcoal sky lighter towards the horizon, relief in mid greys with kept highlights, a light border line, dark glass dock). In the dark theme slow drifting smoke and cloud banks (procedural noise, decoration only, no weather data) lie low in the sky and over the land where the relief ends; the same clouds are in the terrain haze, so there is no seam. The ice has a soft blue glow (stronger where it is thick and at its rim) so it reads clearly in the dark; the toned light look stays available with the footer switch or `index.html?theme=light` (the choice is remembered in localStorage). The light look is also kept as a snapshot in `archive/15-toned-light/`.
* **Performance:** the scene is drawn only when something changes (camera, year, a mode fading, fly-to, playback, input, close-up refining), at most ~60 frames a second; otherwise about 12 frames a second for the drifting clouds and the grain (4 when the window is in the background, none in a hidden tab). Pixel ratio at most 1.5, no MSAA on the canvas (the scene is drawn into the composer's target, which never had it). The sky with its clouds is drawn once per frame at half resolution and read by both the final pass and the terrain haze. Fully faded layers (the measured-mode shell in Through time, the ice in Measured, hidden points) are not drawn. The overview arrays are freed in JavaScript once they are on the GPU. Measured at 1440 × 900 on a Retina screen: idle about 65 → 4–12 frames a second, ~2× faster frames while moving, JS heap ~210 → ~110 MB, no visible change.
* **Timeline dock:** a frosted-glass bar (backdrop blur) at the bottom with a filled play button, a large light year and the charts: rounded mass-balance bars, the ice-volume line over a soft gradient, a ringed cursor dot.
* **Close-up edges:** towards the edge of a close-up window the fine surface, its normals and its light ease into the overview over ~1.8 km, so the window has no visible border.
* **Camera:** 26° perspective, never lower than about 17° above the horizon close up and about 30° far away, so the relief never reads as a thin sheet seen edge-on. Flights to a glacier take about 3 s with a smooth start and landing. It opens low (about 16° above the horizon) from the south-south-west into the high Alps of the Valais and the Bernese Oberland; flights to a glacier approach from below its tongue.
* **Ice:** a translucent muted ice blue, the only colour on the map. Paler where thin, deeper where thick (light absorption over the modelled thickness), see-through in the middle with a pale rim where the surface turns away (a soft X-ray look), and fine light contour lines every 50 m of thickness that move as the ice thins. In the close-up the ice lies on the same fine surface as the relief, is clipped exactly to the SGI 2023 outlines and is a little clearer, so the real ice surface of the aerial image shows through. Heights are exaggerated ×2 for relief and ice alike (noted on the map, bottom right); areas are not enlarged. The modelled lost volume since 1915 (or since a chosen comparison year) is a pale glass shell with a fine edge line. It is lost volume, not a former outline: no older outlines are in the project.
* **Labels and marks:** the main glaciers carry their name and modelled volume on thin vertical lines. There are also small WGS84 coordinate marks.
* **Interface:** no cards or panels over the map. Top navigation (Overview / Glaciers / Climate / Data); top left the title *Swiss glaciers 1915 — 2026*, the thickness scale, a small *Modelled · not measured history* tag and the mode and view controls; on the right four key figures with thin separator lines (remaining volume, change since 1915 or the comparison year, area, water equivalent). Glacier names sit on thin vertical lines; details appear only for the selected glacier. At the bottom is a compact chart stack on one shared time axis (Swiss summer temperature stripes, mass balance bars, the volume line; a global temperature row appears only once a real series is added, see `data-templates/README.md`) with the year slider, play/pause and compare. Methods and sources are in the Data panel. Type: Helvetica Neue / Inter.

Earlier looks are in `archive/06`–`14`; `12-dark-atlas` is this layout on a near-black background, `13-light-atlas` the light version before the terrain rework, `14-alti-pilot` the light version with the swissALTI3D pilot just before the black-and-white redesign.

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
* **Timeline (bottom, ~20% of the screen):** one time axis for all rows: Swiss summer temperature stripes (MeteoSwiss, anomaly vs 1961–1990; the row shows the JJA mean and the anomaly of the selected year, the hover tip shows them for any year; a global row only when such a series is listed in `data-web/climate.json`), annual mass balance (orange = loss, blue = gain), remaining volume. **Climate** (under Compare) tints the relief with the stripe colour of the year: blue for cooler, orange to red for warmer summers. It is one Swiss-mean value per year, not local temperatures (the small note under the button says so). Brightness is kept and the ice layer is not tinted, so the glaciers stay readable; off returns the normal look. Year slider 1915–2026, ▶ play / pause (also the space bar), ← → step one year. **Compare with** a second year: dashed orange cursor, the figures show the change since that year, and the pale glass shell on the map shows the ice lost since then.
* **Right column:** remaining volume, change since 1915 (or the comparison year) in % and km³, glacier area, and the lost ice as water (×0.9 ice→water; years of Swiss public water supply, 0.931 km³/year, SVGW 2022). All GLAMOS.
* **Map:** 3D / 2D, rotate, pan, zoom, glacier search (magnifier, top right), GLACIERS lists the largest glaciers, click a glacier to fly there (the details replace the legend), Reset (`R`), `Esc` closes the details. DATA opens Data & method, CLIMATE explains the temperature stripes and the Climate tint.

### Data preparation (`tools/prepare_data.py`)
Run `python3 tools/prepare_data.py` in `glacier-prototype/` (Python 3 + numpy + matplotlib, ~10 s). It only **reads** `data/` and writes `data-web/`, and checks an MD5 of every original before and after (stored in `data-web/manifest.json`).
* One coordinate system: CH1903+ / LV95 (EPSG:2056). DHM200 (LV03) is shifted by +2,000,000 / +1,000,000 m (< 2 m from the exact transformation).
* Shapefiles → simplified GeoJSON with an own reader (no GDAL). DHM200 → 16-bit grid masked to the border.
* 270 thickness files → 1.47 million points → 50 m cells on 235 glaciers; per-glacier statistics and coverage.
* `tools/prepare_terrain_ext.py` (standard library only, < 1 s): the full DHM200 extent including the strip outside Switzerland (58,625 km² with data) → `terrain_ext_200m_i16.bin` + `terrain_ext.json`, used for the relief of the main map; the masked `terrain_200m_i16.bin` is the Swiss mask. Originals untouched (MD5 checked).
* `tools/download_alti3d.py` (standard library only): lists the swissALTI3D tiles of an area through the swisstopo STAC API (data.geo.admin.ch) and downloads the 2 m GeoTIFFs (newest survey year per tile) unchanged to `data/terrain/swissalti3d_2m/` (ignored by git, ~1.1 MB per km²). Default area: the Aletsch pilot, 414 tiles, 471 MB.
* `tools/prepare_alti3d.py` (standard library only, own LZW GeoTIFF reader, ~20 s on 10 cores): 2 m → area-weighted mean per 25 m cell, then 50 and 100 m by 2 × 2 means. Writes `data-web/alti3d/` (`index.json` + `L0`–`L2/<E>_<N>.bin`, uint16 decimetres, 8 km tiles, 2.4 MB for the pilot). The browser loads level 2 for the whole coverage at start, and levels 0 and 1 only for the window of a close-up. To extend the area: run both scripts with a larger WGS84 box (`python3 tools/download_alti3d.py W,S,E,N`).
* `tools/download_swissimage.py` (standard library only): SWISSIMAGE 10 cm tiles in their 2 m version (STAC collection `ch.swisstopo.swissimage-dop10`, newest flight per 1 km tile) unchanged to `data/aerial/swissimage_2m/` (ignored by git). Default: the Aletsch test area, 414 tiles, 66 MB.
* `tools/prepare_climate.py` (standard library only, < 1 s): MeteoSwiss area-mean temperature of Switzerland (`data/climate/climate-data-swissmean_regSwiss_1.4.txt`, CHTM 1.4, doi:10.18751/Climate/Timeseries/CHTM/1.4): column `time` = year, `jja` = June–August mean. For 1915–2026 it writes `data-web/temperature_ch_summer.json` as `[year, anomaly, jja]`, the anomaly against the 1961–1990 mean of `jja` (12.105 °C; all 30 years present). `NA` stays `null`, nothing is filled in (1915–2026 has no gaps). Lists the file in `data-web/climate.json`. The original is unchanged (MD5 checked). Colour scale shared by stripes and tint: −2 °C deep blue, 0 grey, +1.5 light orange, +3 orange-red, ≥ +5 deep red.
* `tools/prepare_swissimage.py` (standard library + the built-in macOS `sips`, ~25 s): each 256 px JPEG block of the TIFF plus the shared tables (tag 347) is an ordinary JPEG, which `sips` decodes; luminance, a half-way brightness correction per flight year, 3 × 3 mean → `data-web/swissimage/aletsch_gray.jpg` (3000 × 3834 px, 6 m, 6 MB) + `index.json`.
* Ice model → `ice_model_100m_i16.bin` (91,632 cells: x, y, reference thickness, glacier, kind + catchment) and `ice_model.json` (parameters, per-glacier modelled volume).

```
glacier-prototype/
├── index.html, css/map.css, js/realmap.js   main page (Three.js r184, no build step)
├── atlas.html, css/atlas.css, js/atlas.js   experimental light atlas: white slab map + glacier sculptures (same data)
├── map.html                                 forwards to index.html
├── lib/three/                               three.module.min.js, three.core.min.js, OrbitControls.js, postprocessing/ + shaders/ (MIT; the bloom glow was used by the dark version only)
├── tools/prepare_data.py, prepare_terrain_ext.py   data preparation (originals untouched)
├── tools/download_alti3d.py, prepare_alti3d.py     swissALTI3D tiles → 25/50/100 m relief pyramid
├── tools/download_swissimage.py, prepare_swissimage.py   SWISSIMAGE tiles → grayscale aerial texture
├── data-web/                                generated browser data (terrain, border, glaciers, thickness, ice model, mass balance, manifest)
├── data/                                    original downloads (never modified)
├── screens/                                 paper-prototype photos + description per screen
└── archive/                                 earlier versions (01, 02, 04-demo-dashboard with random values)
```


---

## Story page: how much, how fast, and the heat (`story.html`)

A scrolling data story in the mood of a black-and-white mountain photograph: grey sky, white type, tiny uppercase labels, a white mark; the data chapters lie on "snow" (off-white) with dark ink, and colour appears only where it carries data (ice blue; blue / orange for cooler / warmer and gain / loss). Files: `story.html`, `css/story.css`, `js/story.js`. Every number is computed in the browser from `data-web/massbalance_swisswide.json` (GLAMOS) and `data-web/temperature_ch_summer.json` (MeteoSwiss); nothing is typed in by hand.

* **Behind the page** the live 3D map (`index.html?theme=light&embed=1`): embed mode hides the map's interface, ignores input, uses a lower camera with more sky, does not change the saved theme, and sleeps (draws nothing) while the snow chapters cover it.
* **00 Hero:** the mark, *Swiss glaciers*, the share of ice lost since 1915.
* **01 Time:** the scroll moves the year 1915 → 2026 on the map (close-up of the Grosser Aletschgletscher, modelled ice thickness, marked as such); the caption shows the Swiss total volume and the share lost.
* **02 How much:** ice lost 1915–2026 (km³ and %), volume curve with the year half of the 1915 volume was gone, ice left, area change, water equivalent (×0.9; 0.931 km³ a year Swiss public water supply).
* **03 Heat:** mean summer anomaly of the last ten years; warming stripes; summer anomaly and annual mass balance as two panels on one time axis (no dual axis); scatter of mass balance against summer anomaly with a least-squares line, slope and r (a correlation, said so on the page).
* **04 Speed:** mean loss of the last ten years (km³ a year, × the 1915–2026 mean, m³ a day), loss per year by decade, share of the 1915 volume lost per catchment (Thur left out: < 0.01 km³ in 1915).
* **05 Explore:** back to the overview, a button to the full map (`index.html`). Then the sources.
* Charts: hand-built SVG, hover tooltips on every chart, colours checked with the data-viz palette validator (blue `#3a74a8` / orange `#cf6a3f` on `#ecebe8`: all checks pass). Works down to phone width.

## Experimental page: white slab atlas (`atlas.html`)

A light alternative design using the same `data-web/` files: Switzerland as a white extruded slab with glacier sculptures rising from it (orthographic camera, gentle tilt; previous version in `archive/05-atlas-v1/`).
* **The country is a flat white slab.** It is cut from the national border (swissBOUNDARIES3D) and has no relief; its thickness is decorative. Lakes, main rivers, the border, cities and all 1,291 glacier outlines are drawn on the top. The sheet underneath carries the real CH1903+ / LV95 grid (10 km lines, 50 km crosses).
* **Sculptures.** Seven featured glaciers rise from the slab on the overview (Aletsch, Gorner, Rhone, Morteratsch, Plaine Morte, Clariden, Basòdino). Zooming in raises the next-largest glaciers in view; the selected glacier always rises. Geometry: DHM200 resampled to 100 m with Catmull-Rom bicubic interpolation (smoother, no new landforms), lifted above the local valley floor, so the raised outline follows real valleys and fades into the slab top with no base. Where the relief data ends at the national border the sculpture is cut cleanly, like the slab wall. Heights ×2.2 close up, up to ×9 on the national overview (shown in the footer). Soft shadows and ambient occlusion are computed from the same relief.
* **Ice.** Translucent blue, clipped to the SGI 2023 outlines; colour deepens with thickness. In "ice through time" it is the model (2023 pattern × GLAMOS catchment volume ratio); the faint layer above shows the 1915 model surface.
* **Annotations.** Black name tags with thin leader lines; the number is the glacier's own modelled volume for the selected year. The selected glacier also shows its catchment change since 1915.
* **Derived, not official:** lakes and rivers are computed in the browser from DHM200 (level areas / flow paths draining > 250 km²). The relief ends at the national border, so border lakes and rivers are incomplete. City positions are approximate centre coordinates.
* Not shown because the data is not in the project: canton boundaries, a global temperature series, a finer elevation model.

## Data status

| Data | File in `data/` | Used for |
|---|---|---|
| swisstopo DHM200 relief | `terrain/DHM200.asc` | relief (incl. the strip outside Switzerland on the main map), bedrock, derived lakes and rivers (atlas) |
| swisstopo swissALTI3D (2 m, 2024/2025) | `terrain/swissalti3d_2m/` (414 tiles, not in git) | finer relief in the Aletsch pilot area (25–100 m, main map) |
| swisstopo SWISSIMAGE (2 m version, 2023/2024) | `aerial/swissimage_2m/` (414 tiles, not in git) | grayscale aerial texture in the Aletsch test area (main map) |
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
* `09-clay-map/`: the main 3D map as white clay fading into the background at the border, orthographic camera.
* `10-solid-model/`: the main 3D map as a solid relief model with the neighbouring relief, walls, base and contact shadow (snapshot, see its README).
* `11-white-clay/`: white clay relief on a white background, light panels (snapshot, see its README).
* `12-dark-atlas/`: the current design (navigation, key figures, chart stack, compare) in its dark version: graphite rock on #0B0D0F (snapshot, see its README).
* `13-light-atlas/`: the same design in light, before the terrain rework (decimated overview mesh, ×2.6, contour lines on the ice; snapshot, see its README).
* `14-alti-pilot/`: light-grey stone on #EEF0F2 with the swissALTI3D pilot and chunked LOD, before the black-and-white photographic redesign (snapshot, see its README).
* `15-toned-light/`: the toned light version (blue-grey sky, warm light, frosted-glass dock) before the dark grey theme became the default (snapshot, see its README).
