"""Loads the processed Bengaluru dataset once and provides filtering helpers."""
from __future__ import annotations

import json
import threading
from typing import Any

import numpy as np
import pandas as pd
from flask import current_app

DISPLAY_COLUMNS = {
    "date": "Date", "area": "Area Name", "road": "Road/Intersection Name",
    "traffic_volume": "Traffic Volume", "average_speed": "Average Speed",
    "travel_time_index": "Travel Time Index", "congestion_level": "Congestion Level",
    "capacity_utilization": "Road Capacity Utilization", "incident_reports": "Incident Reports",
    "environmental_impact": "Environmental Impact", "public_transport_usage": "Public Transport Usage",
    "signal_compliance": "Traffic Signal Compliance", "parking_usage": "Parking Usage",
    "pedestrian_cyclist_count": "Pedestrian and Cyclist Count", "weather": "Weather Conditions",
    "roadwork": "Roadwork and Construction Activity",
}
DERIVED_COLUMNS = ["day", "month", "year", "day_of_week", "day_name", "day_of_year", "is_weekend",
                   "roadwork_flag", "congestion_category"]
NUMERIC = ["traffic_volume", "average_speed", "travel_time_index", "congestion_level", "capacity_utilization",
           "incident_reports", "environmental_impact", "public_transport_usage", "signal_compliance",
           "parking_usage", "pedestrian_cyclist_count"]

_lock = threading.Lock()
_df: pd.DataFrame | None = None


class DatasetUnavailable(RuntimeError):
    pass


def get_df() -> pd.DataFrame:
    global _df
    with _lock:
        if _df is None:
            path = current_app.config["CLEAN_DATASET"]
            if not path.exists():
                raise DatasetUnavailable(
                    f"Processed dataset not found at {path}. Run `python ml_service/data_pipeline.py` first.")
            _df = pd.read_csv(path)
        return _df


def filter_df(args: dict[str, Any]) -> pd.DataFrame:
    """Apply the common query-string filters used across the API."""
    df = get_df()
    m = pd.Series(True, index=df.index)

    def multi(name: str) -> list[str]:
        v = args.get(name)
        if not v:
            return []
        return [x for x in (v if isinstance(v, list) else str(v).split("|")) if x]

    for key, col in (("area", "area"), ("road", "road"), ("weather", "weather"),
                     ("roadwork", "roadwork"), ("congestion", "congestion_category")):
        vals = multi(key)
        if vals:
            m &= df[col].isin(vals)
    if args.get("start"):
        m &= df["date"] >= str(args["start"])
    if args.get("end"):
        m &= df["date"] <= str(args["end"])
    if args.get("day_of_week") not in (None, ""):
        m &= df["day_of_week"] == int(args["day_of_week"])
    q = (args.get("q") or "").strip().lower()
    if q:
        m &= (df["area"].str.lower().str.contains(q, regex=False)
              | df["road"].str.lower().str.contains(q, regex=False)
              | df["weather"].str.lower().str.contains(q, regex=False)
              | df["date"].str.contains(q, regex=False))
    return df[m]


def to_records(df: pd.DataFrame) -> list[dict]:
    return json.loads(df.replace({np.nan: None}).to_json(orient="records"))


def dataset_info() -> dict:
    df = get_df()
    cfg = current_app.config
    raw_files = [p.name for p in cfg["RAW_DATASET_DIR"].iterdir() if p.is_file()] if cfg["RAW_DATASET_DIR"].exists() else []
    quality = json.loads(cfg["QUALITY_REPORT"].read_text()) if cfg["QUALITY_REPORT"].exists() else {}
    original = list(DISPLAY_COLUMNS)
    cols = []
    for c in original + DERIVED_COLUMNS:
        s = df[c]
        col = {"name": c, "label": DISPLAY_COLUMNS.get(c, c), "dtype": str(s.dtype),
               "derived": c in DERIVED_COLUMNS, "missing": int(s.isna().sum()), "unique": int(s.nunique())}
        if c in NUMERIC:
            col.update({"min": float(s.min()), "max": float(s.max()), "mean": float(s.mean()),
                        "median": float(s.median()), "std": float(s.std())})
        cols.append(col)
    return {
        "source": {"file": raw_files[0] if raw_files else None,
                   "description": "Bengaluru traffic dataset supplied for TRIP.AI (daily records per road/intersection)",
                   "detected_format": quality.get("detected_format")},
        "rows": int(len(df)), "original_columns": len(original), "total_columns_with_derived": len(original) + len(DERIVED_COLUMNS),
        "date_range": [df["date"].min(), df["date"].max()], "unique_dates": int(df["date"].nunique()),
        "columns": cols, "quality_report": quality,
    }


def options() -> dict:
    df = get_df()
    pairs = df[["area", "road"]].drop_duplicates().sort_values(["area", "road"])
    return {
        "areas": sorted(df["area"].unique().tolist()),
        "roads": [{"road": r, "area": a} for a, r in pairs.itertuples(index=False)],
        "weather": sorted(df["weather"].unique().tolist()),
        "roadwork": sorted(df["roadwork"].unique().tolist()),
        "congestion_categories": ["Low", "Moderate", "High"],
        "date_range": [df["date"].min(), df["date"].max()],
    }
