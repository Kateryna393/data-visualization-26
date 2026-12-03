# Data templates

Not used by the current pages. `swiss_ice_volume.csv` was a fallback template for the archived dashboard; the national ice volume now comes from the GLAMOS Swisswide dataset (`data/mass_balance/massbalance_swisswide_2026_r2026.csv`).

If you transcribe values yourself (e.g. from the Swiss Glacier Bulletin):
- Columns: `year, volume_km3, volume_change_km3, source_note`.
- `volume_change_km3` is negative for a loss.
- Leave a cell empty when the source gives no value. Do not estimate.

## Temperature rows of the main map (`index.html`)

The chart stack under the map has two rows for summer temperature stripes. They stay empty until real series are added. To add one:
1. Copy `temperature_summer_template.json` to `data-web/`. Use `"id": "ch_summer"` for Switzerland and `"id": "global_summer"` for the global series.
2. Fill `values` as `[year, anomaly]` pairs in °C relative to `reference`. Use `null` where the source has no value; do not estimate.
3. Add the file name to `"series"` in `data-web/climate.json`.

Suggested sources: MeteoSwiss Swiss temperature mean, June–August (Switzerland), and NASA GISTEMP or Berkeley Earth (global).
