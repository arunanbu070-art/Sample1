"""
TRIP.AI – Bengaluru traffic data pipeline.

Loads the uploaded Bengaluru traffic dataset, detects its real file format
(the upload may be named ``.csv.xls`` while actually being CSV text),
validates the schema, cleans it, engineers features, writes a clean CSV and a
JSON data-quality report, and (optionally) saves exploratory plots.

Run:
    python data_pipeline.py                       # uses dataset/raw/*.csv
    python data_pipeline.py --input path/to/file  # any CSV / .csv.xls / .xlsx

Assumptions (also written into the quality report):
  * Each row is a *daily* aggregate for one road/intersection. The dataset has
    no time-of-day column, so no hourly features are derived.
  * Congestion Level and Road Capacity Utilization are percentages (0–100).
    Values outside 0–100 are clipped; the number clipped is reported.
  * "Roadwork and Construction Activity" is Yes/No and becomes a 0/1 flag.
  * Outliers are *flagged* with the 1.5×IQR rule but not removed, because the
    extreme volumes are plausible for Bengaluru junctions and removing them
    would bias the models.
  * No latitude/longitude, road length or connectivity exist in the file; the
    pipeline never invents them.
"""
from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("tripai.pipeline")

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "dataset" / "raw"
PROCESSED_DIR = ROOT / "dataset" / "processed"
CLEAN_CSV = PROCESSED_DIR / "bengaluru_traffic_clean.csv"
REPORT_JSON = PROCESSED_DIR / "data_quality_report.json"
PLOT_DIR = ROOT / "dataset" / "plots"

EXPECTED_COLUMNS = [
    "Date", "Area Name", "Road/Intersection Name", "Traffic Volume", "Average Speed",
    "Travel Time Index", "Congestion Level", "Road Capacity Utilization", "Incident Reports",
    "Environmental Impact", "Public Transport Usage", "Traffic Signal Compliance",
    "Parking Usage", "Pedestrian and Cyclist Count", "Weather Conditions",
    "Roadwork and Construction Activity",
]
NUMERIC_COLUMNS = EXPECTED_COLUMNS[3:14]
CATEGORICAL_COLUMNS = ["Area Name", "Road/Intersection Name", "Weather Conditions",
                       "Roadwork and Construction Activity"]
PERCENT_COLUMNS = ["Congestion Level", "Road Capacity Utilization", "Public Transport Usage",
                   "Traffic Signal Compliance", "Parking Usage"]

# Short snake_case names used by the API and frontend.
RENAME = {
    "Date": "date", "Area Name": "area", "Road/Intersection Name": "road",
    "Traffic Volume": "traffic_volume", "Average Speed": "average_speed",
    "Travel Time Index": "travel_time_index", "Congestion Level": "congestion_level",
    "Road Capacity Utilization": "capacity_utilization", "Incident Reports": "incident_reports",
    "Environmental Impact": "environmental_impact", "Public Transport Usage": "public_transport_usage",
    "Traffic Signal Compliance": "signal_compliance", "Parking Usage": "parking_usage",
    "Pedestrian and Cyclist Count": "pedestrian_cyclist_count", "Weather Conditions": "weather",
    "Roadwork and Construction Activity": "roadwork",
}

# Documented congestion classification rule (Congestion Level is 0–100).
CONGESTION_BINS = [-np.inf, 40.0, 70.0, np.inf]
CONGESTION_LABELS = ["Low", "Moderate", "High"]


def congestion_category(level: pd.Series | float) -> Any:
    """Low: < 40, Moderate: 40–70, High: > 70 (Congestion Level, %)."""
    if isinstance(level, pd.Series):
        return pd.cut(level, CONGESTION_BINS, labels=CONGESTION_LABELS, right=True).astype(str)
    if level <= 40:
        return "Low"
    if level <= 70:
        return "Moderate"
    return "High"


def detect_format(path: Path) -> str:
    """Return 'xlsx', 'xls' or 'csv' by inspecting the file's magic bytes, not its name."""
    head = path.read_bytes()[:8]
    if head.startswith(b"PK\x03\x04"):
        return "xlsx"
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return "xls"
    try:
        path.read_bytes()[:4096].decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError(f"{path.name}: not CSV text and not an Excel workbook") from exc
    return "csv"


def find_raw_file() -> Path:
    candidates = sorted(p for p in RAW_DIR.iterdir() if p.is_file() and not p.name.startswith("."))
    if not candidates:
        raise FileNotFoundError(f"No dataset found in {RAW_DIR}")
    return candidates[0]


class BengaluruTrafficPipeline:
    def __init__(self, input_path: Path | None = None):
        self.input_path = Path(input_path) if input_path else find_raw_file()
        self.report: dict[str, Any] = {"source_file": self.input_path.name}
        self.df: pd.DataFrame | None = None

    # 1. Load ---------------------------------------------------------------
    def load(self) -> pd.DataFrame:
        fmt = detect_format(self.input_path)
        self.report["detected_format"] = fmt
        logger.info("Detected format of %s: %s", self.input_path.name, fmt)
        if fmt == "csv":
            df = pd.read_csv(self.input_path)
        else:
            df = pd.read_excel(self.input_path)
        df.columns = [c.strip() for c in df.columns]
        self.report["raw_shape"] = list(df.shape)
        self.df = df
        return df

    # 2. Validate -----------------------------------------------------------
    def validate_columns(self) -> None:
        missing = [c for c in EXPECTED_COLUMNS if c not in self.df.columns]
        extra = [c for c in self.df.columns if c not in EXPECTED_COLUMNS]
        if missing:
            raise ValueError(f"Dataset is missing required columns: {missing}")
        self.report["extra_columns_ignored"] = extra
        self.df = self.df[EXPECTED_COLUMNS].copy()

    # 3. Clean --------------------------------------------------------------
    def clean(self) -> None:
        df = self.df
        rep: dict[str, Any] = {}
        for c in CATEGORICAL_COLUMNS:
            df[c] = df[c].astype("string").str.strip()
        rep["missing_values_before"] = {k: int(v) for k, v in df.isna().sum().items()}

        df["Date"] = pd.to_datetime(df["Date"], errors="coerce")
        bad_dates = int(df["Date"].isna().sum())
        for c in NUMERIC_COLUMNS:
            df[c] = pd.to_numeric(df[c], errors="coerce")
        rep["unparseable_dates_dropped"] = bad_dates
        df = df.dropna(subset=["Date", "Area Name", "Road/Intersection Name"])

        # Numeric gaps: fill with the median of the same road, then global median.
        filled = {}
        for c in NUMERIC_COLUMNS:
            n = int(df[c].isna().sum())
            if n:
                df[c] = df[c].fillna(df.groupby("Road/Intersection Name")[c].transform("median"))
                df[c] = df[c].fillna(df[c].median())
            filled[c] = n
        rep["numeric_values_imputed"] = filled
        for c in ["Weather Conditions", "Roadwork and Construction Activity"]:
            n = int(df[c].isna().sum())
            df[c] = df[c].fillna("Unknown")
            filled[c] = n

        dupes = int(df.duplicated().sum())
        key_dupes = int(df.duplicated(subset=["Date", "Road/Intersection Name"]).sum())
        df = df.drop_duplicates()
        rep["exact_duplicates_removed"] = dupes
        rep["duplicate_date_road_pairs_remaining"] = key_dupes - dupes

        clipped = {}
        for c in PERCENT_COLUMNS:
            out = int(((df[c] < 0) | (df[c] > 100)).sum())
            df[c] = df[c].clip(0, 100)
            clipped[c] = out
        rep["percent_values_clipped"] = clipped
        negatives = {c: int((df[c] < 0).sum()) for c in NUMERIC_COLUMNS}
        rep["negative_values"] = negatives

        # Outlier analysis (flag only)
        outliers = {}
        for c in ["Traffic Volume", "Average Speed", "Incident Reports", "Pedestrian and Cyclist Count"]:
            q1, q3 = df[c].quantile([0.25, 0.75])
            iqr = q3 - q1
            lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
            outliers[c] = {"lower_bound": round(float(lo), 2), "upper_bound": round(float(hi), 2),
                           "count": int(((df[c] < lo) | (df[c] > hi)).sum())}
        rep["outliers_iqr_flagged_not_removed"] = outliers

        self.report["cleaning"] = rep
        self.df = df.sort_values(["Date", "Area Name", "Road/Intersection Name"]).reset_index(drop=True)

    # 4. Feature engineering -------------------------------------------------
    def engineer(self) -> None:
        df = self.df.rename(columns=RENAME)
        d = df["date"]
        df["day"] = d.dt.day
        df["month"] = d.dt.month
        df["year"] = d.dt.year
        df["day_of_week"] = d.dt.day_of_week
        df["day_name"] = d.dt.day_name()
        df["day_of_year"] = d.dt.day_of_year
        df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
        df["roadwork_flag"] = (df["roadwork"].str.lower() == "yes").astype(int)
        df["congestion_category"] = congestion_category(df["congestion_level"])
        df["date"] = d.dt.strftime("%Y-%m-%d")
        self.df = df

    # 5. Report -------------------------------------------------------------
    def summarise(self) -> None:
        df = self.df
        self.report.update({
            "clean_shape": list(df.shape),
            "date_range": [df["date"].min(), df["date"].max()],
            "unique_dates": int(df["date"].nunique()),
            "areas": sorted(df["area"].unique().tolist()),
            "roads": sorted(df["road"].unique().tolist()),
            "records_per_road": {k: int(v) for k, v in df.groupby("road").size().items()},
            "congestion_rule": "Low: Congestion Level <= 40; Moderate: 40 < level <= 70; High: > 70",
            "congestion_distribution": {k: int(v) for k, v in df["congestion_category"].value_counts().items()},
            "observations": [
                "Rows are daily aggregates; there is no time-of-day field.",
                "Environmental Impact equals 50 + 0.002 × Traffic Volume exactly, so it is a "
                "derived column and is excluded from model features to avoid leakage.",
                f"{(df['congestion_level'] >= 100).mean():.1%} of rows have Congestion Level capped at 100.",
                "Not every road has a record every day (see records_per_road).",
            ],
        })

    def save(self, plots: bool = False) -> Path:
        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
        self.df.to_csv(CLEAN_CSV, index=False)
        REPORT_JSON.write_text(json.dumps(self.report, indent=2, default=str))
        logger.info("Saved clean dataset to %s (%d rows)", CLEAN_CSV, len(self.df))
        if plots:
            self._plots()
        return CLEAN_CSV

    def _plots(self) -> None:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        PLOT_DIR.mkdir(parents=True, exist_ok=True)
        df = self.df
        fig, ax = plt.subplots(figsize=(9, 4))
        df.groupby("road")["traffic_volume"].mean().sort_values().plot.barh(ax=ax, color="#22d3ee")
        ax.set_title("Mean daily traffic volume by road/intersection")
        fig.tight_layout(); fig.savefig(PLOT_DIR / "volume_by_road.png", dpi=120); plt.close(fig)
        fig, ax = plt.subplots(figsize=(7, 4))
        df["congestion_level"].plot.hist(bins=40, ax=ax, color="#a78bfa")
        ax.set_title("Congestion level distribution")
        fig.tight_layout(); fig.savefig(PLOT_DIR / "congestion_distribution.png", dpi=120); plt.close(fig)

    def run(self, plots: bool = False) -> pd.DataFrame:
        self.load()
        self.validate_columns()
        self.clean()
        self.engineer()
        self.summarise()
        self.save(plots=plots)
        return self.df


def load_clean() -> pd.DataFrame:
    """Load the processed dataset, running the pipeline first if needed."""
    if not CLEAN_CSV.exists():
        BengaluruTrafficPipeline().run()
    return pd.read_csv(CLEAN_CSV)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="TRIP.AI Bengaluru data pipeline")
    ap.add_argument("--input", type=Path, default=None)
    ap.add_argument("--plots", action="store_true", help="also save PNG plots (needs matplotlib)")
    a = ap.parse_args()
    out = BengaluruTrafficPipeline(a.input).run(plots=a.plots)
    print(f"Clean dataset: {out.shape[0]} rows × {out.shape[1]} columns -> {CLEAN_CSV}")
