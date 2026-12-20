"""Extract strictly observable geographical exposure & conflict features per 100m segment.

Important honesty rules:
- Missing OSM tags (e.g., pedestrian crossings) stay `None` (never defaulted to False/absent).
- Never reads accident history or official blackspot files.
"""
from __future__ import annotations

import json
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import Point, Polygon, shape
from shapely.ops import transform
from shapely.strtree import STRtree

RAW_DIR = Path(__file__).resolve().parent / "raw"
WORK_DIR = Path(__file__).resolve().parent / "work"


def _load_elements(name: str) -> list[dict]:
    path = RAW_DIR / f"{name}.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8")).get("elements", [])


def extract_features() -> Path:
    seg_path = WORK_DIR / "segments_raw.geojson"
    seg_fc = json.loads(seg_path.read_text(encoding="utf-8"))
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32644", always_xy=True).transform

    # Buildings
    bldg_geoms = []
    bldg_areas = []
    for el in _load_elements("buildings"):
        geom = el.get("geometry")
        if not geom or len(geom) < 3:
            continue
        ring = [(p["lon"], p["lat"]) for p in geom]
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        poly_wgs = Polygon(ring)
        if not poly_wgs.is_valid:
            continue
        poly_utm = transform(to_utm, poly_wgs)
        bldg_geoms.append(poly_utm)
        bldg_areas.append(poly_utm.area)
    bldg_tree = STRtree(bldg_geoms) if bldg_geoms else None

    # POIs
    schools, hospitals, bus_stops, shops, settlements = [], [], [], [], []
    for el in _load_elements("pois"):
        tags = el.get("tags", {})
        lon = el.get("lon") or el.get("center", {}).get("lon")
        lat = el.get("lat") or el.get("center", {}).get("lat")
        if lon is None or lat is None:
            continue
        pt = transform(to_utm, Point(lon, lat))
        amenity = tags.get("amenity", "")
        if amenity in {"school", "college"}:
            schools.append(pt)
        if amenity in {"hospital", "clinic"}:
            hospitals.append(pt)
        if tags.get("highway") == "bus_stop":
            bus_stops.append(pt)
        if "shop" in tags:
            shops.append(pt)
        if "place" in tags:
            settlements.append((pt, tags.get("name", "Settlement")))

    def nearest_m(tree: STRtree | None, items: list, geom) -> float | None:
        if not tree or not items:
            return None
        idx = tree.nearest(geom)
        return round(float(geom.distance(items[idx])), 1)

    school_tree = STRtree(schools) if schools else None
    hosp_tree = STRtree(hospitals) if hospitals else None
    bus_tree = STRtree(bus_stops) if bus_stops else None
    shop_tree = STRtree(shops) if shops else None
    settle_pts = [s[0] for s in settlements]
    settle_tree = STRtree(settle_pts) if settle_pts else None

    enriched = []
    for feat in seg_fc["features"]:
        seg_utm = transform(to_utm, shape(feat["geometry"]))
        buf50 = seg_utm.buffer(50)
        buf100 = seg_utm.buffer(100)
        buf150 = seg_utm.buffer(150)
        buf250 = seg_utm.buffer(250)

        b50 = len(bldg_tree.query(buf50, predicate="intersects")) if bldg_tree else None
        b100_idx = bldg_tree.query(buf100, predicate="intersects") if bldg_tree else []
        b100 = len(b100_idx) if bldg_tree else None
        b250 = len(bldg_tree.query(buf250, predicate="intersects")) if bldg_tree else None
        b_area = (
            round(sum(bldg_areas[i] for i in b100_idx), 1) if bldg_tree else None
        )
        density_score = round(min(1.0, (b100 or 0) / 25.0), 3) if b100 is not None else None

        s250 = len(school_tree.query(buf250, predicate="intersects")) if school_tree else None
        h250 = len(hosp_tree.query(buf250, predicate="intersects")) if hosp_tree else None
        bs150 = len(bus_tree.query(buf150, predicate="intersects")) if bus_tree else None
        com100 = len(shop_tree.query(buf100, predicate="intersects")) if shop_tree else None

        nearest_settle_dist = nearest_m(settle_tree, settle_pts, seg_utm)
        settle_name = (
            settlements[settle_tree.nearest(seg_utm)][1] if settle_tree else None
        )

        props = dict(feat["properties"])
        props["features"] = {
            "buildingCount50m": b50,
            "buildingCount100m": b100,
            "buildingCount250m": b250,
            "buildingFootprintAreaM2": b_area,
            "buildingDensityScore": density_score,
            "settlementProximityM": nearest_settle_dist,
            "settlementName": settle_name,
            "schoolsWithin250m": s250,
            "nearestSchoolM": nearest_m(school_tree, schools, seg_utm),
            "hospitalsWithin250m": h250,
            "nearestHospitalM": nearest_m(hosp_tree, hospitals, seg_utm),
            "busStopsWithin150m": bs150,
            "nearestBusStopM": nearest_m(bus_tree, bus_stops, seg_utm),
            "commercialCount100m": com100,
            "intersectionsWithin100m": None,
            "sideRoadsWithin100m": None,
            "medianOpenings": None,
            "laneCount": None,
            "roadWidthM": None,
            "postedSpeedLimitKmh": None,
            "curvatureDegPer100m": props.get("curvatureDegPer100m"),
            "straightnessIndex": props.get("straightnessIndex"),
            "dividedCarriageway": None,
            "hasPedestrianCrossingMapped": None,  # Unknown OSM tag, never assumed absent
            "hasSpeedCalmingMapped": None,
            "featureSources": {
                "buildings": "VERIFIED_GEOGRAPHICAL" if bldg_tree else "MISSING",
                "pois": "VERIFIED_GEOGRAPHICAL" if (school_tree or bus_tree) else "MISSING",
                "curvature": "DERIVED_FEATURE",
            },
        }
        enriched.append({**feat, "properties": props})

    out_path = WORK_DIR / "segments_features.geojson"
    out_path.write_text(
        json.dumps({"type": "FeatureCollection", "features": enriched}, indent=2),
        encoding="utf-8",
    )
    print(f"[features] Enriched {len(enriched)} segments -> {out_path}")
    return out_path


if __name__ == "__main__":
    extract_features()
