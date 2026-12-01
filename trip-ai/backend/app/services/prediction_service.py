"""
HTTP client for the FastAPI ML service.

The backend never invents a prediction: if the ML service is unreachable the
caller gets an MLServiceError and decides how to degrade (e.g. the route
planner falls back to clearly-labelled historical averages).
"""
from __future__ import annotations

import logging
from functools import lru_cache

import requests
from flask import current_app, has_app_context

logger = logging.getLogger(__name__)


class MLServiceError(RuntimeError):
    def __init__(self, message: str, status: int = 503):
        super().__init__(message)
        self.status = status


def _url() -> str:
    return current_app.config["ML_SERVICE_URL"] if has_app_context() else "http://localhost:8000"


def _timeout() -> float:
    return current_app.config["ML_TIMEOUT_SECONDS"] if has_app_context() else 10.0


def _call(method: str, path: str, **kw):
    try:
        r = requests.request(method, f"{_url()}{path}", timeout=kw.pop("timeout", _timeout()), **kw)
    except requests.RequestException as exc:
        logger.warning("ML service unreachable: %s", exc)
        raise MLServiceError(f"The TRIP.AI ML service is not reachable at {_url()}. Start it with "
                             "`cd ml_service && uvicorn app:app --port 8000`.") from exc
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail", r.text)
        except ValueError:
            detail = r.text
        raise MLServiceError(str(detail), r.status_code)
    return r.json()


class TrafficPredictionService:
    @staticmethod
    @lru_cache(maxsize=4096)
    def _predict_cached(url: str, road: str, date: str, weather: str, roadwork: str) -> tuple:
        # Cache key includes the URL; the value is stored as a tuple of items to stay hashable-safe.
        data = _call("GET", "/predict", params={"road": road, "date": date, "weather": weather, "roadwork": roadwork})
        return tuple(data.items())

    @classmethod
    def predict(cls, road: str, date: str, weather: str = "Clear", roadwork: str = "No") -> dict:
        return dict(cls._predict_cached(_url(), road, date, weather, roadwork))

    @staticmethod
    def predict_batch(items: list[dict]) -> list[dict]:
        return _call("POST", "/predict/batch", json={"items": items}, timeout=30)["results"]

    @staticmethod
    def what_if(payload: dict) -> dict:
        return _call("POST", "/predict/what-if", json=payload)

    @staticmethod
    def report() -> dict:
        return _call("GET", "/model/report")

    @staticmethod
    def info() -> dict:
        return _call("GET", "/model/info")

    @staticmethod
    def train() -> dict:
        TrafficPredictionService._predict_cached.cache_clear()
        return _call("POST", "/model/train")

    @staticmethod
    def health() -> dict:
        try:
            return _call("GET", "/health", timeout=3)
        except MLServiceError as e:
            return {"status": "unreachable", "model_loaded": False, "error": str(e)}

    @classmethod
    def clear_cache(cls):
        cls._predict_cached.cache_clear()
