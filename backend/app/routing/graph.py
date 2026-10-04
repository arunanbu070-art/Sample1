import math
from dataclasses import dataclass, field

EARTH_RADIUS_M = 6_371_000.0
# Travel time multiplier at full congestion (1.0): a gridlocked road is 4x slower.
MAX_CONGESTION_SLOWDOWN = 3.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two lat/lon points."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def travel_time_s(length_m: float, speed_limit_kmh: float, congestion: float) -> float:
    """Expected travel time over a segment given its congestion level (0..1)."""
    congestion = min(max(congestion, 0.0), 1.0)
    free_flow_s = length_m / (speed_limit_kmh / 3.6)
    return free_flow_s * (1 + MAX_CONGESTION_SLOWDOWN * congestion)


@dataclass(frozen=True)
class GraphEdge:
    id: int
    source: int
    target: int
    length_m: float
    speed_limit_kmh: float
    congestion: float

    @property
    def travel_time_s(self) -> float:
        return travel_time_s(self.length_m, self.speed_limit_kmh, self.congestion)


@dataclass
class RoadGraph:
    """In-memory directed road graph used by the routing algorithms."""

    coords: dict[int, tuple[float, float]] = field(default_factory=dict)
    adjacency: dict[int, list[GraphEdge]] = field(default_factory=dict)

    def add_node(self, node_id: int, lat: float, lon: float) -> None:
        self.coords[node_id] = (lat, lon)
        self.adjacency.setdefault(node_id, [])

    def add_edge(self, edge: GraphEdge) -> None:
        self.adjacency.setdefault(edge.source, []).append(edge)

    def neighbors(self, node_id: int) -> list[GraphEdge]:
        return self.adjacency.get(node_id, [])

    @property
    def max_speed_kmh(self) -> float:
        speeds = [e.speed_limit_kmh for edges in self.adjacency.values() for e in edges]
        return max(speeds, default=50.0)

    def straight_line_m(self, a: int, b: int) -> float:
        return haversine_m(*self.coords[a], *self.coords[b])
