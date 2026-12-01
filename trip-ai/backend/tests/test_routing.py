"""Dijkstra engine tests on a small hand-made graph (test fixture, not Bengaluru data)."""
import numpy as np
import pytest

from app.services.routing_engine import RouteOptimizer

# 0 --1-- 1 --1-- 3
#  \             /
#   ----5---- 2 -1
EDGES = [(0, 1, 1.0), (1, 3, 1.0), (0, 2, 5.0), (2, 3, 1.0)]


def make():
    adj = [[] for _ in range(4)]
    for i, (u, v, _) in enumerate(EDGES):
        adj[u].append((v, i))
        adj[v].append((u, i))
    return RouteOptimizer(adj, 4), np.array([e[2] for e in EDGES])


def test_shortest_path_by_length():
    opt, cost = make()
    nodes, edges, total = opt.dijkstra(0, 3, cost)
    assert nodes == [0, 1, 3]
    assert edges == [0, 1]
    assert total == pytest.approx(2.0)


def test_cost_changes_route():
    opt, cost = make()
    cost = cost.copy()
    cost[1] = 100  # make 1->3 very expensive (e.g. congested)
    nodes, _, total = opt.dijkstra(0, 3, cost)
    assert nodes == [0, 2, 3]
    assert total == pytest.approx(6.0)


def test_unreachable_returns_empty():
    adj = [[], []]
    opt = RouteOptimizer(adj, 2)
    nodes, edges, total = opt.dijkstra(0, 1, np.array([]))
    assert nodes == [] and edges == [] and total == float("inf")


def test_invalid_node_raises():
    opt, cost = make()
    with pytest.raises(ValueError):
        opt.dijkstra(0, 9, cost)


def test_alternatives_are_distinct():
    opt, cost = make()
    routes = opt.alternatives(0, 3, cost, k=2, lengths=cost)
    assert len(routes) == 2
    assert routes[0][0] != routes[1][0]
