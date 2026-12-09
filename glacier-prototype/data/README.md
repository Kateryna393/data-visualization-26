# Data

Original downloads, kept unchanged. `tools/prepare_data.py` only reads this folder and writes `../data-web/` (it checks an MD5 of every file before and after).

| Folder | File(s) | Source |
|---|---|---|
| `terrain/` | `DHM200.asc` (+ metadata, licence) | swisstopo DHM200, LV03 |
| `terrain/swissalti3d_2m/` | 793 GeoTIFF tiles 1 × 1 km + `_tiles*.json` (not in git; `tools/download_alti3d.py`) | swisstopo swissALTI3D 2 m, LV95, Aletsch pilot area (`_tiles.json`) + Gorner, Fiescher, Unteraar, Rhone areas (`_tiles_<area>.json`, `tools/download_glacier_areas.py`); open data, © swisstopo |
| `aerial/swissimage_2m/` | 793 GeoTIFF tiles 1 × 1 km + `_tiles*.json` (not in git; `tools/download_swissimage.py`) | swisstopo SWISSIMAGE 10 cm, 2 m version, LV95, Aletsch test area + the same four glacier areas; open data, © swisstopo |
| `tlmregio/` | `swisstlmregio_2026_2056.shp.zip` (141 MB, unchanged) + the extracted Hydrography, Names, Miscellaneous and Boundaries layers | swisstopo swissTLMRegio 2026, LV95, data.geo.admin.ch; open data, © swisstopo. Read by `tools/prepare_tlmregio.py` → `../data-web/geo/` |
| `boundaries/` | `swissBOUNDARIES3D_1_5_TLM_LANDESGEBIET.*` | swisstopo swissBOUNDARIES3D |
| `glaciers/` | `SGI_2023_glaciers.*`, `SGI_2023_locations.*`, `ReadMe.txt` | Swiss Glacier Inventory 2023 (GLAMOS) |
| `glaciers/inventory_sgi1850_r1992/`, `…sgi1931_r2022/`, `…sgi1973_r1976/`, `…sgi2010_r2010/`, `…sgi2016_r2020/` | the original zips + `extracted/` shapefiles | Swiss Glacier Inventories 1850, 1931, 1973, 2010, 2016 (GLAMOS, doi.glamos.ch, CC BY 4.0). Read by `tools/prepare_sgi_history.py` → `../data-web/sgi_history.json` |
| `ice_thickness/icethickness_2020_r2020/` | 270 point files (`<sgi-id>_<name>_<source>.txt`) | GLAMOS ice thickness, release 2020 |
| `mass_balance/` | `massbalance_swisswide_2026_r2026.csv` | GLAMOS Swisswide glacier mass balance, release 2026 (doi:10.18750/massbalance.swisswide.2026.r2026) |

GLAMOS data: https://doi.glamos.ch — free for scientific and non-commercial use with citation.

To add a dataset, put the original file in a new subfolder here, then read it in `tools/prepare_data.py`. Data that is still missing is listed in `../README.md` ("Data status").
