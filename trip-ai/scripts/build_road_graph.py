"""
Build TRIP.AI's Bengaluru routing graph from real OpenStreetMap geometry.

Input  (one of):
  --source nominatim  backend/app/data/osm/raw_ways.json written by fetch_osm_roads.py (default)
  --source overpass   downloads every motorway…tertiary way in the Bengaluru
                      bounding box from the Overpass API (fuller network; needs
                      overpass-api.de to be reachable)

Output: backend/app/data/bengaluru_road_graph.json

How the graph is made
  * Every OSM way is a polyline of OSM nodes. Consecutive coordinates become
    edges whose length is the great-circle (haversine) distance between them,
    so every distance is measured from real geometry – none is invented.
  * Ways that cross at a junction share an OSM node, i.e. an identical
    coordinate. Coordinates are keyed at 7 decimal places (OSM's precision),
    which is how connectivity is recovered.
  * A way end that stops within 25 m of a node on a different way is joined
    to it by a flagged "connector" edge. These repair short junction links the
    name-based download misses; their count and length are reported.
  * Only the largest connected component is kept.
  * One-way tags are recorded on each edge but the router treats roads as
    two-way (see README limitations) because the arterial subset is too sparse
    to stay connected otherwise.

Data © OpenStreetMap contributors, ODbL 1.0.
"""
from __future__ import annotations

import argparse
import json
import math
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "backend" / "app" / "data"
RAW = DATA / "osm" / "raw_ways.json"
OUT = DATA / "bengaluru_road_graph.json"
BBOX = (12.80, 77.45, 13.12, 77.80)  # south, west, north, east


def haversine_m(a, b) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def load_nominatim() -> tuple[list[dict], dict]:
    raw = json.loads(RAW.read_text())
    return raw["ways"], {"source": raw["source"], "fetched_at": raw["fetched_at"], "license": raw["license"]}


def load_overpass() -> tuple[list[dict], dict]:
    import requests
    s, w, n, e = BBOX
    q = (f'[out:json][timeout:180];way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"]'
         f'({s},{w},{n},{e});out tags geom;')
    r = requests.post("https://overpass-api.de/api/interpreter", data={"data": q}, timeout=240,
                      headers={"User-Agent": "TRIP.AI-road-graph-builder/1.0"})
    r.raise_for_status()
    ways = [{"osm_id": el["id"], "name": el.get("tags", {}).get("name", ""),
             "highway": el["tags"]["highway"], "tags": el.get("tags", {}),
             "coords": [[p["lon"], p["lat"]] for p in el["geometry"]]}
            for el in r.json()["elements"] if el["type"] == "way" and "geometry" in el]
    return ways, {"source": "OpenStreetMap via Overpass API",
                  "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                  "license": "Data © OpenStreetMap contributors, ODbL 1.0"}


def key(c) -> str:
    return f"{c[1]:.7f},{c[0]:.7f}"


def build(ways: list[dict], bridge_m: float = 25.0) -> dict:
    # 1. Segment graph keyed by OSM coordinate
    adj: dict[str, dict[str, dict]] = defaultdict(dict)
    pos: dict[str, tuple[float, float]] = {}
    way_of: dict[str, set] = defaultdict(set)
    endpoints: list[str] = []
    for w in ways:
        cs = w["coords"]
        endpoints += [key(cs[0]), key(cs[-1])]
        for c in cs:
            way_of[key(c)].add(w["osm_id"])
        for a, b in zip(cs, cs[1:]):
            ka, kb = key(a), key(b)
            if ka == kb:
                continue
            pos[ka], pos[kb] = (a[1], a[0]), (b[1], b[0])
            seg = {"len": haversine_m(a, b), "way": w["osm_id"], "name": w["name"], "highway": w["highway"],
                   "oneway": w["tags"].get("oneway") == "yes", "bridge": False}
            if kb not in adj[ka] or adj[ka][kb]["len"] > seg["len"]:
                adj[ka][kb] = seg
                adj[kb][ka] = seg

    # 2. Bridge tiny gaps: a way end that stops within `bridge_m` metres of a
    #    node on a *different* way is joined to it. This repairs short junction
    #    links that the name-based download did not return. Bridges are flagged.
    cell = 0.0005  # ~55 m grid for neighbour search
    grid: dict[tuple, list[str]] = defaultdict(list)
    for k, (la, lo) in pos.items():
        grid[(int(la / cell), int(lo / cell))].append(k)
    bridges = 0
    for e in set(endpoints):
        if e not in pos or len(adj[e]) > 1:
            continue
        la, lo = pos[e]
        gi, gj = int(la / cell), int(lo / cell)
        best, bd = None, bridge_m
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for k in grid[(gi + di, gj + dj)]:
                    if k == e or k in adj[e] or way_of[k] & way_of[e]:
                        continue
                    d = haversine_m((lo, la), (pos[k][1], pos[k][0]))
                    if d < bd:
                        best, bd = k, d
        if best:
            seg = {"len": bd, "way": None, "name": "(connector)", "highway": "connector",
                   "oneway": False, "bridge": True}
            adj[e][best] = seg
            adj[best][e] = seg
            bridges += 1

    # 3. Keep the largest connected component
    seen, best_comp = set(), set()
    for start in list(adj):
        if start in seen:
            continue
        comp, stack = set(), [start]
        while stack:
            u = stack.pop()
            if u in comp:
                continue
            comp.add(u)
            stack.extend(v for v in adj[u] if v not in comp)
        seen |= comp
        if len(comp) > len(best_comp):
            best_comp = comp
    ids = {u: i for i, u in enumerate(sorted(best_comp))}
    nodes = [[round(pos[u][0], 7), round(pos[u][1], 7)] for u in sorted(best_comp)]
    edges, names, done = [], {}, set()
    for u in best_comp:
        for v, sg in adj[u].items():
            if (v, u) in done:
                continue
            done.add((u, v))
            nm = names.setdefault((sg["name"], sg["highway"]), len(names))
            edges.append([ids[u], ids[v], round(sg["len"], 1), nm, int(sg["oneway"]), int(sg["bridge"])])
    used_ways = {sg["way"] for u in best_comp for sg in adj[u].values() if sg["way"]}
    return {
        "format": "edges = [u, v, length_m, road_index, oneway_tag, is_bridge]",
        "nodes": nodes, "edges": edges,
        "roads": [{"name": n or "(unnamed)", "highway": h} for (n, h), _ in sorted(names.items(), key=lambda x: x[1])],
        "stats": {"raw_coordinate_nodes": len(adj), "nodes": len(nodes), "edges": len(edges),
                  "osm_ways_in_component": len(used_ways), "gap_bridges_added": bridges,
                  "bridge_threshold_m": bridge_m,
                  "bridged_length_km": round(sum(e[2] for e in edges if e[5]) / 1000, 2),
                  "total_length_km": round(sum(e[2] for e in edges) / 1000, 1)},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", choices=["nominatim", "overpass"], default="nominatim")
    a = ap.parse_args()
    ways, meta = load_nominatim() if a.source == "nominatim" else load_overpass()
    g = build(ways)
    g["meta"] = {**meta, "osm_ways": len(ways),
                 "note": "Subset of Bengaluru's major roads. Distances are measured from OSM geometry."}
    OUT.write_text(json.dumps(g, separators=(",", ":")))
    print(json.dumps(g["stats"], indent=2))
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
