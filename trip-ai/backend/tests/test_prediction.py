import pytest
from app import create_app

@pytest.fixture
def client():
    app = create_app('dev')
    app.config['TESTING'] = True
    with app.test_client() as client:
        yield client

def test_predict_success(client):
    payload = {
        "sensor_id": 10,
        "hour": 8,
        "day_of_week": 1
    }
    response = client.post('/api/v1/predict', json=payload)
    assert response.status_code == 200
    data = response.get_json()
    assert "predicted_speed" in data
    assert isinstance(data["predicted_speed"], float)

def test_predict_missing_field(client):
    payload = {
        "sensor_id": 10,
        "hour": 8
    }
    response = client.post('/api/v1/predict', json=payload)
    assert response.status_code == 400
    assert "Missing required field" in response.get_json()["error"]

def test_predict_invalid_hour(client):
    payload = {
        "sensor_id": 10,
        "hour": 25,
        "day_of_week": 1
    }
    response = client.post('/api/v1/predict', json=payload)
    assert response.status_code == 400
    assert "must be between 0 and 23" in response.get_json()["error"]
    
def test_predict_invalid_type(client):
    payload = {
        "sensor_id": 10,
        "hour": "eight",
        "day_of_week": 1
    }
    response = client.post('/api/v1/predict', json=payload)
    assert response.status_code == 400
    assert "must be integers" in response.get_json()["error"]
