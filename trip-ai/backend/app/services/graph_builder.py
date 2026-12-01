"""
Loads TRIP.AI's Bengaluru road graph (built from OpenStreetMap geometry by
scripts/build_road_graph.py) and snaps the dataset's geocoded locations to it.

The old METR-LA sensor graph is gone: its nodes were Los Angeles freeway
sensors and its "distances" were inverse correlation weights, so it could not
be relabelled as Bengaluru.
"""
from __future__ import annotations

import json
import logging
import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

logger = logging.getLogger(__name__)
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
GRAPH_PATH = DATA_DIR / "bengaluru_road_graph.json"
LOCATIONS_PATH = DATA_DIR / "locations.json"
EARTH_R = 6371008.8


def haversine_m(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    h = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_R * np.arcsin(np.sqrt(h))


@dataclass
class RoadGraph:
    nodes: np.ndarray                      # (N, 2) lat, lon
    edges: np.ndarray                      # (E, 6) u, v, length_m, road_idx, oneway_tag, is_bridge
    roads: list[dict]
    meta: dict
    stats: dict
    adjacency: list[list[tuple[int, int]]] = field(default_factory=list)  # node -> [(neighbour, edge_idx)]
    midpoints: np.ndarray | None = None

    @classmethod
    def load(cls, path: Path = GRAPH_PATH) -> "RoadGraph":
        raw = json.loads(path.read_text())
        g = cls(nodes=np.asarray(raw["nodes"], dtype=float), edges=np.asarray(raw["edges"], dtype=float),
                roads=raw["roads"], meta=raw.get("meta", {}), stats=raw.get("stats", {}))
        g.adjacency = [[] for _ in range(len(g.nodes))]
        for i, (u, v, *_r) in enumerate(g.edges):
            g.adjacency[int(u)].append((int(v), i))
            g.adjacency[int(v)].append((int(u), i))
        u, v = g.edges[:, 0].astype(int), g.edges[:, 1].astype(int)
        g.midpoints = (g.nodes[u] + g.nodes[v]) / 2
        logger.info("Road graph loaded: %d nodes, %d edges", len(g.nodes), len(g.edges))
        return g

    def nearest_node(self, lat: float, lon: float) -> tuple[int, float]:
        d = haversine_m(lat, lon, self.nodes[:, 0], self.nodes[:, 1])
        i = int(np.argmin(d))
        return i, float(d[i])

    def road_name(self, edge_idx: int) -> str:
        return self.roads[int(self.edges[edge_idx, 3])]["name"]


def load_locations() -> dict:
    if not LOCATIONS_PATH.exists():
        return {"roads": [], "areas": {}}
    return json.loads(LOCATIONS_PATH.read_text())


def graph_available() -> bool:
    if not GRAPH_PATH.exists():
        return False
    try:
        return len(json.loads(GRAPH_PATH.read_text()).get("nodes", [])) > 50
    except (OSError, ValueError):
        return False


def straight_line_km(a: dict, b: dict) -> float:
    return float(haversine_m(a["lat"], a["lon"], b["lat"], b["lon"])) / 1000 if a and b else math.nan
