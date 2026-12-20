"""Merge raw Overpass NH 32 carriageway ways into a clean ordered corridor LineString."""
from __future__ import annotations

import json
from pathlib import Path
from shapely.geometry import LineString, mapping
from shapely.ops import linemerge, unary_union

RAW_DIR = Path(__file__).resolve().parent / "raw"
WORK_DIR = Path(__file__).resolve().parent / "work"


def prepare_corridor(raw_highway_path: Path | None = None) -> Path:
    src = raw_highway_path or (RAW_DIR / "highway_nh32.json")
    if not src.exists():
        raise FileNotFoundError(
            f"Missing raw highway extract at {src}. Run download_data.py first."
        )
    data = json.loads(src.read_text(encoding="utf-8"))
    lines: list[LineString] = []
    tags_sample: list[dict] = []

    for el in data.get("elements", []):
        geom = el.get("geometry")
        if not geom or len(geom) < 2:
            continue
        coords = [(pt["lon"], pt["lat"]) for pt in geom]
        lines.append(LineString(coords))
        tags_sample.append(el.get("tags", {}))

    if not lines:
        raise RuntimeError("No valid highway geometries found in highway_nh32.json.")

    merged = linemerge(unary_union(lines))
    if merged.geom_type == "MultiLineString":
        # Pick the primary longest continuous backbone for single-corridor demo ordering
        corridor_line = max(merged.geoms, key=lambda g: g.length)
    else:
        corridor_line = merged

    # Ensure North-to-South ordering (Chengalpattu -> Tindivanam)
    coords = list(corridor_line.coords)
    if coords[0][1] < coords[-1][1]:
        corridor_line = LineString(list(reversed(coords)))

    WORK_DIR.mkdir(parents=True, exist_ok=True)
    out_path = WORK_DIR / "corridor.geojson"
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "corridorId": "nh32-chengalpattu-tindivanam",
                    "highwayRef": "NH 32",
                    "formerRef": "NH 45",
                    "rawWayCount": len(lines),
                    "classification": "VERIFIED_GEOGRAPHICAL",
                },
                "geometry": mapping(corridor_line),
            }
        ],
    }
    out_path.write_text(json.dumps(fc, indent=2), encoding="utf-8")
    print(f"[prepare] Wrote merged corridor LineString ({len(corridor_line.coords)} vertices) -> {out_path}")
    return out_path


if __name__ == "__main__":
    prepare_corridor()
