import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from data_pipeline import BengaluruTrafficPipeline, congestion_category, detect_format  # noqa: E402
from features import ALL_FEATURES, build_query_row, build_training_frame  # noqa: E402


@pytest.fixture(scope="module")
def clean():
    return BengaluruTrafficPipeline().run()


def test_detects_csv_even_with_xls_name(tmp_path):
    p = tmp_path / "Banglore_traffic_Dataset.csv.xls"
    p.write_text("Date,Area Name\n2022-01-01,Hebbal\n")
    assert detect_format(p) == "csv"
    x = tmp_path / "real.xlsx"
    x.write_bytes(b"PK\x03\x04rest")
    assert detect_format(x) == "xlsx"


def test_pipeline_shapes_and_features(clean):
    assert len(clean) == 8936
    for c in ["day", "month", "year", "day_of_week", "is_weekend", "roadwork_flag", "congestion_category"]:
        assert c in clean.columns
    assert clean["congestion_level"].between(0, 100).all()
    assert set(clean["congestion_category"]) == {"Low", "Moderate", "High"}


def test_missing_columns_rejected(tmp_path):
    p = tmp_path / "bad.csv"
    p.write_text("Date,Area Name\n2022-01-01,Hebbal\n")
    with pytest.raises(ValueError, match="missing required columns"):
        BengaluruTrafficPipeline(p).run()


def test_congestion_rule():
    assert congestion_category(40.0) == "Low"
    assert congestion_category(40.1) == "Moderate"
    assert congestion_category(70.1) == "High"


def test_history_features_use_only_past(clean):
    df = build_training_frame(clean)
    road = df[df["road"] == "CMH Road"].sort_values("date")
    raw = clean[clean["road"] == "CMH Road"].sort_values("date")
    # lag1 of the 2nd CMH record equals the 1st record's volume
    assert road.iloc[0]["vol_lag1"] == raw.iloc[0]["traffic_volume"]


def test_query_row_matches_training_row(clean):
    df = build_training_frame(clean)
    row = df[df["road"] == "Trinity Circle"].iloc[100]
    q = build_query_row(clean, row["area"], row["road"], row["date"], row["weather"], row["roadwork"])
    pd.testing.assert_series_equal(q.iloc[0][ALL_FEATURES].astype(object), row[ALL_FEATURES].astype(object),
                                   check_names=False)
