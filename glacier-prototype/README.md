# Prototype Specification: Swiss Glaciers — DATA VISUALIZATION

## Main page: 3D map of Swiss glacier ice, 1915–2026 (`index.html`)

**Look (December 2026):** black-and-white photographic terrain ("The Unseen"), an interactive exhibition rather than a dashboard.
* **Relief:** everything DHM200 contains, i.e. Switzerland plus the strip of real neighbouring relief (from `tools/prepare_terrain_ext.py`). Smoothed once (~200 m), heights ×2.0. The overview mesh uses every 200 m DHM200 node. Close-ups are cut into chunks with level of detail: each chunk is meshed at 25, 50 or 100 m depending on how large it appears on screen, and rebuilt as the camera moves. **Around the five largest / key glaciers the relief is swisstopo swissALTI3D** (2 m, averaged to 25 m): the Aletsch pilot area (LV95 E 2635–2653 km, N 1136–1159 km) and, each as its SGI 2023 outline plus ~1 km, Gornergletscher (E 2623–2636, N 1084–1094; 107 tiles, the rest is Italy), Fieschergletscher (E 2646–2659, N 1144–1158), Unteraargletscher (E 2650–2664, N 1152–1164) and Rhonegletscher (E 2670–2677, N 1158–1169). It blends into DHM200 over the last 2 km of each area and also replaces DHM200 at 200 m there, so relief, ice and shadows agree. Without a selected glacier the close-up stays on this area, so its fine relief is also seen from the overview. Elsewhere close-ups go down to 50 m with bicubic (Catmull-Rom) interpolation between the DHM200 nodes: this rounds off facets but adds no landforms. The outline follows the national border: the swissBOUNDARIES3D polygon is drawn antialiased in the browser (~94 m per pixel, plus blurred copies), Beyond the border the relief continues as far as DHM200 has data and dissolves into the sky over a wide, rounded band (~1–22 km from the data edge), so the data's rectangular steps are not seen; where the data end at the Swiss border (south of the Alps) the relief fades over ~1–7 km. The camera can zoom out only about 1.3× beyond the start view (1.08× in 2D) and its centre stays over Switzerland, so the end of the relief stays out of sight. Outside Switzerland the relief is paler, less contrasted and cooler, with a soft grey band just outside the border; the national border itself is a smooth dark line from the same vector polygon. DHM200 holds little relief south of the Alps, so there the map ends close to the border.
* **Shading:** toned monochrome, like a split-toned print: lit faces slightly warm, shadows cool blue-grey. Gentle high ground is light, steep faces are dark rock, lower slopes mid to dark grey; this is a rendering of slope and altitude only, not snow-cover data. One hard sun from the west, a weak sky light, soft cast shadows and ambient occlusion computed from the relief, ACES filmic tone mapping. Aerial perspective with distance and a light mist in the low valleys use the same colour as the sky at that height on the screen, so there is no edge between land and sky. A final pass paints the sky (cool blue-grey at the top, warm light mist near the horizon, a soft warm glow of the low western sun in the upper left, over sky and relief alike), a fine animated film grain and a faint darkening of the corners. The stone grain is a surface material only.
* **Aerial image (the same five areas):** swisstopo SWISSIMAGE (2 m version) as a grayscale texture on the relief, averaged to 6 m (`tools/prepare_swissimage.py`), one image per area (`aletsch_gray.jpg`, `gorner_gray.jpg`, …); the image of the chosen glacier's area is loaded when it is selected, and the triangle card crops its photo from it. Used in the photographic look, not in the point-cloud look. It replaces the procedural material there; only part of the computed light is laid over it, because the photo already holds the light of its flight day. It fades in over about 2.5 km at its edge and only on approach (camera closer than ~55–95 km), so it never reads as a rectangle. The photo shows the glaciers as they were on the flight day; the modelled blue ice of the chosen year lies over it as a separate layer.
* **White theme (default since this version):** a light relief in the tradition of Swiss cartography (Eduard Imhof's relief shading). A pale paper sky; the ground pale warm grey in the lowland and almost white up high; lit slopes slightly warm, shadows cool blue-grey, and the shading grows stronger with altitude, so the high Alps stand out and the lowland stays calm; steep high rock a little greyer. No contour lines. The glaciers are clear blue ice, pale where the modelled ice is thin and deeper where it is thick, with a crisp blue margin, lit by the same sun; extent and thickness come from the same ice model as in the other looks. Very faint film grain, no aerial photo. The shell of lost ice since 1915 (or the comparison year) is only a faint veil here, without its edge line. The footer switch cycles White → Point cloud → Dark → Light; `index.html?theme=white|points|dark|light`; the choice is remembered in localStorage (`mapTheme`, not saved in embed mode). The story page keeps `theme=light`.
* **POINT CLOUD (experimental, `index.html?theme=points`):** the same map drawn only with dots, as ink on warm paper (#F4F3EF), after dotted-terrain prints: one monochrome language of fine, translucent dots, with three clear roles: the relief is the ground (soft graphite, light), today's ice is the figure (near-black, dense), the lost ice is a light hollow veil above it under a dotted lid at the base year's level; no coloured layer on the map. **1 dot = 0.0001 km³ (100 000 m³) of ice**, and the numbers of dots are the GLAMOS volumes: in every catchment, the ice dots of a year equal its volume (1 066 980 in 1915, 896 180 in 1980, 747 570 in 2000, 425 580 in 2026: Switzerland's volume in km³ × 10 000), and the lost-ice dots equal the volume lost since 1915 or the comparison year (641 400 light dots = 64.1 km³ lost 1915–2026). Where a dot sits is an *estimated reconstruction*: the pool of dots is spread over the modelled ice thickness (thicker ice holds more dots), each at a random spot in its 100 m cell; every dot has a fixed random rank, so in any year both the remaining and the lost ice spread over the whole glacier in proportion to thickness (the level falls everywhere, as in the ice model). Dots fade in and out smoothly between years; the geometry is built once and only a few uniforms change with the year.
  * *Today's ice:* a dark, dense body of dots through the modelled ice column (bed to surface), with a crisper top, so where the ice lies now and its surface read at once. Dots hold the surfaces: most sit close to today's ice surface (few float inside the column), so close up the ice reads as a surface, not as dust in the air. Dots on the outline of the ice (a cell with a neighbour without ice) are darker, more so close up, so the ice margin is a clear dotted line.
  * *Lost ice (shown from the start; legend button to hide it):* light grey dots in the shell between today's ice surface and the base year's surface at their cell: a hollow veil whose height is how far the ice level fell; its dots gather towards the base year's level, so the veil reads as a former surface rather than a cloud. On top of it the base year's ice surface is a dotted lid with darker dotted contours every 50 m, so it reads as a level (a guide, not counted; on the 2023 outline of the ice model). Seen from above a whole column falls on the same pixels, so ice dots get fainter the more steeply the camera looks down (by the camera's tilt, the same over the whole screen; today's ice less so, the veil and the lid more).
  * *Dots:* fixed 1.25 px (relief) and 1.0 px (ice) on screen, no size attenuation, round with a soft edge, transparent, no depth writes. The relief surface is drawn into the depth buffer only (no colour), so dots behind a ridge stay hidden: the mountains read as a solid topographic form, with no far side showing through. Relief dots are a soft graphite, their alpha follows the steepness of the slope (200 m surface normals): ≈ 0.025 on flat ground and valley floors up to ≈ 0.24 on steep faces and ridges (darker still very close, where the nodes stand apart), nudged by light and shade, so the folds read even from straight above without competing with the data; under the ice the bed stays quiet. Today's ice near-black (alpha 0.16, crisper top), the lost-ice veil light grey (0.12), the base-year lid near-black (0.30, contours stronger); ice dots get bolder close up and thinner far off, where many share a pixel. Close up the dots do not grow into blurry spots: relief dots get slightly smaller (to 0.85×) as the nodes stand apart, and all dots have a crisper edge.
  * *Relief:* every node of swisstopo DHM200 (200 m; the close-up chunks use their finer grid) is drawn 3 times, each copy at a fixed random spot of its cell, carried along the tangent plane of the slope (a first-order interpolation between nodes): no grid rows. Far off, the finer close-up grid keeps the tone of the 200 m grid around it (extra dots fainter), and the overview and close-up cross-fade over the last 1.8 km of the close-up window (no square or seam); the skirt ring and shared border row of each chunk are left out. Close up (200 m nodes > ~6 px apart on screen) the fine grid shows its full ink, slopes facing away from the camera fade, and faint dotted contours every 500 m, ~1.2 px wide on screen, appear within ~30–60 km of the camera; closer than ~10–24 km thin dotted contours every 100 m fade in as well. The number of relief dots does not change with the year.
  * *Panorama (default, `?theme=panorama`):* the map as a printed mountain panorama poster: a pale grey-white shaded relief (low valleys a warm light grey, high ground near white, steep rock a little darker; soft shadows), the modelled ice of the year in cool blue-white, deeper blue where it is thick, the 1915 ice as a thin rose line. The camera looks from the north-northwest over the Bernese Oberland towards the Valais, so the foreground is Swiss relief and the area outside the Swiss height model lies at the horizon. A white poster frame; a title block between two thin rules at the top left ("The Swiss Glaciers", then "Viewed from the …", worked out from the camera direction, and the year); glacier names in teal letter-spaced capitals laid along each glacier, from its highest to its lowest SGI 2023 outline point, turned to read left to right; the five key glaciers larger, with SGI area, modelled volume and change since the base year in italic. Close up the SWISSIMAGE photo is printed light. The guided tour (below) works the same, with a plain caption block on the right. Peak names are not shown: no names dataset is in the project.
  * *Night map (`?theme=night`):* the dark photographic relief re-lit as a night map of Switzerland: the whole country seen from above, north up, on a deep blue-black sky with a few faint stars (decoration); the relief in cool moonlight, the glaciers as the only light (the modelled ice of the year glows pale blue, its outline area is lit on the relief so small glaciers still read at country scale), the 1915 ice as a thin warm rose line. No windows: a headline on the night gives the Swiss ice volume of the year (GLAMOS) and its share of 1915; glacier names are italic serif in ice blue, as on Swiss maps. Close up, the SWISSIMAGE photo is toned to the night blue. **Tour the five largest glaciers**: the camera flies to Aletsch, Gorner, Fiescher, Unteraar and Rhone; at each, time runs 1915 → 2026 and a caption gives the SGI 2023 area and altitude range and the modelled volume then and now (catchment-scaled model, so the % is the catchment's). Clicking the map or Esc ends the tour. The other looks stay available with `?theme=night|white|points|dark|light`; the saved choice uses a new key (`mapTheme3`), so the panorama opens first once.
  * *Minimal paper look (point-cloud view):* warm paper ground (#eeebe6) instead of the dark sky; all text is plain dark monospace set straight on the page, with a thin paper halo where it crosses the relief; no windows, blur, frames or shadows. The timeline is the paper foot margin of the page. The legend shows titles and figures only, its explanations appear on hover. Glacier labels are a small black square with the name (key glaciers: name, area, ice of the year, change since 1915 in pink).
  * *Mono + spectrum look (before the paper look):* the point-cloud view is a soft grey world in black and white, as through a long lens: the far distance at the top and the near ground at the bottom melt into blur (depth of field in the final pass), bright surfaces break into a fine 2 px stipple, and thin horizontal light streaks in one spectral accent (amber → magenta → violet) drift across the horizon band, brighter while time is playing. The streaks, blur and stipple are decoration and carry no data. The same accent marks what melts: the rim of the lost ice, the year scale, the melt line and loss figure in the glacier card. The interface is frosted grey glass with black type; the black play button has a spectral halo. The data colours of the timeline (temperature stripes, mass balance) are unchanged.
  * *Dawn look and snow surface (interactive):* the point-cloud view is drawn in an alpenglow palette: a cool blue-grey sky fading to a warm peach horizon, the relief as dots lit by the same low sun as the other looks (slopes in shadow dense cool slate, slopes in the sun sparse and warm rose: a hillshade in dots, so the mountains read as 3D forms). The ice of the year is not dots but a solid snow-and-ice surface over the modelled thickness (2023 ice model scaled to the GLAMOS volume of the year): rose-white where the low sun strikes it, cool blue in its own shade, bluer and more glassy where it thins at the margin, with faint bands every 50 m of thickness; it sinks and shrinks year by year. The 1915 ice (with *Compare* or *Lost ice*) is a faint glass above it. The cursor is a lamp: a soft warm pool of light on the relief and the water under it (nothing moves). The map renders continuously only while water is running or the light is easing.
  * *Climate:* the relief dots take one colour for the whole country, the MeteoSwiss Swiss-mean summer anomaly of the year (blue cooler → orange-red warmer than 1961–1990; no local values); the snow surface keeps its own colours.
  * *Performance:* THREE.Points sharing the terrain's own vertex buffers (no copies; the 3 relief passes reuse one geometry and one material), shading, jitter, thinning and the year all in GPU shaders, render on demand as in the other looks. About 12 million point vertices per frame; on an M4 Pro a camera turn runs at ~8 ms a frame (120 Hz), JS heap ≈ 200 MB.
  * The earlier "glass" look (glass and drifting particles) was removed at the author's request; the point cloud does not replace White, Dark or Light.
* **Themes (earlier):** dark grey (charcoal sky lighter towards the horizon, relief in mid greys with kept highlights, a light border line, dark glass dock). In the dark theme slow drifting smoke and cloud banks (procedural noise, decoration only, no weather data) lie low in the sky and over the land where the relief ends; the same clouds are in the terrain haze, so there is no seam. The ice has a soft blue glow (stronger where it is thick and at its rim) so it reads clearly in the dark; the toned light look stays available with the footer switch or `index.html?theme=light` (the choice is remembered in localStorage). The light look is also kept as a snapshot in `archive/15-toned-light/`.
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
3. **Each year (melt by elevation):** every glacier gets the volume V_glacier(2023) × V_catchment(year) / V_catchment(2023) (GLAMOS). How it loses or gains that volume follows the **Δh-parameterisation of Huss et al. (2010, HESS 14, 815–829)**, the method GLAMOS uses: each 100 m cell thins by s × Δh(h_r), where h_r is the cell's normalised elevation on its glacier (0 = top, 1 = tongue) and Δh depends on the size class (> 20 km², 5–20 km², < 5 km²). The factor s is solved per glacier and year so that the summed cell volume equals the GLAMOS-based volume exactly (checked: 108.18 / 86.95 / 47.64 / 42.51 km³ in 1915 / 1973 / 2023 / 2026; the Swiss GLAMOS series gives 106.70 / 86.24 / 47.64 / 42.56). Thin cells at the tongue melt out first, so the glaciers **retreat up their valleys and lose area**, not only thickness. Years with more ice than 2023 thicken the 2023 outline with the same pattern.
   * **Structure (approximate):** above the glacier's median elevation (SGI 2023, a common proxy for the equilibrium line) the surface is drawn as white firn, below it as blue bare ice; crevasses (broken lines across the flow direction) appear where the real ice surface is steeper than ~6–16°. Both are visual readings of the data, not mapped features. Catchments come from the SGI river-basin code (A1x Alpenrhein, A50 Linth, A51 Reuss, A54–56 Aare, B Rhone, B16 Saane, C0x–C5x Tessin/Simplon, C8x–C9x Bergell/Poschiavo, E Inn), checked against the GLAMOS catchment areas.
4. **Limits:** older outlines are not in the data, so the larger glaciers of the past appear as thicker ice inside the 2023 outline instead of wider ice; from 2023 on the glaciers shrink in area as the tongue melts out. Every glacier in a catchment follows the same curve. This shows the national and regional trend, **not the history of one glacier**. The panel says so when you click a glacier.

### Interface

* **Glacier labels (point-cloud look):** names stay on the map. The five key glaciers (Grosser Aletsch, Gorner, Fiescher, Unteraar, Rhone) always get a small glass plate with the SGI 2023 area, the modelled ice volume of the year and its change since 1915 (or the compare year); other glaciers show only their name, as many as fit without overlap. A plate is clickable and selects the glacier. The change in % is that of the glacier's GLAMOS catchment (the model scales every glacier of a catchment by the same yearly ratio), so glaciers of one catchment show the same %; there are no yearly volumes per glacier in the data.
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
* `tools/download_glacier_areas.py` (standard library, uses the two scripts above): swissALTI3D + SWISSIMAGE tiles for the detail areas of Gorner, Fiescher, Unteraar and Rhone glaciers (exact LV95 1 km tile ranges, list per area in `_tiles_<area>.json`; the Aletsch list `_tiles.json` stays). 379 new tiles, ~423 MB relief + ~60 MB images. Then `python3 tools/prepare_alti3d.py` (all areas together, `index.json` lists them under `areas`) and `python3 tools/prepare_swissimage.py gorner fiescher unteraar rhone`.
* `tools/prepare_climate.py` (standard library only, < 1 s): MeteoSwiss area-mean temperature of Switzerland (`data/climate/climate-data-swissmean_regSwiss_1.4.txt`, CHTM 1.4, doi:10.18751/Climate/Timeseries/CHTM/1.4): column `time` = year, `jja` = June–August mean. For 1915–2026 it writes `data-web/temperature_ch_summer.json` as `[year, anomaly, jja]`, the anomaly against the 1961–1990 mean of `jja` (12.105 °C; all 30 years present). `NA` stays `null`, nothing is filled in (1915–2026 has no gaps). Lists the file in `data-web/climate.json`. The original is unchanged (MD5 checked). Colour scale shared by stripes and tint: −2 °C deep blue, 0 grey, +1.5 light orange, +3 orange-red, ≥ +5 deep red.
* `tools/prepare_swissimage.py` (standard library + the built-in macOS `sips`, ~25 s): each 256 px JPEG block of the TIFF plus the shared tables (tag 347) is an ordinary JPEG, which `sips` decodes; luminance, a half-way brightness correction per flight year, 3 × 3 mean → `data-web/swissimage/aletsch_gray.jpg` (3000 × 3834 px, 6 m, 6 MB) + `index.json`.
* Ice model → `ice_model_100m_i16.bin` (91,632 cells: x, y, reference thickness, glacier, kind + catchment) and `ice_model.json` (parameters, per-glacier modelled volume).

```
glacier-prototype/
├── index.html, css/map.css, js/realmap.js   the site (Three.js r184, no build step)
├── lib/three/                               three.module.min.js, three.core.min.js, OrbitControls.js, postprocessing/ + shaders/ (MIT)
├── fonts/spacemono/                         Space Mono (SIL OFL)
├── tools/                                   data download and preparation; build_publish.py builds ../publish/
├── data-web/                                generated browser data (terrain, border, glaciers, thickness, ice model, history, swissALTI3D, SWISSIMAGE)
└── data/                                    original downloads (never modified)
../publish/                                  static hand-in copy of the site (built by tools/build_publish.py)
```


---

## One style: the block look (December 2026)
The project now has one look, taken from the glacier blocks: black page, matte grey relief, near-white ice, white type (light sans numerals, small monospace labels) on hairlines, no panels.
* **Main map** (`index.html`, `?theme=block`, the default; saved under the new key `mapTheme4`): the dark map re-toned as a lighter grey relief on black (no sky, no drifting cloud; land outside Switzerland sunk into the black), the modelled ice as a bright ice-blue white that glows (a bloom pass whose threshold only the ice passes, strong in the overview, fading to a hint close up), the glacier card and year scale black and square. Top left: "Switzerland" and links to the five blocks; top right: the Swiss ice volume of the year (GLAMOS) and its change since the comparison year. The style switch is hidden; the older looks stay reachable with `?theme=white|points|dark|light`. The climber, the timeline and the card work as before. `story.html` embeds the map with `?theme=light` and is unchanged.
* **Blocks** (`block.html?g=aletsch|gorner|fiescher|unteraar|rhone`): see below.
* **Real geography on the main map** (block look only): the map opens on all of Switzerland, north up and tilted a little, so the country's shape is read first; the national border is a white hairline; the relief is toned by elevation (Plateau, Jura and valleys darker and slightly warm, the Alps lighter, the ice near-white). On it, from swisstopo **swissTLMRegio 2026**: the lakes (≥ 0.05 km², dark and flat at their shore level in the DHM200, a faint white shoreline), the large rivers (FlowingWater, `Fluss`, class ≤ 5, thin grey-blue lines on the relief), the 16 largest towns (BuiltupP population, main place names only) and the names of the 18 lakes ≥ 8 km². Labels give way to each other and to the panels, and hide when zoomed in close. Prepared by `tools/prepare_tlmregio.py` (standard library) into `data-web/geo/lakes.json`, `rivers.json`, `places.json`; geometry only simplified (Douglas–Peucker 25 m lakes, 60 m rivers), nothing added.

## Glacier blocks (`block.html`)

*Removed in December 2026 (cleanup, ex210); kept in git history. The text below describes what it was.*
One cut-out block of relief around the Great Aletsch Glacier on black, after a 3D-terrain reference (a single terrain block with white labels on thin vertical lines). Separate page; the other pages are not changed.
* **Five blocks** (`?g=`): 01 Aletsch (E 2,635–2,653 km, N 1,138.5–1,158.5 km), 02 Gorner (2,623–2,636 / 1,085–1,094), 03 Fiescher (2,646.5–2,659 / 1,144–1,157.5), 04 Unteraar (2,650.5–2,663.5 / 1,152.5–1,163.5), 05 Rhone (2,670–2,677 / 1,158–1,169), each inside its downloaded 2 m area. The series links at the top keep the year. Where swissALTI3D has no heights (Gorner: 8.5 % of the block, south of the Swiss border) the block is cut down to its floor and the cut is drawn like the side walls; nothing is filled in.
* **Aletsch block:** LV95 E 2,635,000–2,653,000, N 1,138,500–1,158,500 (18 × 20 km), the swissALTI3D 2 m relief as 25 m means (`data-web/alti3d/L0`, inside the downloaded Aletsch area), heights ×1.5. The cut faces show 250 m height strata; the floor lies 500 m below the lowest point.
* **Ice of a year:** the same model as the main map: the 2023 reference thickness per 100 m cell (`ice_model_100m_i16.bin`), each glacier scaled by its GLAMOS catchment volume V(year)/V(2023) (Aletsch: Rhone) and spread by elevation with the Huss et al. (2010) Δh curves. The surface is the relief plus the modelled thickness change since 2023, only inside the SGI 2023 outline, so older, larger ice shows as thicker ice inside the 2023 outline, not as a longer glacier. The ice tint fades out where the modelled thickness drops below a few metres.
* **Labels:** the five largest SGI 2023 glaciers whose label point lies in the block (name, area), the highest point of the block (from the relief), and from 2023 on the lowest modelled ice of the Great Aletsch Glacier. Leader lines stay vertical in the 3D scene; a label that would cover another rises further.
* **Readout:** ice volume of all glacier cells in the block and its change since 1915, plus the Great Aletsch Glacier alone (18.1 km³ in 1915, 8.6 km³ in 2026, −52 %, the Rhone catchment trend).
* **Time:** slider 1915–2026 and a play button (space). Drag to turn, scroll to zoom.
* **Link with the main map:** the glacier card of each of the five glaciers on `index.html` has **Open as block →** (opens `block.html?g=<key>&year=<year shown>`); **← Map of Switzerland** on a block goes back to `index.html?glacier=<SGI id>&year=<year>`, which opens the map on that glacier in that year (list `BLOCKS` in `js/realmap.js`).

## Story page: how much, how fast, and the heat (`story.html`)

*Removed in December 2026 (cleanup, ex210); kept in git history. The text below describes what it was.*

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

*Removed in December 2026 (cleanup, ex210); kept in git history. The text below describes what it was.*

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
| swisstopo swissALTI3D (2 m, 2024/2025) | `terrain/swissalti3d_2m/` (793 tiles, not in git) | finer relief around Aletsch, Gorner, Fiescher, Unteraar and Rhone glaciers (25–100 m, main map) |
| swisstopo SWISSIMAGE (2 m version, 2023/2024) | `aerial/swissimage_2m/` (793 tiles, not in git) | grayscale aerial texture in the same five areas (main map) |
| swissBOUNDARIES3D national border | `boundaries/…LANDESGEBIET.*` | border, terrain mask |
| swisstopo swissTLMRegio 2026 (LV95) | `tlmregio/swisstlmregio_2026_2056.shp.zip` + extracted layers | lakes, large rivers, towns, lake names on the main map (block look) |
| Swiss Glacier Inventory 2023 | `glaciers/SGI_2023_glaciers.*`, `SGI_2023_locations.*` | outlines, names, area, length, elevation |
| GLAMOS ice thickness 2020 | `ice_thickness/icethickness_2020_r2020/` (270 files) | measured thickness, ice model where measured |
| GLAMOS Swisswide mass balance r2026 | `mass_balance/massbalance_swisswide_2026_r2026.csv` | volume, area, mass balance 1915–2026; ice model through time |

The Swisswide series is GLAMOS's extrapolation of field observations to all Swiss glaciers, not a direct measurement of each glacier.

**Not in the project yet** (would remove the main model limitations or complete the paper-prototype screens):
* GLAMOS gridded ice thickness for *all* glaciers (Grab et al. 2021) → would replace the volume–area estimate (now scaled by k = 0.46).
* ~~Older SGI outlines~~: added (1850, 1931, 1973, 2010, 2016), see "Real glacier extents through time".
* Per-glacier series: GLAMOS length change, mass balance observations, volume change (screen 01 expects `length_change.csv`).
* Temperature: MeteoSwiss Swiss summer temperature, NASA GISTEMP global (screen 02).
* SGI 2023 debris cover (`SGI_2023_debriscover.shp`), canton boundaries, finer lakes and rivers (swissTLM3D; swissTLMRegio is used now), a finer DEM for close views.
* Yearly water consumption (SVGW) and population (BFS); only the 2022 value (0.931 km³) is used.

## Screens (paper prototype)

*Removed in December 2026 (cleanup, ex210); kept in git history. The text below describes what it was.*

Every screen of the prototype has its own folder in `screens/`, numbered in the order a user sees them (`01_overview`, `02_glacier_selected`, …). Each folder has a `README.md` with the description and photos of the paper prototype; `screen.jpg` is the main photo, other images show other states of the same screen.

## Earlier versions (`archive/`)

*Removed in December 2026 (cleanup, ex210); kept in git history. The text below describes what it was.*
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

## Colour: monochrome with one accent (December 2026)

The block look (the default) uses black, greys and white only, plus one accent, signal orange `#ff5a1f`
(`ACC` in `js/realmap.js`, `--acc` in `css/map.css`). The accent marks loss and warmth and nothing else:
the ice lost since the comparison year (rim on the map, the red line in the glacier card, "−x % since"),
years with a negative mass balance, warm summers in the temperature stripe (grey = cool, orange = warm),
the comparison-year line and the bottom of the vertical year scale. The page is a dark grey `#2a2a2b` (not black); the relief a light
matte grey, kept below the glow threshold so only today's ice glows white; lakes and rivers mid grey. There is
no border line: outside Switzerland the relief dims across ~2 km and melts into the page over the next few km
(the blurred border masks) - into the background, which is a soft pool of lighter grey behind the map
falling off to a deeper grey at the window edges (sky shader, dithered; the same gradient in CSS behind it).

## Editorial redesign: "The Unseen" (December 2026, block look = the default)

One screen, a digital exhibition rather than a dashboard. Older looks stay reachable with `?theme=`; `story.html` (embedded light map) and `atlas.html` are unchanged.

* **Palette:** page `#17191C` (with a faint lighter pool behind the map), terrain a cool mid grey around `#62666D` with gentle slope contrast and a little haze with distance and over the lowland, remaining ice `#A4C9DE` (one flat colour shaded by light only, no thickness colouring), ice loss `#D97855` (lost-ice rim on the map, hatching in the charts and triangle, losing years, the headline), text `#F2F1ED`. The selected glacier's ice turns near-white. No border line: the relief outside Switzerland fades into the page.
* **Type:** Helvetica Neue only (Inter / Helvetica / Arial as fallbacks), regular and medium weights, sentence case, large numerals; no monospace.
* **Top left:** *The Unseen*, the share of Swiss glacier ice lost between the comparison year (default 1915) and the selected year, and the mean loss per year over the last ten years. **Top right:** ice remaining and ice lost (km³), and three controls: *What it means* (water equivalence), *Places* (town and lake names, off by default), *i* (sources, method, limits, the five block links, navigation). All figures are GLAMOS Swisswide, computed for the selected year.
* **Bottom:** play/pause, the year, *Compare with*, *Climate* (map tint), and ONE chart that is also the timeline (drag or click on it): *Ice volume* (area: remaining ice; hatched band up to the 1915 level: ice lost), *Mass balance* (bars around zero, losses in the loss colour), *Summer temperature* (MeteoSwiss JJA anomaly vs 1961–1990 as bars, ice-blue → grey → loss colour). The value of the selected year is shown top right of the chart; later years are dimmed.
* **Selected glacier (right):** name, share of ice lost since the comparison year, modelled ice left (km³), and the triangle: an abstract volume, not the mountain. The outline is the comparison-year volume (hatched = lost); the filled triangle shares its base and is scaled by √f, so its AREA is the share left. It is labelled as an estimate from the catchment volume change (GLAMOS) applied to the glacier's modelled 2023 ice.
* **Water equivalence:** lost ice × 0.9 (ice → water) ÷ 0.931 km³ (Swiss public water supply, SVGW 2022) = years of supply, drawn as one square per year, with the note that this is a volume comparison, not usable drinking water.
* **Removed from the main screen:** the vertical year scale, the climbing figure, the long introduction, SGI ids, the navigation hints (now in *i*). No D3 is used in this project; the charts are plain SVG as before.

### Cinematic art direction (after a reference of a mountain-expedition site, translated, not copied)

* **Type (current):** one monospace family, *Space Mono* (SIL Open Font License 1.1, self-hosted in `fonts/spacemono/` with its `OFL.txt`, downloaded unchanged from github.com/google/fonts, `ofl/spacemono`; regular and bold only), in two voices after a poster reference: uppercase and tracked for the title, the sentence, labels and controls; large untracked numerals for the figures and the year; sentence case for the longer notes. Short notes sit in a line box with an offset second outline. The Joyride WIDE version below was replaced.
* **Display face (earlier):** *Joyride WIDE* (TypeJuice), a wide geometric display face, used only for the title, the headline loss, the major figures, the glacier's loss and the year; everything else Helvetica Neue. It is referenced as a locally installed font (`font-family: "Joyride WIDE"`), not embedded: on a computer without it the page falls back to Helvetica Neue. Publishing the site with it needs a web licence from TypeJuice, or an open-licence wide face instead.
* **Monochrome:** neutral greys and near-black (`#0D0E0F`); the landscape fills the screen as a cinematic backdrop with a vignette. Colour only where it is data: ice `#A4C9DE`, loss `#D97855` (map rims, hatching, mass-balance losses, warm summers, the glacier's loss).
* **Layout:** small source line top left, *The Unseen* centred top, controls top right as plain text; the sentence large at the right; ice remaining / lost as a short list at the left; the headline loss (e.g. *−60%*) as the "wordmark" in a band framed by two full-width hairlines above the chart. A selected glacier takes the sentence's place at the right (name, loss in the display face, triangle, ice left), without a card.

### Space Mono refinement (December 2026)
- Space Mono is the only typeface: bold cut for the numerals (−60 %, the figures, the year, a glacier's loss), regular for everything else.
- The headline loss, the two figures and the sentence sit in the band between the two hairlines, so the relief stays clean. Labels are numbered (01, 02; chart views 01–03), and small registration ticks mark where the hairlines meet the margins.
- Charts are drawn with thin marks. Ice volume has one hairline per year: solid ice-blue for the ice left, dotted loss colour up to the 1915 level for the ice lost, plus a thin line along the tops. Mass balance and summer temperature are stems from zero with a square end. Years after the selected one are dimmed.
- The glacier triangle is drawn in contour-like horizontal lines: solid ice-blue lines for the ice left (area-true, as before), dotted loss-colour lines for the ice lost.
- Same data as before; only the drawing changed.

### No lines, one page, photo triangle (December 2026)
- No decorative lines: the hairlines, registration ticks, outline boxes, tab underlines and the chart's zero lines, year ticks and cursor line are gone. The ice-volume chart is two flat areas (ice left, ice lost since 1915), and mass balance and temperature are plain bars.
- Everything is on one page. The water equivalence is the third figure (03: km³ of meltwater = years of Swiss public water supply), so the "What it means" panel is no longer needed (its button is hidden; the markup stays). Its method note moved into About.
- The glacier triangle holds the swisstopo SWISSIMAGE aerial photo (greyscale, 2023–2024) of the selected glacier: tinted ice blue inside the area-true triangle of ice left, dim and warm in the part lost. Photos exist in the project only for the five areas around Aletsch, Gorner, Fiescher, Unteraar and Rhone. Other glaciers keep flat colour, and the note says so.

### One combined chart (December 2026)
- The three chart tabs are gone. The timeline is one chart with three strips on the same years, stacked (no second y-axis):
  - 01 ice volume (area: ice left, and ice lost since 1915 up to the 1915 level);
  - 02 annual mass balance (bars below and above zero);
  - 03 summer temperature anomaly vs 1961–1990 (one colour stripe per year).
- Each strip shows its value for the chosen year at its right end. Years after the chosen one are dimmed in all three strips. Dragging along the chart still changes the year.

### Climber (December 2026)
- When a glacier is selected, the climber that the other looks already had now walks in this look too. It starts at the centre of the glacier's box and climbs uphill step by step along the relief (always to the highest neighbour 50 m away) until no higher point is near, then plants a flag. The route follows the relief and is not a real mountaineering route.
- Restyled for this look: graphite jacket (reads on the snow), white helmet and flag, ice-blue pack and goggles, a soft dark halo. The footsteps are small dots, not a line.

### Ibex instead of the climber (December 2026)
- In this look an alpine ibex (*Capra ibex*) walks up from the selected glacier instead of the climber. It follows the same uphill route and stands with its head raised at the top. It is drawn in code on a canvas (no image file): side view, graphite coat with a lighter belly, long ridged horns curving back, a beard, and two walking frames. The other looks keep the climber.

### Livelier map and background (December 2026)
- The relief is colour-graded as under a low sun: sunlit slopes a warm stone white, shaded slopes a cool blue slate, light on the high ridges. The lowland is darker and cooler, so the Alps stand out.
- The background has a cool slate pool of light behind the map, a soft high mist (static noise) and a faint band of cold light on the horizon. The vignette is lighter at the top.
- After 10 s without input the camera sways slowly (about ±10°, about a minute per swing). Any click, scroll or key stops it.

- *Ibex switched off for now (December 2026):* `startClimb` returns early in this look. The drawing (`ibexTex`) is kept; deleting that one line brings the ibex back.

### Dusk palette (December 2026)
- The colours follow an alpenglow photograph the user shared (palette only, nothing copied). The sky is a muted blue-slate high up, warming to a soft peach at the horizon behind the Alps, with thin warm haze layers. Below, deep blue-grey keeps the text readable.
- The relief: shaded slopes in deep blue, sunlit slopes a neutral stone low down turning a soft rose on the high summits, dark slate rock. The lowland sinks into the blue dusk, and the lakes are dusk blue. Distant terrain fades into the sky colour behind it.
- The ice keeps its data colour (ice blue), and loss keeps #D97855. The summit light is kept rose rather than orange so it does not read as loss.

### Realistic clear-day palette (December 2026, replaces the dusk palette)
- The dusk palette read as a desert, so the colours now follow a clear-day Alpine photograph the user shared (palette only). The sky is deep blue high up, a paler hazy blue at the horizon, with a few faint high wisps. The ground is dark navy for the text, and the lakes are deep blue.
- The relief has muted green-grey meadow low down, grey rock on steep and high ground, and shadows in a cool sky blue. Seasonal snow (drawn, not data) covers gentle slopes above about 2,350–3,100 m in neutral white-grey, so the ice-blue glaciers stay distinct. Distant terrain fades into the blue haze.
- Unchanged: ice blue for the glaciers, near-white for the selected glacier, and #D97855 for lost ice. The warm patches seen close up are the lost-ice layer (data), not rock.


### Light sky (December 2026, replaces the clear-day palette)
- Map colours follow the earlier light map from the user's screenshot: a white snowy relief with soft cool grey-blue shadows, the lowland slightly greyer, lakes in a mid blue.
- The sky is a soft light-blue gradient: clear pale blue high up, almost white at the horizon and below.
- On the light ground the glaciers are a clearer blue. The selected glacier is a deep blue with a dark-blue outline. The ice data colour in the charts is `#6c9fcc`, and loss keeps #D97855 (text #c4603d).
- All UI text is now dark ink (#17191C) on the light sky, and the lower band fades to the pale sky (#E9EFF5) instead of to black.

### Blue hour (December 2026, replaces the light sky; the palette chosen for the page)
- The light sky did not suit the page, so the palette is now "blue hour", just after sunset. The sky is deep navy with a cold glow behind the Alps and faint high veils of mist, darker at the sides.
- The relief: silver-white snow on the high, gentle slopes (drawn, not data), blue slate rock and lower ground, deep blue shadows, and the lowland sinking into the navy dusk. Lakes are deep navy.
- The ice is luminous glacial blue (the only thing that glows), and the selected glacier near-white. The chart ice colour is back to #A4C9DE, and loss stays #D97855.
- The text is light again, and the vignette's dark is the sky's navy (#0B1220). The light-sky CSS block was taken out (a copy is in the scratchpad backups).

### Dark rock, blue sky, white glaciers (December 2026, replaces blue hour)
- Following a clear-day Alpine photograph the user shared (palette only): the land is dark grey rock, with lit faces in a mid stone grey, shaded faces a near-black blue-grey, and the lowland a little darker. No snow is painted, so the glaciers are the only white on the map. Lakes are near-black blue.
- The sky is a blue gradient: deep steel blue at the top to a pale hazy blue at the horizon behind the Alps, darkening to slate blue (#0F1720) under the text. Distant terrain fades into the pale blue.
- The glaciers are white, blue-grey in their own shade. The selected glacier is ice blue (#A4C9DE, the chart's ice colour) with an ice-blue outline, and the hover outline is white. Loss stays #D97855.

### Realistic rock texture (December 2026)
- The relief no longer looks like a plaster cast. On the dark grey rock the shader draws a surface (not data):
  - mottled stone, using noise at three scales;
  - streaks along the fall line on steep faces (gullies and strata);
  - lighter scree on gentle slopes below the faces;
  - a hint of brown-grey stone and of alpine meadow lower down.
- Close up, where the swisstopo SWISSIMAGE aerial photo exists (the five glacier areas), the real photo takes over (90 %), so there the texture is the actual ground.

### Sky from SKY_GLSL + load fix (2026-12-07)
- `SKY_GLSL` replaced with the supplied block (pale blue-grey at the top → slate blue at the bottom, a faint warm glow). The block-look override in the sky shader was removed; only ±0.5/255 dithering against banding is left, so the main page shows this sky as is.
- `js/realmap.js` had been replaced outside this workflow by a shorter rewrite (it read manifest keys that do not exist, so the map did not load, and drew grey slabs around the country). The previous version (dark rock + realistic rock texture) was restored and only the new SKY_GLSL and the override removal were applied on top. No data changed.

### Map colours aligned with the accent #D97855 (2026-12-07)
Only colour values changed in `js/realmap.js`; lighting, geometry and logic are unchanged.
- `ICE_HEX` `#9ecae1`; thickness `RAMP` `#9ecae1 → #74add1 → #4575b4 → #2c5aa0 → #16386e` at 0 / 150 / 300 / 450 / 600 m.
- `terrainFS`: shared albedo valleys `(0.28, 0.34, 0.38)`, rock `(0.46, 0.51, 0.55)`, lit ridges `(0.84, 0.87, 0.90)` (seen in the non-block themes; the block look keeps its own dark-rock texture). Border contour line of the dark theme in the accent.
- `iceFS`: standard thickness gradient thin `(0.62, 0.81, 0.91)`, mid `(0.27, 0.51, 0.76)`, deep `(0.09, 0.24, 0.47)`; selected glacier `selC` in the accent.
- Lost ice: ghost shell `(0.92, 0.55, 0.42)`, lost-ice points `#d97855`, melt particles `#d97855 → (0.98, 0.72, 0.58)`.
- `buildGeography`: lakes `(0.08, 0.16, 0.24)`, rivers `(0.32, 0.48, 0.62)`.
Backup of the previous state: scratchpad `before-palette-d97855/`.

### Light grey map (2026-12-07)
Map colours only (WebGL, block look), after a reference picture: pale cool-grey relief with deep grey shadows in the
high Alps (same realistic rock texture, softer mottling), white glaciers that just reach the glow threshold, slate
grey-blue lakes `(0.44, 0.50, 0.54)` and rivers `(0.48, 0.55, 0.60)`, a soft light-grey sky (lighter in the middle,
faint white glow). Interface, CSS and data unchanged. Backup: scratchpad `before-lightgrey-map/`.

### Light UI to match the light grey map (2026-12-07)
`css/map.css` (new LIGHT UI section at the end) and `INKC` in `js/realmap.js`: dark ink `#1b1e21` on the light grey
page `#dadbdd`; the dark vignette is replaced by a fade into light grey at the bottom (and on the right while a glacier
is selected); the three figures get a frosted light backing so they stay legible over the Alpine shadows; chart labels,
tooltips, the About panel, place labels and hairlines switched to dark ink. Ice-figure text uses a darker ice blue
`#3f7ea6`. Backup: scratchpad `before-light-ui/`.

### Obsidian Chrome sky (2026-12-07)
`SKY_GLSL` in `js/realmap.js`: Alabaster Grey `#E5E4E2` at the horizon → Blue Slate `#536878` → near Onyx at the top,
with a faint pale light low in the sky. `css/map.css`: the header on the dark top turns light (`#E5E4E2`), the lower
band fades into Alabaster Grey with the dark ink. Backup: scratchpad `before-obsidian-sky/`.

### Obsidian Chrome sky, turned over (2026-12-07)
The sky now runs the other way: Alabaster Grey `#E5E4E2` at the top → Blue Slate `#536878` → near Onyx at the bottom,
so the chart and the figures sit on the dark lower band and stand out. Header in dark ink on the light top (light again
in the dark right column while a glacier is selected); figures, chart (`INKC` `#e5e4e2`), tooltips and the About panel
in light ink. Backup: scratchpad `before-sky-flip/`.

### Swiss red sky (2026-12-07)
`SKY_GLSL`: the middle of the sky is Swiss red `#DA291C` instead of Blue Slate (Alabaster Grey at the top, near Onyx at
the bottom). The distance and lowland haze over the relief is now a neutral grey `(0.820, 0.822, 0.826)` instead of the
sky colour, so the red does not tint the map; the map edges still dissolve into the sky. Backup: scratchpad `before-swiss-red/`.

### Swiss flag look (2026-12-07)
The whole sky is Swiss red `#DA291C` (a deeper red `#701208` only at the very bottom behind the chart), the light
relief reads as the white of the flag; all text is white (`css/map.css`, SWISS FLAG section; `INKC` `#ffffff`).
Backup: scratchpad `before-swiss-flag/`.

### White Swiss cross (2026-12-07)
Sky shader (block look): the white cross of the Swiss flag (flag proportions: arms 6/32 wide, the cross 20/32 across),
sized to 94 % of the screen width so the arms reach past the map, centred a third down the screen so the lower edge of
the horizontal arm stays above the figures; drawn in the sky, behind the map. The title "The Unseen" sits on the upper
arm and is set in Swiss red. Backup: scratchpad `before-swiss-cross/`.

### Back to blue (2026-12-07)
The Swiss red / flag / cross variants were set aside: `js/realmap.js` and `css/map.css` are back to the turned-over
Obsidian Chrome sky (Alabaster Grey at the top → Blue Slate `#536878` → near Onyx at the bottom). The Swiss-cross
version is kept in scratchpad `swiss-cross-version/`.

### Small Swiss flag (2026-12-07)
`index.html`: a small square Swiss flag (inline SVG, red `#DA291C`, white cross in flag proportions) before the title
"The Unseen"; sized in `css/map.css` (`.ed-id .ch-flag`, 13 px).

### Real glacier extents through time (2026-12-07)
New data (downloaded unchanged from doi.glamos.ch, CC BY 4.0, ≈ 26 MB): the Swiss Glacier Inventories **1850**
(Maisch et al. 2000), **1931** (Mannerfelt et al. 2022, LV03 → LV95 by +2,000,000 / +1,000,000), **1973** (Müller et
al. 1976), **2010** (Fischer et al. 2014), **2016** (Linsbauer et al. 2021), in `data/glaciers/inventory_sgi*/`.
`tools/prepare_sgi_history.py` writes `data-web/sgi_history.json` (all six inventories incl. 2023, Douglas-Peucker
12 m, 1 m deltas, 4 MB; areas 1788 / 1494 / 1311 / 944 / 961 / 860 km²).

Main map (block look):
- For a year the map shows the outline of the **nearest inventory** (no interpolation between inventories); the note
  under the year names it ("ice outline SGI 1931", "lost since SGI 1931").
- The year's ice beyond the 2023 outline is painted white on the relief (lit with it); inside 2023 the ice body of
  the model is drawn as before.
- Area that was ice at the comparison year's inventory and is not at the year's: orange tint on the rock.
- The outlines of every inventory from the comparison year to the year: thin lines, older fainter (steps of retreat).
- Ice colour follows thickness (GLAMOS radar where measured, the model elsewhere): thick ice a deeper ice blue.
- The selected glacier keeps its real ice colour (orange is only loss now).
- About panel: new section "Where the ice was".
Backup: scratchpad `before-sgi-history/`.
- Fix "ice floating in the air" (block look): in years before 2023 the modelled ice body used to rise above its
  2023 surface (thicker ice inside the 2023 outline) and stood as raised slabs next to the flat painted extent of the
  real outline; the lost-volume shell and its edge line hung in the air above it. Now the ice body never rises above
  its 2023 surface (after 2023 it still thins), and the modelled shell is not drawn: lost ice is the real lost area
  on the relief.

### Smoother, simpler history layer (2026-12-07)
Playback used to stall for 1–1.5 s at each inventory switch (1992, 2013, 2020): the overview (4096 px) and close-up
(2048 px) canvases were repainted with ~3,500 polygons and re-uploaded with mipmaps. Now the six inventories are
painted **once** per window into two RGB coverage textures (one inventory per channel: 1850/1931/1973, 2010/2016/2023;
overview and close-up 2048 px) and the terrain shader reads them; a year change only sets two uniforms. Measured in
the browser: playback 1915 → 2026 with no frame over 30 ms (before: three frames of 1.0–1.5 s).
New animation: between two inventories the shader **crossfades their real outlines** by the year (e.g. 1960 =
1931 → 1973 at 0.69), so ice fades from white to the orange of lost area as time runs, instead of jumping; nothing is
interpolated as geometry. The note under the year names the pair ("ice outline 1931 → 1973"). The outline of the
year is a thin dark line from the coverage (screen-space width). Backup: scratchpad `before-history-gpu/`.

### Ice loss in burgundy (December 2026)
The loss colour changed from orange `#D97855` to burgundy `#B23A3A` everywhere: the lost-area tint on the map, the meltwater particles, the volume chart, the mass-balance bars, the triangle and the legend. Figures and text in the loss colour use the lighter burgundy `#D4595B`, which stays legible on the dark lower band. Only colours changed; no data changed. The previous files are in the session scratchpad backup `before-burgundy`.

### Ice loss in pink (December 2026)
The loss colour is now pink `#E8739A` instead of burgundy. It is used for the lost area on the map, the meltwater, the triangle, the figures, the loss in the volume chart (now drawn more opaque) and the negative mass-balance bars, so all of them read as one colour. The temperature stripes keep their own burgundy warm end, so heat and ice loss no longer share a colour. Only colours changed; no data changed. The previous files are in the session scratchpad backup `before-pink`.

### Structured legends (December 2026)
- **Map key** (bottom left, under "Compare with"): one row per colour, each with a swatch, a name and its source. *Ice today* (SGI 2023), *Ice in {year}, gone today* (white, with the inventories it is blended from; shown only before 2023), and *Lost {compare year} → {year}* (pink; shown only when there is a loss).
- **Charts:** each strip is labelled with its number, name and unit, plus a small colour key: volume *left / lost since 1915*, mass balance *gain / loss* (m water eq. per year), summer temperature *cooler / warmer* (°C vs 1961–1990). The value at the right now reads "in {year}".
- **Figures:** the 01–03 numbers are gone, because those numbers belong to the charts. The water figure now reads "water in the lost ice · N years of Swiss public supply".
Only text and layout changed; no data changed. The previous files are in the session scratchpad backup `before-legends`.

### Start view without the right-hand sentence (December 2026)
The sentence on the right of the start view ("Switzerland's glaciers lost N% of their ice between 1915 and 2026", plus the 10-year rate in km³ a year) is hidden. The big % on the left and the figures already say it. The text is still computed in `renderEditorial`, so it can be brought back by removing one CSS rule (`#ed-lede`, at the end of css/map.css).
### Quieter figures (December 2026)
The three figures (ice remaining, ice lost, water in the lost ice) no longer sit in dark boxes with large numbers over the map. They are one calm row of small text in the dark band, just above the charts and aligned with them. Only the "lost" number keeps the pink. The figures are the same. The previous files are in the session scratchpad backup `before-quiet-figures`.
### Thin headline (December 2026)
The big national % on the left ("−60%") is now Space Mono Regular instead of Bold. That is the thinnest weight the font has. It also has no shadow behind it. The selected glacier's % ("−52%") uses the same thin weight.

### Data palette (December 2026)
The charts, figures and triangle use their own palette, which passes the colour-blind separation and contrast checks on the dark band:
- ice (left, gain): blue `#3FA9D6`
- ice loss: raspberry `#E0457B`
- summer temperature stripes: blue (cooler) → neutral grey at 0 → amber → red-orange (warmer), so heat stays clearly apart from loss

The ice-volume areas are drawn more opaque (0.85 / 0.8). The map, its key and the background are unchanged: the map keeps its pink lost area, and the map's optional climate tint keeps its own ramp. The previous files are in the session scratchpad backup `before-data-palette`.
Update: the loss in the data is now burgundy `#B8434A`. As text ("64.1", "−52%") it is a touch lighter, `#C4535A`, to stay legible on the dark band. The ice is a softer, less saturated blue, `#6F9CBD`, and the cool end of the temperature stripes uses the same muted blue. The map is still unchanged. Backup: `before-burgundy-data`.

### Title on the left (December 2026)
"The Unseen" with the Swiss flag now sits top left, with the credit lines (Swiss glaciers 1915–2026 · GLAMOS · swisstopo · MeteoSwiss) under it. The top right is empty: the "Places" button is hidden, and "About the data" (i) moved to the bottom left, under the timeline controls. It still opens the same panel. On narrow screens the old layout is kept. Backup: `before-title-left`.
Update: the data colours are muted. Loss is a dusty burgundy `#9C4A50` (as text `#B5646B`), ice is slate blue `#7D98AB`, and the temperature stripes run slate blue → grey → ochre → terracotta. The volume areas are at 0.75 opacity. The map is unchanged. Backup: `before-muted-data`.

### Opening: the ice rewinds 1915 → 2026 (December 2026)
On first opening, the map starts in 1915 with only the title, the credits, the year and the big %. After about 1.3 s, time runs to 2026 (eased, about 7 s), while the % counts the real GLAMOS volume change. The early years show a small gain (+1%), because the glaciers grew a little in the 1910s–20s. At 2026 the figures, charts, map key and footer fade in.
- **Skipping:** any click, key or scroll wheel ends it, and so does "Skip intro" (bottom right).
- **When it doesn't play:** after the first time in the same browser tab session (sessionStorage `unseen-intro`), with "reduce motion" turned on in the system, in embeds, and when coming back from a block page with `?glacier=`.
- **Code:** `startIntro` / `endIntro` / `introFrame` in js/realmap.js, and `body.intro` in css/map.css.

Backup: `before-intro`.
Update: the rewind now plays close over the Aletsch region. That area is inside the swissALTI3D close-up that loads at start, so the ice body, the white past ice and the pink lost area are all drawn. The camera approaches slowly while time runs. At the end, or on skip, it flies back to all of Switzerland (`introCamera`). The interface is hidden from the first frame, so it no longer flashes during loading. Backup: `before-intro-close`.

### Hero: Aletsch close-up with a live card, scroll to the map (December 2026)
The opening is now a hero, after the hero/scroll pattern of the Dribbble shot "Serac: Alpine Expedition Website Hero" (the layout idea only; no design or assets were copied).
- **Close-up:** the camera sits over the Aletsch region while time runs 1915 → 2026. When the rewind ends, the hero stays in 2026 close up, and the camera keeps its slow idle drift.
- **Side card (right):** coordinates (LV95 → WGS84, swisstopo formulas, 46°29′N 8°01′E), the glacier name, the year, the modelled ice volume (8.60 km³ in 2026), the loss since 1915 (−52%) and the SGI outline in use. It shows the same numbers as the glacier panel. The **Explore Aletsch →** button opens the glacier.
- **Scroll:** "Scroll to the map ↓" appears at the bottom. The wheel, a swipe up, ↓ / PageDown / Space / Esc, or "Skip to the map" (bottom left) fly back to all of Switzerland and bring in the interface. During the hero the wheel doesn't zoom the camera.
- **Code:** `startIntro` / `endIntro(to)` / `heroCard` / `lv95ToWgs` in js/realmap.js, `.hero-card` / `.hero-scroll` in css/map.css, and the markup in index.html.

Backup: `before-hero`.
Update: the hero now plays **every time** the page is opened. Before, it played once per tab session, so after one viewing it no longer showed; scrolling still leaves it at once. It is turned off with `?intro=0`. index.html loads `map.css?v=hero2` and `realmap.js?v=hero2`, so browsers don't keep the old files. On narrow screens (≤ 900 px) the card is a compact strip at the bottom. During the hero the year is shown only once, in the card.

### "How it works" pop-up (December 2026)
- **First visit:** a pop-up comes before everything else. It explains what you see (ice today, bluer = thicker; ice in the year shown that is gone today; ice lost since 1915) and how to use the site (Scroll → the map of Switzerland; Explore Aletsch; the timeline; drag / wheel and clicking a glacier). The Aletsch rewind waits until **Start**.
- **Later visits:** after the first time (localStorage `unseen-howto`) the rewind starts by itself.
- **Reopening:** the pop-up opens again from "How it works" in the hero card and from the links at the bottom left (next to About the data); the button then reads "Got it".
- **Leaving:** scrolling or Esc while it is open still goes straight to the map.
- **Code:** `showHowto` / `hideHowto` / `setupHowto` in js/realmap.js, `.howto` in css/map.css, `#howto` in index.html.

Backup: `before-howto`.

### Logo from story.html (December 2026)
"The Unseen" now carries the mark from story.html (a sun and one mountain stroke, inline SVG in `.ed-id .ed-mark`, drawn in the title's ink colour). The small Swiss flag moved to the credits line, before "Swiss glaciers, 1915–2026". story.html itself is unchanged. Backup: `before-logo`.

### Slate bottom instead of black (December 2026)
The lower band (behind the charts and the big %) is now a dark blue slate `#1D2329` instead of near-black `#0A0A0A`. The sky gradient's bottom colour (SKY_GLSL), the page background, the loading screen, the vignettes, the dimmed future years in the chart, the hero card and the "How it works" pop-up all use it. The map and the top of the sky are unchanged. Backup: `before-slate-bottom`.

### Three type sizes (December 2026)
The page uses only three font sizes. They are set as variables on `body.block` and applied at the end of css/map.css:
- **S `--fs-s` (10 px):** every label, caption, chart text, button and body text
- **M `--fs-m` (16 px; 14 px on narrow screens):** figures, the year, titles and names (The Unseen, the glacier name, the hero card year, the pop-up title)
- **L `--fs-l` (112 px; 96 px on short screens, 52 px on narrow ones):** the headline percentages, both all-Switzerland and the selected glacier

Checked in the browser by listing the computed font size of every visible text element: three values at 1400 px and three at 537 px. Backup: `before-3-sizes`.

### Loading screen (December 2026)
- **Background:** the site's own sky as a slowly breathing gradient (alabaster → blue slate → dark slate, darker towards the bottom (#14181C), a 7 s cycle).
- **Centre:** the logo with "The Unseen".
- **Progress bar:** a timeline from 1915 to 2026. The ice-blue fill and a plain dot move with the share loaded, and the year above the knob follows them. The year here is only the loading progress, not data.
- **Progress steps:** the data files cover 0–70 %, swissALTI3D 74 %, building the relief 86 %, light and shadow 94 %, done 100 % (`setLoad` in js/realmap.js). The step text sits underneath.
- **Layering:** the screen covers the whole interface until it fades out.
- **Reduced motion:** with "reduce motion" on, it does not animate.

Backup: `before-loading`.
Update: the "How it works" pop-up now comes first **every time** the page opens, and the rewind always waits for **Start**. While it is open, a stray scroll or swipe does nothing, so it can't be lost by accident. Esc or "Skip to the map" still go straight to the map.

### Data credits at the bottom (December 2026)
"GLAMOS · swisstopo · MeteoSwiss" is no longer under the title. It now opens the footer line at the bottom: "Data: GLAMOS · swisstopo · MeteoSwiss · heights ×2, … © swisstopo". Under the title there is only "🇨🇭 Swiss glaciers, 1915–2026". Backup: `before-credits-foot`.
Update: "🇨🇭 Swiss glaciers, 1915–2026" moved to the top right. The logo and "The Unseen" stay top left. On narrow screens it sits just under the buttons.

### Glacier name on hover
Hovering a glacier on the map shows its name (SGI 2023) by the cursor, in a plain white box with dark text in the site's small type size. Near the right edge the box opens to the left of the cursor. It stays hidden during the opening, while the how-to is open, and while you drag.

### Finding the glaciers on the start view
- **Today's ice in blue from afar.** On the whole-country view, today's ice (SGI 2023) is drawn in a clear ice blue so it stands out from the grey relief. The ice-lost area is a stronger pink there. Close up, the ice fades back to its white. The blend follows the camera distance (`farU`, about 70–160 km).
- **Names of the largest glaciers.** The existing label code now runs in the block look. Each of the largest glaciers (the five key glaciers first, then others above an area threshold that drops as you zoom in) gets a plain white plate with its SGI 2023 name. A thin leader line runs from the plate to a dot on the glacier. Clicking a plate opens that glacier. The plates keep clear of the title, the figures, the key, the chart and the controls. They are hidden during the opening, while the how-to is open and while a glacier is open.
- **Find a glacier.** There is a search field at the top right, under "Swiss glaciers, 1915–2026", that covers all named SGI 2023 glaciers. Pick a name from the list or press Enter to open it. Under the field a one-line hint reads "Hover a glacier for its name · click to explore".
- **Narrow screens.** The three figures (ice remaining, ice lost, water) moved from the Alps to the empty sky at the top left, one line each, in dark ink without boxes.

### UI polish: tooltip, contrast, name plates, key colours
- **Timeline tooltip.** The year tooltip over the chart (for example "1930 · summer …") now sits 12px above whatever lies just above the chart, such as the figures row or the map key, so it never covers the statistics. It stays within the chart's width, clear of the big percentage.
- **Contrast.** The secondary labels on the dark bottom are now #9fb0bf instead of light grey at 42–58% opacity. This covers the figure captions, Compare with, Climate, the map-key notes, the chart titles, units, keys and axis years, How it works, About the data and the credits line. On narrow screens the figures and controls sit on the light sky, so they use a firmer dark ink instead.
- **Glacier name plates.** The plates are more compact: dark slate at 78% with a thin light border and light text, turning white on hover. The gaps between plates are wider. From afar at most six names show (eight closer in), with no overlaps.
- **Key colours.** The lost-ice swatches in the map key and in How it works already used the map's pink, #e8739a. The map has no orange, so these stay pink. The "Ice today" swatch now runs from white to the overview's ice blue, #5494cc, as on the map.

### Melt in orange
Ice loss is now orange instead of pink and burgundy throughout the block look:
- **Map.** The lost area is #ff6b3d (shader `vec3(1.000, 0.420, 0.239)`), and the map key and How it works swatches use the same colour.
- **Charts.** The volume fill, the mass-balance loss bars, the compare line and the triangle use #e2643a (`ACC` in `realmap.js`).
- **Figures.** Loss figures, the glacier's −52% and the hero card are #ff7a4a on the dark background. On narrow screens, where the figure sits on the light sky, it is a deeper #c2481e.

Other versions (`body.points`, Atlas) are unchanged.

### Names and search switched off (for now)
The glacier name plates on the map and the "Find a glacier" search with its hint at the top right are hidden for now. A CSS block at the end of `css/map.css`, "NAMES AND SEARCH OFF FOR NOW", does this. The code is unchanged, so deleting those two rules brings them back. Hovering a glacier still shows its name.

### Melt in burgundy #9E2A2B
Ice loss changed from orange to burgundy #9E2A2B. It is used for:
- the map's lost area (shader `vec3(0.620, 0.165, 0.169)`);
- the map key and How it works swatches;
- the volume chart's lost area, now at full opacity;
- the mass-balance loss bars and the compare line;
- the triangle (`ACC` in `realmap.js`).

Loss figures written as text on the dark background (64.1 km³ lost, the glacier's −52%, the hero card) use a lighter tint of the same hue, #c8494a. #9E2A2B itself would be too dark to read there. On narrow screens, where the figure sits on the light sky, it is #9E2A2B.

### Back to orange
The burgundy #9E2A2B was reverted. Ice loss is orange again: the map and keys use #ff6b3d, the charts, mass balance and triangle use #e2643a, and the figures use #ff7a4a, as described in "Melt in orange" above.

### Loading screen: logo and bar only
The loading screen now shows only the logo (mark and "The Unseen") and the progress bar with its plain dot. The year on the dot, the 1915 / 2026 ends and the "Loading relief…" text are hidden. The status text is still there for screen readers.

### Glacier card: clearer triangle
The panel that opens when you pick a glacier was reworked:
- **Backing.** It sits on a quiet slate panel (58%, blurred), so it reads over the relief. The close button is inside the panel.
- **Triangle.** It is smaller and centred. A thin outline shows the outer triangle (the ice at the comparison year), and a light edge shows the inner triangle (the ice left, area-true).
- **Key.** Under the triangle a key gives both parts in km³: "Ice left in {year}" (the modelled volume of the year) and "Lost since {comparison year}" (the same estimate at the comparison year minus the year's), in the loss colour. For Aletsch in 2026 that is 8.60 km³ left and 9.50 km³ lost, which matches the −52%.
- **Method note.** It is now one short sentence-case line: catchment change (GLAMOS) applied to the 2023 ice model, triangle area = ice left, photo credit.
- **Narrow screens.** The card is compact (96px triangle) and fits above the controls.

### Hover highlight and a softer map edge
- **Hovering a glacier** now marks it in two ways, at any zoom. Its ice lights up near-white (a new `uHovG` uniform in the ice shader, like the selected-glacier highlight), so even a small glacier stands out from the blue ice on the whole-country view. A thin dark outline of its SGI 2023 extent also appears. Both sit alongside the white name label. Neither shows during the opening or while the how-to is open.
- **The edge of the map** melts into the gradient. Beyond the national border the relief now fades fully to the sky colour before the model is cut (`kOut` reaches 0 at the cut instead of about 28%). The step at the border itself is wider and gentler (`kIn` from 34% to 100% over a broader band). The relief inside Switzerland, the camera and the colours are unchanged.

### Dots from afar, real ice up close
On the whole-country view every glacier with a modelled ice volume (ice model, SGI 2023 outlines) is a dot at its label point, which shows the whole problem at a glance:
- **Size.** The dot grows with the glacier's estimated ice volume at the comparison year (4 px + 9 px × √km³, so small glaciers stay visible).
- **Blue core.** This is the share of that ice still there in the year shown. It is area-true: the core radius is √share.
- **Orange ring.** This is the share lost.

The estimate is the same catchment-ratio method as the glacier card (GLAMOS catchment volume change applied to the 2023 model). The dots follow the year slider and the compare year.

**Zooming in.** The blend follows the visible span (the larger of width and height). From 220 km up only the dots show. Between 220 and 120 km the dots fade out while the ice and the lost-area tint fade in. Below 120 km the dots are gone and the ice is its real white. The camera, the relief and the data are unchanged. Glaciers without a modelled volume get no dot, so no sizes are invented.

### Round glacier markers (from Prototype_interface)
The far-view dots were replaced by the round glacier markers of the `Prototype_interface` version (its `updateLabels()` markers and `.glacier-marker` styles), recoloured from violet to this site's ice blue.
- **Placement.** One marker per glacier sits at its label point. The diameter is 5 px + 3.7 px × √(SGI 2023 area, km²), with at least a 24 px click area. The largest glaciers are placed first, and markers never overlap each other or the editorial pieces. Smaller glaciers join as you zoom in (area threshold 1.5 → 0.75 → 0.3 → 0.1 km²).
- **Look.** Each marker is a soft radial gradient around #5494cc with a faint glow and a thin light rim. On hover it turns lighter and the glacier's name appears in the white label box. A click opens the glacier.
- **Zoom.** The markers fade out between a 220 and a 120 km view, while the white ice and the lost-area tint fade in, as before. They are hidden during the opening and the how-to.

The WebGL dot layer (blue core / orange ring) was removed.

### Markers: soft gradient, many at once
The markers now use the blurred style of the Prototype_interface markers, in this site's blues: a radial gradient from a deep slate-blue centre through the map's ice blue (#5494cc) to transparent, with no rim or shadow. On hover the centre darkens and the name appears.
- **Density.** Many glaciers show at once, about 190 on the whole-country view instead of 17. The area threshold is now 0.15 → 0.08 → 0.03 km² as you zoom in. Only the dense centres of the blobs keep apart, so their soft edges may overlap. There are at most 700 markers.
- **Size.** The diameter is 8 px + 3.7 px × √(SGI 2023 area, km²).

### Markers in orange
The glacier markers are now the site's melt orange (#e2643a → #ff6b3d), as a smoother glow. The gradient has five stops and lower opacity (78% at the centre to transparent at 74%) and is slightly larger (scale 1.35), so neighbouring markers melt into one warm field instead of piling up as separate blobs. On hover the marker grows a little (scale 1.5), its centre deepens to #c2481e, and the name appears in the white label.

### The page does not zoom, only the map
The whole page can no longer be zoomed. Only the map zooms.
- **Blocked page zoom.** Ctrl/⌘ + wheel and trackpad pinch (a wheel event with ctrlKey) are blocked for the page, and so are ctrl/⌘ with plus, minus or 0. Safari's gesture events are blocked too. A two-finger pinch on a touch screen outside the map is blocked, and the viewport meta has `maximum-scale=1, user-scalable=no` plus `touch-action: pan-x pan-y` on the page.
- **The map still zooms.** The map's controls on the canvas still get the wheel and the pinch first, so zooming the map works as before.

The code is `lockPageZoom()` at the top of `js/realmap.js`. Note: this also switches off the browser zoom that some people use for reading. Delete `lockPageZoom()` and the viewport/`touch-action` additions to allow it again.

### Chart buttons (switch the strips of the chart)

Three small icon buttons above the right end of the chart, taken from the timeline filters of `Prototype_interface`
(same icons: mountain = 01 ice volume, bars = 02 mass balance, thermometer = 03 summer temperature). Each one shows or hides
its strip; the strips left share the chart's height (the temperature stripes grow at most 3×), and the last strip shown
stays on. No new data: the strips are the same GLAMOS / MeteoSwiss series. On narrow screens the buttons sit just above
the controls row, at the right. Code: `TLV` and `drawTimelineEd()` and the `#tl-show` handler in `js/realmap.js`,
`#tl-show` in `index.html`, "CHART BUTTONS" at the end of `css/map.css`. Assets are versioned `?v=ct1`.

### Figures at the side (no longer above the chart)

The three figures (ice remaining, ice lost since the comparison year, water in the lost ice) moved from the row above the
chart (on narrow screens: from the sky at the top left) into one small panel at the right, as in the metrics list of
`Prototype_interface`: label left, figure right, a thin rule between, on a translucent dark plate. The panel sits 8px above
the chart buttons on every screen size (`--figs-b`, set in `drawTimelineEd()` from the buttons' position) and hides while
a glacier is selected, during the intro and the how-to. Same numbers and same ids as before; only their wrapper
`.ed-figs` was added in `index.html`. Styles: "FIGURES AT THE SIDE" at the end of `css/map.css`. Assets `?v=fs3`.

### Values on the left of the chart (replaces "Figures at the side")

As in the `Prototype_interface` timeline, each strip of the chart is named in a column on its left, with its value for the
chosen year: label left, icon + figure right (on narrow screens the label sits above the figure).
- Ice volume: ice left in km³, and under it the ice lost since 1915 (V1915 − volume, orange).
- Mass balance: m water eq. for the year (orange = loss, ice blue = gain).
- Summer temperature: anomaly vs 1961–1990 (orange = warmer, ice blue = cooler).
The figures panel at the side and the values at the right end of the strips are gone (the panel is hidden in CSS; its
markup `.ed-figs` stays in `index.html`). The year slider now covers only the strips. Same GLAMOS / MeteoSwiss series, no
new data. Code: `drawTimelineEd()` in `js/realmap.js`; "VALUES ON THE LEFT OF THE CHART" at the end of `css/map.css`.
Assets `?v=lv3`.

### No legend, no rules, no extra text

The map key at the left of the dock (Ice today / ice in the year / Lost …, `#hist-note`) is hidden in CSS, and the chart's
left column keeps only each strip's name and its value: the rules between the rows and the second line of units
("left · lost since 1915", "m water eq. / year", "vs 1961–1990") are gone. "NO LEGEND, NO RULES, NO EXTRA TEXT" at the end
of `css/map.css`; one line in `drawTimelineEd()` (the name is always one centred line). Assets `?v=nl1`.

### No compare, no climate, a big year

The "Compare with" and "Climate" switches in the dock are hidden in CSS (their markup and code stay; both start off), and
the year next to the play button is large (56px, 36px on narrow screens). "NO COMPARE, NO CLIMATE, A BIG YEAR" at the end
of `css/map.css`. Assets `?v=by1`.

### A structured bottom

The bottom is one grid in three bands, each opened by a thin rule (rgba(159,176,191,.22)):
1. header band: the chart buttons, right-aligned just under the top rule (on narrow screens they join the play row);
2. body: left the play button and the big year, aligned with the top of the chart and separated from it by a thin vertical
   rule; right the chart with its value column;
3. footer band: "How it works · About the data" on the left and the data credits on the right, on one line.
`--dock-h` grew to 272px (264px on short screens) so the big percentage stays clear of the top rule.
"A STRUCTURED BOTTOM" at the end of `css/map.css`. Assets `?v=sb3`.

### No rules in the bottom

The thin rules of the structured bottom (top, bottom, and between the year and the chart) are removed; the layout stays.
"NO RULES IN THE BOTTOM" at the end of `css/map.css`. Assets `?v=nr1`.

### Square buttons

The chart buttons and the play button have square corners (radius 0); the chart-button icons have square line ends.
"SQUARE BUTTONS" at the end of `css/map.css`. Assets `?v=sq1`.

### Start pop-up matches the site

The how-to pop-up (`#howto` in `index.html`) is rewritten for the site as it is now:
- On the map: the orange glacier dot of the far view (new `.hk-dot` swatch, same gradient as the markers), ice today (SGI 2023;
  the "bluer = thicker" note is gone, since the block look lights thick ice brighter rather than bluer), ice in the year shown
  but gone today, ice lost since 1915 (orange).
- The charts: the three charts with the year's value on the left, and the square buttons that show or hide them.
- How to use it: play or drag along the charts; scroll out of the Aletsch close-up; drag and wheel to turn and zoom;
  hover for a glacier's name, click to open it. Nothing about Compare or Climate (both hidden).
Assets `?v=pu1`.

### A calm Aletsch intro

During the intro the big percentage at the left is hidden (it returns on the map after the intro). What stays: the slow
camera over the relief and, at the right (at the bottom on narrow screens), a dark square card with the glacier's name,
the year (large) and its ice volume (GLAMOS model, e.g. 8.60 km³ in 2026). The card no longer shows the coordinates, the
"Lost since 1915" and "Outline" rows, the source note or the "How it works" link; "Explore Aletsch" stays as a quiet text
button. Markup unchanged; "A CALM ALETSCH INTRO" at the end of `css/map.css`. Assets `?v=ci1`.

### More inviting gradients

- Sky (`SKY_GLSL` in `js/realmap.js`, also used where the map fades into the sky): an alpine dusk - ink navy #121927 at
  the bottom, dusty steel-blue #4A5E80, pale blue haze #B8C3D5, warm pearl #EFE8E3 at the top, with a soft warm light
  (was #1D2329 -> #536878 -> #E5E4E2). The chart's dimmed-years rect and the year dot's ring follow the new bottom colour.
- Glacier markers of the far view: a warm ember glow - pale peach core, amber, coral fading out (was a flat melt orange);
  the hover glow is brighter. The pop-up key's dot (`.hk-dot`) matches.
"MORE INVITING GRADIENTS" at the end of `css/map.css`. Assets `?v=gr1`.

### Palette: Egyptian blue · silver · eggshell · carbon black

The whole site now uses one brand palette (from the reference board):
- Egyptian blue #11368F: ice lost (map tint, swatches); on the dark band lifted to #2F58C8 for chart marks (`ACC`) and
  #8EA7EC for text; glacier markers glow from an eggshell core through blue.
- Silver #B8B8B8: ice in the charts (`ICE_HEX`), secondary labels, gain / cooler values.
- Eggshell #EBE4D1: ice on the map (lit ice and thick ice, far-view ice), light text (`INKC`), hover and name boxes.
- Carbon black #242424: the dark band behind the chart, dark boxes, hover outline.
- Sky (`SKY_GLSL`): carbon black -> graphite -> silver -> eggshell.
- Temperature stripes: silver (cooler) -> carbon grey (normal) -> Egyptian blue, brighter = warmer; the start pop-up says so.
The orange / slate values in `css/map.css` were replaced in place, plus a "PALETTE" block at its end. Backup of the previous
look: scratchpad `before-egyptian-blue`. Assets `?v=eb1`.

### Temperature in its own colours

The summer temperature no longer shares the blue of ice loss. Stripes (`STRIPE_STOPS` in `js/realmap.js`): silver
(cooler) -> carbon grey (normal, 1961–1990) -> sand #C9A46A -> rust #B5653A -> oxide #8E3B2A (warmer). The value in the
chart's left column is sand for warmer, silver for cooler; the start pop-up says "sand to rust = warmer summer".
"TEMPERATURE IN ITS OWN COLOURS" at the end of `css/map.css`. Assets `?v=tc1`.
Update: the temperature colours are now true to life - light blue (cooler) -> grey (normal) -> orange -> deep orange-red
(warmer); the left-column value is orange / light blue; the pop-up says "orange = warmer summer, light blue = cooler".
The light blue stays clearly apart from the deep Egyptian blue of ice loss. Assets `?v=tc2`.

### Square glacier markers

The far-view markers are no longer soft round glows but crisp squares like the rest of the site: Egyptian blue at 78 %
opacity (clusters read as density) with a thin eggshell edge; the size still follows the glacier's area (half the old
glow size, at least 5 px). On hover the square turns eggshell with a blue edge and grows 1.5×, with the name box above.
The pop-up key's swatch matches. "SQUARE GLACIER MARKERS" at the end of `css/map.css`. Assets `?v=sm1`.
Update: the markers are round again and have no edge - plain Egyptian blue discs at 78 % opacity, eggshell on hover.
Assets `?v=rm1`.
Update: the markers are soft radial glows again, with the same size, stops and opacities as the earlier orange version,
now in Egyptian blue (deeper blue core on hover). Assets `?v=gm1`.
Update: the markers are back to the earlier soft orange glow (rgba(226,100,58) -> transparent, hover core #C2481E);
Egyptian blue stays for the other details (ice lost, chart marks, buttons, text). Assets `?v=om1`.
Correction: the markers are back to the blue glow (the orange-marker step is undone; it was a misunderstanding). What
returns instead is the earlier SKY gradient, the alpine dusk (ink navy #121927 -> steel blue #4A5E80 -> pale haze #B8C3D5
-> warm pearl #EFE8E3, with a soft warm light); the chart's dimmed-years rect and the year dot's ring follow its bottom
colour. Egyptian blue stays for the details. Assets `?v=ds1`.
Correction 2: the sky is back to the ORIGINAL gradient, Obsidian Chrome turned over (#1D2329 -> #536878 -> #E5E4E2, soft
pale light), as before any colour changes; chart's dimmed-years rect and year-dot ring #1D2329 again. Egyptian blue stays
for the details, the markers stay blue glows. Assets `?v=oc1`.

### No big percentage

The big Swiss-wide percentage at the left (`.ed-big`, e.g. −60 %) is hidden everywhere (CSS only; the markup and code stay).
"NO BIG PERCENTAGE" at the end of `css/map.css`. Assets `?v=np1`.

### Loss in raspberry

Ice loss has its own colour, apart from the blue details and the blue / orange temperature: raspberry #E0457B on the map
(lost area) and in the charts (`ACC`: lost volume, negative mass balance, triangle), #F28BB0 for loss figures on the dark
band, #B02A5B on the light sky. The chart buttons and the glacier markers stay blue. The pop-up says "Raspberry = ice
lost". Assets `?v=lc1`.
Update: the glacier markers are soft raspberry glows too (#E0457B core fading to pink, deeper #B02A5B core on hover).
Assets `?v=pm1`.

### Loss in dark bordeaux

Ice loss and the glacier markers are now a dark bordeaux instead of raspberry: #7B1E30 on the map (lost area, markers,
swatches), #8C2236 for chart marks on the dark band (`ACC`), #C9707F for loss figures on the dark band (readable), #5C1422
for the deepest tones (marker hover core, loss on the light sky). The pop-up says "Bordeaux = ice lost". Assets `?v=bd1`.

### Everything in saturated blue

Ice loss, the glacier markers and the blue details (chart buttons) are one saturated blue instead of bordeaux:
#2346E8 on the map (lost area, markers, swatches), #2F55F0 for chart marks on the dark band (`ACC`), #8AA0FF for loss
figures and the pressed chart buttons on the dark band, #1430B0 for the deepest tones. The temperature stripes keep their
light blue / orange. The pop-up says "Blue = ice lost". Assets `?v=vb1`.

### Explore the glaciers (from Prototype_interface 2), instead of the triangle card

- **Button "Explore the glaciers"** on the right opens a **rail of glacier cards**, ported from Prototype_interface 2.
  - Card width is proportional to the log of the mapped area.
  - Cards are sorted by area (largest or smallest first) and re-ranked by the Swiss Glacier Inventory shown for the year (1850, 1931, 1973, 2010, 2016, 2023).
  - The rail has search, first/last jumps, a canton filter, and an "All glaciers" button (back to the overview).
  - A blue fade marks glaciers that lost **more than 75 %** of their earliest mapped area.
- **A card opens the glacier and a detail panel.** The panel shows:
  - the name and cantons;
  - total surface area (SGI of the year);
  - GLAMOS length change reported that year;
  - modelled year-over-year ice loss;
  - its water equivalent: days and hours of Swiss household water use, at 850 kg/m³, 150 L per person per day and 9 million people.
  - It also has previous/next buttons and, for the five key glaciers, "Open as block".
- **The triangle card is no longer shown** (`#tri-card`: −xx %, triangle, ice left / lost). Its code (`edCardEl`) is kept but unused.
- **New data**, copied unchanged from Prototype_interface 2 `data-web/`. Both are loaded after the map, and if they are missing the button stays hidden.
  - `glacier_records.json` (695,540 bytes): GLAMOS area per SGI inventory, annual length change and mass balance, per SGI 2023 id.
  - `glacier_cantons.json` (27,579 bytes): swisstopo swissBOUNDARIES3D 2023-01 × SGI 2023, mapped footprint overlap.
- **Not copied:** `historical_outlines.json` (8.5 MB). Its old outlines are not drawn here; areas come from `glacier_records.json`.
- Code: the "explore the glaciers" block in `js/realmap.js` (`gxWire`, `gxShow`, `gxFacts`, …), markup `#gx-explore` / `#gx-rail` / `#gx-detail` in `index.html`, and the "EXPLORE THE GLACIERS" styles at the end of `css/map.css`.

### Back to the orange version

- `index.html`, `css/map.css` and `js/realmap.js` are back to the orange version, the state just before the Egyptian-blue palette.
  - Ice loss is orange on the map, the charts and the markers.
  - The sky, ice colours, temperature stripes and markers are as they were in that version.
- Kept on top of it:
  - the "Explore the glaciers" button, rail and detail panel, now in orange (#e2643a);
  - the hidden big percentage (−60 %).
- The blue state is saved in the scratchpad (`before-orange-back`).

### Back to the version in the user's screenshot (before the chart buttons)

- `index.html`, `css/map.css` and `js/realmap.js` are back to the state from just before the chart toggle buttons. That state has:
  - orange ice loss and orange glow markers;
  - the big −xx % on the left;
  - the row of figures above the chart;
  - the legend, "Compare with" and "Climate";
  - the triangle glacier card.
- Every later change is undone in these three files. That includes the Explore-the-glaciers rail.
  - Saved in the scratchpad: `before-screenshot-version`.
  - `data-web/glacier_records.json` and `glacier_cantons.json` stay on disk, unused.

### Temperature as a smooth gradient, as in the pink prototype

- The summer-temperature row of the chart is now **one smooth gradient** instead of a stripe per year, as in Prototype_interface (the pink prototype).
  - Each year gets the mean MeteoSwiss JJA anomaly (vs 1961–1990) of the years within ±7.
  - Colours come from the pink prototype's scale: blue (−2 °C) → light blue → grey (0) → orange → red-orange → red (+5 °C).
- Years after the selected one are dimmed, like the other rows.
- The value on the right is still the single year's anomaly.

### Correction: the latest version in orange, with the pink-prototype temperature gradient

- The full rollback to the early version is undone. The site is back on the latest layout, in orange:
  - the chart buttons, the values on the left of the chart and the big year;
  - the "Explore the glaciers" rail;
  - the big −60 % stays hidden.
- On top of that, the summer-temperature row is the smooth gradient of the pink prototype.
  - Each year shows the ±7-year mean anomaly on its blue → grey → orange-red scale, −2 to +5 °C.
  - Later years are dimmed.
- The early version this replaces is saved in the scratchpad (`before-orange-latest`).

### Temperature in its own colours

- The temperature gradient no longer uses orange, which is the colour of ice loss in the other charts and on the map.
- New scale: teal (−2 °C) → light teal → grey (0) → yellow → raspberry → plum (+5 °C).
- The temperature value on the left follows it: raspberry when warmer, teal when cooler.
- The "About the data" text is updated to match.

### Temperature in the colours of the loading page

- The temperature gradient now uses the tones of the loading screen's gradient: #14181c / #242c33 / #4c5f6e / #a3aeb8 / #e5e4e2.
  - Cooler summers are darker slate (−2 °C, #242c33); normal is slate grey (0 °C).
  - Warmer summers get lighter silver up to eggshell (+5 °C, #e5e4e2).
- It is still the ±7-year mean per year, and later years are dimmed.
- The temperature value on the left is eggshell when warmer and slate grey when cooler.

### Back to the orange version in the user's screenshot

- `index.html`, `css/map.css` and `js/realmap.js` are exactly the orange state from just before the Egyptian-blue palette. That state has:
  - the big −60 %;
  - per-year temperature stripes;
  - the chart buttons and the values on the left;
  - no Explore button.
- The version this replaces is saved in the scratchpad (`before-screenshot-60`): orange, Explore and the temperature gradient.

### Ivory-to-blue sky and big soft markers

- **Sky (`SKY_GLSL`):** it was an alpine dusk; now it runs from ivory at the top to blue at the bottom:
  - top: ivory #F6F0E2;
  - then pale blue #BCCEE3 and clear blue #3E68A4;
  - bottom, behind the chart: deep blue #122445.
  - It keeps a faint ivory light.
- **Glacier markers:** large soft orange patches with no pale core and no edge.
  - Scale 2.1; on hover, 2.6 and stronger.
  - The marker in the pop-up key follows.
- Everything else is the orange version as before. The previous state is saved in the scratchpad (`before-ivory-sky`).

### Sky in the Obsidian Chrome palette

- The sky uses the three colours of the user's Obsidian Chrome palette:
  - Alabaster Grey #E5E4E2 at the top;
  - Blue Slate #536878 in the middle;
  - Onyx #0A0A0A at the bottom, behind the chart.
- It keeps a faint alabaster light. This replaces the ivory-to-blue sky.
- The markers (big soft orange patches) and the rest are unchanged.

### No big percentage, Explore is back

- The big −60 % on the left is hidden (`.ed-big`, CSS only).
- The "Explore the glaciers" button, rail and detail panel are back, in orange. They replace the triangle card.
  - They use the same code and data as before (`glacier_records.json`, `glacier_cantons.json`).
- Sky (Obsidian Chrome) and the big soft orange markers are unchanged.

### Explore button as in the pink prototype

- The "Explore the glaciers" button now copies the updated pink prototype (`Prototype_interface_UPDATED.zip`, read only, not unpacked):
  - a round 50 px off-white icon (#fffdf8) with dark rounded strokes;
  - the label in normal case, 12 px, dark ink with a soft light halo;
  - a pale green (#d1e5dc) icon on hover.
- The rail and the detail panel are unchanged.

### What Explore opens, as in the pink prototype (the button keeps its own look)

- The pink-prototype button styling is undone; the "Explore the glaciers" button looks as before.
- The glacier rail and the detail panel now copy the updated pink prototype (`Prototype_interface_UPDATED.zip`, read only):
  - colours: cream panels #f5f5ee, grey-green border #7f8b82, dark ink #262d29, deep green accent #245b54 (the "All glaciers" button and the scrollbar), pale green #d1e5dc for the selected card;
  - rounded corners: cards 14 px, panel 18 px, tools 5 px;
  - type: Space Mono at 12 / 18 / 30 px, with large bold glacier names;
  - the reddish ">75 % loss" fade;
  - the water icon in light blue.

### Explore: square, in this site's colours

- On top of the pink-prototype layout of the rail and the detail panel:
  - **Corners:** every button, field, card and the panel are square.
  - **Colours:** the site's palette replaces the prototype's green:
    - panels in Alabaster Grey #E5E4E2;
    - lines, the "All glaciers" button, the scrollbar and the water icon in Blue Slate #536878;
    - ink #1d2329;
    - the orange of ice loss (#e2643a) for the selected card (a left bar), the >75 % loss fade, and the ice-loss and water figures.
  - **Type:** small labels (tools, row titles, buttons) in spaced capitals, as elsewhere on the site.
- The glacier names keep the big bold Space Mono of the prototype.

### Explore, polished in the site's own style

- The rail and the detail panel now match the rest of the site:
  - dark translucent glass panels (as the glacier card and the chart band), with thin alabaster lines and alabaster ink;
  - square corners and calm type, with no heavy bold;
  - small labels in spaced capitals.
- Accents: "All glaciers" in orange; the selected card has an orange left bar and tint; the >75 % loss fade is orange.
  - Ice-loss and water figures are orange; the water icon fills in orange.
- Each card now shows the glacier's mapped area for the year (e.g. "75.8 km²"). It comes from the same SGI inventory as the ranking.

### Explore in white

- The rail and the detail panel are now white, with the same calm square layout as before:
  - white translucent glass (rgba(255,255,255,.92));
  - dark ink #1d2329 and thin dark lines.
- Orange stays the only accent:
  - "All glaciers", the selected card and the >75 % loss fade;
  - the ice-loss and water figures, and the water fill.

### Explore button: new version from "Prototype_interface_with triangle"
- The `#gx-explore` button takes the newer design from `Prototype_interface_with triangle.zip` (`.glacier-explore`): a round cream icon (50 px, `#fffdf8`) with the triangle-mountain drawing in round strokes, and the label "Explore the glaciers" in normal case with a soft light halo. On hover the icon turns pale green (`#d1e5dc`), as in the prototype.
- Changes: the icon SVG in `index.html`, and a block at the end of `css/map.css`. The white rail and panel are unchanged. `?v=ex8`.
- The previous state is saved in the session scratchpad (`before-triangle-button`).

### Glacier panel data, as in "Prototype_interface_with triangle"
- The data files are the same as in that prototype (`glacier_records.json` and `glacier_cantons.json` are byte-identical). What differed was the glacier panel: the newer prototype adds a long-term block, **Modelled ice volume change 1915–year** in %. It has a triangle whose filled part is scaled in both directions, so its area is the share of ice remaining. It is the same model as the map and chart: the SGI 2023 ice model × the GLAMOS catchment volume trend.
- The year-over-year **Ice loss** and **Water equivalent** now stand side by side under one period line ("Modelled · year−1–year"), as in the prototype. Values and formulas are unchanged (850 kg/m³; 150 L per person per day × 9 million).
- Colours follow our white panel: the loss figure and the dashed 1915 triangle are orange, and the remaining ice is Blue Slate. `?v=ex9`. The previous state is in the scratchpad `before-triangle-data`.

### Explore button back to the earlier version
- At the user's request, the Explore button is back to the version it had before "Prototype_interface_with triangle": the square dark-glass icon with the earlier mountain drawing and the uppercase label. The glacier panel data (the 1915 triangle, and ice loss beside water equivalent) stay. `?v=ex10`.

### Glacier cards: names only
- The cards in the Explore rail show only the glacier name, with no km² figure. The hover tooltip is the name too. Card width still follows the mapped area, and sorting by size and the ">75% loss" marking are unchanged; the area is still shown in the glacier panel. `?v=ex11`.

### Explore: the site's type sizes, easier to use
- The Explore button, rail and glacier panel now use only the site's own sizes: `--fs-s` (10 px; labels, units, notes, controls) and `--fs-m` (16 px on desktop, 14 px on narrow screens; glacier names, figures, the panel title, ×). `--fs-l` stays for the big year. Before, they used 10, 11, 12, 13, 18, 22 and 30 px.
- Easier to use: small cards show the whole name (it wraps) instead of fading it and sliding it on hover; cards are at least 44 px high; tool buttons, ×, and Previous/Next are at least 36 px; one orange keyboard focus ring; darker secondary text on the white panels. Keyboard use is as before: arrows move through the cards, and Esc closes the canton list, then the panel, then the rail. `?v=ex12`; the previous state is in the scratchpad `before-three-sizes`.

### "How it works": short version
- The how-it-works card now has the shorter text from the user's reference image: the line "Watch Switzerland's glaciers retreat from 1915 to 2026, then explore the interactive map.", then four rows (Ice today: current glacier extent · Ice lost: ice lost since 1915 · Timeline: drag or play to travel through time · Map: zoom and click glaciers to explore data), and the button "Start exploring →". The swatches keep the map's real colours (ice lost is the map's orange, not the blue of the image). `?v=ex13`; the previous text is in the scratchpad `before-howto-text`.

### Glacier panel, clearer
- The panel now leads with the long-term change: "Ice volume since 1915", for example −52.5 % for Aletsch with the triangle, in a soft orange-tinted block with an orange edge.
- Surface area and length change follow as two tiles side by side. Area is rounded to 0.1 km² (0.01 below 1 km²); the source line under each stays (SGI year; GLAMOS year or "No GLAMOS report").
- The year's ice loss and water equivalent come next, under their period label, in one framed box.
- Previous / Next stay pinned at the bottom while the panel scrolls, and "Open as block →" sits above them.
- No data or formulas changed. `?v=ex16`; the previous state is in the scratchpad `before-panel-polish`.

### Accent colour: Ripe Lemon instead of orange
- At the user's request (palette image "Condor Logistics"), the accent is Ripe Lemon **#FFC342** (RGB 255, 195, 66) instead of orange. This covers the lost ice on the map (the shader), the markers, the charts (ice volume lost, negative mass balance, the year line), the loss figures, the chart toggles, the triangle, "All glaciers", focus rings and the glacier panel.
- Readability: lemon on the white panels is too faint for text, so loss figures there use a darker lemon **#9A6B00**. The "All glaciers" button has dark text on lemon.
- Unchanged: the summer-temperature stripes (their own blue-to-warm scale) and the sky palette. `?v=ex19`; the previous state is in the scratchpad `before-lemon`.

### Accent colour: saturated blue instead of lemon
- At the user's request, the accent is a saturated blue, **#2F5BFF**, instead of Ripe Lemon. It covers the lost ice on the map (the shader), the markers, the chart fills and bars, the triangle, "All glaciers" (white text), focus rings and the glacier panel. On the white panel the loss figures use **#2448E0**.
- Figures and chart labels on the dark timeline use the lighter **#7D97FF**, so they stay readable.
- Note: the remaining ice is still pale blue-white. The loss blue is much more saturated, so the two stay apart. The temperature stripes and the sky are unchanged. `?v=ex21`; the previous state is in the scratchpad `before-blue`.

### Glacier panel back to the earlier layout
- At the user's request, the glacier panel is back to its layout before "Glacier panel, clearer": rows for total surface area (75.789 km²) and length change, then "Modelled ice volume change" with the triangle, then ice loss and water equivalent side by side, then Previous / Next and "Open as block →". The accent stays blue (#2F5BFF). `?v=ex22`; the state before this revert is in the scratchpad `before-panel-revert`.

### Accent colour: Iceberg Cyan instead of the saturated blue
- At the user's request (palette "Greenland · Ilulissat Icefjord"), the accent is Iceberg Cyan **#25B8D9** (RGB 37, 184, 217) instead of #2F5BFF. It covers the lost ice on the map (the shader), the markers, the chart fills and bars, the triangle, focus rings and the glacier panel.
- Readability: on the white panel the loss figures use a deeper cyan **#0E7F99**. On the dark timeline the figures use the lighter **#5CCFE8**. "All glaciers" is cyan with Arctic Navy text (#112A45), and deep cyan with white text on hover.
- Unchanged: the sky, the temperature stripes and the panel layout. `?v=ex25`; the blue version is in the scratchpad `before-cyan`.

### Map in the Greenland palette
- **Lost ice** is now clear Iceberg Cyan #25B8D9, like meltwater. It is almost opaque (88–92 %) and only lightly shaded by the relief (×0.90–1.02 instead of ×0.70–1.04), so in the close-up it no longer turns a muddy dark teal.
- **Today's ice** is Glacier White #E3E8ED: cool grey in shade, no blue tint for thick ice, and white also from afar, instead of the earlier pale ice blue. White ice and cyan loss are now clearly apart.
- **Sky** at the bottom (behind the timeline) is Arctic Navy #112A45 instead of Onyx; the middle (Blue Slate) and the top (Alabaster) stay. Rock is unchanged; it is already close to Moraine Grey.
- Only colours changed; the data, outlines and relief are the same. `?v=ex26`; the previous state is in the scratchpad `before-greenland-map`.

### Intro card: white, with the years and the ice loss running
- During the Aletsch rewind 1915 → 2026 the intro card counts the years. It shows the ice left (km³) and now also **Lost since 1915** (%), which was hidden before. A thin bar under it fills with Iceberg Cyan as the share of the 1915 ice that is gone grows: for example 1936 −2 %, 2026 −52 % (52.5 %). It uses the same model as the glacier panel (SGI 2023 ice model × GLAMOS catchment volume trend).
- The card is white (94 %, soft shadow), with Arctic Navy (#112A45) for the year and figures, Moraine Grey (#656D75) for the labels, deep cyan (#0E7F99) for the loss figure, and a Glacier White track for the bar. `?v=ex27`; the dark card is in the scratchpad `before-white-hero`.

### Intro animation, calmer and more telling
- The Aletsch rewind lasts 11 s instead of 7 s, with a gentle sine ease instead of a steep cubic. That is about ten years a second through the middle, so the years can be read.
- The intro card has:
  - a **1915 — 2026 time line** under the year, with a navy knob that glides smoothly with the animation;
  - a small **source line** naming the outline shown on the map ("Outline on the map · SGI 1931 → 1973" and so on, from the inventories);
  - a **loss bar** that fills smoothly.
- At the end the year turns deep cyan, and the source line becomes a one-line summary from the same model: "52% of its 1915 ice is gone".
- No data changed. `?v=ex28`; the previous state is in the scratchpad `before-intro-polish`.

### Intro card: only the loss
- The intro card now shows only how much ice Aletsch has lost:
  - the glacier name;
  - "Ice lost · 1915–year", where the year runs with the animation;
  - one large deep-cyan figure, for example −12 % around 1980 and −52 % in 2026;
  - the loss bar;
  - "Explore Aletsch →".
- Removed from the card: the big year, the time line, ice volume, the outline line and the summary line.
- Style as the white Explore panels: square, white, a thin navy-grey border, no shadow, mono type, the site's sizes. The figure comes from the same model. `?v=ex29`; the previous card is in the scratchpad `before-card-minimal`.

### Glacier dots: crisp dots with a 1931 ring
- The soft, merging blobs on the overview map are replaced by crisp dots. Each glacier is an Iceberg Cyan dot with a white hairline. Its area is proportional to today's ice (SGI 2023): diameter 4 + 2.4·√km² px.
- Around each dot is a thin navy ring: the same glacier in **SGI 1931** (GLAMOS, glacier_records.json), on the same scale, so the gap between ring and dot shows the ice lost. A ring is shown only where a 1931 area exists and is larger than today's (2,491 of 2,885 glaciers have a 1931 area).
- Dots never overlap (2 px gap), and only the thin rings may cross. On hover the dot deepens, the ring fills softly and the name appears. `?v=ex31`; the soft blobs are in the scratchpad `before-ring-dots`.

### Glacier dots without the white outline
- At the user's request, the white hairline around the cyan glacier dots is removed. The dots are plain Iceberg Cyan; the thin navy 1931 ring around them stays, and dots still keep a 2 px gap. `?v=ex35`.

### Intro: just the loss number
- During the Aletsch rewind, the intro card is replaced by one big figure: Aletsch's ice volume lost since 1915 (same model). It grows from 0 % to −52 % and sits at the lower left in the style of the earlier big percentage (display face, 132 px, no box), in Iceberg Cyan.
- The card's other elements (name, label, bar, "Explore Aletsch") are hidden. The way on is still scrolling or "Skip to the map". `?v=ex36`; the card is in the scratchpad `before-intro-number`.

### Glacier dots without the ring line
- At the user's request, the thin navy line of the 1931 ring is removed as well, so the dots are plain Iceberg Cyan. The 1931 extent appears only as a soft cyan fill around the dot on hover. `?v=ex37`.

## Intro number: white, higher, with a caption (ex38)
The big loss figure in the Aletsch intro is now white, sits higher (bottom 128px instead of 64px) and has one line under it
explaining it: "of the 1915 ice volume of Grosser Aletschgletscher lost by <year> (modelled, GLAMOS)". The year follows the rewind.
The figure itself is unchanged (modelled ice volume, `catRatio`, same as the glacier panel).

## Intro caption shorter (ex39)
The line under the intro number now reads "of Aletsch's 1915 ice lost by <year>", in the small label size (caps).

## More natural ice colour (ex40)
The glaciers in the block look were near pure white. The ice shader (`icolB` in `iceFS`, js/realmap.js) now uses a soft
blue-grey white in the light and slate blue in the shade, a faint glacial blue on thick ice, light mottling, greyer dusty
ice on the low tongues (below about 2700 m, strongest near 1900 m), and a weaker glow. From afar the ice is pale blue-grey.
Only colours changed; the outlines and thickness data are the same.

## Live glacier outlines (ex44)
Block look only. Hover: the glacier's SGI 2023 outline is an Arctic Navy line with white dashes flowing along it.
Selected: an Arctic Navy outline (it reads on the ice and on the cyan lost ice beside it) with a white light (a comet with a soft tail) running round each ring of it.
`outlineOf()` in js/realmap.js builds the line with the distance along each ring as an attribute; a small shader animates it.
While such an outline is on screen the map renders at the full frame rate so the motion is smooth.
The selected glacier's outline now shows in the block look in every mode (before it showed only in the measured mode).
The outline is a screen-space ribbon (about 7-9 px wide: navy core, soft white halo; the moving light adds a cyan glow), since WebGL lines are only 1 px.

## Glacier outlines thin again, with moving dashes (ex45)
At the user's request the outline is thin again like before (about 2 px navy line, no halo, no light) and its dashes move along it:
quicker on hover, slower with longer dashes on the selected glacier. Between the dashes the line stays faintly visible.

## Glacier outlines back as before, no animation (ex46)
At the user's request the hover / selection outlines are back to the earlier version (thin static lines: dark on hover,
selection line as before); js/realmap.js restored from the backup taken before the outline experiments (ex41-ex45).

## Short glacier pop-up (ex47)
The glacier pop-up now shows only the main facts: name and cantons, one big figure (modelled ice volume lost since 1915,
up to the year on the timeline), a bar of ice left against ice lost, the surface area (SGI) and the source line.
Length change and the water comparison are left out. The full panel is still there with `?panel=full`.
Previous / next glacier and "Open as block" stay.

## Short glacier pop-up undone (ex48)
At the user's request the full glacier panel is back (js/realmap.js and css/map.css restored from the backup before ex47).

## How it works pop-up: crisper (ex49)
The instructions pop-up (shown over the intro animation) is sharper and easier to read: centred without a CSS transform
(a translate(-50%,-50%) on half pixels blurred the text), fade-in on opacity only, solid Arctic Navy panel instead of a
see-through blurred one, brighter text, a white button, and the map behind it dimmed slightly while it is open.

## How it works pop-up as the mock-up (ex50)
Rebuilt after the user's mock-up: charcoal panel with a light border, big "HOW IT WORKS" title, the lede
"Explore how Swiss glaciers changed from 1915 to 2026.", a rule, four rows (Remaining ice / Ice lost / Timeline / Map, each
with an em dash and a short text) and an off-white "START EXPLORING →" button. Larger type than the other panels, as in the mock-up.

## How it works pop-up: white, smaller type (ex51)
White panel with a soft shadow, Arctic Navy text (grey for the explanations), smaller type (title 22px, lede 14px,
rows 11.5px, button 13px) and a navy "START EXPLORING →" button.

## How it works pop-up: colours (ex52)
Colour pick: cool Glacier-White panel (#f6f8fa) with a 4px Iceberg Cyan top bar, Arctic Navy title and labels, Moraine Grey
explanations with deep-cyan dashes, swatches in the map colours (blue-grey ice, cyan lost ice), and a cyan button with navy
text that turns navy on hover.

## How it works pop-up: dark version (ex53)
Same layout and sizes as ex52, now dark: Arctic Navy panel with the cyan top bar, white title and labels, light blue-grey
explanations (#b9c6d2) with light-cyan dashes, map-colour swatches, cyan button with navy text (white on hover).

## How it works pop-up: dark grey, no top bar (ex54)
Dark grey panel (#202428) with a faint light border and no cyan bar on top; light grey explanations, light button
(cyan on hover). Light-cyan dashes and the map-colour swatches stay.

## How it works pop-up: solid, white text, small title tag (ex55)
Opaque dark grey panel (#202428); all text plain white (no grey or cyan tints); the "HOW IT WORKS" title is smaller (13px)
and set as a white tag with dark text; white button.

## How it works pop-up: button hover, no outlines (ex56)
"Start exploring" turns Iceberg Cyan with navy text on hover and keyboard focus (0.2 s transition); no border or focus ring
on the button and no border round the panel.

## How it works pop-up: dark button (ex57)
"Start exploring" is dark grey (#3a4047, white text) and turns white with dark text on hover / focus.

## Intro: skip link centred, lighter gradient (ex58)
"Skip to the map" is centred at the bottom; the end-of-intro "Scroll to the map" hint sits just above it. During the intro the dark bottom gradient is lighter (ends at 80% instead of solid) and starts lower (62% instead of 52%).

## Intro: skip link removed (ex59)
The "Skip to the map" button is removed from index.html (the JS already checks it exists); the "Scroll to the map" hint is back at the bottom centre. The intro still ends on scroll (wheel or swipe up) or with the Down, Page Down, Space, End or Escape keys.

## Start exploring hover colour, thinner intro number (ex60)
"Start exploring" turns from dark grey to Iceberg Cyan (navy text) on hover / focus and its arrow nudges right. The big intro loss figure is lighter: Helvetica Neue Light (Space Mono has no light weight), Arial elsewhere.

## Undo ex60 (ex61)
At the user's request css/map.css is back to ex59 (button dark grey -> white on hover, intro number in Space Mono).

## Intro: glacier name on Aletsch (ex62)
During the intro the name "Grosser Aletschgletscher" stands on the glacier as a white name plate (dark caps, small size) on a thin white leader line with a dot, like the white name plates on the map. It follows the glacier's label point (`introTag()` in js/realmap.js) and goes away when the intro ends.

## Clearer glaciers (ex63)
The ice in the block look was too soft against the grey relief. In `iceFS` (js/realmap.js): a crisp edge (the alpha now steps over the 2023 outline instead of fading out), a thin darker rim along the outline, brighter cool white in the light and a clearer ice blue in the shade, less mottling, less grey on the low tongues, a stronger blue on thick ice, and a lighter ice tone from afar. Same data and outlines.

## All glaciers crisp on the whole-country view (ex64)
The overview ice mask and the two outline-history textures are painted at 4096 px across Switzerland (about 85 m a pixel) instead of 2048 (170 m), so every glacier, not only the one in a close-up, has a sharp edge (block look, screens wider than 900 px; 2048 on small screens). Uses more memory (about 3 extra 4096 px textures).

## Summer temperature figure in the stripe colour (ex65)
In the timeline the summer temperature figure and its thermometer icon take the colour of the selected year's warming stripe (MeteoSwiss anomaly vs 1961-1990: slate blue cool, grey near 0, ochre / terracotta warm), lifted 22% towards white so it reads on the dark dock. `stripeColor(a, lift)` in js/realmap.js.

## Timeline year numbers larger (ex67)
The years under the timeline chart (1915, 1940 ... 2026) use the site's M size (16px) and a brighter colour on screens wider than 900 px; the chart leaves 8 px more room under the strips for them.

## Timeline year under the play button, larger (ex68)
On screens wider than 900 px the year in the timeline sits under the play button and uses the site's L size (112px, 96px on short screens) instead of 56px beside it.

## Timeline year larger and thinner (ex69)
The year under the play button is 128px (108px on short screens) and looks thinner: Space Mono has no light weight, so a 3px stroke in the dock's dark colour (#1d2329) trims the glyph edges; the font stays Space Mono.

### Timeline year matches the intro number (ex70–71)
The year under the play button now uses exactly the digits of the intro animation number (`.hc-big`): Space Mono 400, 132px (100px when the window is 860px tall or less), letter-spacing -0.04em, line-height 1, no outline. The ex69 dark text-stroke is overridden. The dock's left column is widened from 250px to 316px (250px kept on short screens, where the year is 100px) so the year does not overlap the timeline labels. Backup: scratchpad/before-year-intro/.

### Timeline row labels white (ex72)
ICE VOLUME, MASS BALANCE and SUMMER TEMPERATURE in the timeline dock are now white (#fff) instead of grey-blue #9fb0bf. Backup: scratchpad/before-rowlabels-white/.

### Icons white, cyan on hover (ex73)
The chart toggles above the timeline, the play button and the "Explore the glaciers" icon are white; on hover they turn Iceberg Cyan #25b8d9. A switched-off chart toggle keeps a fainter border. Backup: scratchpad/before-icons-white/.

### Icon squares solid white (ex74)
The chart toggles, play and the "Explore the glaciers" icon are solid white squares with a black icon; on hover the square turns Iceberg Cyan #25b8d9 (icon stays black). A switched-off chart toggle is shown at 45% opacity. Replaces ex73. Backup: scratchpad/before-icons-solid/.

### "About the data" hidden, years removed from the top-right label (ex75)
The footer button "i About the data" (#ed-info) is hidden with CSS; its panel markup is kept in index.html. The top-right label reads "Swiss glaciers" instead of "Swiss glaciers, 1915–2026". Backup: scratchpad/before-remove-info/.

### "Explore the glaciers" label white (ex76–77)
The text of the "Explore the glaciers" button is white (#fff) with a soft navy shadow so it reads on the light relief; its icon square stays white with a black icon (ex74). Backup: scratchpad/before-explore-white/.

### More natural glaciers, melt area and outlines (ex78)
Ice (block look, js/realmap.js `iceFS`), driven only by the model's own fields: bright firn/snow above each glacier's snow line (the per-glacier ELA proxy already used by the model, with a ragged edge), bare blue-grey ice below it, faint flow bands and thin crevasses along the real ice-surface slope on steep, thick ice (faded out from afar), debris-grey low tongues, and thin dirty-grey ice along the margins instead of the dark rim. The lost area (terrain shader) keeps the light and texture of the bare ground under its Iceberg Cyan close up; from afar it stays the flat legend cyan. The year's outline on the relief is finer and softer grey. Backup: scratchpad/before-ice-real/.

### Cleaner glacier colour (ex79)
The ice colour of ex78 read as dull blue-grey. Bare ice is now a clean pale ice blue (deeper glacier blue in shade), firn and snow Glacier White; crevasses are a deep teal, the debris grey on the low tongues and the grey margins are lighter. The lost-area cyan is unchanged. Backup: scratchpad/before-ice-colour/.

### Whiter glacier ice (ex80)
Ice shifted further toward white: bare ice is near-white with a faint ice-blue tint, firn white, the thick-ice blue weaker. Backup: scratchpad/before-ice-whiter/.

### Glacier name plate on hover and selection (ex81)
Outside the intro, hovering a glacier shows its name on the same white plate with a leader line and dot as the intro's Aletsch tag (`#gl-tag`, reusing `.hc-tag`), anchored at the glacier's label point (or at the cursor if that point is off screen); it replaces the small cursor tooltip in the block look. After a click the plate stays on the selected glacier, and the existing side panel (Explore-the-glaciers detail: area, ice, loss, inventories, cantons) opens as before. Backup: scratchpad/before-gl-tag/.

### Hover shows one glacier's own melt (ex82)
Since ex80 the ice is white, so the old hover cue (hovered ice turning white) no longer showed. Now, close up, hovering a glacier eases a focus in: the other glaciers' ice dims to 72 %, and the lost (cyan) and past ice painted on the relief fades back outside a box around the hovered glacier (its SGI 2023 extent plus 30 %, at least 700 m, to take in the tongue lost since 1850). The hovered glacier's ice, outline and melt stay in full colour. Off from the whole-country view. Backup: scratchpad/before-hover-melt/.

### Fix: timeline slider and play (ex83)
ex81 put the name-plate update between `if (INTRO.on) …` and its `else if (S.playing) … else …` in the frame loop, so the year never followed the slider or play. The line now runs before that chain. Backup: scratchpad/before-slider-fix/.

### Glacier panel: "Modelled · year–year" line hidden (ex84)
The small line above Ice loss / Water equivalent in the glacier panel (`.gx-cmp-per` in the water section) is hidden with CSS. Backup: scratchpad/before-hide-modelled/.

### Aerial photo back in the panel triangle (ex85)
For glaciers inside the SWISSIMAGE photo areas (data-web/swissimage/, swisstopo), the triangle of "Modelled ice volume change" in the glacier panel again shows the glacier's aerial photo, as on the earlier triangle card: the ice left (inner triangle) is the clear photo, the share lost the photo under the loss cyan. The triangle is larger there, with a credit "Photo: SWISSIMAGE <years>, swisstopo". Glaciers outside those areas keep the plain triangle. Backup: scratchpad/before-tri-photo/.

### Glacier panel: divider lines and "Open as block" removed (ex86)
In the glacier panel (#gx-detail) the rule lines between rows and sections are removed (CSS), and the "Open as block" link is hidden; block.html itself is unchanged. Backup: scratchpad/before-panel-lines/.

### Glacier panel type matches the page (ex87)
The panel already used 10/16px; now it also follows the rest of the page in style: the name and every value at --fs-m (16px) with no tracking, every label, date, source and button at --fs-s (10px) in capitals with .1em tracking like the timeline labels; units (km², hours) and the "How this is calculated" text stay lower case. Backup: scratchpad/before-panel-type/.

### Glacier panel text all black (ex88)
Every text in the glacier panel is #111 on the white panel: no 70 % grey labels, no cyan figures. The triangle keeps its photo and cyan loss tint. Backup: scratchpad/before-panel-black/.

### Glacier panel headings a little heavier (ex89)
The panel's headings (glacier name, Total surface area, Length change, Modelled ice volume change, Ice loss, Water equivalent) get a thin text stroke in their own colour (0.35px, the name 0.5px) - a semi-bold, since Space Mono has only 400 and 700. Sub-lines (SGI 2023, No GLAMOS report…) stay regular. Backup: scratchpad/before-panel-heads/.

### Glacier panel: thin black section rules (ex90)
Thin 1px black (#111) rules again separate the panel's sections: above each fact row, above the volume-change triangle and above Ice loss / Water equivalent (replaces the removed grey rules of ex86). Backup: scratchpad/before-panel-rules/.

### Glacier panel rules thinner (ex91)
The black section rules are 0.5px hairlines (shown as one device pixel on retina screens). Backup: scratchpad/before-panel-hairline/.

### Glacier panel: blue figures back (ex92)
The figures that were blue before ex88 are blue again (#0e7f99): the modelled volume loss %, Ice loss and the water-equivalent duration. Units and all other panel text stay black. Backup: scratchpad/before-panel-blue-figs/.

### No right-side dark gradient with a selection; chart knob without outline (ex93)
With a glacier selected, the vignette no longer adds the dark gradient on the right (it is the same as without a selection). The year knob on the ice-volume chart (#tl-dot) has no outline. Backup: scratchpad/before-vignette-knob/.

### Glacier list in the panel style (ex94–95)
The "Explore the glaciers" list matches the glacier panel: white controls and cards, black Space Mono text (16px names with the same slight weight as panel headings, 10px uppercase labels with .1em tracking), thin black 0.5px hairlines instead of grey frames, Iceberg Cyan on hover, a black left bar on the selected glacier, the >75% loss tint kept. Backup: scratchpad/before-rail-style/.
The cards sit flush as one list (no gaps), each framed by a 0.5px black hairline; card width still follows glacier area (ex95).

### Glacier list controls compact (ex96)
Search field has a magnifier icon; the jump-to-first/last buttons are plain small chevrons (the bar line under/over them removed); all list controls are 28px tall instead of 36px; hovering a glacier name gives a light ice-grey (#e9eef1) instead of the cyan tint. Backup: scratchpad/before-rail-compact/.

### Logo zooms out (ex97)
Clicking "The Unseen" logo clears the selection and flies the camera back to the whole-Switzerland view instead of reloading the page (during the intro, or with Cmd/Ctrl/Shift, it still works as a normal link). Backup: scratchpad/before-logo-home/.

### Sea gradient trial (ex98)
Sky, page background, vignette and loading screen use the user's SEA GRADIENT reference (#09606D, #075057, #D2ECF2), turned upside down: ice mist #D2ECF2 at the top behind the mountains, teal #09606D in the middle, deep sea #075057 at the bottom under the timeline. Backup of the previous (alabaster/slate/#1d2329) state: scratchpad/before-sea-gradient/.

### Sea gradient reverted; sky middle in chart cyan (ex99)
The sea-gradient trial (ex98) is undone (back to alabaster -> ... -> #1d2329; the ex98 files are kept in scratchpad/after-sea-gradient/). The middle stop of the sky gradient is now the chart cyan #25B8D9 instead of blue slate #536878.

### Sky middle calmer (ex100)
The middle sky stop is a calmer, greyed cyan #5FA0B4 instead of the full chart cyan #25B8D9. Backup: scratchpad/before-sky-calmer/.

### Sky back to the original (ex101)
The sky gradient is back to the colours before ex98–ex100 (alabaster #E5E4E2 -> blue slate #536878 -> Arctic Navy #112A45; page/vignette #1d2329). js/realmap.js is identical to scratchpad/before-sea-gradient/.

### Data audit (ex102)
Checked every web data file against the original downloads:
- GLAMOS Swisswide mass balance (all 1231 rows, 11 catchments): identical to `data/mass_balance/massbalance_swisswide_2026_r2026.csv`.
- MeteoSwiss summer temperature (112 years): JJA and the anomaly against the 1961–1990 mean (12.105 °C) identical to `data/climate/climate-data-swissmean_regSwiss_1.4.txt`.
- SGI 2023 (1291 glaciers): names, area, length, heights, slope, aspect, year identical to the shapefile (areas rounded to 0.001 km²); total 860.07 km².
- SGI 1850/1931/1973/2010/2016 totals match the source shapefiles; the 2023 model reference volume (47.644 km³) equals GLAMOS 2023.
- All 293 source checksums in `manifest.json` match (only `data/README.md`, documentation, was edited).
- Timeline, totals and the glacier panel recomputed by hand for 1915, 1950, 2003, 2025, 2026 and six glaciers: all match.
Fixed:
- The panel's water equivalent used an ice density of 850 kg/m³, the rest of the site ×0.9 (900 kg/m³); now 900 everywhere (Aletsch 2025–26: 292 days 16 hours instead of 276 days 9 hours). The 850 in the notes above is superseded.
- Photo credit wrote all flight years ("2023–2024–2025"); now a range ("2023–2025"); the sources text says flights 2023–2025 (Rhone area includes 2025).
- The timeline volume difference showed "−0.0 km³" in 1915 and would show "−−" in years above the 1915 volume (1916–1920); now signed correctly.
Known limits, unchanged: a glacier's modelled volume change follows its GLAMOS catchment, so glaciers of one catchment share the same % (e.g. Aletsch and Rhonegletscher −52.5%); four tiny glaciers have no modelled volume and show "—".

## Map higher on the start view, zoom towards the glaciers (ex146, ex149)
Presentation feedback: most glaciers are in the south, so the map should sit higher, above the timeline. ex146 did this by moving the orbit centre 35 km south; zooming then headed for the southern border. ex149 instead:
* the orbit centre is on the glacier belt (Aletsch area, LV95 E 2 648 000 / N 1 150 000), so the slow sway and zooming turn around the glaciers;
* the picture is shifted up by 6 % of the screen height with a camera view offset (`liftView`, `LIFT = 0.06`; 12 % in ex149 lifted the overview too high, ex152). It is full on the overview and fades out as you zoom in (between 30 % and 4 % of the start distance), so close-ups and glacier views are unchanged;
* from the overview the wheel zooms towards the orbit centre (the glaciers), not to the cursor, which on the whole-country view is often over the border or the timeline. Closer than 15 % of the start distance it zooms to the cursor again.
Files: `js/realmap.js` (`homeView`, `liftView`, render loop), cache-buster ex149.

## Number of glaciers in the list (ex147–148)
Presentation feedback: the list should say how many glaciers there are. The first try (ex147) was a separate white label under the filters; it was dropped. Now the existing reset button reads **“All 1,291 glaciers”** (the number of SGI 2023 glaciers, `glaciers.length`, written by `gxWire`). The list is a little wider (`clamp(220px, 24vw, 310px)`, 307 px at 1280 px) so “Largest first” and “All 1,291 glaciers” both fit in full. Files: `js/realmap.js`, `css/map.css` (ex148 block), cache-buster ex148.

## Hover delay in the glacier list (ex150–151)
Presentation feedback: moving the mouse down the list made the map fly from glacier to glacier. Now a name in the list highlights its glacier at once (outline and label, no camera move); the camera flies to it only if the pointer rests on the same name for 0.5 s (`GX_FLY_DELAY`; ex151 tried 1 s with a 1.4 s glide, ex152 went back to the ex150 timing on request) and the glacier is off screen, as before. Leaving the name cancels the pending move. Checked: a quick sweep over 10 names leaves the camera where it was; resting on Rhonegletscher flies there after the delay. Clicks, keyboard and touch are unchanged. The glide takes 0.65 s. Files: `js/realmap.js` (`gxPreview`, `gxPreviewFly`), cache-buster ex152.

## Period as large as the percentage in the glacier panel (ex153)

Presentation feedback: in the glacier panel ("Explore the glaciers" → a glacier) the modelled ice volume change (for example −52.5 %) was set at 16 px and its period (1915–2026) at 10 px in small caps, so the figure read without its years. The period now has the same size as the percentage (`--fs-m`, 16 px), in the dark text ink, on its own line under the label. Checked in the browser at 1280×800: both computed 16 px. Files: `css/map.css` (last block), cache-buster ex153. Backup: `feedback-step4`.

## Slightly bigger timeline (ex154–155)

Presentation feedback (Jürgen): the timeline should be bigger still. On screens wider than 900 px the three strips (ice volume, mass balance, summer temperature) are drawn a little taller: 1.15× up to 860 px window height, 1.25× above (`TL_K` in `drawTimelineEd`, `js/realmap.js`). ex154 tried 1.4× / 1.6×, which was too big. The dock reserves the extra room through `--dock-h` (283 px and 304 px, last block of `css/map.css`), so the glacier list, glacier panel and figures stay clear of it. Phones and tablets are unchanged. Checked in the browser at 1280×800: the chart is 190 px high (was 172 px), the map and the southern glaciers stay above it. Cache-buster ex155. Backups: `feedback-step5`, `feedback-step5b`.

## Ice loss in terracotta (ex156–158)

Presentation feedback: white for ice and blue for loss was not intuitive (blue reads as ice or water). Three loss colours were tried on copies of the site (orange, red, magenta, scratchpad `colour-preview`); the choice was orange. ex156 pushed it towards a hot red (`#f04a23`, `#b8300f`, `#ff7a52`); ex157 went back to the first orange (`#f26b3a`, `#c2461b`, `#ff8a5c`); ex158 uses the colour chosen by the team, terracotta `#D88968`. Ice stays white. Every former Iceberg Cyan of the loss family is now terracotta:

- `#d88968` (was `#25b8d9`): the lost area on the map (shader `lostC` 0.847, 0.537, 0.408), the glacier dots, the lost share of the ice-volume chart, the mass-balance loss bars, the triangle in the glacier panel, the legend swatch, buttons and focus rings (`ACC` in `js/realmap.js`, `css/map.css`);
- `#a85a3c` (was `#0e7f99`): loss figures on the white panels, a darker shade of the terracotta so the text stays readable on white, for example −52.5 % and the annual ice loss;
- `#e8a487` (was `#5ccfe8`): loss figures on the dark band, for example the mass balance value.

Water stays blue (`#0e7f99`, fill `#25b8d9`): the water equivalent in the glacier panel (last block of `css/map.css`). The cold end of the summer-temperature stripes stays blue (it no longer follows `ACC_RGB`). Checked in the browser at 1280×800 on the overview and on Aletsch. Cache-buster ex158. Backups: `feedback-step6`, `feedback-step6b`, `feedback-step6c`.

## Chart colours in one palette with the terracotta (ex159)

After the loss became terracotta `#D88968`, the sky blue and bright red of the summer-temperature stripes no longer matched. The charts now share one muted palette:

- summer temperature stripes (and their key and the °C figure): cool slate `rgb(125,152,171)` (the ice colour `#7d98ab`) for the coolest summers → warm light grey `rgb(214,209,200)` in the middle → brick `rgb(170,66,40)` for the hottest, passing through the terracotta on the way (`summerStripeScale`, `js/realmap.js`); it stays a diverging scale with a neutral middle, only the hues changed;
- ice volume: remaining ice slate `#7d98ab`, ice lost terracotta (unchanged);
- mass balance: loss bars terracotta, gain bars slate (unchanged); the gain figure light slate `#a9bccb` instead of sky blue `#9fc3e0` (last block of `css/map.css`).

The temperature tint on the map itself is unchanged. Checked in the browser at 1280×800. Cache-buster ex159. Backup: `feedback-step7`.

## Glacier dots blue, melt terracotta (ex160)

The dots on the overview stand for the ice that is left (area ∝ SGI 2023), so they are blue again (`#25b8d9`, hover `#0e7f99`), also in the legend dot. Everything that shows melt stays terracotta: the lost area on the map, the loss in the charts and panel. On hover, the gap between a dot and its 1931 ring (the ice lost) fills in terracotta. Last block of `css/map.css`. Checked in the browser at 1280×800. Cache-buster ex160. Backup: `feedback-step8`.

## Glacier dots white (ex161–162)

The dots for the ice left are white instead of blue, like ice, plain, with no edge or shadow (ex161 tried a thin navy edge; ex162 removed it on request). The legend dot matches. The thin 1931 ring around a dot stays. The melt stays terracotta. Last blocks of `css/map.css`. Checked in the browser at 1280×800. Cache-buster ex162. Backup: `feedback-step8b`.

## Glacier markers: peaks tried, back to dots (ex163–167)

ex163–166 tried white peaks instead of dots (a triangle, then the two-peak mountain of the "Explore the glaciers" icon, at the same area as the dot, with the 1931 peak in terracotta behind it on hover). On request ex167 went back to the plain white dots of ex162: `css/map.css` and `js/realmap.js` are the ex162 files again (backup `feedback-step9`); the peak versions are kept in the backups `feedback-step9b` and `feedback-step9c`. Cache-buster ex167.

## Summer temperature on its own climate scale (ex168)

The summer temperature no longer shares the warm tones of the ice loss. One climate scale is used for the stripes of "03 Summer temperature" (with their key, marker and the °C figure; `summerStripeScale`), the anomaly stripes (`STRIPE_STOPS`) and the map's climate tint (`CLIM_STOPS`, block look) in `js/realmap.js`:

- cold: grey-blue `#6a9bc3`, then `#9cb8cc`;
- middle: a quiet neutral `#b8c2c9` (anomaly 0, or the middle of the record for the stripes);
- hot: deep crimson `#a61c2e`, then dark ruby `#7d1322` for the hottest summers.

No orange or peach stops any more (the old 1.5 °C peach stop was dropped), so warmth never reads as the terracotta `#D88968` of ice loss. Summer stripes are stretched over the record, coldest to hottest: 0, 0.25, 0.5, 0.8, 1; anomaly stops at −2.5, −1, 0, +3, +5 °C. Checked in the browser at 1280×800. Cache-buster ex168. Backup: `feedback-step10`.

## Ice loss in a cleaner orange (ex169–170)

The muted terracotta `#D88968` of ice loss became a brighter, cleaner orange, only where it means lost ice. ex169 used signal orange `#ff5e26`; ex170 toned it down a touch to `#ee6a3a`:

- the lost share of "01 Ice volume" and the negative bars of "02 Mass balance" (`ACC` in `js/realmap.js`, `--mass-balance-loss-bar`);
- the lost area on the map (shader `lostC` 0.933, 0.416, 0.227) and the 1931 fill when hovering a dot;
- the legend swatches ("Ice lost" in How it works, the map keys), the intro's loss figure and bar, the triangle in the glacier panel, the >75 % loss filter and fade;
- loss figures: `#f59470` on the dark band (for example the mass balance value), `#bf4a1f` on the white glacier panel (−52.5 %, annual ice loss), darker for contrast.

Unchanged on purpose: the summer-temperature scale (grey-blue → crimson/ruby), the relief, the water (blue), and the other UI accents that had taken the terracotta (buttons, hovers, focus rings, the loading bar); `--acc` stays `#d88968`. Overrides in the last block of `css/map.css`. Checked in the browser at 1280×800 (overview, close-up, Aletsch panel). Cache-buster ex170. Backups: `feedback-step11`, `feedback-step11b`.

## Finer hover outline on the map (ex171–174)

Hovering a glacier on the map drew a heavy outline (a 4 px near-black line under a 2 px white line). It is now a fine line along the same real SGI 2023 boundary: a 1.2 px white line over a soft navy halo (`#112a45`, about 2.4 px, 45 % opacity), with softer edges (`hoverOutlineOf`, `js/realmap.js`). ex172 briefly restored the heavy line and ex173 tried the SGI 1931 outline (the inventory nearest 1915); on request ex174 is the ex171 version again (restored from backup `feedback-step12b`; the 1931 version is kept in `feedback-step12d`). Cache-buster ex174.

## Loss figures and their icons in the melt colour (ex175)

The mass-balance figure and its icon (and the other loss figures on the dark band) were a lighter orange `#f59470`, so the icon did not match the melt on the map and in the bars. They now use the melt colour itself, `#ee6a3a` (contrast on the dark band about 5:1). The icon takes the figure's colour (`matchFigureIcon`). `css/map.css`, ex169–170 block. Cache-buster ex175. Backup: `feedback-step13`.

## One orange for the UI too (ex176)

The UI accents had kept the earlier terracotta (`#d88968`, `#a85a3c`, `#e8a487`) when the ice loss moved to `#ee6a3a`, so the Explore icon, button hovers, chart toggles, play, the How it works button, list selection, focus rings and the loading bar were a different orange. They now use the same melt orange `#ee6a3a` (darker `#bf4a1f` where it sits on white). The summer-temperature scale and the water blue are unchanged. `css/map.css` (all occurrences), the loading bar in `js/realmap.js`. Cache-buster ex176. Backup: `feedback-step13b`.

## White icon on orange hover (ex177)

On hover the icon buttons turn orange `#ee6a3a`; their black icon now turns white (Explore, play, the chart toggles, the glacier-list tools). `css/map.css`, ex177 block. Cache-buster ex177. Backup: `feedback-step13c`.

## Explore icon turns white on hover too (ex178)

The Explore mountain icon had a hard-coded black fill in its SVG symbol (`#icon-browse-glaciers`, `fill="#000"`), so the ex177 hover colour did not reach it. The symbol now uses `fill="currentColor"`: black on the white button at rest, white on the orange hover. `index.html`. Cache-buster ex178. Backup: `feedback-step13d`.

## ">75% loss" filter: no white on hover (ex179)

On hover the ">75% loss" filter turns orange like the other list tools, but its text stays black (not white), and its orange fade swatch, which vanished on the orange, becomes a black fade. `css/map.css`, ex179 block. Cache-buster ex179. Backup: `feedback-step13e`.

## Search field and list arrows on hover (ex180)

The ex177 rule filled the up/down arrows white on hover; they are drawn as strokes, so the fill turned them into solid triangles. They are back to the original chevrons (no fill, white stroke on the orange). The search field, like ">75% loss", keeps black text, placeholder and magnifier on the orange hover. `css/map.css` (ex177 rule fixed, ex180 block). Cache-buster ex180. Backup: `feedback-step13f`.

## ">75% loss" on hover: white text, no fade swatch (ex181)

On hover the ">75% loss" filter is orange with white text; its fade swatch (which read as a glow) is hidden while hovered, keeping its space so the text does not shift. `css/map.css`, ex179 rules changed. Cache-buster ex181. Backup: `feedback-step13g`.

## Smaller "How it works" label on the first screen (ex182)

The white "How it works" label at the top of the intro card was the same size as the "Start exploring" button and read like a second button. It is now 11 px (was 16 px) with tighter padding. `css/map.css`, ex182 block. Cache-buster ex182. Backup: `feedback-step14`.

## Search field: white on orange hover, no orange focus outline (ex183)

ex180 kept the search text black on hover by mistake. Now the search field behaves like the other list tools: on hover it is orange with white text, placeholder and magnifier. Clicking or typing in it no longer draws an orange outline. `css/map.css` (ex180 search rules removed, ex183 block). Cache-buster ex183. Backup: `feedback-step14b`.

## No focus outlines; ">75% loss" without glow (ex184)

Clicking a button or control no longer draws a focus outline (the orange and light rings are removed on all buttons, selects, inputs and links). The ">75% loss" filter had a white text glow (`text-shadow`) that the other list tools do not have; it is removed, so its hover is the same orange with white text as the others. Note: keyboard users now get no visible focus ring. `css/map.css`, ex184 block. Cache-buster ex184. Backup: `feedback-step14c`.

## White dropdown chevrons on hover (ex185)

The chevrons of "Largest first" and "All cantons" are background images drawn in dark ink, so they stayed dark on the orange hover. On hover they now use a white chevron. `css/map.css`, ex185 block. Cache-buster ex185. Backup: `feedback-step14d`.

## From afar only dots, no hover outline (ex186)

In the far view (Explore, the whole of Switzerland) the glaciers are shown as dots. Hovering a glacier there also drew its outline, which piled up on the neighbouring glaciers. The hover outline is now hidden while the dots are shown (`dotsKU ≥ 0.25`, the same threshold as the dots layer) and appears again once you zoom in. The name label and the dot hover stay. `js/realmap.js` render loop. Cache-buster ex186. Backup: `feedback-step15`.

## New hover on the glacier dots (ex187)

Hovering a glacier dot (on the map, or the glacier in the list) no longer just outlines the white dot. The dot turns the melt orange `#ee6a3a`, grows by 35 % and gets a thin white ring; the glacier's SGI 1931 size (the hidden ring) appears as a thin dashed white circle, so the gap between the two reads as the ice lost since 1931. `css/map.css` ex187 block; `js/realmap.js` marks the dot of the glacier hovered in the list (`.hot`). Cache-buster ex187. Backup: `feedback-step15b`.

## Dot hover without the dashed circle (ex188)

The dashed 1931 circle of the ex187 dot hover is removed; the glacier's 1931 size now shows as a soft white disc (22 % white, no line) behind the orange dot. `css/map.css`, ex187 block. Cache-buster ex188. Backup: `feedback-step15c`.

## Dot hover: only the orange dot (ex189)

The soft 1931 disc of ex188 is removed too: hovering a glacier dot now shows only the dot in the melt orange, 35 % larger, with a thin white ring. `css/map.css`, ex187 block. Cache-buster ex189. Backup: `feedback-step15d`.

## Dot hover without the white ring (ex190)

The thin white ring of the hovered dot is removed: on hover the dot only turns the melt orange `#ee6a3a` and grows by 35 %. `css/map.css`, ex187 block. Cache-buster ex190. Backup: `feedback-step15e`.

## Smaller dot hover; drag to move the map close up (ex191)

The hovered dot now grows by 15 % (was 35 %). Close up (once the dots give way to the ice, `farU < 0.5`) press-and-drag moves the map (pan along the ground) and right-drag turns it; one finger pans on touch. From afar drag still turns the whole of Switzerland, as before. The buttons are set every frame but OrbitControls reads them at pointerdown, so a drag never changes mode midway. `js/realmap.js` render loop, `css/map.css` ex187 block. Cache-buster ex191. Backup: `feedback-step15f`.

## More comfortable map navigation (ex192)

- Three square buttons above "Explore the glaciers", in the same style (white with a black icon; orange with a white icon on hover): zoom in, zoom out, and back to all of Switzerland. Each zoom step is ×0.6 / ×1.67 of the distance, a 0.45 s glide within the usual limits. Hidden on the intro and while the glacier list or panel is open.
- Keys `+` / `−` zoom (`R` already returned to the overview; arrows still change the year).
- Close up the cursor is a hand (grab / grabbing), since a drag moves the map there (ex191).
- The first time you get close (not during a flight, the intro or the How it works card), a short hint appears for 5 s above the timeline: "Drag to move · right-drag to turn · scroll or +/− to zoom".

`index.html` (`#map-nav`, `#map-hint`), `js/realmap.js` (`zoomBy`, keys, hint), `css/map.css` ex192 block. Checked at 1280×800: + three times 608 → 131 (hint appears), − to 219, frame button back to 608. Cache-buster ex192. Backup: `feedback-step16`.

## Turn an open glacier; no zoom buttons; smaller hint (ex193)

- The zoom in / zoom out / all-of-Switzerland buttons of ex192 are removed (`#map-nav` out of `index.html`); the `+` / `−` keys stay.
- With a glacier open (clicked on the map or chosen in the list) a drag now turns the view around it: sideways and down to the lowest angle the map allows (about 74° from straight down). Right-drag moves. Close up without a glacier a drag still moves the map; from afar a drag turns Switzerland.
- The drag hint is a little smaller (9 px, tighter padding). It shows once for moving the map ("Drag to move · right-drag to turn · scroll to zoom") and once the first time a glacier is open ("Drag to turn the glacier · right-drag to move · scroll to zoom"), 5 s each.

`js/realmap.js` render loop, `index.html`, `css/map.css` ex193 block. Checked at 1280×800 on Aletsch: the turn hint appears; a drag turned the view from azimuth 0.43 to −0.70 rad and tilted it from 1.06 to 1.30 rad, the glacier stayed open. Cache-buster ex193. Backup: `feedback-step16b`.

## Every glacier sharp when you zoom in (ex194)

The sharp close-up layer (the ice and outlines painted at 2048 px, finer relief chunks, alti3D where available) was built only around an open glacier, or as one wide start window over the whole alti3D area (84 km, so only ~40 m a pixel). Zooming in anywhere else showed the coarse Switzerland-wide map, so only some glaciers looked crisp. Now `autoDetail` (`js/realmap.js`) rebuilds the close-up around what you look at once the view is close (`farU ≤ 0.35`), no glacier is open and the view has been still for 0.45 s: a square window of ±0.65× the visible span (5–18 km half-width). It is rebuilt only when the view leaves the middle of the current window or the zoom no longer fits it, at most every 1.5 s. Same data and painting as for an open glacier; nothing new is drawn.

Also fixed: after closing the glacier list, focus returns to Explore and the ex177 rule turned its icon white on the white button (invisible). The white icon is now hover-only.

Checked at 1280×800 on Morteratsch (far from the start area): a 21 km close-up was built around the view and the ice edges are smooth instead of blocky. Cache-buster ex194c. Backup: `feedback-step17`.

## A picture in every triangle; double-click to zoom (ex195)

- The triangle in the glacier panel showed the SWISSIMAGE aerial photo only for glaciers inside the five photo areas (Aletsch, Gorner, Fiescher, Unteraar, Rhone); all others had a plain triangle. Every glacier now has a picture: outside those areas it is the glacier's own relief (`gxRelief`), a grey hillshade of the swisstopo height model (DHM200, or swissALTI3D where loaded) over the glacier's box (at least 3.2 km across), light from the north-west, slopes ×2.2, with the glacier's SGI 2023 outline lightened as ice. It is real terrain of that glacier, not someone else's photo; with the 200 m model it is soft for small glaciers. Rendered once per glacier (276 × 222 px) and cached.
- Double-click the map (not on a glacier) to glide in towards that point, to half the distance (0.7 s). The move hint now reads "Drag to move · double-click to zoom in · right-drag to turn".

`js/realmap.js` (`gxRelief`, `gxPhoto`, `dblclick`), `index.html`. Checked at 1280×800: Morteratsch and Glacier de Zinal show their relief in the triangle; a double-click halved the distance (19.3 → 9.6) without opening a glacier. Cache-buster ex195c. Backup: `feedback-step18`.

## Aletsch photo in every triangle (ex196)

On request the triangle no longer draws the glacier's own relief (ex195): for glaciers outside the five aerial-photo areas it shows the Aletsch SWISSIMAGE photo, framed as for Aletsch, as a neutral mountain picture. This is decoration chosen for a uniform look; the picture is not of the glacier named in the panel. Glaciers inside the photo areas keep their own photo. `gxPhoto` in `js/realmap.js` (`gxRelief` kept, unused). Cache-buster ex196. Backup: `feedback-step18b`.

## Smaller years in the glacier panel (ex197)

The period under the percentage in the glacier panel ("1915–2026") is now 13 px, a little smaller than the 16 px percentage (it was the same size since ex153). `css/map.css`, ex197 block. Cache-buster ex197. Backup: `feedback-step19`.

## Smoother glacier edges (ex198)

Some glaciers looked pixelated: away from the sharp close-up window the ice and the outlines through time come from textures painted across all of Switzerland (about 85 m a pixel), and the shaders cut the ice at about half the mask value, so the edge followed the pixel stairs.
- `softEdge`: the painted ice mask and the two outline-history textures get a slight blur (1.1 px) before upload, so the cut runs as a smooth curve. The outlines are the same SGI data; only the stair edge is softened.
- The automatic sharp close-up window (ex194) now reaches up to 60 km across (was 36 km), so at middle distances most glaciers in view are painted at 15-30 m a pixel.

`js/realmap.js`. Checked at 1280×800 around Morteratsch (middle distance, 60 km window) and Glacier de Zinal (close). Cache-buster ex198. Backup: `feedback-step20`.

## Key for the glacier dots (ex199)

On the far view (when the glacier dots show) a small dark key sits bottom right above the timeline: "Each dot is a glacier · bigger dot = bigger glacier", with three sample dots for 1, 10 and 80 km². The sample sizes use the same rule as the map dots (`updateGlDots`: diameter 4 + 2.4·√area px, area from SGI 2023), so they match the dots on the map. It fades out when you zoom in, open a glacier, or during the intro. `index.html` (`#dot-key`), `css/map.css` (ex199 block), `js/realmap.js` (`dots-key` body class in the render loop). Cache-buster ex199. Backup: `feedback-step21`.

Update (ex199d): on request the dots key is no longer a separate box on the map. It is a row in "How it works": a three-dot icon, "Glacier dots — Location · bigger dot, bigger glacier". The `#dot-key` markup and its render-loop toggle are removed; the ex199 CSS block stays but no longer matches anything. Backup: `feedback-step21b`.

## Review fixes: dots follow flights, hint leaves the far view (ex200)

A review pass at 1280×800 (intro, overview, hover, glacier panel, list, year change) found two flaws:
- The glacier dots were placed only every third frame, so during a fast camera flight (e.g. back to the whole country) they lagged and hung in the sky off the map. While the camera moves they now follow every frame (the overlap test reuses the panel boxes measured on the last full label pass).
- The "Drag to move" hint stayed on screen after flying back to the whole-country view. It now fades as soon as the view is no longer close.

`js/realmap.js`. Cache-buster ex200b. Backup: `feedback-step22`.

## Glacier name in capitals in the panel (ex201)

The glacier name at the top of the glacier panel is now in capitals (letter spacing .04em), as in the Explore list and the name plates on the map; it was in title case. `css/map.css`, ex201 block. Cache-buster ex201. Backup: `feedback-step23`.

## Real 2 m relief for every glacier (ex202)

Until now the swissALTI3D relief (2 m, reduced to 25 m) covered only the five first detail areas (Aletsch, Fiescher, Gorner, Rhone, Unteraar); every other glacier sat on the DHM200 (200 m) and looked smooth close up.

- `tools/fetch_alti3d_glaciers.py` (new): every 1 × 1 km swissALTI3D tile touching the box of an SGI 2023 glacier widened by 1 km (5,331 tiles; 277 squares near the border have no swissALTI3D tile). Newest survey year per tile from the swisstopo STAC API. To spare the disk (about 5 GB of 2 m GeoTIFFs), each tile is read in memory and reduced at once to 40 × 40 cells of 25 m with the same area-weighted mean as `tools/prepare_alti3d.py`; only that is kept in `data/terrain/swissalti3d_25m/` (43 MB, list of tiles, years and source URLs in `_tiles.json`). The 798 tiles already on disk at 2 m are reduced from there and not modified.
- `tools/prepare_alti3d_all.py` (new): builds `data-web/alti3d/` (same format: L0 25 m, L1 50 m, L2 100 m, uint16 decimetres, 8 km tiles) tile by tile, so the whole Alps need little memory. Now 213 web tiles, 57 MB in all, loaded only where you look. `index.json` gives each tile a mask of its 1 km squares with data. Checked: the old Aletsch tiles came out identical (0 dm difference).
- `js/realmap.js`: the map reads the 1 km masks and blends the 2 m relief in wherever it exists (full weight 800 m inside, fading to the DHM200 at the edge), not only in five rectangles (`altiKm`, `altiCovers`, `altiW`). The 100 m level is blended into the base relief for all glaciers. For large close-up windows only the 50 m level is loaded up front; the 25 m tiles are fetched per piece of ground when the camera comes close (`altiHas`, `updateDetailLOD`). The start detail window stays the Aletsch area.

Checked at 1280×800: Morteratsch and Glacier de Zinal now show sharp ridges and peaks close up (before: smooth DHM200 hills); no console errors. The previous `data-web/alti3d` is kept in the backup `feedback-step24/alti3d-web`. Cache-buster ex202.

Update (ex202b): the relief index and tiles are now fetched with a version tag (`ALTI_VER` in `js/realmap.js`) and the index with `cache: 'no-cache'`, so a browser that had the old five-area `index.json` cached loads the new one; without this the map could keep showing the old relief. `window.__map` exposes `A` and `buildDetail` for testing. Before/after check on Morteratsch (same view, new data vs. coverage switched off): sharp ridges vs. smooth DHM200 hills.

## Code clean-up (ex203)

Removed only code that nothing uses any more; the site looks and works the same.

`js/realmap.js` (4,928 → 4,839 lines):
- `buildMeltLiquid` (the pink melt particles of the old points theme; its only call had been commented out).
- `HN` / `hN`: a doubly smoothed copy of the whole height grid, computed at every start (two full blurs) but never read. Removing it also makes the start a little faster.
- `gxRelief` / `GX_RELIEF` (the relief picture for the triangle, replaced by the Aletsch photo in ex196).
- The hooks of the zoom buttons removed in ex193 (`map-nav`, `nav-in`, `nav-out`, `nav-home`); the `+` / `-` keys stay.
- Unused constants `DOT_K`, `dotFP` and an unused local in `buildDetail`.

`css/map.css` (2,765 → 2,694 lines): 83 rules and 6 parts of selector lists whose classes or ids no longer exist anywhere in `index.html` or the scripts (old block-page heading `bk-*`, old timeline labels `tl-rv`, `tl-sep`, `tl-sub`, old How-it-works keys `ht-steps`, `ht-keys`, `hk-*`, the Swiss flag, `map-nav`, `dot-key`, …), and the 7 comments that only described them. Rules where a removed class sat inside `:is(...)` next to live ones were kept.

Not touched: the light / points / white themes and the embed mode, because `story.html` shows the map through `index.html?theme=light&embed=1`.

Checked at 1280×800: computed styles of every element (about 8,000, with `::before` / `::after`) compared between the old and the new CSS in four states (overview with dots, Explore list, glacier panel, How it works): no difference apart from two elements in mid-animation. No console errors; `story.html` still loads the map. Cache-buster ex203b. Backup: `feedback-step25`.

## "Start exploring" no longer freezes; shorter scroll cue (ex204)

- The "How it works" window with "Start exploring" appeared while the page was still busy: about 0.8 s of frozen main thread right after it showed (painting the SGI outlines through time into two 4096 px textures, the start close-up and the first frames). A click in that time did nothing. Now `init` waits for the outline history (`loadHistory`), the start close-up (`buildHomeDetail`, which now returns its promise) and three drawn frames before the loading screen goes and the window opens (`INTRO.howtoPending`). Measured: the long task now ends before the window appears and nothing blocks in the 10 s after; the loading screen stays about 0.9 s longer.
- The scroll cue on the first screen reads only "Scroll", with a thin arrow under it (was "Scroll to the map ↓" on one line).

`js/realmap.js`, `index.html`, `css/map.css` (ex204 block). Cache-buster ex204b. Backup: `feedback-step26`.

## "Start exploring" changes colour on hover (ex205)

When the How it works window opens, the page puts focus on "Start exploring" (so Enter works at once). Its `:focus-visible` style was the same as its hover style (white), so in a normal browser it looked hovered from the start and did not change under the mouse until you clicked somewhere else. Now the focused button keeps its resting colours (dark grey #3a4047, white text) and only the hover turns it white. Checked with focus-visible on (via the keyboard): dark at rest, white under the mouse. `css/map.css`, ex205 block. Cache-buster ex205. Backup: `feedback-step27`.

## Cleanup: the block page and map.html removed (ex206)

- Removed `block.html`, `js/block.js`, `css/block.css` (the separate page of one glacier as a cut-out block) and `map.html` (an old page that only redirected to `index.html`). The site no longer linked to them in any visible place.
- With them went everything that pointed there: the five "blocks" links in the hidden "About the data" panel (`index.html`), the "Open as block →" link and the `BLOCKS` list in `js/realmap.js`, and 11 CSS rules of that link in `css/map.css` (`.tri-block`, `.gx-block`). `index.html?glacier=<SGI id>&year=<year>` still opens a glacier in a year.
- Kept: `atlas.html` and `story.html` (other versions of the site), `archive/`, `screens/`, all data. The files can be restored from git history (last in commit 84577e3) or from the backup `feedback-step28`.

Cache-buster ex206.

## Calmer glide between glaciers in Explore Glaciers (ex207)

Hovering a name in the Explore Glaciers list moves the map to that glacier if it is off screen. The glide always took 0.65 s, so from afar, where one step between glaciers crosses a large part of the screen, the map whipped across. Now its length grows with how far it goes compared with the view: 1000 + 1400 × (distance travelled / camera distance) ms, between 1.1 and 1.9 s. Measured from a mid distance: 65–89 km steps now take 1.36–1.49 s (were 0.65 s). The 0.5 s rest before the glide and the flight when a glacier is clicked (3 s) are unchanged. `js/realmap.js` (`gxPreviewFly`). Cache-buster ex207. Backup: `feedback-step29`.

## Turn the map close up without selecting a glacier (ex208)

Close up, a drag used to move the map (pan), and it turned only once a glacier was clicked. Now a left-drag always turns the view, all the way round (360°), with or without a glacier open; right-drag moves the map; scroll zooms; double-click zooms in. The one-time hint close up now reads "Drag to turn · right-drag to move · double-click to zoom in". The hand cursor stays close up. `js/realmap.js` (frame loop, ex208), `index.html` (hint text). Cache-buster ex208. Backup: `feedback-step30`.
- ex208b: moving the map is Shift + drag (also Cmd/Ctrl + drag, right-drag, two-finger click-drag on a trackpad, or the arrow keys; OrbitControls switches a left-drag to pan while one of these keys is held). The hints now name Shift + drag.
- ex208c (at the author's request, the other way round): close up, with or without a glacier open, a drag moves the map and Shift + drag (also Cmd/Ctrl + drag or right-drag) turns it all the way round, so no glacier has to be clicked first. From afar a drag still turns Switzerland. Hints: "Drag to move · Shift + drag to turn · …".

## "Map controls" next to "How it works" (ex209)

A small "Map controls" button sits next to "How it works" at the bottom left. On hover or click a dark card above it lists: Drag = move the map, Shift + drag = turn it around, Scroll = zoom, Double-click = zoom in, Click a glacier = open its card. A second click, Esc or a click elsewhere closes it. `index.html` (`#ed-nav`), `js/realmap.js` (in `setupHowto`), `css/map.css` (ex209 block). Cache-buster ex209. Backup: `feedback-step31`.

## Hand-in folder `publish/` (static site)

`python3 glacier-prototype/tools/build_publish.py` builds `publish/` at the root of the repository: only what `index.html` needs (page, `css/map.css`, `js/realmap.js`, three.js, Space Mono, `data-web/`), every file and folder renamed to lowercase-with-hyphens (`OrbitControls.js` → `orbit-controls.js`, `SpaceMono-Bold.ttf` → `space-mono-bold.ttf`, `alti3d/L0` → `alti3d/l0`) with the references rewritten in the copy. The project itself is not changed. `publish/README.md` and `publish/preview.png` are written by hand and kept across rebuilds. Rebuild after every change to the site. Test with `python3 -m http.server 8790` inside `publish/`.


## Cleanup: old versions removed (ex210)

At the author's request the old versions of the site were deleted: `atlas.html` + `css/atlas.css` + `js/atlas.js`, `story.html` + `css/story.css` + `js/story.js`, `archive/` (15 earlier designs), `screens/` (paper-prototype photos), `data-templates/`, and `lib/d3.min.js` (used by none of the remaining files). Also removed: `tools/__pycache__/` and the empty `Icon` file in the repository root. The voice-over files were moved out of the repository (to the Desktop). The site (`index.html`) used none of these files. Everything deleted is in git history (last commit 14a9bf2) and in the backup `feedback-step32`. `index.html?embed=1` (the mode story.html used) still exists in the code but nothing opens it any more.
- ex210 also: the "Map controls" card now hangs from the whole bottom-left row (left edge in line with "How it works") and is opaque (#1d2329), so it covers the big year cleanly instead of starting in its middle. Cache-buster ex210. `publish/` rebuilt and tested in the browser from its own server (port 8790): loads, Start exploring, overview, Map controls, a glacier close-up with swissALTI3D tiles (217 loaded), no failed requests, no console errors.
