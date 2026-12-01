"""
TRIP.AI – train and evaluate the Bengaluru traffic models.

The dataset supports two different questions, so there are two stages:

Stage 1 – Forecast (what will traffic volume be on a future day?)
    Features: calendar, location, weather, roadwork and lagged history of the
    same road (see features.py). Candidates: Linear Regression baseline and
    Random Forest Regressor.

Stage 2 – Conditional / what-if (given a day's volume at a location, what
congestion, capacity utilisation and speed follow?)
    Features: traffic volume + location, weather, roadwork, calendar.
    Targets: Congestion Level (regression), Congestion category (Random Forest
    Classifier, Low / Moderate / High), Road Capacity Utilization and Average
    Speed (regression). Candidates: Linear Regression and Random Forest.

A naive "road historical mean" baseline and a majority-class baseline are
scored too, so model numbers can be read in context. Finally the stages are
chained on the test set (stage-1 forecast fed into stage 2) to report the
end-to-end accuracy the AI Prediction page actually delivers.

Evaluation is chronological: the earliest 80% of dates are training data and
the latest 20% are the test set. Inside the training period the last 15% of
dates are a validation set used only to choose between candidates, so the
test set never influences model selection. Every number written to
model/weights/evaluation_report.json is computed here; nothing is hardcoded.
The deployed models are refit on all rows with the selected configuration.

LSTM: not trained – see model/weights/LSTM_NOTES.md for why.

Run:  python train_model.py
"""
from __future__ import annotations

import json
import logging
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, mean_absolute_error,
                             mean_squared_error, precision_score, r2_score, recall_score)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from data_pipeline import CONGESTION_LABELS, BengaluruTrafficPipeline, congestion_category
from features import (ALL_FEATURES, CATEGORICAL_FEATURES, CONDITIONAL_FEATURES, CONDITIONAL_NUMERIC,
                      FEATURE_DESCRIPTIONS, NUMERIC_FEATURES, build_training_frame)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("tripai.train")

WEIGHTS = Path(__file__).resolve().parent / "model" / "weights"
SEED = 42
TEST_FRACTION = 0.2
VAL_FRACTION = 0.15


def prep(numeric: list[str]) -> ColumnTransformer:
    return ColumnTransformer([
        ("cat", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL_FEATURES),
        ("num", StandardScaler(), numeric),
    ])


def linear(numeric):
    return lambda: Pipeline([("prep", prep(numeric)), ("model", LinearRegression())])


def forest(numeric, leaf=5):
    return lambda: Pipeline([("prep", prep(numeric)), ("model", RandomForestRegressor(
        n_estimators=200, min_samples_leaf=leaf, max_features=0.5, n_jobs=-1, random_state=SEED))])


def forest_clf(numeric):
    return lambda: Pipeline([("prep", prep(numeric)), ("model", RandomForestClassifier(
        n_estimators=200, min_samples_leaf=3, class_weight="balanced", n_jobs=-1, random_state=SEED))])


REGRESSION_TASKS = {
    "volume_forecast": {
        "stage": 1, "title": "Traffic volume forecast", "target": "traffic_volume", "unit": "vehicles/day",
        "features": ALL_FEATURES,
        "candidates": {"Linear Regression": linear(NUMERIC_FEATURES),
                       "Random Forest Regressor": forest(NUMERIC_FEATURES)}},
    "congestion_level": {
        "stage": 2, "title": "Congestion level given volume", "target": "congestion_level", "unit": "%",
        "features": CONDITIONAL_FEATURES,
        "candidates": {"Linear Regression": linear(CONDITIONAL_NUMERIC),
                       "Random Forest Regressor": forest(CONDITIONAL_NUMERIC)}},
    "capacity_utilization": {
        "stage": 2, "title": "Capacity utilisation given volume", "target": "capacity_utilization",
        "unit": "%", "features": CONDITIONAL_FEATURES,
        "candidates": {"Linear Regression": linear(CONDITIONAL_NUMERIC),
                       "Random Forest Regressor": forest(CONDITIONAL_NUMERIC)}},
    "average_speed": {
        "stage": 2, "title": "Average speed given volume", "target": "average_speed", "unit": "km/h",
        "features": CONDITIONAL_FEATURES,
        "candidates": {"Linear Regression": linear(CONDITIONAL_NUMERIC),
                       "Random Forest Regressor": forest(CONDITIONAL_NUMERIC, leaf=10)}},
}


def reg_metrics(y, p) -> dict:
    return {"mae": float(mean_absolute_error(y, p)), "rmse": float(np.sqrt(mean_squared_error(y, p))),
            "r2": float(r2_score(y, p))}


def importance(pipe, X, y, scoring) -> list[dict]:
    r = permutation_importance(pipe, X, y, scoring=scoring, n_repeats=5, random_state=SEED, n_jobs=-1)
    out = [{"feature": f, "importance": float(m), "std": float(s), "description": FEATURE_DESCRIPTIONS.get(f, "")}
           for f, m, s in zip(X.columns, r.importances_mean, r.importances_std)]
    return sorted(out, key=lambda d: d["importance"], reverse=True)


def sample_points(test: pd.DataFrame, y: pd.Series, pred: np.ndarray, n=500) -> list[dict]:
    idx = np.linspace(0, len(test) - 1, min(n, len(test))).astype(int)
    return [{"date": test["date"].iloc[i], "road": test["road"].iloc[i],
             "actual": round(float(y.iloc[i]), 3), "predicted": round(float(pred[i]), 3)} for i in idx]


def main() -> None:
    t0 = time.time()
    clean = BengaluruTrafficPipeline().run()
    df = build_training_frame(clean)
    dates = np.sort(df["date"].unique())
    test_cut = dates[int(len(dates) * (1 - TEST_FRACTION))]
    train, test = df[df["date"] < test_cut], df[df["date"] >= test_cut]
    tdates = np.sort(train["date"].unique())
    val_cut = tdates[int(len(tdates) * (1 - VAL_FRACTION))]
    fit_part, val_part = train[train["date"] < val_cut], train[train["date"] >= val_cut]
    logger.info("Split: train %d (val %d from %s), test %d from %s",
                len(train), len(val_part), val_cut, len(test), test_cut)

    report: dict = {
        "trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "dataset_rows": int(len(clean)), "modelling_rows": int(len(df)),
        "rows_dropped_no_history": int(len(clean) - len(df)),
        "split": {"method": "chronological", "test_cutoff_date": str(test_cut),
                  "validation_cutoff_date": str(val_cut),
                  "train_rows": int(len(train)), "validation_rows_within_train": int(len(val_part)),
                  "test_rows": int(len(test)),
                  "train_date_range": [str(train["date"].min()), str(train["date"].max())],
                  "test_date_range": [str(test["date"].min()), str(test["date"].max())]},
        "feature_descriptions": FEATURE_DESCRIPTIONS,
        "excluded_columns": {
            "environmental_impact": "Exact linear function of traffic volume (50 + 0.002 × volume) – leakage.",
            "travel_time_index, incident_reports, parking_usage, public_transport_usage, "
            "signal_compliance, pedestrian_cyclist_count":
                "Measured on the same day as the target, so not known in advance.",
        },
        "regression": {}, "classification": {},
    }
    deploy: dict = {}
    test_preds: dict = {}

    for key, spec in REGRESSION_TASKS.items():
        feats, target = spec["features"], spec["target"]
        # Model selection on the validation window only
        val_scores = {}
        for name, factory in spec["candidates"].items():
            p = factory().fit(fit_part[feats], fit_part[target])
            val_scores[name] = float(np.sqrt(mean_squared_error(val_part[target], p.predict(val_part[feats]))))
        selected = min(val_scores, key=val_scores.get)

        road_mean = train.groupby("road")[target].mean()
        naive = test["road"].map(road_mean).fillna(train[target].mean())
        entry = {"stage": spec["stage"], "title": spec["title"], "target": target, "unit": spec["unit"],
                 "features": feats, "validation_rmse": val_scores, "selected_model": selected,
                 "baseline_road_mean": reg_metrics(test[target], naive), "models": {}}
        for name, factory in spec["candidates"].items():
            pipe = factory().fit(train[feats], train[target])
            pred = pipe.predict(test[feats])
            m = reg_metrics(test[target], pred)
            m["train"] = reg_metrics(train[target], pipe.predict(train[feats]))
            resid = test[target].to_numpy() - pred
            m["residual_quantiles"] = {"p10": float(np.quantile(resid, 0.1)), "p90": float(np.quantile(resid, 0.9))}
            m["actual_vs_predicted"] = sample_points(test, test[target], pred)
            if name == selected:
                m["feature_importance"] = importance(pipe, test[feats], test[target], "neg_mean_absolute_error")
                test_preds[key] = (pipe, pred)
            entry["models"][name] = m
            logger.info("%-22s %-24s MAE=%.3f RMSE=%.3f R2=%.3f", key, name, m["mae"], m["rmse"], m["r2"])
        report["regression"][key] = entry
        final = spec["candidates"][selected]().fit(df[feats], df[target])
        deploy[key] = {"pipeline": final, "name": selected, "features": feats, "unit": spec["unit"],
                       "interval": entry["models"][selected]["residual_quantiles"]}

    # Congestion category classifier (stage 2) -------------------------------
    feats = CONDITIONAL_FEATURES
    clf = forest_clf(CONDITIONAL_NUMERIC)().fit(train[feats], train["congestion_category"])
    y, pc = test["congestion_category"], clf.predict(test[feats])
    majority = train["congestion_category"].mode()[0]
    cls = {
        "stage": 2, "title": "Congestion category given volume", "model": "Random Forest Classifier",
        "rule": "Low: level <= 40, Moderate: 40 < level <= 70, High: level > 70", "labels": CONGESTION_LABELS,
        "features": feats,
        "accuracy": float(accuracy_score(y, pc)),
        "precision_macro": float(precision_score(y, pc, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y, pc, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y, pc, average="macro", zero_division=0)),
        "f1_weighted": float(f1_score(y, pc, average="weighted", zero_division=0)),
        "per_class": {lab: {"precision": float(precision_score(y, pc, labels=[lab], average="macro", zero_division=0)),
                            "recall": float(recall_score(y, pc, labels=[lab], average="macro", zero_division=0)),
                            "f1": float(f1_score(y, pc, labels=[lab], average="macro", zero_division=0)),
                            "support": int((y == lab).sum())} for lab in CONGESTION_LABELS},
        "confusion_matrix": confusion_matrix(y, pc, labels=CONGESTION_LABELS).tolist(),
        "baseline_majority_class": {"label": majority, "accuracy": float((y == majority).mean()),
                                    "f1_macro": float(f1_score(y, [majority] * len(y), average="macro",
                                                               zero_division=0))},
        "feature_importance": importance(clf, test[feats], y, "f1_macro"),
    }
    report["classification"]["congestion_category"] = cls
    logger.info("congestion_category RF clf: acc=%.3f f1_macro=%.3f", cls["accuracy"], cls["f1_macro"])
    deploy["congestion_category"] = {"pipeline": forest_clf(CONDITIONAL_NUMERIC)().fit(df[feats], df["congestion_category"]),
                                     "name": "Random Forest Classifier", "features": feats}

    # End-to-end: stage-1 forecast fed into stage 2 ---------------------------
    chained = test.copy()
    chained["traffic_volume"] = test_preds["volume_forecast"][1]
    e2e_cat = clf.predict(chained[feats])
    e2e = {"description": "Stage-1 volume forecast fed into the stage-2 models on the test period. "
                          "This is the accuracy of the AI Prediction page for unseen future days.",
           "congestion_category": {"accuracy": float(accuracy_score(y, e2e_cat)),
                                   "f1_macro": float(f1_score(y, e2e_cat, average="macro", zero_division=0)),
                                   "confusion_matrix": confusion_matrix(y, e2e_cat, labels=CONGESTION_LABELS).tolist()}}
    for key in ("congestion_level", "capacity_utilization", "average_speed"):
        pipe = test_preds[key][0]
        y_true = test[REGRESSION_TASKS[key]["target"]]
        p_chain = pipe.predict(chained[feats])
        e2e[key] = reg_metrics(y_true, p_chain)
        resid = y_true.to_numpy() - p_chain
        # Interval used by the AI Prediction page, which always chains the stages.
        deploy[key]["interval_chained"] = {"p10": float(np.quantile(resid, 0.1)), "p90": float(np.quantile(resid, 0.9))}
        e2e[key]["residual_quantiles"] = deploy[key]["interval_chained"]
    report["end_to_end_forecast"] = e2e
    logger.info("end-to-end: category acc=%.3f, congestion MAE=%.2f", e2e["congestion_category"]["accuracy"],
                e2e["congestion_level"]["mae"])

    report["deployment_note"] = ("Metrics come from the chronological test period. Deployed models were "
                                 "refit on all rows with the configuration selected on the validation window.")
    report["training_seconds"] = round(time.time() - t0, 1)
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    joblib.dump({"models": deploy, "data_start_date": str(clean["date"].min()),
                 "data_end_date": str(clean["date"].max()), "trained_at": report["trained_at"]},
                WEIGHTS / "tripai_models.joblib", compress=3)
    (WEIGHTS / "evaluation_report.json").write_text(json.dumps(report, indent=2))
    logger.info("Saved models and report to %s (%.1fs)", WEIGHTS, report["training_seconds"])


if __name__ == "__main__":
    main()
