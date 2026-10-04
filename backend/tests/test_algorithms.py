import random

import pytest

from app.routing.algorithms import NoRouteError, astar, dijkstra
from app.routing.graph import GraphEdge, RoadGraph, haversine_m


def make_grid(size: int = 6, seed: int = 1) -> RoadGraph:
    rng = random.Random(seed)
    g = RoadGraph()
    ids = {}
    for r in range(size):
        for c in range(size):
            ids[(r, c)] = r * size + c
            g.add_node(ids[(r, c)], 12.97 + r * 0.009, 77.59 + c * 0.009)
    eid = 0
    for (r, c), a in ids.items():
        for dr, dc in ((0, 1), (1, 0)):
            if (r + dr, c + dc) not in ids:
                continue
            b = ids[(r + dr, c + dc)]
            length = g.straight_line_m(a, b) * rng.uniform(1.0, 1.3)
            speed, cong = rng.choice([30, 40, 60]), rng.uniform(0, 1)
            for s, t in ((a, b), (b, a)):
                eid += 1
                g.add_edge(GraphEdge(eid, s, t, length, speed, cong))
    return g


@pytest.mark.parametrize("optimize_for", ["time", "distance"])
def test_astar_matches_dijkstra_cost(optimize_for):
    g = make_grid()
    for seed in range(20):
        rng = random.Random(seed)
        s, t = rng.sample(sorted(g.coords), 2)
        d = dijkstra(g, s, t, optimize_for)
        a = astar(g, s, t, optimize_for)
        key = "duration_s" if optimize_for == "time" else "distance_m"
        assert getattr(a, key) == pytest.approx(getattr(d, key))
        assert a.nodes[0] == s and a.nodes[-1] == t
        assert a.nodes_explored <= d.nodes_explored


def test_avoids_congested_road():
    g = RoadGraph()
    g.add_node(1, 0.0, 0.0)
    g.add_node(2, 0.0, 0.01)
    g.add_node(3, 0.005, 0.005)
    direct = haversine_m(0, 0, 0, 0.01)
    g.add_edge(GraphEdge(1, 1, 2, direct, 50, congestion=1.0))  # jammed short road
    g.add_edge(GraphEdge(2, 1, 3, direct * 0.75, 50, congestion=0.0))
    g.add_edge(GraphEdge(3, 3, 2, direct * 0.75, 50, congestion=0.0))
    assert dijkstra(g, 1, 2, "time").nodes == [1, 3, 2]
    assert dijkstra(g, 1, 2, "distance").nodes == [1, 2]


def test_no_route():
    g = RoadGraph()
    g.add_node(1, 0, 0)
    g.add_node(2, 1, 1)
    with pytest.raises(NoRouteError):
        astar(g, 1, 2)
