import logging
import os
import threading

import requests

from flask import Flask, jsonify
from flask_cors import CORS

from app.config import config_by_name

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")


def _wake_ml_service(url: str) -> None:
    """On free hosting the ML service sleeps when idle. Ping it in the background
    as soon as the backend starts, so both wake up together."""
    def ping():
        try:
            requests.get(f"{url}/health", timeout=120)
        except requests.RequestException as exc:
            logging.getLogger(__name__).warning("Could not wake the ML service: %s", exc)

    threading.Thread(target=ping, daemon=True).start()


def create_app(config_name: str = "dev") -> Flask:
    app = Flask(__name__)
    app.config.from_object(config_by_name.get(config_name, config_by_name["dev"]))
    app.json.sort_keys = False
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})

    from app.api.analytics import analytics_bp
    from app.api.dataset import dataset_bp
    from app.api.prediction import prediction_bp
    from app.api.signals import signals_bp
    from app.api.traffic import traffic_bp

    app.register_blueprint(dataset_bp, url_prefix="/api/dataset")
    app.register_blueprint(analytics_bp, url_prefix="/api")
    app.register_blueprint(traffic_bp, url_prefix="/api/traffic")
    app.register_blueprint(prediction_bp, url_prefix="/api")
    app.register_blueprint(signals_bp, url_prefix="/api/signals")

    @app.get("/api/ping")
    def ping():
        """Cheap liveness check for the host (does not call the ML service)."""
        return jsonify({"status": "ok"})

    if os.getenv("WAKE_ML_ON_START", "false").lower() == "true":
        _wake_ml_service(app.config["ML_SERVICE_URL"])

    @app.get("/api/health")
    def health():
        from app.services.prediction_service import TrafficPredictionService
        from app.services.traffic_service import graph_status
        return jsonify({"status": "ok", "service": "TRIP.AI backend",
                        "ml_service": TrafficPredictionService.health(), "road_graph": graph_status()})

    @app.errorhandler(404)
    def not_found(_e):
        return jsonify({"error": "Endpoint not found"}), 404

    @app.errorhandler(405)
    def bad_method(_e):
        return jsonify({"error": "Method not allowed"}), 405

    @app.errorhandler(500)
    def server_error(_e):
        return jsonify({"error": "Internal server error"}), 500

    return app
