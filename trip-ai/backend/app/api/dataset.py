import io

from flask import Blueprint, Response, jsonify, request

from app.services.dataset_service import (DISPLAY_COLUMNS, DatasetUnavailable, dataset_info, filter_df, options,
                                          to_records)

dataset_bp = Blueprint("dataset", __name__)
SORTABLE = set(DISPLAY_COLUMNS) | {"congestion_category"}


@dataset_bp.errorhandler(DatasetUnavailable)
def _unavailable(e):
    return jsonify({"error": str(e)}), 503


@dataset_bp.errorhandler(ValueError)
def _bad(e):
    return jsonify({"error": f"Invalid filter value: {e}"}), 400


@dataset_bp.get("/info")
def info():
    return jsonify(dataset_info())


@dataset_bp.get("/options")
def get_options():
    return jsonify(options())


@dataset_bp.get("/records")
def records():
    """Filtered, sorted, paginated records. Filters: area, road, weather, roadwork, congestion
    (pipe-separated for several), start, end (YYYY-MM-DD), q (free-text search)."""
    df = filter_df(request.args)
    sort = request.args.get("sort", "date")
    if sort not in SORTABLE:
        return jsonify({"error": f"Cannot sort by '{sort}'"}), 400
    desc = request.args.get("order", "desc") == "desc"
    page = max(int(request.args.get("page", 1)), 1)
    size = min(max(int(request.args.get("page_size", 25)), 1), 500)
    df = df.sort_values([sort, "road"], ascending=[not desc, True])
    total = len(df)
    chunk = df.iloc[(page - 1) * size: page * size]
    return jsonify({"total": total, "page": page, "page_size": size,
                    "pages": max((total + size - 1) // size, 1), "records": to_records(chunk)})


@dataset_bp.get("/download")
def download():
    df = filter_df(request.args).sort_values(["date", "road"])
    buf = io.StringIO()
    df[list(DISPLAY_COLUMNS)].rename(columns=DISPLAY_COLUMNS).to_csv(buf, index=False)
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=tripai_bengaluru_filtered.csv",
                             "X-Total-Rows": str(len(df))})


@dataset_bp.get("/distribution")
def distribution():
    """Histogram of a numeric column for the filtered rows."""
    import numpy as np
    from app.services.dataset_service import NUMERIC
    col = request.args.get("column", "traffic_volume")
    if col not in NUMERIC:
        return jsonify({"error": f"column must be one of {NUMERIC}"}), 400
    bins = min(max(int(request.args.get("bins", 20)), 5), 60)
    s = filter_df(request.args)[col].dropna()
    if s.empty:
        return jsonify({"column": col, "bins": [], "count": 0})
    counts, edges = np.histogram(s, bins=bins)
    return jsonify({"column": col, "label": DISPLAY_COLUMNS[col], "count": int(len(s)),
                    "bins": [{"from": float(edges[i]), "to": float(edges[i + 1]), "count": int(c)}
                             for i, c in enumerate(counts)]})
