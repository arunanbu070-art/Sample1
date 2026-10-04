"""Sample road network so the API is usable before real map data is imported."""

import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Edge, Node, TrafficReading
from app.routing.graph import haversine_m

GRID_SIZE = 5
ORIGIN_LAT, ORIGIN_LON = 12.9716, 77.5946  # city centre
STEP_DEG = 0.009  # ~1 km between intersections
ROWS = "ABCDE"


def seed_sample_network(db: Session) -> bool:
    """Create a 5x5 grid of two-way roads with some traffic history. Returns False if data exists."""
    if db.scalar(select(func.count()).select_from(Node)):
        return False

    rng = random.Random(42)
    nodes: dict[tuple[int, int], Node] = {}
    for r in range(GRID_SIZE):
        for c in range(GRID_SIZE):
            node = Node(name=f"{ROWS[r]}{c + 1}", lat=ORIGIN_LAT + r * STEP_DEG, lon=ORIGIN_LON + c * STEP_DEG)
            db.add(node)
            nodes[(r, c)] = node
    db.flush()

    edges: list[Edge] = []

    def connect(a: Node, b: Node, road: str, speed: float) -> None:
        length = haversine_m(a.lat, a.lon, b.lat, b.lon) * rng.uniform(1.0, 1.25)  # roads aren't straight
        congestion = round(rng.uniform(0.0, 0.7), 2)
        for s, t in ((a, b), (b, a)):
            edges.append(Edge(source_id=s.id, target_id=t.id, name=road, length_m=round(length, 1),
                              speed_limit_kmh=speed, congestion=congestion))

    for r in range(GRID_SIZE):
        for c in range(GRID_SIZE):
            if c + 1 < GRID_SIZE:
                connect(nodes[(r, c)], nodes[(r, c + 1)], f"{ROWS[r]} Street", 60 if r == 2 else 40)
            if r + 1 < GRID_SIZE:
                connect(nodes[(r, c)], nodes[(r + 1, c)], f"Avenue {c + 1}", 60 if c == 2 else 40)
    db.add_all(edges)
    db.flush()

    # A week of hourly history with rush-hour peaks, for the predictor.
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    for hours_ago in range(0, 24 * 7, 3):
        t = now - timedelta(hours=hours_ago)
        rush = 0.4 if t.hour in (8, 9, 17, 18, 19) else 0.0
        for e in edges:
            level = min(1.0, max(0.0, e.congestion * 0.6 + rush + rng.uniform(-0.1, 0.1)))
            db.add(TrafficReading(edge_id=e.id, congestion=round(level, 2), observed_at=t))

    db.commit()
    return True
