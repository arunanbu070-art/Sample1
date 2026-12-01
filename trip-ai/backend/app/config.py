import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # trip-ai/


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me")
    ML_SERVICE_URL = os.getenv("ML_SERVICE_URL", "http://localhost:8000")
    ML_TIMEOUT_SECONDS = float(os.getenv("ML_TIMEOUT_SECONDS", "10"))
    CLEAN_DATASET = Path(os.getenv("TRIPAI_DATASET", BASE_DIR / "dataset" / "processed" / "bengaluru_traffic_clean.csv"))
    RAW_DATASET_DIR = BASE_DIR / "dataset" / "raw"
    QUALITY_REPORT = BASE_DIR / "dataset" / "processed" / "data_quality_report.json"
    DATA_DIR = Path(__file__).resolve().parent / "data"
    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")]


class DevelopmentConfig(Config):
    DEBUG = True


class ProductionConfig(Config):
    DEBUG = False


class TestingConfig(Config):
    TESTING = True


config_by_name = dict(dev=DevelopmentConfig, prod=ProductionConfig, test=TestingConfig)
