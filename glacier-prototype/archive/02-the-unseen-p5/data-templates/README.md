# Data templates

`swiss_ice_volume.csv` is only a **fallback**. The preferred national source is the downloadable GLAMOS Swisswide dataset (save it as `data/massbalance_swisswide.csv`).

If you transcribe national volumes yourself (e.g. from the Swiss Glacier Bulletin):
- Columns: `year, volume_km3, volume_change_km3, source_note`.
- `volume_change_km3` is negative for a loss.
- Leave a cell empty when the source gives no value. Do not estimate.
- Copy the filled file to `../data/`.
