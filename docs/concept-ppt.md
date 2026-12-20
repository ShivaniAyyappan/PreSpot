# PreSpot — Concept Presentation Outline

## Slide 1 — Title
- **PreSpot**: Proactive Highway Risk Intelligence
- *Finding dangerous highway stretches before anyone dies there.*
- Pilot Corridor: Chengalpattu – Tindivanam, NH 32 (formerly NH 45), Tamil Nadu, India (~64–70 km)

## Slide 2 — The Problem
- Conventional highway safety programs are **reactive**: a stretch is declared a blackspot only after multiple severe crashes occur over a multi-year window.
- Families and communities absorb the human cost during the waiting period.
- Engineers need a transparent, repeatable way to **prioritize preventive inspections** across long corridors.

## Slide 3 — Our Hypothesis
- High-risk interaction zones emerge where **vulnerable-user exposure (E)**, **road-enabled speed potential (S)**, and **conflict opportunities (C)** coincide.
- Provisional scoring formula (inspection priority indicator, not accident probability):
  `Risk Score = 100 × (0.70 × E × S + 0.30 × C)`

## Slide 4 — Strictly Independent Methodology
- 100-metre corridor segmentation.
- Inputs: buildings, schools, hospitals, bus stops, intersections, side roads, road alignment/straightness, lane counts.
- **No crash counts or blackspot labels** are ever fed into the risk engine.
- Missing tags (e.g., unmapped pedestrian crossings) are flagged as `unknown`, never treated as evidence of safety or absence.

## Slide 5 — Independent Validation Design
- Freeze top-ranked road-length budget **before** comparing against verified blackspot geometries.
- Benchmark against **two baselines**: Building-Density-Only and **1,000-trial seeded random selection**.
- Four official NH 32 blackspot leads (`TN (02)-441`, `TN (03)-08`, `TN-028`, `TN-(02)-308`) are currently **PENDING_GEOCODING**; genuine recall metrics are held at `N/A` until official coordinates are verified.

## Slide 6 — Product Workflow (End-to-End PWA)
1. **Command Centre Map & 3D Highway Explorer**: Inspect risk segments, factor breakdowns, and left-hand traffic geometry.
2. **Guided Assignment**: Transparent officer recommendations based on jurisdiction, availability, workload, and sample base distance.
3. **Field Officer Mobile App**: Browser GPS check (or labelled demo verification), compressed safe-shoulder photo upload, structured report.
4. **Review & Corrective Actions**: 13-state validated workflow preventing premature closure before engineering verification.

## Slide 7 — Honest Limitations & Next Steps
- Current build uses illustrative demonstration geometry (636 segments, 63.54 km) pending offline OSM pipeline ingestion.
- **Immediate next steps**: Run `python/run_pipeline.py` with live Overpass extracts, geocode the four official NHAI/MoRTH PDF leads with authority confirmation, and run a field safety pilot with highway engineers.
