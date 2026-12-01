from flask import Blueprint, jsonify, request

from app.services.dataset_service import get_df
from app.services.prediction_service import MLServiceError, TrafficPredictionService as ML
from app.services.signal_service import APPROACHES, recommend

signals_bp = Blueprint("signals", __name__)


@signals_bp.errorhandler(MLServiceError)
def _ml(e):
    return jsonify({"error": str(e)}), e.status


def _num(data, key, default, lo, hi):
    v = float(data.get(key, default))
    if not (lo <= v <= hi):
        raise ValueError(f"'{key}' must be between {lo} and {hi}")
    return v


@signals_bp.post("/simulate")
def simulate():
    """Body: {road, date, weather?, traffic_volume? (what-if), peak_hour_factor?, shares?{North..West},
    lanes?, pretimed_cycle?, sim_minutes?}. Clearly a SIMULATION."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data.get("road"):
        return jsonify({"error": "road is required"}), 400
    df = get_df()
    rows = df[df["road"] == data["road"]]
    if rows.empty:
        return jsonify({"error": f"Unknown road/intersection '{data['road']}'"}), 404
    location = {"road": data["road"], "area": rows["area"].iloc[0]}
    try:
        phf = _num(data, "peak_hour_factor", 0.09, 0.03, 0.2)
        lanes = int(_num(data, "lanes", 2, 1, 6))
        pre = _num(data, "pretimed_cycle", 120, 40, 180)
        mins = int(_num(data, "sim_minutes", 15, 5, 60))
        shares = data.get("shares") or {a: 25 for a in APPROACHES}
        shares = {a: float(shares.get(a, 0)) for a in APPROACHES}
    except (TypeError, ValueError) as e:
        return jsonify({"error": str(e)}), 400
    congestion = None
    if data.get("traffic_volume") not in (None, ""):
        vol = float(data["traffic_volume"])
        source = "what-if input"
        if data.get("date"):
            w = ML.what_if({"road": data["road"], "date": data["date"], "traffic_volume": vol,
                            "weather": data.get("weather", "Clear"), "roadwork": data.get("roadwork", "No")})
            congestion = {"level": w["congestion_level"]["value"], "category": w["congestion_category"]["value"]}
    else:
        if not data.get("date"):
            return jsonify({"error": "date is required when traffic_volume is not given"}), 400
        p = ML.predict(data["road"], data["date"], data.get("weather", "Clear"), data.get("roadwork", "No"))
        vol = p["traffic_volume"]["value"]
        source = f"TRIP.AI prediction for {data['date']}"
        congestion = {"level": p["congestion_level"]["value"], "category": p["congestion_category"]["value"]}
    try:
        res = recommend(location=location, daily_volume=vol, volume_source=source, congestion=congestion,
                        peak_hour_factor=phf, shares=shares, lanes=lanes, pretimed_cycle=pre, sim_minutes=mins)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    return jsonify(res)
