from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Edge
from app.schemas import TrafficPrediction, TrafficStatus, TrafficUpdate
from app.services.prediction import predictor
from app.services.traffic import congestion_label, record_traffic

router = APIRouter(prefix="/api/traffic", tags=["traffic"])


def _status(edge: Edge) -> TrafficStatus:
    return TrafficStatus(
        edge_id=edge.id, road=edge.name, congestion=edge.congestion,
        congestion_level=congestion_label(edge.congestion), updated_at=edge.updated_at,
    )


def _get_edge(db: Session, edge_id: int) -> Edge:
    edge = db.get(Edge, edge_id)
    if edge is None:
        raise HTTPException(status_code=404, detail=f"Edge {edge_id} not found")
    return edge


@router.get("", response_model=list[TrafficStatus])
def live_traffic(db: Session = Depends(get_db)):
    return [_status(e) for e in db.scalars(select(Edge).order_by(Edge.id))]


@router.post("/update", response_model=list[TrafficStatus])
def update_traffic(updates: list[TrafficUpdate], db: Session = Depends(get_db)):
    """Ingest live traffic readings (sensors, simulators or the AI pipeline).

    If only an average speed is given, congestion is derived from how far it
    falls below the speed limit.
    """
    edges = []
    for u in updates:
        edge = _get_edge(db, u.edge_id)
        congestion = u.congestion
        if congestion is None:
            congestion = round(min(max(1 - u.avg_speed_kmh / edge.speed_limit_kmh, 0.0), 1.0), 3)
        record_traffic(db, edge, congestion, u.avg_speed_kmh, u.observed_at)
        edges.append(edge)
    db.commit()
    return [_status(e) for e in edges]


@router.get("/predict/{edge_id}", response_model=TrafficPrediction)
def predict_traffic(edge_id: int, at: datetime | None = None, db: Session = Depends(get_db)):
    edge = _get_edge(db, edge_id)
    at = at or datetime.now(timezone.utc)
    value = round(predictor.predict(db, [edge], at)[edge.id], 3)
    return TrafficPrediction(edge_id=edge.id, at=at, predicted_congestion=value,
                             congestion_level=congestion_label(value))


@router.get("/{edge_id}", response_model=TrafficStatus)
def edge_traffic(edge_id: int, db: Session = Depends(get_db)):
    return _status(_get_edge(db, edge_id))
