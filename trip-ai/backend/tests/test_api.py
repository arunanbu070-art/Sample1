"""API tests against the real processed Bengaluru dataset (no ML service needed)."""
from unittest.mock import patch

from app.services.prediction_service import MLServiceError


def test_dataset_info(client):
    r = client.get("/api/dataset/info")
    assert r.status_code == 200
    d = r.get_json()
    assert d["rows"] == 8936
    assert d["original_columns"] == 16
    assert {c["name"] for c in d["columns"]} >= {"traffic_volume", "average_speed", "congestion_level"}


def test_options_use_dataset_values(client):
    d = client.get("/api/dataset/options").get_json()
    assert "Koramangala" in d["areas"]
    assert {"road": "Silk Board Junction", "area": "Electronic City"} in d["roads"]
    assert set(d["weather"]) == {"Clear", "Fog", "Overcast", "Rain", "Windy"}


def test_records_filter_and_paging(client):
    d = client.get("/api/dataset/records?area=Hebbal&weather=Rain&page_size=5").get_json()
    assert d["page_size"] == 5 and len(d["records"]) <= 5
    assert all(r["area"] == "Hebbal" and r["weather"] == "Rain" for r in d["records"])
    assert d["total"] > 0


def test_records_bad_sort(client):
    assert client.get("/api/dataset/records?sort=nope").status_code == 400


def test_download_csv(client):
    r = client.get("/api/dataset/download?road=CMH%20Road")
    assert r.status_code == 200
    lines = r.data.decode().strip().splitlines()
    assert lines[0].startswith("Date,Area Name,Road/Intersection Name")
    assert len(lines) - 1 == int(r.headers["X-Total-Rows"]) == 860


def test_dashboard_metrics_match_dataset(client):
    o = client.get("/api/analytics/dashboard").get_json()["overview"]
    assert o["records"] == 8936 and o["areas"] == 8 and o["roads"] == 16
    assert 29000 < o["avg_traffic_volume"] < 29500


def test_congestion_analysis_filters(client):
    d = client.get("/api/analytics/congestion?roadwork=Yes").get_json()
    assert d["overview"]["roadwork_days"] == d["overview"]["records"]
    assert set(d["tiers"]) == {"Low", "Moderate", "High"}


def test_congestion_no_match(client):
    assert client.get("/api/analytics/congestion?start=2030-01-01").status_code == 404


def test_road_history(client):
    d = client.get("/api/locations/roads/Hebbal%20Flyover/history").get_json()
    assert len(d["records"]) == 474
    assert client.get("/api/locations/roads/Nowhere/history").status_code == 404


def test_predict_validation(client):
    assert client.post("/api/predict", json={"date": "2024-01-01"}).status_code == 400
    assert client.post("/api/predict", json={"road": "CMH Road", "date": "01/02/2024"}).status_code == 400
    assert client.post("/api/predict", data="x", content_type="text/plain").status_code == 400


def test_predict_ml_down_returns_503(client):
    with patch("app.services.prediction_service._call", side_effect=MLServiceError("ML service down")):
        from app.services.prediction_service import TrafficPredictionService
        TrafficPredictionService.clear_cache()
        r = client.post("/api/predict", json={"road": "CMH Road", "date": "2024-03-01"})
    assert r.status_code == 503
    assert "ML service down" in r.get_json()["error"]


def test_signal_simulation_what_if(client):
    r = client.post("/api/signals/simulate", json={"road": "Silk Board Junction", "traffic_volume": 30000})
    assert r.status_code == 200
    d = r.get_json()
    assert d["simulation_only"] is True
    a = d["adaptive_webster"]
    assert 40 <= a["cycle_s"] <= 150
    assert abs(sum(a["greens_s"].values()) + 8 - a["cycle_s"]) < 0.5  # 2 phases × 4 s lost time


def test_signal_oversaturated(client):
    r = client.post("/api/signals/simulate", json={"road": "Silk Board Junction", "traffic_volume": 70000,
                                                  "lanes": 1, "peak_hour_factor": 0.15})
    d = r.get_json()
    assert d["critical_flow_ratio_Y"] >= 0.95 and d["notes"]


def test_unknown_endpoint(client):
    assert client.get("/api/nope").status_code == 404
