from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import Edge, TrafficReading


def record_traffic(
    db: Session, edge: Edge, congestion: float, avg_speed_kmh: float | None, observed_at: datetime | None
) -> TrafficReading:
    """Store a traffic observation and make it the edge's live congestion."""
    observed_at = observed_at or datetime.now(timezone.utc)
    reading = TrafficReading(
        edge_id=edge.id, congestion=congestion, avg_speed_kmh=avg_speed_kmh, observed_at=observed_at
    )
    edge.congestion = congestion
    edge.updated_at = observed_at
    db.add(reading)
    return reading


def congestion_label(congestion: float) -> str:
    if congestion < 0.3:
        return "low"
    if congestion < 0.6:
        return "moderate"
    if congestion < 0.85:
        return "heavy"
    return "severe"
