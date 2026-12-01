from datetime import date as _date

from flask import Blueprint, jsonify, request

from app.services.prediction_service import MLServiceError
from app.services.routing_engine import STRATEGIES
from app.services.traffic_service import RoutingUnavailable, graph_status, list_route_locations, plan_routes

traffic_bp = Blueprint("traffic", __name__)


@traffic_bp.errorhandler(RoutingUnavailable)
def _unavailable(e):
    return jsonify({"error": str(e), "routing_available": False}), 503


@traffic_bp.errorhandler(MLServiceError)
def _ml(e):
    return jsonify({"error": str(e)}), e.status


@traffic_bp.get("/graph")
def graph():
    return jsonify(graph_status())


@traffic_bp.get("/routes/nodes")
def nodes():
    """Routable Bengaluru dataset locations (replaces the old METR-LA sensor list)."""
    locs = list_route_locations()
    return jsonify({"nodes": locs, "count": len(locs)})


def _parse():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Invalid JSON payload"}), 400)
    start, end = data.get("start") or data.get("start_node"), data.get("end") or data.get("end_node")
    if not start or not end:
        return None, (jsonify({"error": "start and end are required"}), 400)
    day = data.get("date") or _date.today().isoformat()
    try:
        _date.fromisoformat(day)
    except ValueError:
        return None, (jsonify({"error": "date must be YYYY-MM-DD"}), 400)
    data.update(start=start, end=end, date=day)
    return data, None


@traffic_bp.post("/routes/optimize")
def optimize():
    data, err = _parse()
    if err:
        return err
    strategy = data.get("strategy", "fastest")
    if strategy not in STRATEGIES:
        return jsonify({"error": f"strategy must be one of {list(STRATEGIES)}"}), 400
    try:
        res = plan_routes(data["start"], data["end"], data["date"], strategy, data.get("weather", "Clear"),
                          alternatives=int(data.get("alternatives", 2)))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    if data.get("time"):
        res["time_note"] = "Daily dataset: departure time is recorded but does not change the estimate."
    return jsonify(res)


@traffic_bp.post("/routes/compare")
def compare():
    data, err = _parse()
    if err:
        return err
    try:
        res = plan_routes(data["start"], data["end"], data["date"], None, data.get("weather", "Clear"), alternatives=0)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    return jsonify(res)
