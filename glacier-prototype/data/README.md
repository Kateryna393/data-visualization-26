# Data

Original downloads, kept unchanged. `tools/prepare_data.py` only reads this folder and writes `../data-web/` (it checks an MD5 of every file before and after).

| Folder | File(s) | Source |
|---|---|---|
| `terrain/` | `DHM200.asc` (+ metadata, licence) | swisstopo DHM200, LV03 |
| `boundaries/` | `swissBOUNDARIES3D_1_5_TLM_LANDESGEBIET.*` | swisstopo swissBOUNDARIES3D |
| `glaciers/` | `SGI_2023_glaciers.*`, `SGI_2023_locations.*`, `ReadMe.txt` | Swiss Glacier Inventory 2023 (GLAMOS) |
| `ice_thickness/icethickness_2020_r2020/` | 270 point files (`<sgi-id>_<name>_<source>.txt`) | GLAMOS ice thickness, release 2020 |
| `mass_balance/` | `massbalance_swisswide_2026_r2026.csv` | GLAMOS Swisswide glacier mass balance, release 2026 (doi:10.18750/massbalance.swisswide.2026.r2026) |

GLAMOS data: https://doi.glamos.ch — free for scientific and non-commercial use with citation.

To add a dataset, put the original file in a new subfolder here, then read it in `tools/prepare_data.py`. Data that is still missing is listed in `../README.md` ("Data status").
