"""
Dijkstra route optimisation over the Bengaluru road graph.

Strategies (edge cost):
  shortest      – edge length (metres, measured from OSM geometry)
  fastest       – estimated travel time = length / estimated speed
  least_traffic – estimated travel time × (1 + estimated congestion / 100),
                  i.e. the "Lower Congestion Route": it accepts a slower or
                  longer path to stay off roads predicted to be congested.

Alternatives use the penalty method: after a route is found its edges are made
40% more expensive and the search is repeated, keeping results that differ
enough from those already found.
"""
from __future__ import annotations

import heapq
from typing import Callable, Sequence

import numpy as np

STRATEGIES = ("fastest", "shortest", "least_traffic")
STRATEGY_LABELS = {"fastest": "Fastest Route", "shortest": "Shortest Route", "least_traffic": "Lower Congestion Route"}


class RouteOptimizer:
    def __init__(self, adjacency: Sequence[Sequence[tuple[int, int]]], n_nodes: int):
        self.adjacency = adjacency
        self.n = n_nodes

    def dijkstra(self, start: int, end: int, edge_cost: np.ndarray | Callable[[int], float]) -> tuple[list[int], list[int], float]:
        """Return (node_path, edge_path, total_cost). Empty paths if unreachable."""
        if not (0 <= start < self.n and 0 <= end < self.n):
            raise ValueError("Start or end node is not in the graph.")
        cost = edge_cost if callable(edge_cost) else edge_cost.__getitem__
        dist = {start: 0.0}
        prev: dict[int, tuple[int, int]] = {}
        pq = [(0.0, start)]
        done = set()
        while pq:
            d, u = heapq.heappop(pq)
            if u in done:
                continue
            if u == end:
                break
            done.add(u)
            for v, e in self.adjacency[u]:
                if v in done:
                    continue
                nd = d + float(cost(e))
                if nd < dist.get(v, float("inf")):
                    dist[v] = nd
                    prev[v] = (u, e)
                    heapq.heappush(pq, (nd, v))
        if end not in dist:
            return [], [], float("inf")
        nodes, edges, cur = [end], [], end
        while cur != start:
            p, e = prev[cur]
            nodes.append(p)
            edges.append(e)
            cur = p
        return nodes[::-1], edges[::-1], dist[end]

    def alternatives(self, start: int, end: int, base_cost: np.ndarray, k: int = 3, penalty: float = 1.4,
                     lengths: np.ndarray | None = None, max_overlap: float = 0.8) -> list[tuple[list[int], list[int]]]:
        """Up to k distinct routes using the penalty method."""
        cost = base_cost.astype(float).copy()
        routes: list[tuple[list[int], list[int]]] = []
        lengths = lengths if lengths is not None else np.ones_like(cost)
        for _ in range(k * 3):
            nodes, edges, c = self.dijkstra(start, end, cost)
            if not edges:
                break
            es = set(edges)
            total = lengths[edges].sum()
            distinct = all(lengths[list(es & set(r[1]))].sum() / max(total, 1e-9) <= max_overlap for r in routes)
            if distinct:
                routes.append((nodes, edges))
                if len(routes) == k:
                    break
            cost[edges] *= penalty
        return routes
