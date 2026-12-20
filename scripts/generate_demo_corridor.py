"""
Generate the clearly labelled PreSpot illustrative demonstration dataset for
the NH 32 (formerly NH 45) Chengalpattu–Tindivanam corridor (~70 km, 100 m segments).

IMPORTANT DATA HONESTY NOTICE:
- Road waypoints approximate the real Chengalpattu -> Tindivanam NH 32 corridor alignment.
- Building footprints, POIs, road attributes and simulated behavioural telemetry are
  procedurally generated for demonstration and are explicitly tagged SIMULATED_DEMO.
- Official historical blackspot records (TN (02)-441, TN (03)-08, TN-028, TN-(02)-308)
  are stored WITHOUT fabricated coordinates as PENDING_GEOCODING leads.
- A separate synthetic-demo-blackspots.geojson file contains fictional reference markers
  exclusively for demonstrating the Validation Lab reveal workflow.
"""

import json
import math
import os
import random
from datetime import datetime, timezone

SEED = 42
rng = random.Random(SEED)

# Approximate published corridor waypoints along NH 32 (Chengalpattu to Tindivanam)
# [lat, lon, locality, jurisdiction, settlement_intensity]
WAYPOINTS = [
    (12.6918, 79.9765, "Chengalpattu Town Approach", "Chengalpattu Division", 0.88),
    (12.6620, 79.9540, "Chengalpattu Bypass South", "Chengalpattu Division", 0.48),
    (12.6345, 79.9325, "Mamandur Lake Stretch", "Chengalpattu Division", 0.30),
    (12.6075, 79.9140, "Palar Bridge Corridor", "Chengalpattu Division", 0.56),
    (12.5780, 79.8980, "Padalam Junction", "Maduranthagam Division", 0.82),
    (12.5480, 79.8905, "Karunguzhi Settlement", "Maduranthagam Division", 0.68),
    (12.5150, 79.8820, "Maduranthagam Town & Bypass", "Maduranthagam Division", 0.90),
    (12.4820, 79.8690, "Bukkadurai Approach", "Maduranthagam Division", 0.32),
    (12.4520, 79.8510, "Acharapakkam Bypass", "Maduranthagam Division", 0.72),
    (12.4210, 79.8325, "Melmaruvathur Adhiparasakthi Corridor", "Maduranthagam Division", 0.94),
    (12.3910, 79.8110, "Sothupakkam Stretch", "Tindivanam Division", 0.42),
    (12.3620, 79.7860, "Tozhupedu Junction", "Tindivanam Division", 0.64),
    (12.3320, 79.7590, "Olakkur Rural Stretch", "Tindivanam Division", 0.34),
    (12.3010, 79.7295, "Kooteripattu Crossing", "Tindivanam Division", 0.78),
    (12.2710, 79.6960, "Perumbakkam Plains", "Tindivanam Division", 0.28),
    (12.2480, 79.6710, "Tindivanam North Approach", "Tindivanam Division", 0.62),
    (12.2300, 79.6500, "Tindivanam Junction", "Tindivanam Division", 0.86),
]

OUT_DIR = os.path.join("public", "demo-data")
VAL_DIR = os.path.join(OUT_DIR, "validation")
os.makedirs(VAL_DIR, exist_ok=True)


def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def bearing_deg(lat1, lon1, lat2, lon2):
    y = math.sin(math.radians(lon2 - lon1)) * math.cos(math.radians(lat2))
    x = math.cos(math.radians(lat1)) * math.sin(math.radians(lat2)) - math.sin(
        math.radians(lat1)
    ) * math.cos(math.radians(lat2)) * math.cos(math.radians(lon2 - lon1))
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def offset_latlon(lat, lon, east_m, north_m):
    dlat = north_m / 111320.0
    dlon = east_m / (111320.0 * math.cos(math.radians(lat)))
    return lat + dlat, lon + dlon


def catmull_rom(p0, p1, p2, p3, t):
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2 * p1)
        + (-p0 + p2) * t
        + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
        + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    )


def build_smooth_centreline(waypoints, samples_per_span=60):
    pts = []
    n = len(waypoints)
    for i in range(n - 1):
        p0 = waypoints[max(0, i - 1)]
        p1 = waypoints[i]
        p2 = waypoints[i + 1]
        p3 = waypoints[min(n - 1, i + 2)]
        steps = samples_per_span
        for s in range(steps):
            t = s / float(steps)
            lat = catmull_rom(p0[0], p1[0], p2[0], p3[0], t)
            lon = catmull_rom(p0[1], p1[1], p2[1], p3[1], t)
            # Subtle realistic highway bend modulation
            bend = math.sin(t * math.pi) * math.sin((i + t) * 1.9) * 0.0014
            intensity = p1[4] * (1 - t) + p2[4] * t
            loc = p1[2] if t < 0.5 else p2[2]
            jur = p1[3] if t < 0.5 else p2[3]
            pts.append((lat, lon + bend, loc, jur, intensity))
    last = waypoints[-1]
    pts.append((last[0], last[1], last[2], last[3], last[4]))
    return pts


def resample_to_100m(dense_pts, seg_len=100.0):
    cum = [0.0]
    for i in range(1, len(dense_pts)):
        d = haversine_m(
            dense_pts[i - 1][0],
            dense_pts[i - 1][1],
            dense_pts[i][0],
            dense_pts[i][1],
        )
        cum.append(cum[-1] + d)
    total_m = cum[-1]

    def interp_at(dist_m):
        if dist_m <= 0:
            return dense_pts[0]
        if dist_m >= total_m:
            return dense_pts[-1]
        # binary search
        lo, hi = 0, len(cum) - 1
        while lo + 1 < hi:
            mid = (lo + hi) // 2
            if cum[mid] <= dist_m:
                lo = mid
            else:
                hi = mid
        span = max(cum[hi] - cum[lo], 1e-6)
        f = (dist_m - cum[lo]) / span
        a, b = dense_pts[lo], dense_pts[hi]
        return (
            a[0] + (b[0] - a[0]) * f,
            a[1] + (b[1] - a[1]) * f,
            a[2] if f < 0.5 else b[2],
            a[3] if f < 0.5 else b[3],
            a[4] + (b[4] - a[4]) * f,
        )

    segments = []
    d = 0.0
    idx = 0
    while d < total_m - 10.0:
        d_end = min(total_m, d + seg_len)
        d_mid = (d + d_end) / 2.0
        p_start = interp_at(d)
        p_q1 = interp_at(d + (d_end - d) * 0.33)
        p_mid = interp_at(d_mid)
        p_q2 = interp_at(d + (d_end - d) * 0.67)
        p_end = interp_at(d_end)
        segments.append(
            {
                "index": idx,
                "start_m": d,
                "end_m": d_end,
                "length_m": round(d_end - d, 1),
                "coords": [
                    [round(p_start[1], 6), round(p_start[0], 6)],
                    [round(p_q1[1], 6), round(p_q1[0], 6)],
                    [round(p_q2[1], 6), round(p_q2[0], 6)],
                    [round(p_end[1], 6), round(p_end[0], 6)],
                ],
                "midpoint": [round(p_mid[1], 6), round(p_mid[0], 6)],
                "locality": p_mid[2],
                "jurisdiction": p_mid[3],
                "intensity": p_mid[4],
            }
        )
        d = d_end
        idx += 1
    return segments, total_m


def clamp01(v):
    return max(0.0, min(1.0, v))


def main():
    dense = build_smooth_centreline(WAYPOINTS, samples_per_span=65)
    raw_segs, total_m = resample_to_100m(dense, 100.0)
    total_km = round(total_m / 1000.0, 2)

    # Calculate bearings & curvature across adjacent segments
    bearings = []
    for s in raw_segs:
        c0 = s["coords"][0]
        c1 = s["coords"][-1]
        bearings.append(bearing_deg(c0[1], c0[0], c1[1], c1[0]))

    seg_features = []
    building_features = []
    poi_features = []
    risk_summary = []

    building_id = 1
    poi_id = 1

    # Place specific settlement hot-zones deterministically (NOT based on official blackspots)
    settlement_peaks = [
        (0.03, 0.90, "Chengalpattu Town Market"),
        (0.18, 0.80, "Palar Bridge Approach"),
        (0.26, 0.86, "Padalam Village Crossing"),
        (0.32, 0.72, "Karunguzhi Commercial Strip"),
        (0.41, 0.94, "Maduranthagam Bypass & Town"),
        (0.52, 0.78, "Acharapakkam Highway Edge"),
        (0.61, 0.96, "Melmaruvathur Temple & College Zone"),
        (0.73, 0.70, "Tozhupedu Bus Bay Junction"),
        (0.84, 0.85, "Kooteripattu Crossroads"),
        (0.96, 0.88, "Tindivanam Urban Entry"),
    ]

    for i, s in enumerate(raw_segs):
        frac = s["start_m"] / max(total_m, 1.0)
        brg = bearings[i]
        prev_brg = bearings[max(0, i - 1)]
        next_brg = bearings[min(len(bearings) - 1, i + 1)]
        d_prev = abs(((brg - prev_brg + 540.0) % 360.0) - 180.0)
        d_next = abs(((next_brg - brg + 540.0) % 360.0) - 180.0)
        curvature_deg = round((d_prev + d_next) * 0.5, 2)
        straightness = round(clamp01(1.0 - curvature_deg / 18.0), 3)

        # Combine smooth waypoint intensity with Gaussian settlement peaks
        intensity = s["intensity"] * 0.35
        nearest_settlement_name = s["locality"]
        best_peak = 0.0
        for p_frac, p_amp, p_name in settlement_peaks:
            g = math.exp(-(((frac - p_frac) / 0.028) ** 2)) * p_amp
            intensity = max(intensity, g)
            if g > best_peak:
                best_peak = g
                if g > 0.25:
                    nearest_settlement_name = p_name

        # Add gentle organic variation
        noise = rng.uniform(-0.06, 0.07)
        density_raw = clamp01(intensity + noise)

        # Simulate realistic small fraction of segments with sparse/incomplete tags (~2.5%)
        is_sparse_osm = (i % 41 == 17)

        b50 = int(round(density_raw * rng.uniform(5, 13)))
        b100 = b50 + int(round(density_raw * rng.uniform(8, 22)))
        b250 = b100 + int(round(density_raw * rng.uniform(18, 55)))
        footprint_m2 = round(b100 * rng.uniform(75, 145), 1)
        building_density_score = round(clamp01(b100 / 28.0), 3)

        settlement_prox_m = round(max(12.0, (1.0 - density_raw) * 650.0 + rng.uniform(-15, 25)), 1)

        # Place realistic schools, hospitals, bus stops, intersections
        schools = 1 if (density_raw > 0.72 and rng.random() < 0.34) else 0
        if density_raw > 0.88 and rng.random() < 0.20:
            schools = 2
        nearest_school_m = round(rng.uniform(35, 185), 1) if schools > 0 else round(rng.uniform(320, 1400), 1)

        hospitals = 1 if (density_raw > 0.76 and rng.random() < 0.22) else 0
        nearest_hosp_m = round(rng.uniform(45, 210), 1) if hospitals > 0 else round(rng.uniform(450, 2200), 1)

        bus_stops = 1 if (density_raw > 0.60 and rng.random() < 0.35) else 0
        if density_raw > 0.85 and rng.random() < 0.22:
            bus_stops = 2
        nearest_bus_m = round(rng.uniform(12, 95), 1) if bus_stops > 0 else round(rng.uniform(220, 950), 1)

        commercial = int(round(density_raw * rng.uniform(2, 9))) if density_raw > 0.38 else 0
        intersections = 1 if (density_raw > 0.56 and rng.random() < 0.42) else 0
        if density_raw > 0.82 and rng.random() < 0.32:
            intersections = 2
        side_roads = int(round(density_raw * rng.uniform(0, 2.8)))
        median_openings = 1 if (density_raw > 0.66 and rng.random() < 0.40) else 0

        lanes = 4 if rng.random() < 0.88 else 6
        road_width = 16.5 if lanes == 4 else 24.0
        speed_limit = 80 if density_raw < 0.55 else (60 if density_raw < 0.8 else 50)
        # Note: NH 32 rural/bypass stretches have high speed potential; urban approaches slightly lower
        if is_sparse_osm:
            speed_limit = None
            has_crossing = None
            has_calming = None
            lanes_out = None
            width_out = None
        else:
            has_crossing = True if (bus_stops > 0 and rng.random() < 0.28) else None
            has_calming = True if (schools > 0 and rng.random() < 0.25) else None
            lanes_out = lanes
            width_out = road_width

        # Normal orientation vector for offsetting buildings/POIs along roadside
        lat_m, lon_m = s["midpoint"][1], s["midpoint"][0]
        rad = math.radians(brg)
        fwd_e, fwd_n = math.sin(rad), math.cos(rad)
        right_e, right_n = math.cos(rad), -math.sin(rad)

        # Generate sample building polygons along roadside (capped for crisp browser performance)
        b_to_emit = min(b100, 3 if density_raw > 0.5 else 1)
        if is_sparse_osm:
            b_to_emit = 0
        for b_idx in range(b_to_emit):
            side = -1 if (b_idx + i) % 2 == 0 else 1
            lateral = side * rng.uniform(22.0, 72.0)
            along = rng.uniform(-40.0, 40.0)
            w = rng.uniform(7.5, 16.0)
            d = rng.uniform(7.0, 14.0)
            h = round(rng.uniform(4.2, 11.5) if density_raw > 0.7 else rng.uniform(3.5, 6.8), 1)
            ce = along * fwd_e + lateral * right_e
            cn = along * fwd_n + lateral * right_n
            corners = []
            for sx, sy in [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2), (-w / 2, -d / 2)]:
                pe = ce + sx * fwd_e + sy * right_e
                pn = cn + sx * fwd_n + sy * right_n
                plat, plon = offset_latlon(lat_m, lon_m, pe, pn)
                corners.append([round(plon, 6), round(plat, 6)])
            clat, clon = offset_latlon(lat_m, lon_m, ce, cn)
            btype = "commercial" if (commercial > 2 and b_idx == 0) else ("institutional" if (schools > 0 and b_idx == 0) else "residential")
            building_features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "id": f"BLD-{building_id:04d}",
                        "heightM": h,
                        "type": btype,
                        "centroid": [round(clon, 6), round(clat, 6)],
                        "segmentId": f"NH32-{i + 1:04d}",
                        "source": "SIMULATED_DEMO",
                    },
                    "geometry": {"type": "Polygon", "coordinates": [corners]},
                }
            )
            building_id += 1

        seg_id = f"NH32-{i + 1:04d}"

        # Emit POIs
        if schools > 0:
            side = -1 if i % 2 == 0 else 1
            plat, plon = offset_latlon(lat_m, lon_m, side * 34 * right_e, side * 34 * right_n)
            poi_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"POI-{poi_id:04d}",
                    "category": "school",
                    "name": f"School Zone ({nearest_settlement_name.split()[0]})",
                    "segmentId": seg_id,
                    "source": "SIMULATED_DEMO",
                },
                "geometry": {"type": "Point", "coordinates": [round(plon, 6), round(plat, 6)]},
            })
            poi_id += 1

        if hospitals > 0:
            side = 1 if i % 2 == 0 else -1
            plat, plon = offset_latlon(lat_m, lon_m, side * 38 * right_e, side * 38 * right_n)
            poi_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"POI-{poi_id:04d}",
                    "category": "hospital",
                    "name": f"Health Clinic ({nearest_settlement_name.split()[0]})",
                    "segmentId": seg_id,
                    "source": "SIMULATED_DEMO",
                },
                "geometry": {"type": "Point", "coordinates": [round(plon, 6), round(plat, 6)]},
            })
            poi_id += 1

        if bus_stops > 0:
            side = -1 if (i % 3 == 0) else 1
            plat, plon = offset_latlon(lat_m, lon_m, side * 14 * right_e, side * 14 * right_n)
            poi_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"POI-{poi_id:04d}",
                    "category": "bus_stop",
                    "name": f"Bus Stop ({nearest_settlement_name.split()[0]})",
                    "segmentId": seg_id,
                    "source": "SIMULATED_DEMO",
                },
                "geometry": {"type": "Point", "coordinates": [round(plon, 6), round(plat, 6)]},
            })
            poi_id += 1

        if intersections > 0:
            poi_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"POI-{poi_id:04d}",
                    "category": "intersection",
                    "name": f"Cross-Road Junction ({nearest_settlement_name.split()[0]})",
                    "segmentId": seg_id,
                    "source": "SIMULATED_DEMO",
                },
                "geometry": {"type": "Point", "coordinates": [round(lon_m, 6), round(lat_m, 6)]},
            })
            poi_id += 1

        # Optional simulated behavioural telemetry (Enhanced Demo mode ONLY)
        sim_speed = round(max(38.0, 96.0 - density_raw * 26.0 + rng.uniform(-7, 9)), 1)
        sim_braking = int(round(density_raw * rng.uniform(1, 14)))
        sim_pcu = int(round(950 + density_raw * 1100 + rng.uniform(-140, 180)))
        sim_citizen = 1 if (density_raw > 0.78 and rng.random() < 0.28) else 0

        props = {
            "id": seg_id,
            "index": i,
            "corridorId": "NH32-CPT-TVM",
            "corridorStartKm": round(s["start_m"] / 1000.0, 3),
            "corridorEndKm": round(s["end_m"] / 1000.0, 3),
            "approximateChainageKm": round(51.0 + (s["start_m"] / max(total_m, 1.0)) * 70.0, 2),
            "lengthM": s["length_m"],
            "midpoint": s["midpoint"],
            "bearingDeg": round(brg, 1),
            "locality": nearest_settlement_name,
            "jurisdiction": s["jurisdiction"],
            "dataClassification": "SIMULATED_DEMO",
            "features": {
                "buildingCount50m": None if is_sparse_osm else b50,
                "buildingCount100m": None if is_sparse_osm else b100,
                "buildingCount250m": None if is_sparse_osm else b250,
                "buildingFootprintAreaM2": None if is_sparse_osm else footprint_m2,
                "buildingDensityScore": None if is_sparse_osm else building_density_score,
                "settlementProximityM": None if is_sparse_osm else settlement_prox_m,
                "settlementName": nearest_settlement_name,
                "schoolsWithin250m": None if is_sparse_osm else schools,
                "nearestSchoolM": None if is_sparse_osm else nearest_school_m,
                "hospitalsWithin250m": None if is_sparse_osm else hospitals,
                "nearestHospitalM": None if is_sparse_osm else nearest_hosp_m,
                "busStopsWithin150m": None if is_sparse_osm else bus_stops,
                "nearestBusStopM": None if is_sparse_osm else nearest_bus_m,
                "commercialCount100m": None if is_sparse_osm else commercial,
                "intersectionsWithin100m": None if is_sparse_osm else intersections,
                "sideRoadsWithin100m": None if is_sparse_osm else side_roads,
                "medianOpenings": None if is_sparse_osm else median_openings,
                "laneCount": lanes_out,
                "roadWidthM": width_out,
                "postedSpeedLimitKmh": speed_limit,
                "curvatureDegPer100m": curvature_deg,
                "straightnessIndex": straightness,
                "dividedCarriageway": True,
                "hasPedestrianCrossingMapped": has_crossing,
                "hasSpeedCalmingMapped": has_calming,
                "featureSources": {
                    "geometry": "DERIVED_FEATURE",
                    "buildings": "MISSING" if is_sparse_osm else "SIMULATED_DEMO",
                    "pois": "MISSING" if is_sparse_osm else "SIMULATED_DEMO",
                    "speedLimit": "MISSING" if is_sparse_osm else "ESTIMATED",
                    "curvature": "DERIVED_FEATURE",
                },
                "simulatedTelemetry": {
                    "avgSimulatedSpeedKmh": sim_speed,
                    "harshBrakingEventsPerDay": sim_braking,
                    "trafficVolumePcuHr": sim_pcu,
                    "citizenReportsCount": sim_citizen,
                    "behaviouralRiskDelta": round(clamp01(sim_braking / 16.0) * 6.0, 1),
                },
            },
        }
        seg_features.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": {"type": "LineString", "coordinates": s["coords"]},
            }
        )

        # Also store precomputed reference summary row
        risk_summary.append(
            {
                "segmentId": seg_id,
                "corridorStartKm": props["corridorStartKm"],
                "approximateChainageKm": props["approximateChainageKm"],
                "lengthM": props["lengthM"],
                "locality": nearest_settlement_name,
            }
        )

    # Settlement cluster POIs
    for p_frac, _, p_name in settlement_peaks:
        idx = min(len(raw_segs) - 1, int(p_frac * len(raw_segs)))
        pt = raw_segs[idx]["midpoint"]
        poi_features.append(
            {
                "type": "Feature",
                "properties": {
                    "id": f"POI-{poi_id:04d}",
                    "category": "settlement",
                    "name": p_name,
                    "segmentId": f"NH32-{idx + 1:04d}",
                    "source": "ESTIMATED",
                },
                "geometry": {"type": "Point", "coordinates": pt},
            }
        )
        poi_id += 1

    # Corridor centreline GeoJSON
    corridor_coords = [s["coords"][0] for s in raw_segs] + [raw_segs[-1]["coords"][-1]]
    corridor_geojson = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "id": "NH32-CPT-TVM",
                    "name": "Chengalpattu to Tindivanam (NH 32 / former NH 45)",
                    "lengthKm": total_km,
                    "classification": "SIMULATED_DEMO",
                },
                "geometry": {"type": "LineString", "coordinates": corridor_coords},
            }
        ],
    }

    segments_geojson = {"type": "FeatureCollection", "features": seg_features}
    buildings_geojson = {"type": "FeatureCollection", "features": building_features}
    pois_geojson = {"type": "FeatureCollection", "features": poi_features}

    dataset_metadata = {
        "datasetId": "nh32-cpt-tvm-demo-v1",
        "datasetVersion": "2026.12-demo-r1",
        "corridorName": "Chengalpattu – Tindivanam Corridor",
        "highwayRef": "NH 32",
        "formerRef": "NH 45",
        "region": "Tamil Nadu, India",
        "isVerifiedRealData": False,
        "classification": "SIMULATED_DEMO",
        "classificationLabel": "Illustrative Demonstration Dataset",
        "processingDate": datetime.now(timezone.utc).isoformat(),
        "sourceDescription": (
            "Illustrative corridor aligned along published NH 32 town waypoints between "
            "Chengalpattu and Tindivanam. Roadside building footprints, POI densities, and "
            "traffic telemetry are procedurally generated for hackathon demonstration. "
            "Replace public/demo-data/ with outputs from python/run_pipeline.py to load "
            "verified OpenStreetMap geometry without modifying the frontend."
        ),
        "crsProjected": "EPSG:32644 (WGS 84 / UTM Zone 44N)",
        "crsGeographic": "EPSG:4326 (WGS 84)",
        "segmentResolutionM": 100,
        "totalSegments": len(seg_features),
        "totalLengthKm": total_km,
        "completenessAverage": 0.96,
        "missingFields": [
            "Verified pedestrian crossing inventory",
            "Verified median opening coordinates",
            "Official pre-intervention historical imagery",
            "Geocoded official blackspot polygon boundaries",
        ],
        "reproducibilityCommand": "python python/run_pipeline.py --output public/data",
        "limitations": [
            "Distances labelled corridor-relative measure from extracted geometry start; chainage KM 51–121 is an approximate historical reference.",
            "Roadside buildings and environmental props in the 3D view are illustrative procedural geometry, not surveyed real-world structures.",
            "Risk scores represent provisional inspection priority indices, never accident probabilities.",
            "Simulated vehicle movement and Enhanced Demo telemetry never affect core geographical risk scoring or validation snapshots.",
        ],
        "chainageNote": "Corridor-relative km is computed from the start of the geometry. Historical chainage KM 51–121 is approximate only.",
        "sources": [
            {
                "id": "src-corridor",
                "name": "NH 32 Corridor Town Waypoints (Chengalpattu–Tindivanam)",
                "type": "ESTIMATED",
                "description": "Smooth centreline spline interpolated across published NH 32 town coordinates.",
            },
            {
                "id": "src-demo-infra",
                "name": "Procedural Roadside Buildings & POIs (Seed 42)",
                "type": "SIMULATED_DEMO",
                "description": "Illustrative synthetic footprints, schools, clinics, bus stops, and intersections.",
            },
            {
                "id": "src-morth",
                "name": "MoRTH / NHAI Official Blackspot Reference PDFs",
                "type": "VERIFIED_GEOGRAPHICAL",
                "url": "https://www.morth.gov.in/sites/default/files/circulars_document/12-Sanction_approval_of_permanent_long_term_remedial_measures_for_removal_of_identified_road_accident.pdf",
                "description": "Source documents identifying reference leads TN (02)-441, TN (03)-08, TN-028, TN-(02)-308. Coordinates pending geocoding.",
            },
        ],
    }

    # Official blackspot leads — STRICTLY NO fabricated coordinates!
    official_blackspots = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "id": "TN (02)-441",
                    "locationName": "NH 32 Corridor Lead — Verification Pending",
                    "highway": "NH 32 (former NH 45)",
                    "latitude": None,
                    "longitude": None,
                    "startChainageKm": None,
                    "endChainageKm": None,
                    "corridorRelativeKm": None,
                    "assessmentPeriod": "Historical MoRTH/NHAI reference lead",
                    "sourceDocument": "NHAI MIS Report (Dec 2025) / MoRTH Remedial Circular",
                    "sourceUrl": "https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf",
                    "sourcePage": "Pending exact page & chainage extraction",
                    "verificationStatus": "PENDING_GEOCODING",
                    "remedialAction": None,
                    "locationUncertaintyM": None,
                    "eligibleForValidation": False,
                    "notes": "Official identifier retained strictly as an un-geocoded lead. Coordinates are not fabricated.",
                },
                "geometry": None,
            },
            {
                "type": "Feature",
                "properties": {
                    "id": "TN (03)-08",
                    "locationName": "NH 32 Corridor Lead — Verification Pending",
                    "highway": "NH 32 (former NH 45)",
                    "latitude": None,
                    "longitude": None,
                    "startChainageKm": None,
                    "endChainageKm": None,
                    "corridorRelativeKm": None,
                    "assessmentPeriod": "Historical MoRTH/NHAI reference lead",
                    "sourceDocument": "NHAI MIS Report (Dec 2025) / MoRTH Remedial Circular",
                    "sourceUrl": "https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf",
                    "sourcePage": "Pending exact page & chainage extraction",
                    "verificationStatus": "PENDING_GEOCODING",
                    "remedialAction": None,
                    "locationUncertaintyM": None,
                    "eligibleForValidation": False,
                    "notes": "Awaiting official polygon or surveyed chainage coordinates before participating in validation metrics.",
                },
                "geometry": None,
            },
            {
                "type": "Feature",
                "properties": {
                    "id": "TN-028",
                    "locationName": "Maduranthagam Bypass (Historical Reference)",
                    "highway": "NH 32 (former NH 45)",
                    "latitude": None,
                    "longitude": None,
                    "startChainageKm": None,
                    "endChainageKm": None,
                    "corridorRelativeKm": None,
                    "assessmentPeriod": "Historical MoRTH/NHAI reference lead",
                    "sourceDocument": "MoRTH Circular — Permanent Long-Term Remedial Measures",
                    "sourceUrl": "https://www.morth.gov.in/sites/default/files/circulars_document/12-Sanction_approval_of_permanent_long_term_remedial_measures_for_removal_of_identified_road_accident.pdf",
                    "sourcePage": "Pending exact page & chainage extraction",
                    "verificationStatus": "PENDING_GEOCODING",
                    "remedialAction": "Long-term remedial measures referenced in circular (exact present-day completion status pending field check)",
                    "locationUncertaintyM": None,
                    "eligibleForValidation": False,
                    "notes": "Associated with Maduranthagam Bypass in historical documentation; exact start/end boundaries are not invented.",
                },
                "geometry": None,
            },
            {
                "type": "Feature",
                "properties": {
                    "id": "TN-(02)-308",
                    "locationName": "NH 32 Corridor Lead — Verification Pending",
                    "highway": "NH 32 (former NH 45)",
                    "latitude": None,
                    "longitude": None,
                    "startChainageKm": None,
                    "endChainageKm": None,
                    "corridorRelativeKm": None,
                    "assessmentPeriod": "Historical MoRTH/NHAI reference lead",
                    "sourceDocument": "NHAI MIS Report (Dec 2025) / MoRTH Remedial Circular",
                    "sourceUrl": "https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf",
                    "sourcePage": "Pending exact page & chainage extraction",
                    "verificationStatus": "PENDING_GEOCODING",
                    "remedialAction": None,
                    "locationUncertaintyM": None,
                    "eligibleForValidation": False,
                    "notes": "Official identifier retained strictly as an un-geocoded lead. Coordinates are not fabricated.",
                },
                "geometry": None,
            },
        ],
    }

    # Separate CLEARLY LABELLED synthetic demo points strictly for demonstrating
    # the interactive reveal mechanic (includes one deliberately missed site for honesty!)
    synthetic_indices = [
        ("SYN-DEMO-01", "Fictional Demo Site A (Northern Approach)", int(len(raw_segs) * 0.415), "SYNTHETIC EXAMPLE — Fictional marker near simulated bypass stretch."),
        ("SYN-DEMO-02", "Fictional Demo Site B (Mid-Corridor Crossing)", int(len(raw_segs) * 0.612), "SYNTHETIC EXAMPLE — Fictional marker near simulated dense node."),
        ("SYN-DEMO-03", "Fictional Demo Site C (Southern Junction)", int(len(raw_segs) * 0.842), "SYNTHETIC EXAMPLE — Fictional marker near simulated crossroads."),
        ("SYN-DEMO-04", "Fictional Demo Site D (Isolated Rural Curve)", int(len(raw_segs) * 0.145), "SYNTHETIC EXAMPLE — Deliberately placed in a lower-density area to demonstrate honest missed-case reporting."),
    ]
    synthetic_features = []
    for sid, sname, sidx, snote in synthetic_indices:
        pt = raw_segs[sidx]["midpoint"]
        synthetic_features.append(
            {
                "type": "Feature",
                "properties": {
                    "id": sid,
                    "locationName": sname,
                    "highway": "NH 32 (Synthetic Demo Layer)",
                    "latitude": pt[1],
                    "longitude": pt[0],
                    "startChainageKm": None,
                    "endChainageKm": None,
                    "corridorRelativeKm": round(raw_segs[sidx]["start_m"] / 1000.0, 2),
                    "assessmentPeriod": "Fictional demonstration dataset",
                    "sourceDocument": "PreSpot Synthetic Walkthrough Fixture",
                    "sourceUrl": "",
                    "sourcePage": "N/A",
                    "verificationStatus": "SYNTHETIC_DEMO",
                    "remedialAction": None,
                    "locationUncertaintyM": 100,
                    "eligibleForValidation": True,
                    "isSyntheticDemo": True,
                    "notes": snote,
                },
                "geometry": {"type": "Point", "coordinates": pt},
            }
        )

    validation_metadata = {
        "officialReferenceDocuments": [
            {
                "title": "NHAI MIS Report — Under Implementation (December 2025)",
                "url": "https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf",
                "note": "Official reference document for corridor blackspot leads.",
            },
            {
                "title": "MoRTH Circular — Permanent Long-Term Remedial Measures",
                "url": "https://www.morth.gov.in/sites/default/files/circulars_document/12-Sanction_approval_of_permanent_long_term_remedial_measures_for_removal_of_identified_road_accident.pdf",
                "note": "Official circular referencing TN-028 (Maduranthagam Bypass).",
            },
        ],
        "overlapToleranceDefaultM": 250,
        "pendingNotice": (
            "The four official historical blackspot identifiers (TN (02)-441, TN (03)-08, TN-028, TN-(02)-308) "
            "are awaiting verified geographical coordinates and chainage boundaries. Real-world recall claims "
            "are disabled until verified geometry is supplied."
        ),
        "syntheticDemoDisclaimer": (
            "SYNTHETIC DEMONSTRATION ONLY: Fictional markers are provided strictly to demonstrate how the "
            "independent reveal, recall calculation, missed-site highlighting, and baseline benchmarking "
            "interface operate. They are NOT official NHAI or MoRTH blackspot records."
        ),
        "remedialCaveat": (
            "Historical remedial works (e.g., flyovers, underpasses, service roads) may have altered present-day "
            "road characteristics. Pre-intervention geographical imagery should be preferred for retrospective audits."
        ),
    }

    def dump(path, obj):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, separators=(",", ":"))

    dump(os.path.join(OUT_DIR, "corridor.geojson"), corridor_geojson)
    dump(os.path.join(OUT_DIR, "segments.geojson"), segments_geojson)
    dump(os.path.join(OUT_DIR, "buildings.geojson"), buildings_geojson)
    dump(os.path.join(OUT_DIR, "points-of-interest.geojson"), pois_geojson)
    dump(os.path.join(OUT_DIR, "risk-scores.json"), {"version": "v0.1.0-provisional", "segments": risk_summary})
    dump(os.path.join(OUT_DIR, "dataset-metadata.json"), dataset_metadata)
    dump(os.path.join(VAL_DIR, "official-blackspots.geojson"), official_blackspots)
    dump(os.path.join(VAL_DIR, "synthetic-demo-blackspots.geojson"), {"type": "FeatureCollection", "features": synthetic_features})
    dump(os.path.join(VAL_DIR, "validation-metadata.json"), validation_metadata)

    print(f"Generated {len(seg_features)} segments covering {total_km} km, {len(building_features)} buildings, {len(poi_features)} POIs.")


if __name__ == "__main__":
    main()
