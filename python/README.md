# PreSpot Offline Python Pipeline

Downloads real OpenStreetMap geometry for the **Chengalpattu–Tindivanam NH 32** corridor, projects it into **EPSG:32644 (UTM Zone 44N)**, slices it into **100-metre segments**, extracts strictly observable exposure features, computes deterministic risk scores, and exports the bundle to `public/data/`.

## Setup & Execution

```bash
python -m venv .venv
source .venv/bin/activate      # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r python/requirements.txt
python python/run_pipeline.py
```

When `public/data/dataset-metadata.json` exists, the frontend automatically loads it instead of the bundled `public/demo-data/` fallback.

## Running Validation Against Verified Blackspots

```bash
python python/validate_predictions.py path/to/verified_blackspots.geojson
```

`validate_predictions.py` refuses to compute recall metrics when records are marked `PENDING_GEOCODING` or lack verified coordinates.
