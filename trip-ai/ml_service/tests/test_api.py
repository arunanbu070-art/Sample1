import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import app  # noqa: E402

c = TestClient(app)


def test_health():
    assert c.get("/health").json()["model_loaded"] is True


def test_predict_returns_all_targets():
    d = c.get("/predict", params={"road": "Hebbal Flyover", "date": "2024-05-06", "weather": "Rain"}).json()
    for k in ("traffic_volume", "congestion_level", "capacity_utilization", "average_speed", "congestion_category"):
        assert k in d
    assert d["area"] == "Hebbal"
    assert d["congestion_category"]["value"] in ("Low", "Moderate", "High")
    assert abs(sum(d["congestion_category"]["probabilities"].values()) - 1) < 1e-6


def test_predict_out_of_range_and_unknown():
    assert c.get("/predict", params={"road": "Hebbal Flyover", "date": "2030-01-01"}).status_code == 422
    assert c.get("/predict", params={"road": "Times Square", "date": "2024-01-01"}).status_code == 422
    assert c.get("/predict", params={"road": "Hebbal Flyover", "date": "2024-01-01", "weather": "Snow"}).status_code == 422


def test_beyond_dataset_warns():
    d = c.get("/predict", params={"road": "Hebbal Flyover", "date": "2024-12-01"}).json()
    assert d["range_status"] == "beyond_dataset" and "warning" in d


def test_what_if_monotone_congestion():
    lo = c.post("/predict/what-if", json={"road": "CMH Road", "date": "2024-05-06", "traffic_volume": 5000}).json()
    hi = c.post("/predict/what-if", json={"road": "CMH Road", "date": "2024-05-06", "traffic_volume": 60000}).json()
    assert hi["congestion_level"]["value"] > lo["congestion_level"]["value"]


def test_report_has_real_metrics():
    r = c.get("/model/report").json()
    assert r["split"]["method"] == "chronological"
    assert set(r["regression"]) == {"volume_forecast", "congestion_level", "capacity_utilization", "average_speed"}
    assert 0 <= r["classification"]["congestion_category"]["accuracy"] <= 1
