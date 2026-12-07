# Map data

`bengaluru-roads.bin` holds about 80,000 straight segments of Bengaluru's
expressways, main roads and secondary roads. The 3D landing page draws it,
and `client/src/map/route-finder.js` plans the ambulance's driving routes on it.
(The app's crew map uses a lighter copy, `client/src/app/data/roads.json`.)

- **Road geometry:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL).
- **Extraction:** taken from `frontend/src/data/bangalore-city.json` in [Aureon](https://github.com/RMP2005/Aureon) by Mayank Prakash (MIT licence), then packed with `scripts/make-road-data.mjs`.

Hospital positions come from `client/src/shared/seed-hospitals.js`, not from this file.
