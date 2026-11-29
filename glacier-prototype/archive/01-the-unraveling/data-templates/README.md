# Data templates

Empty tables for the datasets that are not published as ready-made CSV files.
Fill them in from the original source, then **copy** them into `../data/`. The prototype only reads from `data/`.

- `swiss_ice_volume.csv`: `year, volume_km3, volume_change_km3, source_note`
  - Source: GLAMOS *Ice Volume Evolution* figure and the annual *Swiss Glacier Bulletin*.
  - `volume_km3` = remaining total ice volume at the end of the hydrological year.
  - `volume_change_km3` = annual change; negative means loss.
  - Leave a cell empty if the source does not give it. Do not estimate.
  - Write in `source_note` where each value comes from (report, page, figure).
- `population.csv`: `year, population, source`
  - Source: BFS/FSO permanent resident population on 31 December.

Use a dot as the decimal separator and no thousands separators.
