"""Independent validation script for verified blackspot GeoJSON records.

Refuses to compute recall metrics on PENDING_GEOCODING records.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
from shapely.geometry import Point, shape
from pyproj import Transformer

WORK_DIR = Path(__file__).resolve().parent / "work"


def validate_predictions(blackspots_path: Path, budget_pct: float = 15.0, tolerance_m: float = 250.0) -> dict:
    seg_fc = json.loads((WORK_DIR / "segments_features.geojson").read_text(encoding="utf-8"))
    scores = json.loads((WORK_DIR / "risk-scores.json").read_text(encoding="utf-8"))
    bs_fc = json.loads(blackspots_path.read_text(encoding="utf-8"))

    eligible_bs = [
        f
        for f in bs_fc.get("features", [])
        if f.get("properties", {}).get("eligibleForValidation") and f.get("geometry") is not None
    ]
    if not eligible_bs:
        result = {
            "status": "PENDING_VERIFIED_GEOMETRIES",
            "totalRecords": len(bs_fc.get("features", [])),
            "eligibleRecords": 0,
            "recall": None,
            "note": "No verified coordinates/polygons present. Recall intentionally withheld.",
        }
        print(json.dumps(result, indent=2))
        return result

    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32644", always_xy=True).transform
    scored_segs = [
        (f, scores[f["properties"]["id"]]["overallScore"])
        for f in seg_fc["features"]
        if scores.get(f["properties"]["id"], {}).get("overallScore") is not None
    ]
    scored_segs.sort(key=lambda item: item[1], reverse=True)
    total_m = sum(f["properties"]["lengthM"] for f, _ in scored_segs)
    target_m = total_m * (budget_pct / 100.0)

    selected = []
    acc = 0.0
    for f, _ in scored_segs:
        if acc >= target_m and selected:
            break
        selected.append(f)
        acc += f["properties"]["lengthM"]

    selected_geoms = [to_utm(*shape(f["geometry"]).centroid.coords[0]) for f in selected]
    captured = 0
    for bs in eligible_bs:
        bx, by = to_utm(*shape(bs["geometry"]).coords[0])
        bs_pt = Point(bx, by)
        if any(bs_pt.distance(Point(sx, sy)) <= tolerance_m for sx, sy in selected_geoms):
            captured += 1

    result = {
        "status": "EVALUATED",
        "budgetPercent": budget_pct,
        "toleranceM": tolerance_m,
        "eligibleRecords": len(eligible_bs),
        "capturedCount": captured,
        "recall": round(captured / len(eligible_bs), 3),
    }
    print(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python validate_predictions.py <verified_blackspots.geojson>")
    validate_predictions(Path(sys.argv[1]))
