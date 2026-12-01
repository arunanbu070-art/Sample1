# Smart Traffic Prediction & Route Optimization System

A production-grade, microservice-based platform that leverages machine learning on the METR-LA dataset to predict traffic congestion and dynamically route users via optimal paths.

## System Architecture

The architecture relies on a decoupled microservices design, separating UI, heavy graph computations, and ML inference to ensure massive scalability and fault tolerance.

```text
[ React / TypeScript Frontend ]
           |
      (REST API) -> /api/traffic/routes/optimize
           |
[ Flask Backend (Route Optimizer) ]  <--- (LRU Cache)
           |
      (HTTP API) -> /predict
           |
[ FastAPI ML Service (Inference) ]
           |
    (Model Weights / Data Pipeline)
```

## Data Flow
1. **User Interaction**: The user selects a source, destination, departure time, and routing strategy (Shortest, Fastest, Least Traffic) via the React UI.
2. **Graph Traversal**: The Flask backend initiates a Dijkstra's algorithm traversal over the physical road network graph.
3. **ML Inference**: As the algorithm evaluates edges, the backend queries the standalone FastAPI ML service to predict the traffic speed for that specific edge at the given temporal dimension (hour/day).
4. **Caching Layer**: To avoid crippling the network with redundant calls, a Python LRU cache intercepts duplicate ML requests for previously evaluated road segments.
5. **Visualization**: The resulting optimal path is dispatched back to the UI alongside calculated travel times and individual segment speeds, allowing the map to render color-coded traffic congestion.

## ML Pipeline Explanation
The machine learning architecture digests the historical HDF5 `METR-LA` dataset. It transforms wide sensor arrays into a structured, feature-engineered tabular format. Missing data points are imputed, and cyclical temporal features (Hour, Day of Week) are extracted. We currently utilize a highly scalable Scikit-Learn `Pipeline` encompassing `StandardScaler`, `OneHotEncoder`, and a `LinearRegression` baseline. The pipeline bundles the encoders and the regressor into a single `.pkl` artifact, completely negating data leakage during live inference.

## Run Instructions

### Prerequisites
- Python 3.10+
- Node.js 18+

### 1. ML Service (FastAPI)
```bash
cd ml_service
pip install -r requirements.txt
uvicorn app.routes:router --host 0.0.0.0 --port 8000
```

### 2. Backend (Flask)
```bash
cd backend
pip install -r requirements.txt
flask run --port 5000
```

### 3. Frontend (React/Vite)
```bash
cd frontend
npm install
npm run dev
```

## API Documentation

### `POST /api/traffic/routes/optimize`
Calculates the optimal path across the road network graph.

**Payload:**
```json
{
  "start_node": "A",
  "end_node": "D",
  "hour": 8,            // (Optional) 0-23
  "day_of_week": 1,     // (Optional) 0-6
  "strategy": "fastest" // (Optional) "fastest" | "shortest" | "least_traffic"
}
```
**Response:**
```json
{
  "path": ["A", "C", "D"],
  "segments": [
    {"from": "A", "to": "C", "distance": 15, "speed": 60.0},
    {"from": "C", "to": "D", "distance": 10, "speed": 60.0}
  ],
  "strategy_used": "fastest",
  "total_time_hours": 0.416
}
```

### `GET /predict` (Internal ML Service)
Fetches ML-predicted speed limit for a given node at a specified time.

**Query Parameters:**
- `sensor_id` (int)
- `hour` (int)
- `day_of_week` (int)

**Response:**
```json
{
  "sensor_id": 1, 
  "predicted_speed": 45.2, 
  "timestamp": "2026-05-02T12:00:00Z"
}
```
