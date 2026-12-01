"""
Feature engineering shared by training (train_model.py) and inference
(app/ml_model.py), so the two can never drift apart.

Only information that is known *before* the day being predicted is used:
  * calendar features of the target date,
  * the location (area, road/intersection),
  * the expected weather and whether roadwork is planned (user-supplied
    scenario inputs at prediction time),
  * history features computed strictly from earlier records of the same road.

Same-day measurements such as Travel Time Index, Capacity Utilization or
Environmental Impact (which is an exact linear function of volume) are NOT
features: using them would leak the answer.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

CATEGORICAL_FEATURES = ["area", "road", "weather", "roadwork"]
CALENDAR_FEATURES = ["month", "day_of_week", "is_weekend", "doy_sin", "doy_cos"]
HISTORY_TARGETS = {"traffic_volume": "vol", "average_speed": "spd", "congestion_level": "cong"}
HISTORY_FEATURES = [f"{p}_{k}" for p in HISTORY_TARGETS.values() for k in ("lag1", "roll7", "roll30")] + [
    "days_since_prev"
]
NUMERIC_FEATURES = CALENDAR_FEATURES + HISTORY_FEATURES
ALL_FEATURES = CATEGORICAL_FEATURES + NUMERIC_FEATURES

# Stage-2 "conditional" models answer: given a day's traffic volume at a
# location (forecast by stage 1, or chosen by the user in a what-if
# scenario), what congestion, capacity utilisation and speed should we expect?
CONDITIONAL_NUMERIC = ["traffic_volume"] + CALENDAR_FEATURES
CONDITIONAL_FEATURES = CATEGORICAL_FEATURES + CONDITIONAL_NUMERIC

FEATURE_DESCRIPTIONS = {
    "area": "Area name from the dataset (one-hot encoded)",
    "road": "Road / intersection name from the dataset (one-hot encoded)",
    "weather": "Weather condition for the day (one-hot encoded)",
    "roadwork": "Roadwork / construction activity Yes/No (one-hot encoded)",
    "month": "Month of the target date (1–12)",
    "day_of_week": "Day of week of the target date (0 = Monday)",
    "is_weekend": "1 if Saturday or Sunday",
    "doy_sin": "Seasonality: sine of day-of-year",
    "doy_cos": "Seasonality: cosine of day-of-year",
    "vol_lag1": "Traffic volume at this road's previous record",
    "vol_roll7": "Mean traffic volume over this road's previous 7 records",
    "vol_roll30": "Mean traffic volume over this road's previous 30 records",
    "spd_lag1": "Average speed at this road's previous record",
    "spd_roll7": "Mean average speed over this road's previous 7 records",
    "spd_roll30": "Mean average speed over this road's previous 30 records",
    "cong_lag1": "Congestion level at this road's previous record",
    "cong_roll7": "Mean congestion level over this road's previous 7 records",
    "cong_roll30": "Mean congestion level over this road's previous 30 records",
    "days_since_prev": "Days since this road's previous record",
    "traffic_volume": "Daily traffic volume (stage-1 forecast or what-if input)",
}


def add_calendar(df: pd.DataFrame) -> pd.DataFrame:
    d = pd.to_datetime(df["date"])
    df["month"] = d.dt.month
    df["day_of_week"] = d.dt.day_of_week
    df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
    doy = d.dt.day_of_year
    df["doy_sin"] = np.sin(2 * np.pi * doy / 365.25)
    df["doy_cos"] = np.cos(2 * np.pi * doy / 365.25)
    return df


def add_history(df: pd.DataFrame) -> pd.DataFrame:
    """Per-road lag / rolling features using only strictly earlier rows."""
    df = df.copy()
    df["_d"] = pd.to_datetime(df["date"])
    df = df.sort_values(["road", "_d"], kind="stable")
    g = df.groupby("road", sort=False)
    for col, p in HISTORY_TARGETS.items():
        prev = g[col].shift(1)
        df[f"{p}_lag1"] = prev
        df[f"{p}_roll7"] = prev.groupby(df["road"]).transform(lambda s: s.rolling(7, min_periods=1).mean())
        df[f"{p}_roll30"] = prev.groupby(df["road"]).transform(lambda s: s.rolling(30, min_periods=1).mean())
    df["days_since_prev"] = g["_d"].diff().dt.days
    return df.drop(columns="_d").sort_index()


def build_training_frame(clean: pd.DataFrame) -> pd.DataFrame:
    df = add_history(add_calendar(clean.copy()))
    # The first record of each road has no history; drop those rows.
    return df.dropna(subset=HISTORY_FEATURES).reset_index(drop=True)


def build_query_row(clean: pd.DataFrame, area: str, road: str, date: str, weather: str,
                    roadwork: str) -> pd.DataFrame:
    """Build one feature row for (road, date) from records strictly before `date`."""
    hist = clean[(clean["road"] == road) & (clean["date"] < date)][["date", "road", *HISTORY_TARGETS]]
    if hist.empty:
        raise ValueError(f"No history before {date} for '{road}' – cannot build lag features.")
    q = pd.DataFrame([{"date": date, "road": road, **{k: np.nan for k in HISTORY_TARGETS}}])
    frame = add_history(pd.concat([hist, q], ignore_index=True))
    row = frame.iloc[[-1]].copy()
    row["area"], row["weather"], row["roadwork"] = area, weather, roadwork
    row = add_calendar(row)
    return row[ALL_FEATURES]


def build_conditional_row(area: str, road: str, date: str, weather: str, roadwork: str,
                          traffic_volume: float) -> pd.DataFrame:
    row = pd.DataFrame([{"date": date, "area": area, "road": road, "weather": weather,
                         "roadwork": roadwork, "traffic_volume": float(traffic_volume)}])
    return add_calendar(row)[CONDITIONAL_FEATURES]
