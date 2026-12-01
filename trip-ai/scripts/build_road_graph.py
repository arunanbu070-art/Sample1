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


LINK_DETOUR = 1.3


def _components(adj) -> list[set]:
    seen, out = set(), []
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
        out.append(comp)
    return out


def build(ways: list[dict], bridge_m: float = 25.0, link_max_m: float = 0.0, link_min_nodes: int = 60,
          infer_junctions: bool = True, end_link_m: float = 0.0) -> dict:
    # 1. Segment graph keyed by OSM coordinate
    adj: dict[str, dict[str, dict]] = defaultdict(dict)
    pos: dict[str, tuple[float, float]] = {}
    way_of: dict[str, set] = defaultdict(set)
    endpoints: list[str] = []
    tags_of = {w["osm_id"]: (w.get("tags") or {}) for w in ways}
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

    # 2a. Inferred junctions. Nominatim returns simplified way geometry, so two
    #     roads that cross at grade often share no coordinate. Where two
    #     segments of different ways geometrically cross, and neither way is
    #     tagged bridge/tunnel/layer (grade-separated), the nearest vertices
    #     of the two segments are joined. Its length runs through the actual
    #     crossing point, so distances stay measured from OSM geometry.
    junctions = 0
    if infer_junctions:
        def grade_sep(wid) -> bool:
            t = tags_of.get(wid, {})
            return any(t.get(k) not in (None, "no", "0") for k in ("bridge", "tunnel", "layer"))
        segs = [(ka, kb, sg["way"]) for ka, nb in adj.items() for kb, sg in nb.items()
                if ka < kb and sg["way"] is not None and not grade_sep(sg["way"])]
        sc = 0.002
        sgrid: dict[tuple, list[int]] = defaultdict(list)
        for i, (ka, kb, _) in enumerate(segs):
            (la1, lo1), (la2, lo2) = pos[ka], pos[kb]
            for gi in range(int(min(la1, la2) / sc), int(max(la1, la2) / sc) + 1):
                for gj in range(int(min(lo1, lo2) / sc), int(max(lo1, lo2) / sc) + 1):
                    sgrid[(gi, gj)].append(i)
        tested = set()
        for cell_items in sgrid.values():
            for x in range(len(cell_items)):
                for y in range(x + 1, len(cell_items)):
                    i, j = cell_items[x], cell_items[y]
                    if segs[i][2] == segs[j][2] or (i, j) in tested:
                        continue
                    tested.add((i, j))
                    a, b_, c, d = (pos[segs[i][0]], pos[segs[i][1]], pos[segs[j][0]], pos[segs[j][1]])
                    den = (b_[0] - a[0]) * (d[1] - c[1]) - (b_[1] - a[1]) * (d[0] - c[0])
                    if abs(den) < 1e-14:
                        continue
                    t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den
                    u = ((c[0] - a[0]) * (b_[1] - a[1]) - (c[1] - a[1]) * (b_[0] - a[0])) / den
                    if not (0 <= t <= 1 and 0 <= u <= 1):
                        continue
                    X = (a[0] + t * (b_[0] - a[0]), a[1] + t * (b_[1] - a[1]))
                    def near(k1, k2):
                        d1 = haversine_m((X[1], X[0]), (pos[k1][1], pos[k1][0]))
                        d2 = haversine_m((X[1], X[0]), (pos[k2][1], pos[k2][0]))
                        return (k1, d1) if d1 <= d2 else (k2, d2)
                    (p1, d1), (p2, d2) = near(*segs[i][:2]), near(*segs[j][:2])
                    if p1 == p2 or p2 in adj[p1]:
                        continue
                    seg = {"len": d1 + d2, "way": None, "name": "(connector)", "highway": "connector",
                           "oneway": False, "bridge": True}
                    adj[p1][p2] = seg
                    adj[p2][p1] = seg
                    junctions += 1

    # 2b. Link fragments. The name-based download leaves some road pieces
    #     (e.g. Bellary Road / Hebbal) disconnected because the side streets
    #     joining them were never fetched. Fragments with >= `link_min_nodes`
    #     nodes are joined to the growing main network through their closest
    #     node pair if that gap is <= `link_max_m`. These links are NOT real
    #     OSM roads: they are flagged (is_bridge = 2), named "(approximate
    #     link)", and costed at straight-line distance x LINK_DETOUR so a
    #     route never treats them as shorter than a real street would be.
    links = 0
    if end_link_m > 0:
        # Dead ends of downloaded ways usually continue on a street that was
        # not downloaded; join each one to the nearest node of another way
        # within `end_link_m` (approximate link, same flag and detour factor).
        ec = 0.003
        egrid: dict[tuple, list[str]] = defaultdict(list)
        for k, (la, lo) in pos.items():
            egrid[(int(la / ec), int(lo / ec))].append(k)
        r_cells = int(end_link_m / 330) + 1
        for e in sorted(set(endpoints)):
            if e not in pos or len(adj[e]) > 1:
                continue
            la, lo = pos[e]
            gi, gj = int(la / ec), int(lo / ec)
            best, bd = None, end_link_m
            for di in range(-r_cells, r_cells + 1):
                for dj in range(-r_cells, r_cells + 1):
                    for k in egrid.get((gi + di, gj + dj), ()):
                        if k == e or k in adj[e] or way_of[k] & way_of[e]:
                            continue
                        d = haversine_m((lo, la), (pos[k][1], pos[k][0]))
                        if d < bd:
                            best, bd = k, d
            if best:
                seg = {"len": bd * LINK_DETOUR, "way": None, "name": "(approximate link)",
                       "highway": "connector", "oneway": False, "bridge": 2}
                adj[e][best] = seg
                adj[best][e] = seg
                links += 1
    if link_max_m > 0:
        comps = _components(adj)
        comps.sort(key=len, reverse=True)
        main = set(comps[0])
        rest = [c for c in comps[1:] if len(c) >= link_min_nodes]
        lgrid: dict[tuple, list[str]] = defaultdict(list)
        lc = 0.005  # ~550 m cells
        def add_to_grid(keys):
            for k in keys:
                lgrid[(int(pos[k][0] / lc), int(pos[k][1] / lc))].append(k)
        add_to_grid(main)
        reach = int(link_max_m / 550) + 1
        changed = True
        while changed and rest:
            changed = False
            for c in sorted(rest, key=len, reverse=True):
                best, bd = None, link_max_m
                for k in list(c)[:: max(1, len(c) // 400)]:
                    la, lo = pos[k]
                    gi, gj = int(la / lc), int(lo / lc)
                    for di in range(-reach, reach + 1):
                        for dj in range(-reach, reach + 1):
                            for m in lgrid.get((gi + di, gj + dj), ()):
                                d = haversine_m((lo, la), (pos[m][1], pos[m][0]))
                                if d < bd:
                                    best, bd = (k, m), d
                if best:
                    k, m = best
                    seg = {"len": bd * LINK_DETOUR, "way": None, "name": "(approximate link)",
                           "highway": "connector", "oneway": False, "bridge": 2}
                    adj[k][m] = seg
                    adj[m][k] = seg
                    main |= c
                    add_to_grid(c)
                    rest.remove(c)
                    links += 1
                    changed = True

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
            edges.append([ids[u], ids[v], round(sg["len"], 1), nm, int(sg["oneway"]), int(sg["bridge"])])  # 0 road, 1 gap connector, 2 approximate link
    used_ways = {sg["way"] for u in best_comp for sg in adj[u].values() if sg["way"]}
    return {
        "format": "edges = [u, v, length_m, road_index, oneway_tag, is_bridge]",
        "nodes": nodes, "edges": edges,
        "roads": [{"name": n or "(unnamed)", "highway": h} for (n, h), _ in sorted(names.items(), key=lambda x: x[1])],
        "stats": {"raw_coordinate_nodes": len(adj), "nodes": len(nodes), "edges": len(edges),
                  "osm_ways_in_component": len(used_ways), "gap_bridges_added": bridges, "approximate_links_added": links, "inferred_junctions": junctions,
                  "approximate_link_max_m": link_max_m, "dead_end_link_max_m": end_link_m,
                  "approximate_link_km": round(sum(e[2] for e in edges if e[5] == 2) / 1000, 2),
                  "bridge_threshold_m": bridge_m,
                  "bridged_length_km": round(sum(e[2] for e in edges if e[5] == 1) / 1000, 2),
                  "total_length_km": round(sum(e[2] for e in edges) / 1000, 1)},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", choices=["nominatim", "overpass"], default="nominatim")
    ap.add_argument("--bridge-m", type=float, default=25.0,
                    help="join a dangling way end to another way within this many metres (flagged edge)")
    ap.add_argument("--link-max-m", type=float, default=0.0,
                    help="join disconnected fragments to the main network across gaps up to this many metres "
                         "(flagged approximate links, 0 = off)")
    ap.add_argument("--end-link-m", type=float, default=0.0,
                    help="join dead ends to another way within this many metres (flagged approximate links)")
    a = ap.parse_args()
    ways, meta = load_nominatim() if a.source == "nominatim" else load_overpass()
    g = build(ways, bridge_m=a.bridge_m, link_max_m=a.link_max_m, end_link_m=a.end_link_m)
    g["meta"] = {**meta, "osm_ways": len(ways),
                 "note": "Subset of Bengaluru's major roads. Distances are measured from OSM geometry."}
    OUT.write_text(json.dumps(g, separators=(",", ":")))
    print(json.dumps(g["stats"], indent=2))
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
