from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Edge, Node
from app.routing.graph import haversine_m
from app.schemas import EdgeIn, EdgeOut, NodeIn, NodeOut

router = APIRouter(prefix="/api/network", tags=["road network"])


@router.get("/nodes", response_model=list[NodeOut])
def list_nodes(db: Session = Depends(get_db)):
    return db.scalars(select(Node).order_by(Node.id)).all()


@router.post("/nodes", response_model=NodeOut, status_code=status.HTTP_201_CREATED)
def create_node(body: NodeIn, db: Session = Depends(get_db)):
    node = Node(**body.model_dump())
    db.add(node)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Node '{body.name}' already exists")
    return node


@router.get("/edges", response_model=list[EdgeOut])
def list_edges(db: Session = Depends(get_db)):
    return db.scalars(select(Edge).order_by(Edge.id)).all()


@router.post("/edges", response_model=list[EdgeOut], status_code=status.HTTP_201_CREATED)
def create_edge(body: EdgeIn, db: Session = Depends(get_db)):
    source, target = db.get(Node, body.source_id), db.get(Node, body.target_id)
    if source is None or target is None:
        raise HTTPException(status_code=404, detail="Source or target node not found")
    if source.id == target.id:
        raise HTTPException(status_code=422, detail="An edge must connect two different nodes")

    straight = haversine_m(source.lat, source.lon, target.lat, target.lon)
    # A road can't be shorter than the straight line; this also keeps A* optimal.
    length = max(body.length_m or straight, straight)
    pairs = [(source, target), (target, source)] if body.bidirectional else [(source, target)]
    edges = [
        Edge(source_id=s.id, target_id=t.id, name=body.name, length_m=length,
             speed_limit_kmh=body.speed_limit_kmh, congestion=body.congestion)
        for s, t in pairs
    ]
    db.add_all(edges)
    db.commit()
    return edges


@router.get("/geojson")
def network_geojson(db: Session = Depends(get_db)):
    """The road network as GeoJSON, ready to drop onto the frontend map."""
    nodes = {n.id: n for n in db.scalars(select(Node))}
    features = [
        {
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": [
                [nodes[e.source_id].lon, nodes[e.source_id].lat],
                [nodes[e.target_id].lon, nodes[e.target_id].lat],
            ]},
            "properties": {"edge_id": e.id, "name": e.name, "congestion": e.congestion,
                           "speed_limit_kmh": e.speed_limit_kmh},
        }
        for e in db.scalars(select(Edge))
    ]
    return {"type": "FeatureCollection", "features": features}
