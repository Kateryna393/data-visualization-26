# Data

Put the data files you downloaded from GLAMOS (https://doi.glamos.ch/index.html) here.

Refer to these files by their exact names in the screen descriptions.

## Files the prototype looks for

The original downloads stay unchanged. Names can be changed in `js/config.js`.

- `massbalance_observation.csv`: GLAMOS mass balance, whole glacier (or `massbalance_fixdate.csv`)
- `swiss_ice_volume.csv`: national ice volume per year, transcribed from GLAMOS Ice Volume Evolution / Swiss Glacier Bulletin (template in `../data-templates/`)
- `swiss_temperature.csv`: MeteoSwiss Swiss temperature mean, monthly or seasonal (renamed from the unzipped download)
- `global_temperature.csv`: e.g. NASA GISTEMP `GLB.Ts+dSST.csv`
- `population.csv`: BFS permanent resident population per year (template in `../data-templates/`)
- `switzerland.geojson`: Switzerland boundary (e.g. swisstopo swissBOUNDARIES3D)

The page's "Method & data" panel shows which files were found and which columns were read.
