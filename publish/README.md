# The Unseen

An interactive visualization of Swiss glacier loss, 1915–2026.

**Team:** Kateryna Nizhnyk, Akira Yamaguchi
**Course:** Data Visualization 2026, Interaction Design, ZHdK
**Mentors:** Jürgen Späth, Nicola Bischof, Jonas Scheiwiller

## About

The Unseen is a 3D map of Switzerland that shows how much glacier ice has disappeared since 1915. Remaining ice is drawn in blue, lost ice in orange; a timeline with the Swiss ice volume, the yearly mass balance and the summer temperature lets you play through the years. You can explore all 1,291 glaciers of the Swiss Glacier Inventory 2023, open each one, and see its modelled volume change and what the lost ice means as water.

## How to use

Open `index.html` through a web server (any static host works; opening the file directly from disk does not). Close up: drag to move the map, Shift + drag to turn it, scroll to zoom, click a glacier to open its card. Space plays the timeline.

## Data sources

- **Glacier outlines:** Swiss Glacier Inventories 1850, 1931, 1973, 2010, 2016 and 2023 (GLAMOS, CC BY 4.0, doi.glamos.ch)
- **Ice volume and mass balance:** GLAMOS Swisswide glacier mass balance, release 2026 (doi:10.18750/massbalance.swisswide.2026.r2026)
- **Ice thickness:** GLAMOS ice thickness, release 2020; yearly ice extent is modelled from these data (not measured for every glacier and year)
- **Summer temperature:** MeteoSwiss, Swiss area-mean temperature June–August (CHTM 1.4)
- **Relief and images:** swisstopo DHM200, swissALTI3D, SWISSIMAGE, swissBOUNDARIES3D, swissTLMRegio 2026 (open data, © swisstopo)
- **Water comparison:** Swiss public water supply 0.931 km³ per year (SVGW 2022)

## Libraries and fonts

- [three.js](https://threejs.org) (MIT licence, `lib/three/license.txt`), included locally
- Space Mono by Colophon Foundry (SIL Open Font License, `fonts/space-mono/ofl.txt`), included locally

## Files

- `index.html`: the page
- `css/`, `js/`: style and code (plain HTML, CSS and JavaScript, no build step)
- `lib/`: three.js
- `fonts/`: Space Mono
- `data-web/`: all data the page loads (JSON, GeoJSON, binary height grids, aerial images)
- `preview.png`: screenshot
