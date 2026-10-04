from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Node(Base):
    """An intersection or point of interest in the road network."""

    __tablename__ = "nodes"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)


class Edge(Base):
    """A directed road segment between two nodes."""

    __tablename__ = "edges"

    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("nodes.id"), index=True)
    target_id: Mapped[int] = mapped_column(ForeignKey("nodes.id"), index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    length_m: Mapped[float] = mapped_column(Float)
    speed_limit_kmh: Mapped[float] = mapped_column(Float, default=50.0)
    # Latest observed congestion: 0.0 = free flow, 1.0 = gridlock
    congestion: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    source: Mapped[Node] = relationship(foreign_keys=[source_id])
    target: Mapped[Node] = relationship(foreign_keys=[target_id])


class TrafficReading(Base):
    """Historical traffic observation, used by the AI team for training/prediction."""

    __tablename__ = "traffic_readings"

    id: Mapped[int] = mapped_column(primary_key=True)
    edge_id: Mapped[int] = mapped_column(ForeignKey("edges.id"), index=True)
    congestion: Mapped[float] = mapped_column(Float)
    avg_speed_kmh: Mapped[float | None] = mapped_column(Float, nullable=True)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class RouteHistory(Base):
    """Every route the API has computed, for analytics and user history."""

    __tablename__ = "route_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("nodes.id"))
    target_id: Mapped[int] = mapped_column(ForeignKey("nodes.id"))
    algorithm: Mapped[str] = mapped_column(String(20))
    optimize_for: Mapped[str] = mapped_column(String(20))
    path: Mapped[list] = mapped_column(JSON)
    distance_m: Mapped[float] = mapped_column(Float)
    duration_s: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
