"""Deterministic Python mirror of PreSpot's risk scoring formula.

Formula (provisional engineering hypothesis):
    Risk Score = 100 * (0.70 * E * S + 0.30 * C)

Never reads crash counts, blackspot records, or simulated telemetry.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

WORK_DIR = Path(__file__).resolve().parent / "work"


def clamp01(v: float) -> float:
    if not math.isfinite(v):
        return 0.0
    return max(0.0, min(1.0, v))


def proximity_score(dist_m: float | None, max_m: float) -> float | None:
    if dist_m is None or dist_m < 0:
        return None
    if dist_m >= max_m:
        return 0.0
    r = 1.0 - dist_m / max_m
    return clamp01(r * r * (3.0 - 2.0 * r))


def bounded_sat(val: float | None, scale: float) -> float | None:
    if val is None or val < 0:
        return None
    return clamp01(1.0 - math.exp(-val / scale))


def weighted_mean(items: list[tuple[float | None, float]]) -> tuple[float | None, float]:
    num = den = total_w = 0.0
    for val, w in items:
        total_w += w
        if val is not None and math.isfinite(val):
            num += clamp01(val) * w
            den += w
    cov = den / total_w if total_w > 0 else 0.0
    return (clamp01(num / den), cov) if den > 0 else (None, cov)


def compute_composite(e: float, s: float, c: float) -> float:
    return round(max(0.0, min(100.0, 100.0 * (0.70 * clamp01(e) * clamp01(s) + 0.30 * clamp01(c)))), 2)


def calculate_risk() -> Path:
    src = WORK_DIR / "segments_features.geojson"
    fc = json.loads(src.read_text(encoding="utf-8"))
    risk_scores = {}

    for feat in fc["features"]:
        f = feat["properties"]["features"]
        e, e_cov = weighted_mean(
            [
                (f.get("buildingDensityScore"), 0.30),
                (proximity_score(f.get("nearestSchoolM"), 350.0), 0.18),
                (proximity_score(f.get("nearestHospitalM"), 350.0), 0.12),
                (proximity_score(f.get("nearestBusStopM"), 250.0), 0.18),
                (bounded_sat(f.get("commercialCount100m"), 4.5), 0.12),
                (proximity_score(f.get("settlementProximityM"), 500.0), 0.10),
            ]
        )
        lane_norm = clamp01((f["laneCount"] - 1) / 5.0) if f.get("laneCount") is not None else None
        spd_norm = (
            clamp01((f["postedSpeedLimitKmh"] - 20) / 80.0)
            if f.get("postedSpeedLimitKmh") is not None
            else None
        )
        s, s_cov = weighted_mean(
            [
                (f.get("straightnessIndex"), 0.50),
                (lane_norm, 0.25),
                (spd_norm, 0.25),
            ]
        )
        c, c_cov = weighted_mean(
            [
                (bounded_sat(f.get("intersectionsWithin100m"), 1.1), 0.35),
                (bounded_sat(f.get("sideRoadsWithin100m"), 1.8), 0.25),
                (bounded_sat(f.get("medianOpenings"), 0.7), 0.15),
                (None, 0.25),
            ]
        )
        completeness = round((e_cov + s_cov + c_cov) / 3.0, 2)
        if completeness >= 0.45 and e is not None and s is not None and c is not None:
            overall = compute_composite(e, s, c)
        else:
            overall = None

        risk_scores[feat["properties"]["id"]] = {
            "overallScore": overall,
            "exposureScore": round(e, 3) if e is not None else None,
            "speedPotentialScore": round(s, 3) if s is not None else None,
            "conflictPotentialScore": round(c, 3) if c is not None else None,
            "dataCompleteness": completeness,
        }

    out_path = WORK_DIR / "risk-scores.json"
    out_path.write_text(json.dumps(risk_scores, indent=2), encoding="utf-8")
    print(f"[risk] Scored {len(risk_scores)} segments -> {out_path}")
    return out_path


if __name__ == "__main__":
    calculate_risk()
