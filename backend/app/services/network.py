from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Edge, Node
from app.routing.graph import GraphEdge, RoadGraph
from app.services.prediction import predictor


def build_graph(db: Session, departure_time: datetime | None = None) -> RoadGraph:
    """Load the road network from the database.

    With no departure time, edges carry their live congestion. With one, the
    congestion comes from the traffic predictor for that time.
    """
    nodes = db.scalars(select(Node)).all()
    edges = db.scalars(select(Edge)).all()
    congestion = (
        predictor.predict(db, list(edges), departure_time)
        if departure_time
        else {e.id: e.congestion for e in edges}
    )

    graph = RoadGraph()
    for n in nodes:
        graph.add_node(n.id, n.lat, n.lon)
    for e in edges:
        graph.add_edge(
            GraphEdge(
                id=e.id,
                source=e.source_id,
                target=e.target_id,
                length_m=e.length_m,
                speed_limit_kmh=e.speed_limit_kmh,
                congestion=congestion[e.id],
            )
        )
    return graph
