"""
Loads the trained TRIP.AI models once (singleton) and serves predictions.

Prediction for a (road, date) is a two-stage chain:
  1. stage-1 forecast of daily traffic volume from calendar, location,
     weather/roadwork scenario and the road's history before that date;
  2. stage-2 models turn that volume into congestion level, congestion
     category (with class probabilities), capacity utilisation and speed.

Uncertainty: an 80% interval from the 10th/90th percentile of the model's
residuals on the chronological test period (empirical, not a guarantee).
"""
from __future__ import annotations

import json
import logging
import sys
import threading
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))  # data_pipeline / features live next to app/

from data_pipeline import load_clean  # noqa: E402
from features import build_conditional_row, build_query_row  # noqa: E402

logger = logging.getLogger(__name__)
WEIGHTS = ROOT / "model" / "weights"
MAX_DAYS_AHEAD = 365


class PredictionInputError(ValueError):
    """Input is outside what the dataset / models support."""


def _single_threaded(models: dict) -> None:
    """Serve with n_jobs=1.

    The forests are trained with n_jobs=-1, and scikit-learn keeps that setting
    when they are loaded. For one-row predictions, starting a worker pool on
    every call costs far more than the prediction itself (about 0.1 s per model
    here, and more on Windows), which made route planning take many seconds.
    """
    for m in models.values():
        pipe = m.get("pipeline") if isinstance(m, dict) else None
        if pipe is None:
            continue
        for est in ([pipe] + [s for _, s in getattr(pipe, "steps", [])]):
            if hasattr(est, "n_jobs"):
                est.n_jobs = 1


class TrafficPredictionModel:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                inst = super().__new__(cls)
                inst._load()
                cls._instance = inst
        return cls._instance

    def _load(self) -> None:
        self.model_loaded = False
        self.error = None
        try:
            bundle = joblib.load(WEIGHTS / "tripai_models.joblib")
            self.models = bundle["models"]
            _single_threaded(self.models)
            self.data_start = bundle["data_start_date"]
            self.data_end = bundle["data_end_date"]
            self.trained_at = bundle["trained_at"]
            self.report = json.loads((WEIGHTS / "evaluation_report.json").read_text())
            self.clean = load_clean()
            self.road_area = dict(self.clean[["road", "area"]].drop_duplicates().itertuples(index=False))
            self.weathers = sorted(self.clean["weather"].unique())
            self.model_loaded = True
            logger.info("TRIP.AI models loaded (trained %s)", self.trained_at)
        except FileNotFoundError as exc:
            self.error = f"Model files missing – run `python train_model.py` first ({exc.filename})"
            logger.error(self.error)

    def reload(self) -> None:
        with self._lock:
            self._load()

    # ------------------------------------------------------------------
    def _validate(self, road: str, area: str | None, day: str, weather: str, roadwork: str) -> tuple[str, str]:
        if road not in self.road_area:
            raise PredictionInputError(f"Unknown road/intersection '{road}'. Use one from the dataset.")
        true_area = self.road_area[road]
        if area and area != true_area:
            raise PredictionInputError(f"'{road}' belongs to area '{true_area}' in the dataset, not '{area}'.")
        try:
            d = date.fromisoformat(day)
        except ValueError as exc:
            raise PredictionInputError("Date must be YYYY-MM-DD.") from exc
        first = date.fromisoformat(self.data_start)
        last = date.fromisoformat(self.data_end)
        if d <= first:
            raise PredictionInputError(f"Date must be after {self.data_start} (start of the dataset) so history exists.")
        if d > last + timedelta(days=MAX_DAYS_AHEAD):
            raise PredictionInputError(
                f"Date is more than {MAX_DAYS_AHEAD} days after the dataset ends ({self.data_end}); "
                "the model cannot support predictions that far ahead.")
        if weather not in self.weathers:
            raise PredictionInputError(f"Weather must be one of {self.weathers}.")
        if roadwork not in ("Yes", "No"):
            raise PredictionInputError("Roadwork must be 'Yes' or 'No'.")
        return true_area, ("beyond_dataset" if d > last else "within_dataset")

    def _stage2(self, X: pd.DataFrame, chained: bool) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key in ("congestion_level", "capacity_utilization", "average_speed"):
            m = self.models[key]
            v = float(m["pipeline"].predict(X)[0])
            iv = m["interval_chained"] if chained else m["interval"]
            lo, hi = v + iv["p10"], v + iv["p90"]
            if key != "average_speed":
                v, lo, hi = (min(max(x, 0.0), 100.0) for x in (v, lo, hi))
            out[key] = {"value": v, "unit": m["unit"], "model": m["name"], "interval_80": [lo, max(lo, hi)]}
        clf = self.models["congestion_category"]["pipeline"]
        proba = clf.predict_proba(X)[0]
        classes = list(clf.classes_)
        out["congestion_category"] = {"value": classes[int(proba.argmax())], "model": "Random Forest Classifier",
                                      "probabilities": {c: float(p) for c, p in zip(classes, proba)}}
        return out

    def predict(self, road: str, day: str, weather: str = "Clear", roadwork: str = "No",
                area: str | None = None) -> dict[str, Any]:
        if not self.model_loaded:
            raise RuntimeError(self.error or "Model is not loaded.")
        area, range_status = self._validate(road, area, day, weather, roadwork)
        X1 = build_query_row(self.clean, area, road, day, weather, roadwork)
        vm = self.models["volume_forecast"]
        vol = max(float(vm["pipeline"].predict(X1)[0]), 0.0)
        X2 = build_conditional_row(area, road, day, weather, roadwork, vol)
        hist = self.clean[self.clean["road"] == road]
        last_obs = hist[hist["date"] < day].iloc[-1]
        res = {
            "area": area, "road": road, "date": day, "weather": weather, "roadwork": roadwork,
            "range_status": range_status,
            "traffic_volume": {"value": vol, "unit": "vehicles/day", "model": vm["name"],
                               "interval_80": [max(vol + vm["interval"]["p10"], 0), vol + vm["interval"]["p90"]]},
            **self._stage2(X2, chained=True),
            "history_used": {"last_observation_date": str(last_obs["date"]),
                             "records_before_date": int((hist["date"] < day).sum())},
            "inputs_used": X1.iloc[0].to_dict(),
        }
        if range_status == "beyond_dataset":
            res["warning"] = (f"{day} is after the last dataset date ({self.data_end}). History features use "
                              f"the last {min(30, res['history_used']['records_before_date'])} known records, "
                              "so treat this as an extrapolation.")
        return res

    def what_if(self, road: str, day: str, traffic_volume: float, weather: str = "Clear",
                roadwork: str = "No") -> dict[str, Any]:
        if not self.model_loaded:
            raise RuntimeError(self.error or "Model is not loaded.")
        area, range_status = self._validate(road, None, day, weather, roadwork)
        lo, hi = float(self.clean["traffic_volume"].min()), float(self.clean["traffic_volume"].max())
        if not (0 <= traffic_volume <= hi * 1.25):
            raise PredictionInputError(f"traffic_volume must be between 0 and {hi * 1.25:.0f} "
                                       f"(dataset range {lo:.0f}–{hi:.0f}).")
        X2 = build_conditional_row(area, road, day, weather, roadwork, traffic_volume)
        res = {"area": area, "road": road, "date": day, "weather": weather, "roadwork": roadwork,
               "traffic_volume": {"value": traffic_volume, "unit": "vehicles/day", "model": "user input"},
               **self._stage2(X2, chained=False)}
        if traffic_volume > hi:
            res["warning"] = "Volume is above anything in the dataset; the model is extrapolating."
        return res
