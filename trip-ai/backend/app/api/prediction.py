from datetime import date as _date

from flask import Blueprint, jsonify, request

from app.services.prediction_service import MLServiceError, TrafficPredictionService as ML

prediction_bp = Blueprint("prediction", __name__)


@prediction_bp.errorhandler(MLServiceError)
def _ml_error(e: MLServiceError):
    return jsonify({"error": str(e)}), e.status


def _payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Invalid JSON payload. Content-Type must be application/json"}), 400)
    return data, None


@prediction_bp.post("/v1/predict")
@prediction_bp.post("/predict")
def predict():
    """Body: {road, date (YYYY-MM-DD), weather?, roadwork?, area?, time? (HH:MM, informational)}"""
    data, err = _payload()
    if err:
        return err
    missing = [f for f in ("road", "date") if not data.get(f)]
    if missing:
        return jsonify({"error": f"Missing required field: '{missing[0]}'"}), 400
    try:
        _date.fromisoformat(str(data["date"]))
    except ValueError:
        return jsonify({"error": "'date' must be in YYYY-MM-DD format"}), 400
    roadwork = data.get("roadwork", "No")
    if roadwork not in ("Yes", "No"):
        return jsonify({"error": "'roadwork' must be 'Yes' or 'No'"}), 400
    result = ML.predict(str(data["road"]), str(data["date"]), str(data.get("weather", "Clear")), roadwork)
    if data.get("area") and data["area"] != result["area"]:
        return jsonify({"error": f"'{data['road']}' is in '{result['area']}' in the dataset, not '{data['area']}'."}), 422
    result = dict(result)
    if data.get("time"):
        result["time_note"] = ("The dataset contains daily aggregates without time of day, so the selected time "
                               f"({data['time']}) does not change the prediction.")
    return jsonify(result)


@prediction_bp.post("/predict/what-if")
def what_if():
    data, err = _payload()
    if err:
        return err
    for f in ("road", "date", "traffic_volume"):
        if data.get(f) in (None, ""):
            return jsonify({"error": f"Missing required field: '{f}'"}), 400
    try:
        data["traffic_volume"] = float(data["traffic_volume"])
    except (TypeError, ValueError):
        return jsonify({"error": "'traffic_volume' must be a number"}), 400
    return jsonify(ML.what_if(data))


@prediction_bp.get("/model/metrics")
def metrics():
    return jsonify(ML.report())


@prediction_bp.get("/model/info")
def info():
    return jsonify(ML.info())


@prediction_bp.post("/model/train")
def train():
    return jsonify(ML.train()), 202
