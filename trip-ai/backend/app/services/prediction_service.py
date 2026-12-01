import logging
import requests
from flask import current_app
from functools import lru_cache

logger = logging.getLogger(__name__)

class TrafficPredictionService:
    """
    Service client for communicating with the isolated ML Microservice.
    Implements an LRU cache to minimize network calls during graph traversals.
    """
    
    @lru_cache(maxsize=10000)
    def predict(self, sensor_id: int, hour: int, day_of_week: int) -> float:
        """
        Executes inference by calling the standalone ML service via HTTP.
        Results are cached in-memory.
        """
        try:
            # We fetch URL from config, defaulting to the localhost FastAPI endpoint
            # Since we are not in app context during some tests, we fall back gracefully
            try:
                ml_url = current_app.config.get('ML_SERVICE_URL', 'http://localhost:8000')
            except RuntimeError:
                ml_url = 'http://localhost:8000'
                
            response = requests.get(
                f"{ml_url}/predict", 
                params={"sensor_id": sensor_id, "hour": hour, "day_of_week": day_of_week},
                timeout=2.0
            )
            
            if response.status_code == 200:
                data = response.json()
                return float(data.get("predicted_speed", 30.0))
            else:
                logger.warning(f"ML Service returned {response.status_code}. Using fallback speed.")
                return 30.0
                
        except Exception as e:
            logger.error(f"Failed to reach ML service: {e}")
            # Fallback for routing resilience
            return 30.0

    def clear_cache(self):
        """Allows programmatic clearing of the LRU cache if needed."""
        self.predict.cache_clear()
