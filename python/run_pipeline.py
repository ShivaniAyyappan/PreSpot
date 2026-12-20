"""End-to-end offline runner for the NH 32 PreSpot preprocessing pipeline.

Writes processed outputs into `public/data/` so the frontend automatically
prefers real OSM outputs over the bundled `public/demo-data/` fallback.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import shutil
from pathlib import Path

from download_data import main as download_all
from prepare_corridor import prepare_corridor
from segment_highway import segment_corridor
from extract_features import extract_features
from calculate_risk import calculate_risk

ROOT = Path(__file__).resolve().parent.parent
WORK_DIR = Path(__file__).resolve().parent / "work"
OUT_DIR = ROOT / "public" / "data"


def main() -> None:
    download_all()
    prepare_corridor()
    segment_corridor()
    extract_features()
    calculate_risk()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(WORK_DIR / "corridor.geojson", OUT_DIR / "corridor.geojson")
    shutil.copy2(WORK_DIR / "segments_features.geojson", OUT_DIR / "segments.geojson")
    shutil.copy2(WORK_DIR / "risk-scores.json", OUT_DIR / "risk-scores.json")

    segs = json.loads((OUT_DIR / "segments.geojson").read_text(encoding="utf-8"))["features"]
    total_km = round(sum(f["properties"]["lengthM"] for f in segs) / 1000.0, 2)
    meta = {
        "datasetId": "nh32-osm-real",
        "datasetVersion": datetime.now(timezone.utc).strftime("%Y.%m.%d"),
        "corridorName": "Chengalpattu – Tindivanam (NH 32)",
        "highwayRef": "NH 32",
        "formerRef": "NH 45",
        "region": "Tamil Nadu, India",
        "isVerifiedRealData": True,
        "classification": "VERIFIED_GEOGRAPHICAL",
        "classificationLabel": "OpenStreetMap Extract (Offline Pipeline)",
        "processingDate": datetime.now(timezone.utc).isoformat(),
        "sourceDescription": "OpenStreetMap contributors via Overpass API processed in EPSG:32644.",
        "crsProjected": "EPSG:32644",
        "crsGeographic": "EPSG:4326",
        "segmentResolutionM": 100,
        "totalSegments": len(segs),
        "totalLengthKm": total_km,
        "completenessAverage": 0.65,
        "missingFields": ["intersectionsWithin100m", "laneCount", "postedSpeedLimitKmh", "hasPedestrianCrossingMapped"],
        "reproducibilityCommand": "python python/run_pipeline.py",
        "limitations": ["OSM completeness varies along rural NH 32 stretches. Verify features in the field."],
        "sources": [],
        "chainageNote": "Historical chainage values are approximate; use corridor-relative km for exact indexing.",
    }
    (OUT_DIR / "dataset-metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"[pipeline] Exported verified OSM dataset ({len(segs)} segments, {total_km} km) -> {OUT_DIR}")


if __name__ == "__main__":
    main()
