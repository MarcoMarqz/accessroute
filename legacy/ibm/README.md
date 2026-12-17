# AccessRoute

Accessible campus route planning built with IBM Bob, IBM Granite / watsonx.ai,
FastAPI, OpenRouteService, Leaflet and Three.js.

## What changed

- A campus selector comes first. Initial supported areas: IU Bloomington,
  Purdue West Lafayette and Butler University in Indianapolis.
- Google Fonts **Lexend** throughout, with charcoal surfaces, mint accents, flat
  controls and small corner radii. AI personalization is optional and collapsed.
- A map-first layout with a floating directions panel, a closer initial campus
  view, clear A/B pins, quieter map colors, short place results, Swap locations,
  recenter controls and Start here / Go here actions when you tap the map.
- A Reconnect banner handles network interruptions instead of exposing a raw
  Failed to fetch error. Requests time out cleanly and failed POSTs are not
  retried automatically. The server loads `.env` from the project directory even
  if you launch Python from another working directory.
- Start and destination searches are submitted with Search or Enter. You can
  also pick points on the map or use your current location if it is on campus.
- Campus limits are enforced on the server for searches, reverse lookup,
  route endpoints and every coordinate of the returned route.
- The route preview expands to full screen (or the browser viewport when native
  fullscreen is unavailable). Its slider seeks continuously forward or backward
  by distance along the route. Play, pause, restart and replay are available.
- The camera, progress label, distance, current direction and map position marker
  stay in sync. At 100% it reaches the actual final coordinate.
- Three.js loads as an ES module. Browsers without WebGL (or access to its CDN)
  get a Canvas perspective compatibility preview with the same controls.
- Old routes and pending responses are invalidated when locations/mode change;
  changing campuses clears endpoints, route, markers and preview.
- IBM errors leave ordinary route planning usable. Missing routing credentials
  enable an explicitly unverified campus-map preview. API text is rendered as text, not injected HTML.

## Update your existing project (Windows)

1. Stop the running server with Ctrl+C.
2. Extract this ZIP into your existing AccessRoute directory and replace its
   source files. The ZIP contents start with `app/`, `static/`, and `run.py`.
3. **Keep your existing `.env` and `.venv`** in that directory. The download
   intentionally contains neither credentials nor installed dependencies.
4. Activate the environment and start the app:

```powershell
cd C:\Users\marco\.bob\playground\accessroute
.\.venv\Scripts\Activate.ps1
python run.py
```

Open <http://localhost:8000>. If the old interface is cached, press Ctrl+F5.
The source ZIP is also suitable for opening directly in IBM Bob.

## Fresh setup

Python 3.11+ is required. Node.js is optional (only for the JavaScript unit tests
or the convenience preview command).

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

On macOS/Linux, activate with `source .venv/bin/activate`, then use
`cp .env.example .env` instead of `Copy-Item`.

Fill in `WATSONX_API_KEY`, `WATSONX_PROJECT_ID` and `ORS_API_KEY` in `.env`.
Then run `python run.py`. Keep credentials out of Git and ZIP exports.
Campus selection, bundled building searches, map-based route previews and 3D
scenes work without API keys. With no ORS key, routing uses the bundled mapped
path graph and is clearly labelled **Map-based preview** with unverified
accessibility. ORS credentials enable the provider routing engine; AI
preferences/insights require watsonx credentials.
The existing Granite model ID and provider integration have been retained.

## Typical use

1. Choose your campus.
2. Search for a starting building, press Search/Enter, then select a result.
3. Do the same for your destination. Alternatively use the two Pick on map links.
4. Choose wheelchair or walking mode. Optionally describe your needs under
   **Personalize with AI** and save them.
5. Select **Find route**.
6. Read the summary/directions or choose **Explore route in 3D**.
7. Drag the slider to any point. Scrubbing pauses playback. Home/End jump to the
   beginning/end; arrow keys adjust the position. Full screen retains controls;
   Escape or Exit full screen returns to the smaller view. Close returns focus
   to the preview button.

## Scope and accuracy

The campus rectangles in `app/data/campuses.json` are **approximate configured
service areas**, not official university property boundaries. They can include
nearby streets and exclude outlying buildings. The outline is visible on the map.
Search results and routes cannot leave the selected configured area. A route
that leaves it is rejected with an explanation; no straight-line route is
substituted when a provider fails.

Add a supported campus by adding an entry to the JSON catalog with a unique ID,
name, campus/city labels, color/initials, center `[latitude, longitude]`, bounds
`[west, south, east, north]` and official map URL. Restart the app afterward.
Official map references for reviewing coverage:

- IU: <https://map.iu.edu/iub/index.html>
- Purdue: <https://www.purdue.edu/campus-map/>
- Butler: <https://www.butler.edu/about-butler/maps-directions/>

The 3D preview is a **simple campus simulation** using mapped OpenStreetMap
building footprints, nearby paths/streets, green areas and mapped tree positions.
It offers an elevated **Campus view** and lower **Walk through** view. Both views
work with full-screen mode and the route timeline. Buildings have simple walls,
roofs, windows and shadows, with limited nearby name labels.

Building shapes are mapped; heights use the map's height/level tags where
available and an estimated default otherwise. Ground is flattened for the
simulation; route elevation statistics remain separate. Façades, tree shapes and
shadows are decorative simplifications. This is not live imagery or verification
of entrances, ramps or current access conditions. The Canvas compatibility
renderer also draws buildings and ground when WebGL is unavailable.

The 2D map keeps richer natural colors, clear A/B pins and a blue route. Named
building footprints are clickable: select **Start here** or **Go here**. Hovering
shows a readable building name without covering the map with permanent labels.
Optional provider diagnostics beginning with `Extra info requested` are removed;
travel/barrier warnings are retained.

ORS walking/wheelchair mode controls route calculation. IBM's additional profile
preferences provide advisory insights; they are not all applied as ORS routing
constraints. Accessibility features depend on provider/OpenStreetMap coverage.
Check current conditions along your route.

## Map search provider

The existing public Nominatim provider is retained for moderate-use demos.
Read its usage policy before deployment:
<https://operations.osmfoundation.org/policies/nominatim/>.

- Remote autocomplete is not used: only explicitly submitted searches and
  user-selected map points trigger requests.
- One shared queue limits all search/reverse calls to roughly one per second.
- A bounded in-memory cache retains responses for up to one day; there is no
  persistent history or analytics. Search phrases/coordinates may exist in that
  temporary cache and server access logs, and are sent to the map provider.
- Use **one server worker / one app instance** with the public provider. A
  multi-worker deployment needs a shared rate limiter and a suitable contracted
  or self-hosted provider. `NOMINATIM_URL` is configurable in `.env`.
- Do not send confidential information in location searches. Mobility text is
  sent to IBM only when the user requests AI personalization/insights.

Map tiles, Leaflet, Google Fonts and Three.js need internet access. Canvas
compatibility mode still permits campus-scene exploration if the Three.js CDN
or WebGL is unavailable. Small attributed campus scene snapshots are bundled,
so buildings do not require another live map-data request during the preview.
Refresh them deliberately with `python scripts/update_scene_data.py`; the importer
makes sequential bounded requests to the official OpenStreetMap map API. The
scene endpoint validates campus IDs and caches results. If no snapshot exists,
it can import one; a missing scene leaves route directions usable.

Map-data attribution and license: <https://www.openstreetmap.org/copyright>.
Snapshots in `app/data/scenes/` are derived from OpenStreetMap under ODbL 1.0;
their metadata records source, capture time and coverage. They can include
surrounding context beyond the configured campus area. Rendering selects only
features near the current route.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/campuses` | Supported campuses and configured areas |
| GET | `/api/campuses/{campus_id}/scene` | Mapped campus scenery and attribution |
| GET | `/api/geocode/search?q=…&campus_id=…` | Campus-bounded explicit search |
| GET | `/api/geocode/reverse?lat=…&lon=…&campus_id=…` | Name a point inside the campus area |
| POST | `/api/route/directions` | Route; requires `campus_id`, endpoint coordinates and mode |
| POST | `/api/ai/profile` | IBM mobility profile |
| POST | `/api/ai/summary` | IBM route insight |
| GET | `/health` | Health check |
| GET | `/docs` | FastAPI interactive API documentation |

## Verification

Run from the project directory:

```bash
python -m unittest discover -s tests -v
node --test tests/*.test.mjs
node --check static/app.js
node --check static/preview.js
```

18 backend tests cover campus gating, bounded search, outside coordinates,
route geometry containment, provider failures, caching/rate-limit invocation,
AI fallback, static assets, summary response length, footprint imports, height
units/estimates, relation rings, saved scenes and warning filtering. Fourteen
JavaScript tests cover request recovery, timeline positions, route math, mapped
scene selection, path widths and finite camera clipping.
Backend tests were also run with the pinned FastAPI, HTTPX and Pydantic versions.
Browser checks used isolated fixture provider responses for planning, timeline
seeking, play/pause/restart, full-screen/viewport expansion and campus switching,
including a 390px mobile layout. These fixtures are not shipped or enabled in
this app. The test browser had WebGL disabled, so browser rendering checks used
Canvas compatibility mode, including mapped buildings, full-screen scene
playback and walk-through mode. The Three.js path passed syntax/geometry checks
but was not visually verified with WebGL. A live 722-metre wheelchair route between Luddy Hall and Wells Library was
verified with the uploaded project’s runtime credentials, along with live campus
search and recovery after a stopped/restarted preview. Credentials remain in
private runtime configuration and are excluded from the downloadable ZIP.
Live IBM inference has not been verified.

## Files

`app/` contains the API, campus catalog and provider services. `static/` contains
`index.html`, `styles.css`, `app.js`, `preview.js` and independently testable
`route-math.mjs`, `api-client.mjs`, `scene-data.mjs` and `campus-world.mjs`. `tests/` contains the API, request recovery
and route math tests. `run.py` remains
the ordinary entry point; `dev.py` and `package.json` support preview tooling.

MIT — retain the original project's license terms.

## If you see a connection or missing-key message

For a temporary live preview, select **Reconnect** after the preview is restarted.
On your own computer, keep the Python server running and open
<http://localhost:8000>; opening `static/index.html` directly does not run the API.

If routing says `Add your ORS_API_KEY`, put the key in the `.env` beside `run.py`
(the filename must be `.env`, not `.env.txt`) and restart Python. The config now
resolves that file relative to the project rather than the terminal’s working
directory. `WATSONX_API_KEY` and `WATSONX_PROJECT_ID` enable the optional IBM
features. The downloaded ZIP deliberately does not bundle any keys.

## Key-free preview mode

When `ORS_API_KEY` is absent, the app finds a preview route along the bundled
campus path graph. It snaps endpoints to nearby mapped path segments, keeps
routes inside the campus service area and rejects disconnected networks rather
than drawing a direct line. Wheelchair-mode previews exclude mapped stairs and
explicit access exclusions where those tags are present, but missing access,
surface and slope data means they are **not verified wheelchair directions**.
The summary and 3D header identify this limitation. Elevation is unavailable and
timing is only a rough distance-based estimate.

A configured ORS key takes precedence. Existing invalid-key/provider errors do
not silently switch to a preview route. Adding your key to `.env` and restarting
still enables the original ORS implementation. Bundled building-name search is
tried before the external geocoder, so the demo does not depend on geocoding
network access for mapped campus buildings. Five additional backend tests cover
preview labelling, disconnected paths, stairs, real campus routing and local
building search.
