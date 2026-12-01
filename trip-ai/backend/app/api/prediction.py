from flask import Blueprint, request, jsonify
from app.services.prediction_service import TrafficPredictionService
import logging

logger = logging.getLogger(__name__)

prediction_bp = Blueprint('prediction', __name__)

# The model is loaded into memory automatically when the blueprint is evaluated due to Singleton pattern
prediction_service = TrafficPredictionService()

@prediction_bp.route('/predict', methods=['POST'])
def predict_traffic():
    data = request.get_json()
    
    if not data:
        return jsonify({"error": "Invalid JSON payload. Content-Type must be application/json"}), 400
        
    # 1. Input Validation
    required_fields = ['sensor_id', 'hour', 'day_of_week']
    for field in required_fields:
        if field not in data:
            return jsonify({"error": f"Missing required field: '{field}'"}), 400
            
    # 2. Type Checking
    try:
        sensor_id = int(data['sensor_id'])
        hour = int(data['hour'])
        day_of_week = int(data['day_of_week'])
    except ValueError:
        return jsonify({"error": "Fields 'sensor_id', 'hour', and 'day_of_week' must be integers"}), 400
        
    # 3. Value Constraints
    if not (0 <= hour <= 23):
        return jsonify({"error": "'hour' must be between 0 and 23"}), 400
    if not (0 <= day_of_week <= 6):
        return jsonify({"error": "'day_of_week' must be between 0 and 6"}), 400

    # 4. Inference
    try:
        predicted_speed = prediction_service.predict(sensor_id, hour, day_of_week)
        # Ensure low latency output formatting
        return jsonify({
            "predicted_speed": round(predicted_speed, 2)
        }), 200
        
    except RuntimeError as e:
        logger.error(f"Model error: {e}")
        return jsonify({"error": "Internal model error. Model unavailable."}), 503
    except Exception as e:
        logger.error(f"Prediction failed: {e}")
        return jsonify({"error": "An unexpected error occurred during prediction"}), 500
