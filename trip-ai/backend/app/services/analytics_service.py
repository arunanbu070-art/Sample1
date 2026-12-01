"""Aggregations over the real Bengaluru dataset used by the dashboard and analysis pages."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import pandas as pd
from flask import current_app

DOW = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
CATS = ["Low", "Moderate", "High"]
AGG = {"traffic_volume": "mean", "average_speed": "mean", "congestion_level": "mean",
       "capacity_utilization": "mean", "travel_time_index": "mean", "incident_reports": "sum"}


def _r(x, n=2):
    return None if pd.isna(x) else round(float(x), n)


def overview(df: pd.DataFrame) -> dict:
    cats = df["congestion_category"].value_counts()
    return {
        "records": int(len(df)), "areas": int(df["area"].nunique()), "roads": int(df["road"].nunique()),
        "date_range": [df["date"].min(), df["date"].max()] if len(df) else [None, None],
        "days": int(df["date"].nunique()),
        "avg_traffic_volume": _r(df["traffic_volume"].mean(), 0),
        "avg_speed": _r(df["average_speed"].mean()),
        "avg_congestion": _r(df["congestion_level"].mean()),
        "avg_capacity_utilization": _r(df["capacity_utilization"].mean()),
        "avg_travel_time_index": _r(df["travel_time_index"].mean(), 3),
        "total_incidents": int(df["incident_reports"].sum()),
        "roadwork_days": int((df["roadwork"] == "Yes").sum()),
        "congestion_distribution": {c: int(cats.get(c, 0)) for c in CATS},
    }


def _group(df: pd.DataFrame, by, extra_count=True) -> pd.DataFrame:
    g = df.groupby(by).agg(**{k: (k, v) for k, v in AGG.items()})
    if extra_count:
        g["records"] = df.groupby(by).size()
    return g


def _rows(g: pd.DataFrame, key: str) -> list[dict]:
    out = []
    for idx, row in g.iterrows():
        d = {key: idx}
        for c, v in row.items():
            d[c] = int(v) if c in ("records", "incident_reports") else _r(v, 2)
        out.append(d)
    return out


def trends(df: pd.DataFrame, granularity: str = "month") -> list[dict]:
    if df.empty:
        return []
    d = pd.to_datetime(df["date"])
    if granularity == "day":
        key = df["date"]
    elif granularity == "week":
        key = (d - pd.to_timedelta(d.dt.day_of_week, unit="D")).dt.strftime("%Y-%m-%d")
    else:
        key = d.dt.strftime("%Y-%m")
    g = _group(df.assign(period=key), "period")
    g["total_volume"] = df.assign(period=key).groupby("period")["traffic_volume"].sum()
    return _rows(g.sort_index(), "period")


def by_location(df: pd.DataFrame, level: str = "road") -> list[dict]:
    keys = ["area", "road"] if level == "road" else ["area"]
    g = _group(df, keys)
    rows = []
    for idx, row in g.iterrows():
        idx = idx if isinstance(idx, tuple) else (idx,)
        d = dict(zip(keys, idx))
        for c, v in row.items():
            d[c] = int(v) if c in ("records", "incident_reports") else _r(v, 2)
        d["category_by_mean"] = _category(d["congestion_level"])
        sub = df
        for k, v in zip(keys, idx):
            sub = sub[sub[k] == v]
        share = sub["congestion_category"].value_counts(normalize=True)
        d["share"] = {c: _r(share.get(c, 0.0) * 100, 1) for c in CATS}
        rows.append(d)
    return sorted(rows, key=lambda r: -(r["traffic_volume"] or 0))


def _category(level):
    if level is None:
        return None
    return "Low" if level <= 40 else ("Moderate" if level <= 70 else "High")


def by_day_of_week(df: pd.DataFrame) -> list[dict]:
    g = _group(df, "day_of_week").reindex(range(7))
    return [{**r, "label": DOW[r["day_of_week"]]} for r in _rows(g, "day_of_week")]


def by_month(df: pd.DataFrame) -> list[dict]:
    g = _group(df, "month").reindex(range(1, 13))
    return [{**r, "label": MONTHS[r["month"] - 1]} for r in _rows(g, "month")]


def by_category(df: pd.DataFrame, col: str) -> list[dict]:
    rows = _rows(_group(df, col), col)
    for r in rows:
        share = df[df[col] == r[col]]["congestion_category"].value_counts(normalize=True)
        r["high_share"] = _r(share.get("High", 0.0) * 100, 1)
    return rows


def peaks(df: pd.DataFrame, n: int = 10) -> dict:
    daily = df.groupby("date").agg(total_volume=("traffic_volume", "sum"), roads_reporting=("road", "nunique"),
                                   mean_volume=("traffic_volume", "mean"), mean_congestion=("congestion_level", "mean"))
    daily = daily[daily["roads_reporting"] > 0]
    top_mean = daily.sort_values("mean_volume", ascending=False).head(n)
    road_peaks = df.sort_values("traffic_volume", ascending=False).head(n)
    dow = by_day_of_week(df)
    month = by_month(df)
    valid_dow = [d for d in dow if d["traffic_volume"] is not None]
    valid_m = [m for m in month if m["traffic_volume"] is not None]
    return {
        "note": "The dataset is daily, so peak periods are peak days, weekdays and months – not hours.",
        "busiest_days": [{"date": i, "mean_volume": _r(r.mean_volume, 0), "total_volume": int(r.total_volume),
                          "roads_reporting": int(r.roads_reporting), "mean_congestion": _r(r.mean_congestion)}
                         for i, r in top_mean.iterrows()],
        "highest_road_days": [{"date": r.date, "area": r.area, "road": r.road, "traffic_volume": int(r.traffic_volume),
                               "congestion_level": _r(r.congestion_level)} for r in road_peaks.itertuples()],
        "peak_weekday": max(valid_dow, key=lambda d: d["traffic_volume"])["label"] if valid_dow else None,
        "quietest_weekday": min(valid_dow, key=lambda d: d["traffic_volume"])["label"] if valid_dow else None,
        "peak_month": max(valid_m, key=lambda d: d["traffic_volume"])["label"] if valid_m else None,
        "quietest_month": min(valid_m, key=lambda d: d["traffic_volume"])["label"] if valid_m else None,
    }


def congestion_analysis(df: pd.DataFrame) -> dict:
    roads = by_location(df, "road")
    tiers = {c: [r for r in sorted(roads, key=lambda r: -r["congestion_level"]) if r["category_by_mean"] == c] for c in CATS}
    month_key = pd.to_datetime(df["date"]).dt.strftime("%Y-%m")
    monthly = (df.assign(m=month_key).groupby(["m", "congestion_category"]).size().unstack(fill_value=0)
               .reindex(columns=CATS, fill_value=0))
    share = monthly.div(monthly.sum(axis=1), axis=0) * 100
    heat = df.assign(m=pd.to_datetime(df["date"]).dt.month).pivot_table(
        index="road", columns="m", values="congestion_level", aggfunc="mean")
    return {
        "rule": "Low: Congestion Level <= 40 · Moderate: 40–70 · High: > 70 (dataset's 0–100 Congestion Level)",
        "overview": overview(df),
        "by_area": by_location(df, "area"),
        "by_road": roads,
        "tiers": tiers,
        "monthly_category_share": [{"period": i, **{c: _r(share.loc[i, c], 1) for c in CATS},
                                    "records": int(monthly.loc[i].sum())} for i in share.index],
        "road_month_heatmap": {"months": MONTHS, "rows": [
            {"road": r, "values": [_r(heat.loc[r].get(m)) if m in heat.columns else None for m in range(1, 13)]}
            for r in heat.index]},
        "by_weather": by_category(df, "weather"),
        "by_roadwork": by_category(df, "roadwork"),
        "by_day_of_week": by_day_of_week(df),
        "peaks": peaks(df, 8),
    }


@lru_cache(maxsize=1)
def _locations_file(path: str) -> dict:
    p = Path(path)
    return json.loads(p.read_text()) if p.exists() else {}


def locations(df: pd.DataFrame) -> dict:
    geo = _locations_file(str(current_app.config["DATA_DIR"] / "locations.json"))
    coords = {r["road"]: r for r in geo.get("roads", []) if r.get("geocoded")}
    rows = []
    for r in by_location(df, "road"):
        g = coords.get(r["road"])
        rows.append({**r, "id": r["road"], "lat": g["lat"] if g else None, "lon": g["lon"] if g else None,
                     "geocode": ({"query": g["query"], "osm": g["osm"], "display_name": g["display_name"]} if g else None)})
    areas = []
    for a in by_location(df, "area"):
        g = (geo.get("areas") or {}).get(a["area"])
        areas.append({**a, "lat": g["lat"] if g else None, "lon": g["lon"] if g else None})
    return {"roads": rows, "areas": areas,
            "coordinates": {"source": geo.get("source"), "precision": geo.get("precision"),
                            "geocoded_at": geo.get("geocoded_at"), "license": geo.get("license"),
                            "available": bool(coords)}}


def road_history(df: pd.DataFrame, road: str) -> list[dict]:
    sub = df[df["road"] == road].sort_values("date")
    cols = ["date", "traffic_volume", "average_speed", "congestion_level", "capacity_utilization",
            "incident_reports", "weather", "roadwork", "congestion_category"]
    return json.loads(sub[cols].to_json(orient="records"))
