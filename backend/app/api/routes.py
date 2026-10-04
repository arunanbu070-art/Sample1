import time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import resolve_node
from app.database import get_db
from app.models import Edge, Node, RouteHistory
from app.routing.algorithms import ALGORITHMS, NoRouteError, RouteResult
from app.routing.graph import RoadGraph
from app.schemas import RouteComparison, RouteHistoryOut, RouteOut, RoutePoint, RouteRequest, RouteStep
from app.services.network import build_graph
from app.services.traffic import congestion_label

router = APIRouter(prefix="/api/routes", tags=["routing"])


def _run(graph: RoadGraph, algorithm: str, source: int, target: int, optimize_for: str) -> tuple[RouteResult, float]:
    start = time.perf_counter()
    try:
        result = ALGORITHMS[algorithm](graph, source, target, optimize_for)
    except NoRouteError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return result, (time.perf_counter() - start) * 1000


def _to_out(db: Session, result: RouteResult, compute_ms: float) -> RouteOut:
    nodes = {n.id: n for n in db.scalars(select(Node).where(Node.id.in_(result.nodes)))}
    names = {e.id: e.name for e in db.scalars(select(Edge).where(Edge.id.in_([e.id for e in result.edges])))}
    return RouteOut(
        algorithm=result.algorithm,
        optimize_for=result.optimize_for,
        distance_m=round(result.distance_m, 1),
        duration_s=round(result.duration_s, 1),
        nodes_explored=result.nodes_explored,
        compute_ms=round(compute_ms, 3),
        path=[RoutePoint(id=n, name=nodes[n].name, lat=nodes[n].lat, lon=nodes[n].lon) for n in result.nodes],
        steps=[
            RouteStep(
                edge_id=e.id,
                road=names.get(e.id, ""),
                from_node=nodes[e.source].name,
                to_node=nodes[e.target].name,
                distance_m=round(e.length_m, 1),
                duration_s=round(e.travel_time_s, 1),
                congestion=e.congestion,
                congestion_level=congestion_label(e.congestion),
            )
            for e in result.edges
        ],
    )


@router.post("/optimize", response_model=RouteOut)
def optimize_route(body: RouteRequest, db: Session = Depends(get_db)):
    """Best route between two nodes using live (or predicted) traffic."""
    source, target = resolve_node(db, body.source), resolve_node(db, body.target)
    graph = build_graph(db, body.departure_time)
    result, ms = _run(graph, body.algorithm, source.id, target.id, body.optimize_for)

    history = RouteHistory(
        user_id=body.user_id, source_id=source.id, target_id=target.id, algorithm=result.algorithm,
        optimize_for=result.optimize_for, path=result.nodes, distance_m=result.distance_m,
        duration_s=result.duration_s,
    )
    db.add(history)
    db.commit()

    out = _to_out(db, result, ms)
    out.history_id = history.id
    return out


@router.post("/compare", response_model=RouteComparison)
def compare_algorithms(body: RouteRequest, db: Session = Depends(get_db)):
    """Run Dijkstra and A* on the same request and compare their work."""
    source, target = resolve_node(db, body.source), resolve_node(db, body.target)
    graph = build_graph(db, body.departure_time)
    d, d_ms = _run(graph, "dijkstra", source.id, target.id, body.optimize_for)
    a, a_ms = _run(graph, "astar", source.id, target.id, body.optimize_for)
    return RouteComparison(
        dijkstra=_to_out(db, d, d_ms),
        astar=_to_out(db, a, a_ms),
        same_route=d.nodes == a.nodes,
        astar_nodes_saved=d.nodes_explored - a.nodes_explored,
    )


@router.get("/history", response_model=list[RouteHistoryOut])
def route_history(
    user_id: str | None = None,
    limit: int = Query(default=20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    query = select(RouteHistory).order_by(RouteHistory.id.desc()).limit(limit)
    if user_id:
        query = query.where(RouteHistory.user_id == user_id)
    return db.scalars(query).all()
