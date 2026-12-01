"""
Geocode the dataset's road/intersection names with OpenStreetMap Nominatim.

The Bengaluru dataset has no coordinates. To show its 16 roads/intersections on
a map, each "<Road>, <Area>, Bengaluru" pair is searched on Nominatim (one
request per second, cached). The first hit inside the Bengaluru bounding box
is kept together with its OSM id and display name so the match can be
checked.

These coordinates are APPROXIMATE: for a long road such as "Hosur Road",
Nominatim returns a point on one OSM way of that road, not "the" location the
dataset measured. The website labels every marker as approximate.

Output: backend/app/data/locations.json
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
CLEAN = ROOT / "dataset" / "processed" / "bengaluru_traffic_clean.csv"
OUT = ROOT / "backend" / "app" / "data" / "locations.json"
URL = "https://nominatim.openstreetmap.org/search"
UA = "TRIP.AI-geocoder/1.0 (educational traffic analytics project)"
VIEWBOX = "77.45,13.12,77.80,12.80"

# Extra spellings tried in order when the plain "<road>, <area>" query fails.
ALIASES = {
    "100 Feet Road": ["100 Feet Road, Indiranagar"],
    "CMH Road": ["Chinmaya Mission Hospital Road, Indiranagar"],
    "Ballari Road": ["Bellary Road, Hebbal"],
    "Jayanagar 4th Block": ["4th Block, Jayanagar"],
    "Sony World Junction": ["Sony World Signal, Koramangala", "Koramangala 80 Feet Road"],
    "Anil Kumble Circle": ["Anil Kumble Circle, Mahatma Gandhi Road"],
    "ITPL Main Road": ["ITPL Main Road, Whitefield"],
    "Marathahalli Bridge": ["Marathahalli Bridge", "Marathahalli"],
    "Electronic City": ["Electronic City Phase 1"],
    "Yeshwanthpur Circle": ["Yeshwantpur Circle", "Yeshwanthpur Junction", "Yeshwanthpur Main Road, Yeshwanthpur"],
}


def search(s: requests.Session, q: str):
    r = s.get(URL, params={"q": f"{q}, Bengaluru", "format": "jsonv2", "limit": 1,
                           "viewbox": VIEWBOX, "bounded": 1}, timeout=60)
    time.sleep(1.1)
    r.raise_for_status()
    res = r.json()
    return res[0] if res else None


def main() -> None:
    import sys
    only = set(sys.argv[1:])  # optional: re-geocode just these road names, keep the rest
    if only and OUT.exists():
        prev = json.loads(OUT.read_text())
        s = requests.Session()
        s.headers["User-Agent"] = UA
        for r in prev["roads"]:
            if r["road"] not in only:
                continue
            for q in [f"{r['road']}, {r['area']}", *ALIASES.get(r["road"], [])]:
                hit = search(s, q)
                if hit:
                    r.update(geocoded=True, lat=float(hit["lat"]), lon=float(hit["lon"]), query=q,
                             osm=f"{hit['osm_type']}/{hit['osm_id']}", osm_class=f"{hit['category']}/{hit['type']}",
                             display_name=hit["display_name"])
                    break
            print(r["road"], "->", r.get("display_name"))
        OUT.write_text(json.dumps(prev, indent=2))
        return
    df = pd.read_csv(CLEAN)
    pairs = df[["area", "road"]].drop_duplicates().sort_values(["area", "road"]).to_records(index=False)
    s = requests.Session()
    s.headers["User-Agent"] = UA
    areas, roads = {}, []
    for area in sorted(df["area"].unique()):
        hit = None
        for q in [area, *ALIASES.get(area, [])]:
            hit = search(s, q)
            if hit:
                break
        areas[area] = None if not hit else {
            "lat": float(hit["lat"]), "lon": float(hit["lon"]), "query": q,
            "osm": f"{hit['osm_type']}/{hit['osm_id']}", "display_name": hit["display_name"]}
        print("area", area, "->", areas[area] and areas[area]["display_name"][:70])
    for area, road in pairs:
        hit, used = None, None
        for q in [f"{road}, {area}", *ALIASES.get(road, []), road]:
            hit = search(s, q)
            if hit:
                used = q
                break
        roads.append({"area": area, "road": road, "geocoded": bool(hit),
                      **({"lat": float(hit["lat"]), "lon": float(hit["lon"]), "query": used,
                          "osm": f"{hit['osm_type']}/{hit['osm_id']}", "osm_class": f"{hit['category']}/{hit['type']}",
                          "display_name": hit["display_name"]} if hit else {})})
        print("road", road, "->", hit and hit["display_name"][:70])
    OUT.write_text(json.dumps({
        "source": "OpenStreetMap Nominatim search API", "license": "Data © OpenStreetMap contributors, ODbL 1.0",
        "geocoded_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "precision": "approximate – one representative OSM point per name, not the dataset's measurement point",
        "areas": areas, "roads": roads}, indent=2))
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
