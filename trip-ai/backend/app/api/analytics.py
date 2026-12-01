from flask import Blueprint, jsonify, request

from app.services import analytics_service as A
from app.services.dataset_service import DatasetUnavailable, filter_df, get_df

analytics_bp = Blueprint("analytics", __name__)


@analytics_bp.errorhandler(DatasetUnavailable)
def _unavailable(e):
    return jsonify({"error": str(e)}), 503


@analytics_bp.errorhandler(ValueError)
def _bad(e):
    return jsonify({"error": f"Invalid filter value: {e}"}), 400


@analytics_bp.get("/analytics/overview")
def overview():
    return jsonify(A.overview(filter_df(request.args)))


@analytics_bp.get("/analytics/dashboard")
def dashboard():
    """Everything the main dashboard needs in one call (all computed from the dataset)."""
    df = filter_df(request.args)
    return jsonify({
        "overview": A.overview(df),
        "monthly": A.trends(df, "month"),
        "weekly": A.trends(df, "week"),
        "by_area": A.by_location(df, "area"),
        "by_road": A.by_location(df, "road"),
        "by_day_of_week": A.by_day_of_week(df),
        "by_month": A.by_month(df),
        "by_weather": A.by_category(df, "weather"),
        "by_roadwork": A.by_category(df, "roadwork"),
        "peaks": A.peaks(df),
    })


@analytics_bp.get("/analytics/trends")
def trends():
    gran = request.args.get("granularity", "month")
    if gran not in ("day", "week", "month"):
        return jsonify({"error": "granularity must be day, week or month"}), 400
    return jsonify({"granularity": gran, "series": A.trends(filter_df(request.args), gran)})


@analytics_bp.get("/analytics/by-location")
def by_location():
    level = request.args.get("level", "road")
    if level not in ("road", "area"):
        return jsonify({"error": "level must be road or area"}), 400
    return jsonify({"level": level, "rows": A.by_location(filter_df(request.args), level)})


@analytics_bp.get("/analytics/congestion")
def congestion():
    df = filter_df(request.args)
    if df.empty:
        return jsonify({"error": "No records match these filters."}), 404
    return jsonify(A.congestion_analysis(df))


@analytics_bp.get("/analytics/peaks")
def peaks():
    return jsonify(A.peaks(filter_df(request.args)))


@analytics_bp.get("/locations")
def locations():
    return jsonify(A.locations(get_df()))


@analytics_bp.get("/locations/areas")
def areas():
    return jsonify(A.locations(get_df())["areas"])


@analytics_bp.get("/locations/roads/<path:road>/history")
def history(road):
    df = get_df()
    if road not in set(df["road"]):
        return jsonify({"error": f"Unknown road/intersection '{road}'"}), 404
    return jsonify({"road": road, "records": A.road_history(df, road)})
