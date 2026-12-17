# AccessRoute

A static campus navigation prototype with a calm map, local building search and a simplified 3D route preview. Choose IU Bloomington, Purdue West Lafayette or Butler University first.

**No API keys, Python server or paid mapping account are required for this version.** GitHub Pages serves the whole app. Campus building search and path routing use bundled OpenStreetMap snapshots; route planning runs in a browser worker. The live vector basemap uses OpenFreeMap. If WebGL or that service is unavailable, a local campus vector map remains usable. The 3D preview also has a Canvas compatibility renderer.

## Run locally

Install Node.js 22 or newer, then open a terminal inside this folder:

```sh
npm run dev
```

Open `http://127.0.0.1:4173/accessroute/`. No `npm install` is needed. Opening `index.html` directly as a file will not work because browsers restrict module and data loading from file URLs.

```sh
npm test
npm run build
```

`dist/` contains only `index.html`, `assets/`, `data/` and `.nojekyll`. These files work under any GitHub Pages project path; all application URLs are relative to their module or document.

## Put it on GitHub Pages

Follow [GITHUB-PAGES.md](GITHUB-PAGES.md), including the folder check before `git add .`. The workflow tests and builds the site and deploys only `dist/`. You handle creating the repository and pushing from your own terminal.

## What the preview means

This is an **unverified map-based path preview**, not a verified wheelchair routing service. “Avoid mapped stairs” excludes paths tagged as steps and explicit accessibility restrictions present in the bundled data. Missing tags, slopes, curb cuts, entrances, surfaces, building access, closures and temporary barriers are not verified. Routes snap to the nearest mapped path, up to 100 metres away; no entrance connection is invented. Disconnected paths return an explanation instead of a straight line.

Estimated time assumes a generic 1.2 m/s walking pace and is not a mobility-specific estimate. Building footprints are mapped; heights and visual details may be estimated. Scene snapshots are static and can become stale. See the `captured_at`, `source`, `license` and `note` fields in each scene JSON.

The main map and 3D timeline are for exploring a route before leaving. They do not provide live turn-by-turn tracking. Geolocation is requested only when you press “Use my location”; the app checks that position against the selected campus area.

## Network and privacy

Initial app/data downloads require internet access. OpenFreeMap supplies the optional vector basemap and glyphs; Google Fonts supplies Lexend. These services receive ordinary browser requests, including map tiles for the viewed area. Campus searches and route computation stay in the browser. The local campus map uses bundled geometry, so route planning does not depend on external geocoding or directions services. This is not a fully offline installable app.

## Original IBM app

The original FastAPI/IBM Granite version is preserved under [`legacy/ibm/`](legacy/ibm/), including its original setup instructions. It is separate from this static app, needs its original optional credentials, and is excluded from the deployed Pages artifact. No credentials are included in this project. Create any `.env` only in `legacy/ibm/` if you choose to run that version locally.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Bundled scene files are derived from OpenStreetMap and remain available under ODbL 1.0. Keep attribution when redistributing or displaying them.

The custom vector style is based on OpenFreeMap Liberty/OpenMapTiles; its attribution remains in `assets/map-style.json`. Runtime libraries are bundled in `assets/vendor/`: Leaflet 1.9.4, MapLibre GL JS 5.6.2 and Three.js 0.169.0, with their respective license files. Lexend is loaded through Google Fonts.
