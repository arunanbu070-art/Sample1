from flask import Flask
from flask_cors import CORS
from app.config import config_by_name
from app.extensions import db, migrate
import logging

logger = logging.getLogger(__name__)

def create_app(config_name='dev'):
    app = Flask(__name__)
    app.config.from_object(config_by_name[config_name])
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # Initialize extensions — gracefully handle missing DB
    try:
        db.init_app(app)
        migrate.init_app(app, db)
    except Exception as e:
        logger.warning(f"Database initialization failed (non-fatal): {e}")

    # Register blueprints
    from app.api.traffic import traffic_bp
    from app.api.prediction import prediction_bp
    
    app.register_blueprint(traffic_bp, url_prefix='/api/traffic')
    app.register_blueprint(prediction_bp, url_prefix='/api/v1')

    return app
