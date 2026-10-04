from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Algorithm = Literal["dijkstra", "astar"]
OptimizeFor = Literal["time", "distance"]


class NodeIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class NodeOut(NodeIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class EdgeIn(BaseModel):
    source_id: int
    target_id: int
    name: str = ""
    length_m: float | None = Field(default=None, gt=0, description="Defaults to the straight-line distance")
    speed_limit_kmh: float = Field(default=50.0, gt=0, le=200)
    congestion: float = Field(default=0.0, ge=0, le=1)
    bidirectional: bool = True


class EdgeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    source_id: int
    target_id: int
    name: str
    length_m: float
    speed_limit_kmh: float
    congestion: float
    updated_at: datetime


class RouteRequest(BaseModel):
    source: int | str = Field(description="Start node id or name")
    target: int | str = Field(description="Destination node id or name")
    algorithm: Algorithm = "astar"
    optimize_for: OptimizeFor = "time"
    departure_time: datetime | None = Field(
        default=None, description="Plan using predicted traffic at this time instead of live traffic"
    )
    user_id: str | None = None


class RouteStep(BaseModel):
    edge_id: int
    road: str
    from_node: str
    to_node: str
    distance_m: float
    duration_s: float
    congestion: float
    congestion_level: str


class RoutePoint(BaseModel):
    id: int
    name: str
    lat: float
    lon: float


class RouteOut(BaseModel):
    algorithm: Algorithm
    optimize_for: OptimizeFor
    distance_m: float
    duration_s: float
    nodes_explored: int
    compute_ms: float
    path: list[RoutePoint]
    steps: list[RouteStep]
    history_id: int | None = None


class RouteComparison(BaseModel):
    dijkstra: RouteOut
    astar: RouteOut
    same_route: bool
    astar_nodes_saved: int


class RouteHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: str | None
    source_id: int
    target_id: int
    algorithm: str
    optimize_for: str
    path: list[int]
    distance_m: float
    duration_s: float
    created_at: datetime


class TrafficUpdate(BaseModel):
    edge_id: int
    congestion: float | None = Field(default=None, ge=0, le=1)
    avg_speed_kmh: float | None = Field(default=None, ge=0)
    observed_at: datetime | None = None

    @model_validator(mode="after")
    def need_a_measurement(self) -> "TrafficUpdate":
        if self.congestion is None and self.avg_speed_kmh is None:
            raise ValueError("Provide congestion or avg_speed_kmh")
        return self


class TrafficStatus(BaseModel):
    edge_id: int
    road: str
    congestion: float
    congestion_level: str
    updated_at: datetime


class TrafficPrediction(BaseModel):
    edge_id: int
    at: datetime
    predicted_congestion: float
    congestion_level: str
