"""
Route planning for TRIP.AI.

1. The start/end are dataset locations (road/intersection names) whose
   approximate coordinates come from Nominatim (data/locations.json). They are
   snapped to the nearest node of the OSM road graph.
2. Conditions near each dataset location for the chosen date come from the ML
   service (predicted average speed and congestion level). If the ML service
   is down, the dataset's historical mean for that road and weekday is used,
   and the response says so.
3. Each road edge gets an estimated speed/congestion by inverse-distance
   blending of dataset locations within INFLUENCE_M, plus a citywide prior.
   Edges far from any dataset location use the citywide mean.
4. Dijkstra (routing_engine.py) finds the route for the chosen strategy.

Distances are real (from OSM geometry). Durations and congestion are
ESTIMATES derived from historical daily data – not live traffic.
"""
from __future__ import annotations

import logging
import threading
from collections import OrderedDict
from datetime import date as _date

import numpy as np

from app.services.dataset_service import get_df
from app.services.graph_builder import RoadGraph, graph_available, haversine_m, load_locations
from app.services.prediction_service import MLServiceError, TrafficPredictionService
from app.services.routing_engine import STRATEGIES, STRATEGY_LABELS, RouteOptimizer

logger = logging.getLogger(__name__)
INFLUENCE_M = 1500.0
CITY_PRIOR_WEIGHT = 0.25
MAX_SNAP_M = 2500.0

_lock = threading.Lock()
_state: dict = {}
# Predicted conditions per (date, weather). The Route Planner asks for /optimize
# and /compare at the same time with the same date and weather, so the second
# request (and any repeat) reuses the first one's ML predictions.
_cond_cache: "OrderedDict[tuple[str, str], dict]" = OrderedDict()
_cond_locks: dict[tuple[str, str], threading.Lock] = {}
_cond_guard = threading.Lock()
COND_CACHE_SIZE = 64


class RoutingUnavailable(RuntimeError):
    pass


def _category(level: float) -> str:
    return "Low" if level <= 40 else ("Moderate" if level <= 70 else "High")


def _load() -> dict:
    with _lock:
        if _state:
            return _state
        if not graph_available():
            raise RoutingUnavailable(
                "The Bengaluru road graph has not been built. Run `python scripts/fetch_osm_roads.py` and "
                "`python scripts/build_road_graph.py` (needs internet access to OpenStreetMap).")
        g = RoadGraph.load()
        locs = [r for r in load_locations().get("roads", []) if r.get("geocoded")]
        points = []
        for r in locs:
            node, snap = g.nearest_node(r["lat"], r["lon"])
            points.append({**r, "node": node, "snap_distance_m": round(snap, 1), "routable": snap <= MAX_SNAP_M})
        pts = np.array([[p["lat"], p["lon"]] for p in points]) if points else np.zeros((0, 2))
        # Edge-to-location influence weights (E × L), 0 beyond INFLUENCE_M
        if len(pts):
            d = haversine_m(g.midpoints[:, [0]], g.midpoints[:, [1]], pts[None, :, 0], pts[None, :, 1])
            w = np.clip(1 - d / INFLUENCE_M, 0, None)
        else:
            w = np.zeros((len(g.edges), 0))
        _state.update(graph=g, points=points, by_road={p["road"]: p for p in points}, weights=w,
                      optimizer=RouteOptimizer(g.adjacency, len(g.nodes)))
        return _state


def graph_status() -> dict:
    try:
        s = _load()
    except RoutingUnavailable as e:
        return {"available": False, "reason": str(e)}
    g = s["graph"]
    return {"available": True, "nodes": len(g.nodes), "edges": len(g.edges), "stats": g.stats, "meta": g.meta,
            "locations": [{k: p[k] for k in ("road", "area", "lat", "lon", "snap_distance_m", "routable")}
                          for p in s["points"]]}


def _conditions(points: list[dict], day: str, weather: str) -> tuple[dict, str]:
    """Predicted conditions, shared between concurrent requests for the same date and weather."""
    key = (day, weather)
    with _cond_guard:
        if key in _cond_cache:
            _cond_cache.move_to_end(key)
            return _cond_cache[key], "ml_prediction"
        lock = _cond_locks.setdefault(key, threading.Lock())
    with lock:
        with _cond_guard:
            if key in _cond_cache:
                return _cond_cache[key], "ml_prediction"
        out, source = _fetch_conditions(points, day, weather)
        with _cond_guard:
            _cond_locks.pop(key, None)
            if source == "ml_prediction":  # never cache the fallback, so a restarted ML service is picked up
                _cond_cache[key] = out
                while len(_cond_cache) > COND_CACHE_SIZE:
                    _cond_cache.popitem(last=False)
    return out, source


def _fetch_conditions(points: list[dict], day: str, weather: str) -> tuple[dict, str]:
    """Predicted (or historical) speed and congestion per dataset location."""
    items = [{"road": p["road"], "date": day, "weather": weather, "roadwork": "No"} for p in points]
    try:
        res = TrafficPredictionService.predict_batch(items)
        out = {}
        for r in res:
            if "error" in r:
                raise MLServiceError(r["error"], 422)
            out[r["road"]] = {"speed": r["average_speed"]["value"], "congestion": r["congestion_level"]["value"],
                              "category": r["congestion_category"]["value"],
                              "volume": r["traffic_volume"]["value"]}
        return out, "ml_prediction"
    except MLServiceError as e:
        if e.status == 422:
            raise
        logger.warning("ML service unavailable for routing; using historical means: %s", e)
        df = get_df()
        dow = _date.fromisoformat(day).weekday()
        sub = df[df["day_of_week"] == dow]
        g = sub.groupby("road").agg(speed=("average_speed", "mean"), congestion=("congestion_level", "mean"),
                                    volume=("traffic_volume", "mean"))
        out = {r: {"speed": float(x.speed), "congestion": float(x.congestion), "category": _category(x.congestion),
                   "volume": float(x.volume)} for r, x in g.iterrows()}
        return out, "historical_weekday_mean"


def _edge_estimates(s: dict, cond: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    pts = s["points"]
    sp = np.array([cond[p["road"]]["speed"] for p in pts])
    cg = np.array([cond[p["road"]]["congestion"] for p in pts])
    city_s, city_c = float(sp.mean()), float(cg.mean())
    W = s["weights"]
    wsum = W.sum(axis=1)
    speed = (W @ sp + CITY_PRIOR_WEIGHT * city_s) / (wsum + CITY_PRIOR_WEIGHT)
    cong = (W @ cg + CITY_PRIOR_WEIGHT * city_c) / (wsum + CITY_PRIOR_WEIGHT)
    return np.maximum(speed, 5.0), np.clip(cong, 0, 100), wsum > 0


def _describe(s: dict, nodes: list[int], edges: list[int], speed, cong, influenced, strategy: str) -> dict:
    g: RoadGraph = s["graph"]
    L = g.edges[:, 2]
    t_h = L[edges] / 1000 / speed[edges]
    segs, cur = [], None
    for e, th in zip(edges, t_h):
        name = g.road_name(e)
        if cur is None or cur["name"] != name:
            cur = {"name": name, "highway": g.roads[int(g.edges[e, 3])]["highway"], "length_m": 0.0, "time_h": 0.0,
                   "cong_x_len": 0.0, "influenced_m": 0.0, "edges": 0}
            segs.append(cur)
        cur["length_m"] += L[e]
        cur["time_h"] += th
        cur["cong_x_len"] += cong[e] * L[e]
        cur["influenced_m"] += L[e] if influenced[e] else 0
        cur["edges"] += 1
    out_segs = []
    for sg in segs:
        c = sg["cong_x_len"] / max(sg["length_m"], 1e-9)
        out_segs.append({"road": sg["name"], "highway": sg["highway"], "distance_km": round(sg["length_m"] / 1000, 3),
                         "est_minutes": round(sg["time_h"] * 60, 2),
                         "est_speed_kmh": round(sg["length_m"] / 1000 / max(sg["time_h"], 1e-9), 1),
                         "est_congestion": round(c, 1), "congestion_category": _category(c),
                         "near_dataset_location": bool(sg["influenced_m"] > 0)})
    geometry = [[float(g.nodes[n, 0]), float(g.nodes[n, 1])] for n in nodes]
    # Dataset locations the route passes within 400 m of, in order of travel
    passes = []
    path = g.nodes[nodes]
    for p in s["points"]:
        d = haversine_m(p["lat"], p["lon"], path[:, 0], path[:, 1])
        if d.min() <= 400:
            passes.append((int(d.argmin()), p["road"], p["area"]))
    passes.sort()
    dist_km = float(L[edges].sum() / 1000)
    minutes = float(t_h.sum() * 60)
    avg_c = float((cong[edges] * L[edges]).sum() / max(L[edges].sum(), 1e-9))
    bridged = float(L[[e for e in edges if g.edges[e, 5] == 1]].sum()) if edges else 0.0
    approx = float(L[[e for e in edges if g.edges[e, 5] == 2]].sum()) if edges else 0.0
    return {
        "strategy": strategy, "label": STRATEGY_LABELS.get(strategy, strategy),
        "distance_km": round(dist_km, 2), "est_duration_min": round(minutes, 1),
        "est_avg_speed_kmh": round(dist_km / max(minutes / 60, 1e-9), 1),
        "est_avg_congestion": round(avg_c, 1), "congestion_category": _category(avg_c),
        "share_near_dataset_locations": round(float(L[[e for e in edges if influenced[e]]].sum()) / max(L[edges].sum(), 1e-9), 3),
        "connector_length_m": round(bridged, 1),
        "approximate_link_length_m": round(approx, 1),
        "segments": out_segs, "road_sequence": [sg["road"] for sg in out_segs],
        "dataset_locations_on_route": [{"road": r, "area": a} for _, r, a in passes],
        "geometry": geometry,
    }


def plan_routes(start: str, end: str, day: str, strategy: str | None = None, weather: str = "Clear",
                alternatives: int = 2) -> dict:
    s = _load()
    if start == end:
        raise ValueError("Start and destination must be different locations.")
    for name in (start, end):
        if name not in s["by_road"]:
            raise ValueError(f"'{name}' is not a geocoded dataset location.")
        if not s["by_road"][name]["routable"]:
            raise RoutingUnavailable(f"'{name}' is more than {MAX_SNAP_M / 1000:.1f} km from the road graph.")
    a, b = s["by_road"][start], s["by_road"][end]
    cond, source = _conditions(s["points"], day, weather)
    speed, cong, influenced = _edge_estimates(s, cond)
    g: RoadGraph = s["graph"]
    L = g.edges[:, 2]
    time_cost = L / 1000 / speed
    costs = {"shortest": L, "fastest": time_cost, "least_traffic": time_cost * (1 + cong / 100)}
    opt: RouteOptimizer = s["optimizer"]
    wanted = [strategy] if strategy else list(STRATEGIES)
    routes = []
    for st in wanted:
        nodes, edges, _ = opt.dijkstra(a["node"], b["node"], costs[st])
        if not edges:
            raise RoutingUnavailable(f"No connected road path between {start} and {end} in the current graph.")
        routes.append(_describe(s, nodes, edges, speed, cong, influenced, st))
    alts = []
    if alternatives:
        primary_edges = None
        for i, (nodes, edges) in enumerate(opt.alternatives(a["node"], b["node"], costs[wanted[0]], k=alternatives + 1,
                                                            lengths=L)):
            if i == 0:
                primary_edges = edges
                continue
            r = _describe(s, nodes, edges, speed, cong, influenced, wanted[0])
            r["label"] = f"Alternative {i}"
            r["alternative_of"] = wanted[0]
            alts.append(r)
        _ = primary_edges
    return {
        "start": {k: a[k] for k in ("road", "area", "lat", "lon", "snap_distance_m")},
        "end": {k: b[k] for k in ("road", "area", "lat", "lon", "snap_distance_m")},
        "date": day, "weather": weather,
        "straight_line_km": round(float(haversine_m(a["lat"], a["lon"], b["lat"], b["lon"])) / 1000, 2),
        "routes": routes, "alternatives": alts,
        "conditions_source": source,
        "location_conditions": [{"road": p["road"], "area": p["area"], "lat": p["lat"], "lon": p["lon"],
                                 **{k: round(v, 2) if isinstance(v, float) else v for k, v in cond[p["road"]].items()}}
                                for p in s["points"]],
        "method": {
            "distance": "Measured along OpenStreetMap road geometry (subset of major roads).",
            "duration": ("Estimated: each road segment's speed is blended from TRIP.AI's predicted average speed at "
                         f"dataset locations within {INFLUENCE_M / 1000:.1f} km, otherwise the citywide predicted mean. "
                         "Not live traffic; daily data, so time of day is not modelled."),
            "conditions": ("ML predictions for the selected date" if source == "ml_prediction" else
                           "ML service unavailable – historical average for this weekday from the dataset"),
            "lower_congestion_cost": "travel time × (1 + estimated congestion / 100)",
            "alternatives": "Penalty method: edges of found routes cost 40% more, then Dijkstra is re-run.",
            "direction": "One-way restrictions are not enforced (see README limitations).",
        },
    }


def list_route_locations() -> list[dict]:
    s = _load()
    return [{k: p[k] for k in ("road", "area", "lat", "lon", "snap_distance_m", "routable")} for p in s["points"]]


class TrafficService:
    """Kept for backwards compatibility with the original module layout."""
    get_optimized_route = staticmethod(plan_routes)
    get_route_locations = staticmethod(list_route_locations)
