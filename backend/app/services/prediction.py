"""Traffic prediction — the integration point for the AI & Traffic Intelligence team.

The backend asks a `TrafficPredictor` for the expected congestion on a road
segment at a given time. The default `HistoricalAveragePredictor` averages
past readings for the same weekday and hour. When the AI team ships a trained
scikit-learn model, set MARGA_TRAFFIC_MODEL_PATH to its joblib file and
`SklearnPredictor` is used instead.
"""

import logging
from datetime import datetime
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Edge, TrafficReading

logger = logging.getLogger(__name__)


class TrafficPredictor(Protocol):
    def predict(self, db: Session, edges: list[Edge], at: datetime) -> dict[int, float]:
        """Return predicted congestion (0..1) per edge id."""
        ...


class HistoricalAveragePredictor:
    """Baseline: mean congestion seen on the same weekday and hour, else current value."""

    def predict(self, db: Session, edges: list[Edge], at: datetime) -> dict[int, float]:
        if not edges:
            return {}
        readings = db.execute(
            select(TrafficReading.edge_id, TrafficReading.congestion, TrafficReading.observed_at).where(
                TrafficReading.edge_id.in_([e.id for e in edges])
            )
        ).all()
        buckets: dict[int, list[float]] = {}
        for edge_id, congestion, observed_at in readings:
            if observed_at.weekday() == at.weekday() and observed_at.hour == at.hour:
                buckets.setdefault(edge_id, []).append(congestion)
        return {
            e.id: (sum(buckets[e.id]) / len(buckets[e.id])) if e.id in buckets else e.congestion
            for e in edges
        }


class SklearnPredictor:
    """Wraps a scikit-learn regressor trained on
    [edge_id, hour, weekday, length_m, speed_limit_kmh] -> congestion."""

    def __init__(self, model_path: str):
        import joblib

        self.model = joblib.load(model_path)

    def predict(self, db: Session, edges: list[Edge], at: datetime) -> dict[int, float]:
        if not edges:
            return {}
        features = [[e.id, at.hour, at.weekday(), e.length_m, e.speed_limit_kmh] for e in edges]
        values = self.model.predict(features)
        return {e.id: float(min(max(v, 0.0), 1.0)) for e, v in zip(edges, values)}


def _load_predictor() -> TrafficPredictor:
    if settings.traffic_model_path:
        try:
            return SklearnPredictor(settings.traffic_model_path)
        except Exception:
            logger.exception("Could not load traffic model; falling back to historical averages")
    return HistoricalAveragePredictor()


predictor: TrafficPredictor = _load_predictor()
