# PreSpot — Proactive Highway Risk Intelligence

> **Finding dangerous highway stretches before anyone dies there.**
> Proof of concept for the **Chengalpattu to Tindivanam section of NH 32 (formerly NH 45), Tamil Nadu, India**.

PreSpot is a frontend-first Progressive Web App (PWA) command centre that prioritizes **100-metre highway segments** for preventive safety inspection using **observable geographical and road-environment features only**—without relying on historical accident counts or crash-record labels.

---

## Key Principle & Honest Data Labelling

PreSpot scores are **inspection priority indicators**, not accident probabilities. Every dataset, overlay, and workflow view explicitly distinguishes between:

| Classification | Meaning |
| --- | --- |
| **Verified Geographical** | Real corridor/OSM/official source geometry once generated via `python/run_pipeline.py` |
| **Derived Feature** | Computed deterministically from geometry (e.g., straightness index, curvature, chainage) |
| **Estimated** | Engineering approximations (e.g., median openings from road division tags) |
| **Missing** | Unmapped or untagged OSM attributes (e.g., `hasPedestrianCrossingMapped: null` is **never** treated as absent) |
| **Simulated / Demo** | Bundled illustrative corridor generator outputs, sample officer accounts, and optional Enhanced Demo telemetry |

### Official Reference Documents (Pending Geocoding)

Four official NH 32 blackspot leads referenced for future independent evaluation are preserved strictly as **`PENDING_GEOCODING`** (`eligibleForValidation: false`). **No coordinates are fabricated.**

- `TN (02)-441`, `TN (03)-08`, `TN-028`, `TN-(02)-308`
- [NHAI MIS Report (December 2025)](https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf)
- [MoRTH Circular — Permanent Long-Term Remedial Measures](https://www.morth.gov.in/sites/default/files/circulars_document/12-Sanction_approval_of_permanent_long_term_remedial_measures_for_removal_of_identified_road_accident.pdf)

---

## Architecture

```mermaid
flowchart LR
  subgraph Offline["Offline Python Pipeline (python/)"]
    OSM["OpenStreetMap / Overpass"] --> Prep["prepare_corridor.py"]
    Prep --> Seg["segment_highway.py (100m)"]
    Seg --> Feat["extract_features.py"]
    Feat --> RiskPy["calculate_risk.py"]
    RiskPy --> Out["public/data/*.geojson & *.json"]
  end

  subgraph Frontend["PreSpot PWA (React + Vite + TS)"]
    Loader["datasetLoader.ts\n(/data -> fallback /demo-data)"]
    Engine["riskEngine.ts\n100 × (0.70×E×S + 0.30×C)"]
    Val["validationEngine.ts\nBudget + Random 1,000-trial baseline"]
    Map["MapLibre GL JS\n2D/3D Corridor Map"]
    Scene["Three.js Highway3DScene\nIris Xe tuned, LHT traffic"]
    Store["Zustand + Dexie IndexedDB\nLocal persistent workflow"]
    Officer["Field Officer Mobile View\nGPS + Compressed Photo Upload"]
  end

  Out -. "Optional real drop-in" .-> Loader
  Demo["public/demo-data/*\n(636 segs, 63.54 km)"] --> Loader
  Loader --> Engine --> Store
  Store --> Val
  Store --> Map
  Store --> Scene
  Store --> Officer
```

---

## Deterministic Risk Formula (Provisional Engineering Hypothesis)

$$\text{Risk Score} = 100 \times (0.70 \times E \times S + 0.30 \times C)$$

- **E (Exposure, 0–1)**: Building density, school/hospital/bus stop proximity, commercial density, settlement proximity.
- **S (Speed Potential, 0–1)**: Straightness index, lane count, posted speed limit (*estimated from road geometry, not measured vehicle speed*).
- **C (Conflict Potential, 0–1)**: Intersections, side-road access connections, median openings, mapped pedestrian demand proxies.
- Example: `E = 0.90, S = 0.95, C = 0.80` → **`83.85`** (Critical inspection priority).
- **Strict Isolation**: `riskEngine.ts` never reads blackspot records or `features.simulatedTelemetry`.

---

## Running Locally (No Backend / No API Keys Required)

### Prerequisites
- Node.js 20+ and npm 10+

### Quick Start (macOS / Linux)
```bash
npm install
npm run dev
```

### Quick Start (Windows PowerShell)
```powershell
npm install
npm run dev
```

### Quality Checks & Build
```bash
npm test         # Runs unit tests via tsx tests/run-tests.ts
npm run typecheck
npm run build
```

---

## Demo Roles & Persistence

No real authentication server is used. On the login screen you can enter as:
- **Command Centre Admin** (full map, 3D explorer, Validation Lab, inspection assignment, review & corrective action tracking).
- **Field Officer** (mobile-first home, assigned inspections, browser GPS verification with explicit simulated demo fallback, safe-shoulder compressed photo upload, observation report submission).

You can switch roles and officers from the workspace header at any time. All inspections, reports, photos, corrective actions, and activity logs persist locally in **IndexedDB** via **Dexie** (`prespot_command_db_v1`), with a one-click demo reset and JSON export in **Settings**.

---

## Replacing Demo Data with Real OpenStreetMap Data

See [`python/README.md`](./python/README.md) for running the offline pipeline and outputting real GeoJSON/JSON files into `public/data/`. When `public/data/dataset-metadata.json` is present, `datasetLoader.ts` automatically loads it instead of `public/demo-data/`.

---

## Deployment (Vercel)

`vercel.json` is preconfigured with SPA fallback rewrites to `/index.html`:
```bash
npm run build
```
Deploy the repository directly to Vercel with framework preset **Vite**, build command `npm run build`, and output directory `dist`.

---

## Limitations

1. **Demonstration dataset by default**: The bundled corridor represents illustrative demonstration geometry along NH 32 (636 segments, 63.54 km, 1,122 buildings, 264 POIs). Real-world deployment requires running the offline OSM pipeline and field validation.
2. **Un-geocoded official leads**: Genuine validation recall is intentionally disabled (`null`) until official blackspot coordinates/polygons are verified and geocoded.
3. **Offline map tiles**: Shell assets and local datasets work offline via the Service Worker; remote raster basemap tiles gracefully fall back to a dark background canvas when offline.
4. **Provisional weights**: The `0.70 / 0.30` weights are an initial engineering hypothesis requiring empirical calibration against verified historical crash periods.
5. **Not government-approved**: PreSpot is an independent hackathon proof of concept.
