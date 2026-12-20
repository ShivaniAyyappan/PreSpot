# PreSpot — Anticipated Jury Questions & Honest Answers

### 1. Is your accuracy / recall validated on real NHAI crash data?
**Not yet.** Four official NH 32 blackspot leads (`TN (02)-441`, `TN (03)-08`, `TN-028`, `TN-(02)-308`) are documented from NHAI/MoRTH PDFs, but their exact coordinates/polygons require verification before evaluation. Rather than fabricating coordinates or quoting misleading percentages, PreSpot keeps those leads as `PENDING_GEOCODING` and holds genuine recall at `N/A`. The Validation Lab's synthetic mode strictly demonstrates the methodology.

### 2. Why not use a black-box machine learning model?
With only four reference blackspots on one pilot corridor, fitting a supervised ML model would severely overfit and memorize locations. A deterministic, interpretable engineering formula (`100 × (0.70 × E × S + 0.30 × C)`) lets road safety engineers audit every factor and challenge assumptions openly.

### 3. Aren't the risk scores just accident probabilities?
No. Every score is an **inspection priority indicator** (0–100) comparing relative exposure, road-enabled speed potential, and conflict density within the corridor. It does not predict exact crash counts or probabilities.

### 4. What happens when OpenStreetMap data is missing (e.g., pedestrian crossings)?
Missing attributes are never treated as "no hazard" or "verified absent." For example, `hasPedestrianCrossingMapped: null` is recorded as unknown in `missingFields` and excluded from penalizing the segment, while insufficient core data marks the segment `INSUFFICIENT_DATA`.

### 5. Does PreSpot require a backend server or paid cloud APIs to run?
No. This Round 1 proof of concept runs fully client-side with React, Vite, MapLibre GL JS, Three.js, Zustand, and Dexie (IndexedDB). External raster map tiles enhance the basemap when online, with graceful offline fallback.

### 6. How would PreSpot be deployed operationally?
First, ingest verified OSM/official GIS extracts via `python/run_pipeline.py` and geocode official blackspot records with NHAI/MoRTH confirmation. Second, connect a secured backend database, real agency SSO, and audit-logged storage before field rollout. Third, calibrate weights using multi-corridor historical evaluations before remedial works alter geometry.
