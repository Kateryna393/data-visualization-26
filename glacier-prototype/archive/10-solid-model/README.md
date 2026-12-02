# Archive: solid relief model

Snapshot of `index.html`, `js/realmap.js` and `css/map.css` from December 2026. The main 3D map as a physical relief model:
* Switzerland plus up to 6 km of the real neighbouring relief from DHM200, cut where the data stops.
* Side walls down to a decorative base, with a contact shadow on the table.
* Engraved national border, warm matte clay, low sun from the west.
* Narrow 20° perspective camera with an opening crane move.
* Glassy shell over the lost 1915 ice (modelled).

The snapshot was not committed. It needs `data-web/terrain_ext.json` and `data-web/terrain_ext_200m_i16.bin`, written by `tools/prepare_terrain_ext.py`. To run it, copy the three files back to `glacier-prototype/`; it loads `data-web/` and `lib/` from the project root.
