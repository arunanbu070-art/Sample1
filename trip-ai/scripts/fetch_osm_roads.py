"""
Fetch real OpenStreetMap road geometry for Bengaluru's major arterials.

Why Nominatim and not Overpass?
    Overpass is the usual way to download a road network, and
    `scripts/build_road_graph.py --source overpass` supports it. In environments
    where Overpass is unreachable, this script uses the public Nominatim search
    API instead: every result carries the full OSM way geometry
    (polygon_geojson=1) and its OSM tags (extratags=1). Ways that meet at a
    junction share the same OSM node, and therefore the same coordinate, which
    is what build_road_graph.py uses to recover connectivity.

The script only downloads the roads named in ROAD_QUERIES. The resulting graph
is therefore a *subset* of Bengaluru's network (major arterials), not every
street.

Usage policy: Nominatim allows at most 1 request/second and requires an
identifying User-Agent. This script sleeps 1.1 s between requests and caches
everything to backend/app/data/osm/raw_ways.json so it only needs to run once.

Data © OpenStreetMap contributors, ODbL 1.0.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "backend" / "app" / "data" / "osm" / "raw_ways.json"
URL = "https://nominatim.openstreetmap.org/search"
UA = "TRIP.AI-road-graph-builder/1.0 (educational traffic analytics project)"
# Bengaluru bounding box (lon_min, lat_max, lon_max, lat_min)
VIEWBOX = "77.45,13.12,77.80,12.80"
KEEP_TYPES = {
    "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
    "secondary", "secondary_link", "tertiary", "tertiary_link",
}

# Major arterials, chosen to cover and connect the 16 road/intersection
# names present in the Bengaluru dataset.
ROAD_QUERIES = [
    "Outer Ring Road", "Hosur Road", "Old Airport Road", "HAL Old Airport Road",
    "Old Madras Road", "Ballari Road", "Bellary Road", "Tumkur Road", "Mysore Road",
    "Bannerghatta Road", "Sarjapur Road", "Sarjapur Main Road", "Whitefield Main Road",
    "ITPL Main Road", "Varthur Road", "100 Feet Road Indiranagar",
    "Chinmaya Mission Hospital Road", "Mahatma Gandhi Road", "Residency Road",
    "Richmond Road", "Kanakapura Road", "Inner Ring Road", "Intermediate Ring Road",
    "80 Feet Road Koramangala", "Cubbon Road", "Queens Road", "Kasturba Road",
    "Lalbagh Road", "Kengal Hanumanthaiah Road", "JC Road", "Nrupathunga Road",
    "Seshadri Road", "Sankey Road", "CV Raman Road", "New BEL Road",
    "Dr Rajkumar Road", "West of Chord Road", "Magadi Road", "Sampige Road",
    "Hennur Main Road", "Thanisandra Main Road", "Marathahalli Bridge",
    "Kundalahalli Main Road", "Suranjan Das Road", "Hosur Road Elevated Expressway",
    "Silk Board Flyover", "Hebbal Flyover", "Yeshwanthpur Circle", "Trinity Circle",
    "South End Road", "Rashtreeya Vidyalaya Road", "Krumbigal Road",
    "Jayanagar 9th Main Road", "Jayanagar 11th Main Road", "Marenahalli Road",
    "Hosur Main Road", "Mahadevapura", "KR Puram Bridge", "Old Madras Road Flyover",
    "Domlur Flyover", "Airport Road", "Infantry Road", "Cunningham Road",
    "Bellary Road Flyover", "Mekhri Circle", "Palace Road", "Sadashivanagar",
    "Raja Ram Mohan Roy Road", "Brigade Road", "Lavelle Road", "Vittal Mallya Road",
    "Hosur Road Flyover", "Electronic City Flyover", "Neeladri Road",
    "Koramangala Inner Ring Road", "Sony World Junction", "Sarjapur Marathahalli Road",
    "ITPL Road", "Whitefield Road", "Hope Farm Junction", "Varthur Main Road",
    "Hebbal Ring Road", "Bellary Road Hebbal", "Mathikere Main Road", "Yeshwanthpur Main Road",
    "Tumkur Road Flyover", "Jalahalli Main Road", "Pipeline Road", "MS Ramaiah Road",
    "Airport Road Hebbal", "Kempapura Main Road", "Hennur Bagalur Road", "Banaswadi Main Road",
    "Ramamurthy Nagar Main Road", "Kasturi Nagar", "Tin Factory", "Hoodi Main Road",
    "Brookefield Main Road", "AECS Layout Main Road", "Kadugodi Main Road", "Channasandra Main Road",
    "Bellandur Main Road", "Haralur Road", "HSR Layout 27th Main", "Agara Main Road",
    "BTM Layout 100 Feet Road", "Jayadeva Flyover", "Bannerghatta Main Road",
    "Diagonal Road Jayanagar", "Kanakapura Main Road", "Ashoka Pillar Road",
    "Bull Temple Road", "Basavanagudi", "Hosur Road Bommanahalli", "Begur Road",
    "Hosa Road", "Electronic City Phase 1", "Infosys Avenue", "Shanthinagar Main Road",
    "Double Road Shanthinagar", "Hosur Road Adugodi", "Wilson Garden Main Road",
    "Ejipura Main Road", "Indiranagar Double Road", "Old Airport Road Domlur",
    "Murugeshpalya", "HAL 2nd Stage", "Jeevan Bhima Nagar Main Road", "Vimanapura",
    "Mysore Road Flyover", "Chord Road", "Basaveshwaranagar Main Road", "Rajajinagar Main Road",
    "Malleswaram 18th Cross", "Sankey Tank Road", "Bellary Road Sadashivanagar",
    "Race Course Road", "Seshadripuram Main Road", "Anand Rao Circle", "Gandhi Nagar",
    "Mission Road", "Hudson Circle", "Corporation Circle", "Kempegowda Road",
]


def fetch_query(session: requests.Session, q: str, max_pages: int) -> list[dict]:
    results: list[dict] = []
    exclude: list[str] = []
    for _ in range(max_pages):
        params = {
            "q": f"{q}, Bengaluru", "format": "jsonv2", "limit": 50,
            "polygon_geojson": 1, "extratags": 1, "viewbox": VIEWBOX, "bounded": 1,
        }
        if exclude:
            params["exclude_place_ids"] = ",".join(exclude)
        for attempt in range(4):
            try:
                r = session.get(URL, params=params, timeout=60)
                if r.status_code == 200:
                    break
                print(f"  HTTP {r.status_code}, retrying", file=sys.stderr)
            except requests.RequestException as exc:  # network hiccup
                print(f"  {exc}, retrying", file=sys.stderr)
            time.sleep(3 * (attempt + 1))
        else:
            break
        page = r.json()
        time.sleep(1.1)
        if not page:
            break
        new = [p for p in page if str(p["place_id"]) not in exclude]
        if not new:
            break
        exclude.extend(str(p["place_id"]) for p in page)
        results.extend(new)
        if len(exclude) > 600:  # keep the URL short (HTTP 414 otherwise)
            break
    return results


TILE_DEG = 0.04  # ~4.4 km tiles for the second, per-tile pass
CITY = (12.82, 77.46, 13.11, 77.79)  # south, west, north, east


def fetch_tile(session: requests.Session, q: str, tile: tuple[float, float, float, float], max_pages: int) -> list[dict]:
    """Page through one road name inside one small tile (keeps the exclusion list short)."""
    s, w, n, e = tile
    results, exclude = [], []
    for _ in range(max_pages):
        params = {"q": q, "format": "jsonv2", "limit": 50, "polygon_geojson": 1, "extratags": 1,
                  "viewbox": f"{w},{n},{e},{s}", "bounded": 1}
        if exclude:
            params["exclude_place_ids"] = ",".join(exclude)
        try:
            r = session.get(URL, params=params, timeout=60)
        except requests.RequestException:
            time.sleep(5)
            continue
        time.sleep(1.1)
        if r.status_code != 200:
            time.sleep(5)
            break
        page = r.json()
        if not page:
            break
        exclude.extend(str(p["place_id"]) for p in page)
        results.extend(page)
        if len(exclude) > 600:
            break
    return results


def tiled_pass(ways: dict, names: list[str], max_pages: int) -> None:
    """Second pass: for each major road name, query every tile it (or a neighbour tile) touches."""
    s = requests.Session()
    s.headers["User-Agent"] = UA
    lat0, lon0 = CITY[0], CITY[1]
    for k, name in enumerate(names, 1):
        cells = set()
        for wy in ways.values():
            if wy["name"] != name:
                continue
            for lon, lat in wy["coords"][:: max(1, len(wy["coords"]) // 4)]:
                i, j = int((lat - lat0) / TILE_DEG), int((lon - lon0) / TILE_DEG)
                cells |= {(i + di, j + dj) for di in (-1, 0, 1) for dj in (-1, 0, 1)}
        before = len(ways)
        for i, j in sorted(cells):
            tile = (lat0 + i * TILE_DEG, lon0 + j * TILE_DEG, lat0 + (i + 1) * TILE_DEG, lon0 + (j + 1) * TILE_DEG)
            for r in fetch_tile(s, name, tile, max_pages):
                gj = r.get("geojson", {})
                if (r.get("osm_type") == "way" and r.get("category") == "highway" and r.get("type") in KEEP_TYPES
                        and gj.get("type") == "LineString" and r["osm_id"] not in ways):
                    ways[r["osm_id"]] = {"osm_id": r["osm_id"], "name": r.get("name") or "", "highway": r["type"],
                                         "tags": r.get("extratags") or {}, "coords": gj["coordinates"]}
        print(f"[tiles {k}/{len(names)}] {name}: {len(cells)} tiles, +{len(ways) - before} ways (total {len(ways)})", flush=True)
        save(ways)


def save(ways: dict) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "OpenStreetMap via Nominatim search API",
        "license": "Data © OpenStreetMap contributors, ODbL 1.0",
        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "queries": ROAD_QUERIES, "ways": list(ways.values()),
    }))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-pages", type=int, default=6)
    ap.add_argument("--skip", type=int, default=0, help="skip the first N queries (resume)")
    ap.add_argument("--tiled", type=int, default=0, metavar="N",
                    help="only run the per-tile pass for the N most frequent road names already downloaded")
    args = ap.parse_args()

    ways: dict[int, dict] = {}
    if OUT.exists():
        ways = {w["osm_id"]: w for w in json.loads(OUT.read_text())["ways"]}
    if args.tiled:
        from collections import Counter
        names = [n for n, _ in Counter(w["name"] for w in ways.values() if w["name"]).most_common(args.tiled)]
        tiled_pass(ways, names, max_pages=25)
        return
    s = requests.Session()
    s.headers["User-Agent"] = UA
    for i, q in enumerate(ROAD_QUERIES, 1):
        if i <= args.skip:
            continue
        res = fetch_query(s, q, args.max_pages)
        added = 0
        for r in res:
            gj = r.get("geojson", {})
            if r.get("osm_type") != "way" or r.get("category") != "highway":
                continue
            if r.get("type") not in KEEP_TYPES or gj.get("type") != "LineString":
                continue
            if r["osm_id"] in ways:
                continue
            ways[r["osm_id"]] = {
                "osm_id": r["osm_id"], "name": r.get("name") or "", "highway": r["type"],
                "tags": r.get("extratags") or {}, "coords": gj["coordinates"],
            }
            added += 1
        print(f"[{i}/{len(ROAD_QUERIES)}] {q}: {len(res)} results, {added} new ways (total {len(ways)})", flush=True)
        save(ways)


if __name__ == "__main__":
    main()
