# TRIP.AI – Bengaluru AI Traffic Prediction & Route Optimisation

**TRIP.AI** (Traffic Route Intelligence Platform) is a full-stack website for exploring Bengaluru traffic,
forecasting congestion with trained machine-learning models, and planning routes over real
OpenStreetMap roads.

It is built on the supplied **Bengaluru traffic dataset** (8,936 daily records, 8 areas,
16 roads/intersections, 2022-01-01 → 2024-08-09). Nothing on the site is live traffic: every number is
computed from that dataset or from models trained on it, and every estimate is labelled as such.

---

## Features

| Page | What it does |
|---|---|
| **Dashboard** | KPIs computed from the dataset (records, areas, roads, average volume, speed, congestion, capacity utilisation, incidents) and interactive charts: volume trend (monthly/weekly), traffic by area and by road, speed and capacity by road, congestion distribution + gauge, traffic by weekday and month, peak periods, weather analysis. Filterable by area, road, weather, roadwork and date range. |
| **Explore Traffic** | Dark Leaflet map of Bengaluru with every dataset location (approximate OSM geocode), coloured by congestion and sized by volume; searchable location explorer; per-road history chart. |
| **Route Planner** | Searchable start/destination, departure date/time, weather, three strategies (Fastest, Shortest, Lower Congestion), Dijkstra over an OpenStreetMap road graph, alternative routes, strategy comparison table, road sequence, per-segment estimates and a transparent "how these numbers are made" panel. Falls back to a clearly labelled straight-line view if no road graph is built. |
| **AI Predictions** | Pick area, road, date, time, weather and roadwork → predicted volume, speed, capacity utilisation, congestion level and category with class probabilities and empirical 80% ranges; recent history vs forecast; historical patterns; exact input features; what-if volume scenario; feature importance. |
| **Congestion Analysis** | Congestion by area/road, High/Moderate/Low location tiers, monthly category share, road × month heatmap, weather and roadwork effects, peak days – with filters for area, road, date, weather and roadwork. |
| **Signal Simulation** (tab on Congestion Analysis) | Clearly labelled **simulation**: Webster optimum-cycle signal timing vs a fixed pre-timed plan, driven by TRIP.AI's predicted volume (or a what-if volume), with a 1-second Poisson queue simulation, queue-length and delay charts. Not connected to any hardware. |
| **Model Analytics** | Real evaluation report: train/test sizes, MAE/RMSE/R², model comparison incl. a naive baseline, actual-vs-predicted scatter, permutation feature importance, classifier accuracy/precision/recall/F1 and confusion matrix, end-to-end chained accuracy, retrain button. |
| **Dataset Explorer** | Paginated, sortable table with search and filters (area, road, weather, roadwork, congestion, dates), CSV download of the filtered rows, distributions, summary statistics, column types, missing values and the pipeline's data-quality log. |
| **Settings** | Theme (dark / light / system), map style, reduced motion, sidebar mode, backend API URL with a connection test, live service status. Saved per browser; there are no user accounts. |
| **About TRIP.AI** | Architecture, data sources, methods and limitations (linked from Settings, the footer and ⌘K search). |

**Design system.** Dark-first UI on layered midnight surfaces with an electric-cyan primary and violet secondary
accent, Geist / Geist Mono type, and a light theme. The TRIP.AI mark is a route leaving an origin node and arriving at a
location pin. The shell has a collapsible sidebar, breadcrumbs, ⌘K / Ctrl+K search over pages, areas and roads, and a
status menu fed by the backend's `/health` endpoint. Animations respect the OS reduced-motion setting (and the Settings
override). Tagline: *Navigate smarter. Move better.*

---

## Architecture

```text
┌────────────────────────────┐   REST /api/*    ┌──────────────────────────────┐  HTTP  ┌────────────────────────────┐
│ React + TypeScript (Vite)  │ ───────────────► │ Flask backend  :5001         │ ─────► │ FastAPI ML service :8000   │
│ Recharts · Leaflet · Lucide│                  │ dataset · analytics · routing │        │ scikit-learn pipelines     │
└────────────────────────────┘                  │ (Dijkstra) · signal simulation│        │ (joblib) + evaluation JSON │
                                                └──────────────┬───────────────┘        └─────────────┬──────────────┘
                                                               │                                      │
                                      backend/app/data/*.json (OSM road graph,              dataset/processed/*.csv
                                      geocoded locations)                                    ml_service/model/weights/
```

The original project's structure is kept: React/TS frontend, Flask backend with a Dijkstra routing engine
and an LRU-cached client for a separate FastAPI ML service. The Los Angeles (METR-LA) data, sensor graph,
model and UI were replaced.

```text
trip-ai/
├── dataset/
│   ├── raw/Banglore_traffic_Dataset.csv        # supplied file, unchanged
│   └── processed/                              # generated: clean CSV + data_quality_report.json
├── ml_service/
│   ├── data_pipeline.py                        # format detection, validation, cleaning, features
│   ├── features.py                             # shared train/inference feature builder (no leakage)
│   ├── train_model.py                          # trains + evaluates, writes model + report
│   ├── model/weights/                          # tripai_models.joblib, evaluation_report.json, LSTM_NOTES.md
│   ├── app/ (FastAPI: routes.py, ml_model.py)
│   └── tests/
├── backend/
│   ├── app/
│   │   ├── api/        dataset.py analytics.py prediction.py traffic.py signals.py
│   │   ├── services/   dataset_service analytics_service prediction_service
│   │   │               graph_builder routing_engine traffic_service signal_service
│   │   └── data/       bengaluru_road_graph.json locations.json osm/raw_ways.json
│   └── tests/
├── frontend/src/
│   ├── pages/          Dashboard Explore RoutePlanner Predictions Congestion SignalSimulation
│   │                   ModelAnalytics DatasetExplorer About
│   ├── components/     Layout Logo BengaluruMap SearchSelect FilterBar Gauge ui
│   ├── services/tripApi.ts  api/ hooks/ lib/ styles/
├── scripts/            fetch_osm_roads.py build_road_graph.py geocode_locations.py
└── docker-compose.yml  .env.example
```

---

## Dataset

* File: `dataset/raw/Banglore_traffic_Dataset.csv` (1.5 MB). The pipeline detects the format from the
  file's bytes (CSV text vs. `.xlsx`/`.xls` workbook), so a CSV named `.csv.xls` is read correctly.
* 8,936 rows × 16 columns: Date, Area Name, Road/Intersection Name, Traffic Volume, Average Speed,
  Travel Time Index, Congestion Level, Road Capacity Utilization, Incident Reports, Environmental Impact,
  Public Transport Usage, Traffic Signal Compliance, Parking Usage, Pedestrian and Cyclist Count,
  Weather Conditions, Roadwork and Construction Activity.
* Areas: Electronic City, Hebbal, Indiranagar, Jayanagar, Koramangala, M.G. Road, Whitefield, Yeshwanthpur.
* No missing values and no duplicate rows were found; the pipeline still handles both.

**Preprocessing** (`ml_service/data_pipeline.py`): format detection → column validation → trimming and type
conversion → date parsing → per-road median imputation for numeric gaps → duplicate removal → clipping of
percentage columns to 0–100 → IQR outlier *flagging* (not removal) → derived features (day, month, year,
day of week, weekend flag, day of year, roadwork flag, congestion category) → clean CSV + JSON quality report.

**Assumptions & findings**
* Rows are daily aggregates; there is **no time-of-day** field, so hourly patterns cannot be modelled.
* Congestion categories use a documented rule on the 0–100 Congestion Level: **Low ≤ 40, Moderate 40–70, High > 70**.
* `Environmental Impact = 50 + 0.002 × Traffic Volume` exactly, so it is excluded from model features (leakage).
* 43% of rows have Congestion Level capped at 100.
* The file has **no coordinates, distances or road connectivity**. Those come from OpenStreetMap (below).

---

## Machine learning

Two stages, because the data supports two different questions:

1. **Volume forecast** – features known in advance: calendar (month, weekday, weekend, day-of-year
   seasonality), area, road, weather, roadwork, plus lag/rolling history of the same road built strictly
   from earlier records. Candidates: **Linear Regression** and **Random Forest Regressor**.
2. **Conditional models** – given a day's volume at a location: **Congestion Level**, **Road Capacity
   Utilization**, **Average Speed** (Linear Regression vs Random Forest) and **Congestion category**
   (**Random Forest Classifier**, balanced class weights).

Evaluation is **chronological**: the first 80% of dates train, the last 20% test (2024-02-01 → 2024-08-09).
Model choice uses a validation window inside the training period only. Categorical features are one-hot
encoded, numeric ones standardised, all inside scikit-learn `Pipeline`s saved with joblib.

Results from the latest run (`ml_service/model/weights/evaluation_report.json`, also shown on the Model
Analytics page):

| Task (test period) | Selected model | MAE | RMSE | R² | Naive road-mean R² |
|---|---|---|---|---|---|
| Volume forecast (veh/day) | Linear Regression | 8,488 | 10,468 | 0.336 | 0.339 |
| Congestion level given volume | Random Forest | 2.95 | 4.40 | 0.965 | 0.244 |
| Capacity utilisation given volume | Random Forest | 0.75 | 1.63 | 0.991 | 0.130 |
| Average speed given volume (km/h) | Random Forest | 7.79 | 9.78 | 0.163 | 0.032 |

| Congestion classifier (given volume) | Accuracy | Macro precision | Macro recall | Macro F1 |
|---|---|---|---|---|
| Random Forest Classifier | 0.918 | 0.840 | 0.907 | 0.869 |
| Majority class ("High") baseline | 0.720 | | | 0.279 |

**Honest reading:** forecasting a future day's volume does not beat the per-road historical mean; the
day-to-day variation in this dataset is essentially unexplained by calendar, weather or history. Given a
volume, congestion and capacity are highly predictable. Chained end-to-end (forecast → classifier), the
congestion category is 72% accurate – the same as always predicting "High". The site shows these numbers
rather than hiding them. **No LSTM** is trained: the data is daily with gaps and weak autocorrelation
(see `ml_service/model/weights/LSTM_NOTES.md`).

Prediction uncertainty is an empirical 80% range from the 10th–90th percentile of test-period residuals.

---

## Road network, map and routing

* **Locations**: the 16 road/intersection names are geocoded with OpenStreetMap **Nominatim**
  (`scripts/geocode_locations.py`) and stored with the matched OSM object and display name in
  `backend/app/data/locations.json`. Positions are **approximate** and labelled so on the map.
* **Road graph**: `scripts/fetch_osm_roads.py` downloads real OSM way geometry for Bengaluru's major
  arterials from Nominatim (name queries, then a per-tile pass), and `scripts/build_road_graph.py` turns it
  into a graph: ways sharing an OSM node are connected; way ends that stop within 40 m of another way are
  joined by flagged *connector* edges. Because only named major roads were downloaded, many side streets
  that join them are missing, so two further, clearly flagged steps join the pieces: dead ends are linked to
  the nearest other road within 300 m, and remaining fragments are linked to the main network across gaps
  of up to 1 km. These **approximate links** are straight lines costed at 1.3 × their length, and every
  route reports how many metres of them it uses. The largest connected component is kept. Current build:
  21,159 nodes, 827.6 km of road, of which 21.3 km (2.6 %) are approximate links and 6.9 km are short
  connectors. All 16 dataset locations are routable. Yeshwanthpur Circle is not found on OSM by name and is
  placed at the Yeshwanthpur area point. Distances are haversine lengths along OSM geometry. `build_road_graph.py --source overpass` builds a fuller network from the
  Overpass API where it is reachable.
* **Routing** (`backend/app/services/routing_engine.py`, Dijkstra): Shortest = length; Fastest = estimated
  time; Lower Congestion = time × (1 + congestion/100). Segment speed/congestion are blended from TRIP.AI's
  predictions at dataset locations within 1.5 km (otherwise the citywide mean). Alternatives use the
  penalty method. If the ML service is down, historical weekday means are used and the UI says so.
* The old METR-LA sensor graph was **not** reused – its nodes are Los Angeles freeway sensors and its
  "distances" were inverse correlation weights.

---

## Installation

Prerequisites: Python 3.10+ and Node.js 18+.

```bash
git clone https://github.com/path-creator/Sample1.git
cd Sample1/trip-ai
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r ml_service/requirements.txt -r backend/requirements.txt
cd frontend && npm install && cd ..
cp .env.example .env                                     # optional; defaults work locally
```

### Data pipeline and training (optional – outputs are committed)

```bash
cd ml_service
python data_pipeline.py            # -> dataset/processed/bengaluru_traffic_clean.csv + quality report
python train_model.py              # -> model/weights/tripai_models.joblib + evaluation_report.json (~40 s)
```

### Run the ML service (FastAPI, port 8000)

```bash
cd ml_service
uvicorn app:app --port 8000        # or: python run.py
```

### Run the backend (Flask, port 5001)

```bash
cd backend
python run.py
```

### Run the frontend (Vite, port 5173)

```bash
cd frontend
npm run dev                        # http://localhost:5173
npm run build && npm run preview   # production build
```

Set `VITE_API_BASE_URL` in `frontend/.env` if the backend is not at `http://localhost:5001/api`.
Docker: `docker compose up --build` starts the ML service and backend.

### Rebuilding OpenStreetMap data (optional, needs internet)

```bash
python scripts/fetch_osm_roads.py            # name queries (≈ 1 request/s, Nominatim policy)
python scripts/fetch_osm_roads.py --tiled 30 # per-tile pass for the 30 most frequent road names
python scripts/build_road_graph.py --bridge-m 40 --end-link-m 300 --link-max-m 1000   # or: --source overpass
python scripts/geocode_locations.py
```

---

## API

Backend base URL: `http://localhost:5001/api`

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Backend, ML-service and road-graph status |
| GET | `/dataset/info` | Rows, columns, dtypes, missing values, source, quality report |
| GET | `/dataset/options` | Areas, roads (with area), weather values, roadwork values, date range |
| GET | `/dataset/records` | Filtered, sorted, paginated rows (`area`, `road`, `weather`, `roadwork`, `congestion`, `start`, `end`, `q`, `sort`, `order`, `page`, `page_size`) |
| GET | `/dataset/download` | Filtered rows as CSV |
| GET | `/dataset/distribution?column=` | Histogram of a numeric column |
| GET | `/analytics/dashboard` | All dashboard aggregates (same filters) |
| GET | `/analytics/overview`, `/analytics/trends`, `/analytics/by-location`, `/analytics/peaks` | Individual aggregates |
| GET | `/analytics/congestion` | Congestion analysis bundle (same filters) |
| GET | `/locations` | Roads and areas with stats and approximate coordinates |
| GET | `/locations/roads/<road>/history` | Daily history of one road |
| POST | `/predict` (alias `/v1/predict`) | `{road, date, weather?, roadwork?, area?, time?}` → model prediction |
| POST | `/predict/what-if` | `{road, date, traffic_volume, weather?, roadwork?}` → stage-2 prediction |
| GET | `/model/metrics`, `/model/info` | Evaluation report / model info |
| POST | `/model/train` | Retrain in the ML service (disable with `ALLOW_TRAINING_ENDPOINT=false`) |
| GET | `/traffic/graph`, `/traffic/routes/nodes` | Road-graph status / routable locations |
| POST | `/traffic/routes/optimize` | `{start, end, date, strategy, weather?, time?, alternatives?}` |
| POST | `/traffic/routes/compare` | All three strategies for the same trip |
| POST | `/signals/simulate` | Webster vs pre-timed **simulation** |

ML service (`http://localhost:8000`, docs at `/docs`): `GET /health`, `GET /predict`, `POST /predict/batch`,
`POST /predict/what-if`, `GET /model/report`, `GET /model/info`, `POST /model/train`.

Errors are JSON `{ "error": "..." }` (backend) or `{ "detail": "..." }` (ML service) with 400/404/422/503 codes.

---

## Testing

```bash
cd ml_service && python -m pytest -q     # pipeline, feature consistency, model API (12 tests)
cd backend    && python -m pytest -q     # dataset/analytics/prediction/signal APIs, Dijkstra (19 tests)
cd frontend   && npx tsc -b && npm run lint && npm run build
```

The frontend was also exercised end-to-end in headless Chromium (all pages, predictions, signal simulation,
dataset filters/paging, location history, mobile width without horizontal scroll).

---

## Limitations

* **No live traffic.** All predictions and route estimates come from historical daily data.
* **No time of day.** Departure time / prediction time is accepted but cannot change results.
* **Coverage.** Only 16 roads/intersections in 8 areas are in the dataset; elsewhere routing uses citywide means.
* **Coordinates are approximate** Nominatim geocodes of names, not the dataset's measurement points.
* **Road graph is a subset** of major roads, assembled from Nominatim results (Overpass was unreachable from
  the build environment, and the tile download was stopped after 10 of 30 roads); short gaps are bridged by
  flagged connectors, missing side streets by flagged approximate links, and one-way rules are not enforced.
  Routes can therefore detour more than a real driver would (some trips come out 2–5× the straight-line
  distance where central connecting streets are missing).
  Rebuild with `--source overpass` for a complete network.
* **Forecast accuracy is modest** – see the table above; the models do not outperform a historical mean for volume.
* **Signal module is a simulation**, uses assumed peak-hour factor, approach split and saturation flow,
  and must not be used for real signal control.
* Durations are estimates from predicted average speeds, not measured travel times.

---

## Screenshots

Screenshots of the Dashboard, Route Planner, AI Predictions, Model Analytics and Signal Simulation pages
can be added to `docs/screenshots/` and linked here.

---

## Project history

TRIP.AI started from an earlier Los Angeles (METR-LA) traffic prediction and route-optimisation project.
Its architecture (React frontend, Flask routing backend, FastAPI ML service, Dijkstra engine) was kept;
the Los Angeles datasets, sensor graph, model and interface were removed and rebuilt for Bengaluru.

Map data and basemap tiles © OpenStreetMap contributors (ODbL). Tiles come from tile.openstreetmap.org, which needs no API key; please keep usage light, per the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
