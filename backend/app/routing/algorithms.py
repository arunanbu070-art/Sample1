"""Shortest-path algorithms over a RoadGraph.

Both algorithms minimise either distance ("distance") or congestion-aware
travel time ("time"). A* uses the straight-line distance as an admissible
heuristic (divided by the network's top speed when optimising for time),
so it always returns the same optimal cost as Dijkstra while usually
exploring fewer nodes.
"""

import heapq
import itertools
from collections.abc import Callable
from dataclasses import dataclass

from app.routing.graph import GraphEdge, RoadGraph

OPTIMIZE_TARGETS = ("time", "distance")


class NoRouteError(Exception):
    pass


@dataclass
class RouteResult:
    algorithm: str
    optimize_for: str
    nodes: list[int]
    edges: list[GraphEdge]
    distance_m: float
    duration_s: float
    nodes_explored: int


def _edge_cost(optimize_for: str) -> Callable[[GraphEdge], float]:
    if optimize_for == "distance":
        return lambda e: e.length_m
    if optimize_for == "time":
        return lambda e: e.travel_time_s
    raise ValueError(f"optimize_for must be one of {OPTIMIZE_TARGETS}")


def _search(
    graph: RoadGraph,
    source: int,
    target: int,
    optimize_for: str,
    heuristic: Callable[[int], float],
    algorithm: str,
) -> RouteResult:
    if source not in graph.coords or target not in graph.coords:
        raise NoRouteError("Unknown source or target node")

    cost = _edge_cost(optimize_for)
    tie = itertools.count()  # stable ordering for equal priorities
    best: dict[int, float] = {source: 0.0}
    came_from: dict[int, GraphEdge] = {}
    visited: set[int] = set()
    queue: list[tuple[float, int, int]] = [(heuristic(source), next(tie), source)]

    while queue:
        _, _, node = heapq.heappop(queue)
        if node in visited:
            continue
        visited.add(node)
        if node == target:
            break
        for edge in graph.neighbors(node):
            if edge.target in visited:
                continue
            new_cost = best[node] + cost(edge)
            if new_cost < best.get(edge.target, float("inf")):
                best[edge.target] = new_cost
                came_from[edge.target] = edge
                heapq.heappush(queue, (new_cost + heuristic(edge.target), next(tie), edge.target))

    if target not in visited:
        raise NoRouteError(f"No route from node {source} to node {target}")

    edges: list[GraphEdge] = []
    node = target
    while node != source:
        edge = came_from[node]
        edges.append(edge)
        node = edge.source
    edges.reverse()

    return RouteResult(
        algorithm=algorithm,
        optimize_for=optimize_for,
        nodes=[source] + [e.target for e in edges],
        edges=edges,
        distance_m=sum(e.length_m for e in edges),
        duration_s=sum(e.travel_time_s for e in edges),
        nodes_explored=len(visited),
    )


def dijkstra(graph: RoadGraph, source: int, target: int, optimize_for: str = "time") -> RouteResult:
    return _search(graph, source, target, optimize_for, lambda _n: 0.0, "dijkstra")


def astar(graph: RoadGraph, source: int, target: int, optimize_for: str = "time") -> RouteResult:
    if optimize_for == "distance":
        heuristic = lambda n: graph.straight_line_m(n, target)  # noqa: E731
    else:
        top_speed_ms = graph.max_speed_kmh / 3.6
        heuristic = lambda n: graph.straight_line_m(n, target) / top_speed_ms  # noqa: E731
    return _search(graph, source, target, optimize_for, heuristic, "astar")


ALGORITHMS = {"dijkstra": dijkstra, "astar": astar}
