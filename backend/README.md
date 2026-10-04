# MARGA Labs: Backend & Route Optimization (Group 2)

FastAPI service for the **AI-Powered Smart Traffic Management and Adaptive Route Guidance System**.
It stores the road network, takes in live traffic, and finds the best route with **Dijkstra** or **A\***
based on current or predicted congestion.

```
User → Frontend (G1) → Backend (G2) → AI/ML (G3) → Database (G4) → Optimized route
```

## Quick start

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000/docs for interactive API docs. When the database is empty, the app
loads a sample 5×5 city grid (nodes `A1` … `E5`) and a week of traffic history.

Run the tests with `pytest`.

## Configuration (environment variables or `.env`)

| Variable | Default | Purpose |
|---|---|---|
| `MARGA_DATABASE_URL` | `sqlite:///./marga.db` | Use `postgresql+psycopg2://user:pass@host:5432/marga` for PostgreSQL |
| `MARGA_CORS_ORIGINS` | `["http://localhost:3000","http://localhost:5173"]` | Frontend origins allowed to call the API |
| `MARGA_SEED_SAMPLE_DATA` | `true` | Load the sample network when the DB is empty |
| `MARGA_TRAFFIC_MODEL_PATH` | unset | joblib file of the AI team's scikit-learn model |

## API

| Method | Path | Description |
|---|---|---|
| POST | `/api/routes/optimize` | Best route. Body: `source`, `target` (node id or name), `algorithm` (`astar`/`dijkstra`), `optimize_for` (`time`/`distance`), optional `departure_time`, `user_id` |
| POST | `/api/routes/compare` | Runs Dijkstra and A\* on the same request and compares them |
| GET | `/api/routes/history` | Recent routes (`?user_id=&limit=`) |
| GET/POST | `/api/network/nodes` | List or add intersections |
| GET/POST | `/api/network/edges` | List or add road segments (two-way by default) |
| GET | `/api/network/geojson` | Network with congestion as GeoJSON, for the map |
| GET | `/api/traffic` | Live congestion on every road |
| POST | `/api/traffic/update` | Send readings: `[{edge_id, congestion}]` or `[{edge_id, avg_speed_kmh}]` |
| GET | `/api/traffic/{edge_id}` | Live congestion for one road |
| GET | `/api/traffic/predict/{edge_id}?at=` | Predicted congestion for a time |

Example:

```bash
curl -X POST localhost:8000/api/routes/optimize \
  -H 'content-type: application/json' \
  -d '{"source": "A1", "target": "E5", "algorithm": "astar", "optimize_for": "time"}'
```

## How routing works

- Each road's travel time is `length / speed_limit × (1 + 3 × congestion)`, where congestion is
  0 (free flow) to 1 (gridlock). A gridlocked road takes 4× as long.
- **Dijkstra** explores outward from the start until it reaches the destination.
- **A\*** adds a straight-line (haversine) estimate to the destination, divided by the network's
  top speed when optimising for time. The estimate never overstates the remaining cost, so A\*
  returns the same optimal route as Dijkstra while usually exploring fewer nodes.
- If `departure_time` is set, congestion comes from the predictor rather than live readings.

## Integration points for the other teams

- **Frontend (G1):** call `/api/routes/optimize`. Draw `path[].lat/lon` as the polyline and show
  `steps[].congestion_level` per road. `/api/network/geojson` gives the network as a map layer.
- **AI (G3):** `app/services/prediction.py`. Train a regressor on
  `[edge_id, hour, weekday, length_m, speed_limit_kmh] → congestion` using the `traffic_readings`
  table, save it with `joblib.dump`, and set `MARGA_TRAFFIC_MODEL_PATH`. Until then, the backend
  averages historical readings for the same weekday and hour.
- **Database (G4):** tables are in `app/models.py` (`nodes`, `edges`, `traffic_readings`,
  `route_history`). They are created on startup; replace this with Alembic migrations if needed.

## Layout

```
app/
  main.py            FastAPI app, CORS, startup
  config.py          settings
  database.py        SQLAlchemy engine/session
  models.py          ORM tables
  schemas.py         request/response models
  api/               routes.py, network.py, traffic.py
  routing/           graph.py (road graph, travel time), algorithms.py (Dijkstra, A*)
  services/          prediction.py, traffic.py, network.py (graph builder), seed.py
tests/               algorithm and API tests
```
