import threading
import logging
import joblib
import pandas as pd
from typing import Dict, Any
from pathlib import Path

logger = logging.getLogger(__name__)

class TrafficPredictionModel:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super(TrafficPredictionModel, cls).__new__(cls)
                cls._instance._load_model()
        return cls._instance

    def _load_model(self):
        logger.info("Loading trained METR-LA model weights...")
        base_dir = Path(__file__).resolve().parent.parent
        model_path = base_dir / 'model' / 'weights' / 'traffic_baseline_model.pkl'
        
        try:
            self.model = joblib.load(model_path)
            self.model_loaded = True
            logger.info("Model loaded successfully.")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            self.model_loaded = False
            self.model = None

    def predict(self, sensor_id: int, hour: int, day_of_week: int) -> Dict[str, Any]:
        """
        Executes real inference using the trained pipeline.
        """
        if not self.model_loaded:
            raise RuntimeError("Model is not loaded.")
            
        input_data = pd.DataFrame([{
            'sensor_id': sensor_id,
            'hour': hour,
            'day_of_week': day_of_week
        }])
        
        prediction = self.model.predict(input_data)
        
        return {
            "sensor_id": sensor_id,
            "predicted_speed": float(prediction[0]),
            "confidence": 0.9  # Baseline metric
        }
