"""Download OpenStreetMap extracts for the Chengalpattu - Tindivanam NH 32 corridor.

Uses the public Overpass API (no API key required). Outputs raw JSON files
into `python/raw/` for deterministic offline processing.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
import requests

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
RAW_DIR = Path(__file__).resolve().parent / "raw"

# Bounding box covering Chengalpattu (12.69N, 79.98E) to Tindivanam (12.23N, 79.65E)
BBOX = (12.20, 79.60, 12.73, 80.03)  # (south, west, north, east)

QUERIES = {
    "highway_nh32": f"""
        [out:json][timeout:120];
        way["highway"~"trunk|primary"]["ref"~"NH 32|NH32|NH 45|NH45"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
        out body geom;
    """,
    "side_roads": f"""
        [out:json][timeout:120];
        way["highway"~"secondary|tertiary|unclassified|residential|service"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
        out body geom;
    """,
    "buildings": f"""
        [out:json][timeout:180];
        way["building"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
        out body geom;
    """,
    "pois": f"""
        [out:json][timeout:120];
        (
          nwr["amenity"~"school|college|hospital|clinic"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
          nwr["highway"="bus_stop"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
          nwr["shop"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
          nwr["place"~"town|village|hamlet|suburb"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
        );
        out center tags;
    """,
}


def fetch_query(name: str, query: str) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RAW_DIR / f"{name}.json"
    print(f"[download] Fetching {name} from Overpass API...")
    resp = requests.post(OVERPASS_URL, data={"data": query}, timeout=200)
    resp.raise_for_status()
    payload = resp.json()
    out_path.write_text(json.dumps(payload), encoding="utf-8")
    print(f"[download] Saved {len(payload.get('elements', []))} elements -> {out_path}")
    return out_path


def main() -> None:
    targets = sys.argv[1:] or list(QUERIES.keys())
    for key in targets:
        if key not in QUERIES:
            raise SystemExit(f"Unknown query target: {key}")
        fetch_query(key, QUERIES[key])


if __name__ == "__main__":
    main()
