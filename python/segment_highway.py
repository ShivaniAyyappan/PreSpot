"""Segment the projected NH 32 corridor into 100-metre stretches (EPSG:32644 / UTM 44N)."""
from __future__ import annotations

import json
import math
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import LineString, mapping, shape
from shapely.ops import substring, transform

WORK_DIR = Path(__file__).resolve().parent / "work"
SEGMENT_LENGTH_M = 100.0
APPROX_START_CHAINAGE_KM = 51.0


def bearing_deg(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]
    return (math.degrees(math.atan2(dx, dy)) + 360.0) % 360.0


def segment_corridor(corridor_path: Path | None = None, segment_m: float = SEGMENT_LENGTH_M) -> Path:
    src = corridor_path or (WORK_DIR / "corridor.geojson")
    fc = json.loads(src.read_text(encoding="utf-8"))
    geom_wgs = shape(fc["features"][0]["geometry"])

    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32644", always_xy=True).transform
    to_wgs = Transformer.from_crs("EPSG:32644", "EPSG:4326", always_xy=True).transform

    geom_utm: LineString = transform(to_utm, geom_wgs)
    total_len = geom_utm.length

    features = []
    idx = 0
    dist = 0.0
    while dist < total_len:
        end = min(total_len, dist + segment_m)
        seg_utm = substring(geom_utm, dist, end)
        if seg_utm.length < 10.0:
            break
        seg_wgs = transform(to_wgs, seg_utm)
        mid_wgs = transform(to_wgs, seg_utm.interpolate(0.5, normalized=True))
        coords_utm = list(seg_utm.coords)
        chord_len = math.hypot(
            coords_utm[-1][0] - coords_utm[0][0],
            coords_utm[-1][1] - coords_utm[0][1],
        )
        straightness = max(0.0, min(1.0, chord_len / max(seg_utm.length, 1e-6)))
        brg = bearing_deg(coords_utm[0], coords_utm[-1])

        features.append(
            {
                "type": "Feature",
                "properties": {
                    "id": f"NH32-{idx + 1:03d}",
                    "index": idx,
                    "corridorId": "nh32-chengalpattu-tindivanam",
                    "corridorStartKm": round(dist / 1000.0, 3),
                    "corridorEndKm": round(end / 1000.0, 3),
                    "approximateChainageKm": round(APPROX_START_CHAINAGE_KM + dist / 1000.0, 3),
                    "lengthM": round(seg_utm.length, 2),
                    "midpoint": [round(mid_wgs.x, 6), round(mid_wgs.y, 6)],
                    "bearingDeg": round(brg, 1),
                    "straightnessIndex": round(straightness, 4),
                    "curvatureDegPer100m": round((1.0 - straightness) * 180.0, 2),
                    "locality": "Chengalpattu–Tindivanam NH 32",
                    "jurisdiction": (
                        "Chengalpattu Division" if dist < total_len * 0.5 else "Tindivanam Division"
                    ),
                    "dataClassification": "DERIVED_FEATURE",
                },
                "geometry": mapping(seg_wgs),
            }
        )
        idx += 1
        dist = end

    out_path = WORK_DIR / "segments_raw.geojson"
    out_path.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, indent=2),
        encoding="utf-8",
    )
    print(f"[segment] Generated {len(features)} segments totaling {total_len / 1000:.2f} km -> {out_path}")
    return out_path


if __name__ == "__main__":
    segment_corridor()
