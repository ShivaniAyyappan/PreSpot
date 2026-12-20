import { DEFAULT_RISK_CONFIG } from '../../config/riskConfig';
import { assessSegmentRisk } from '../../features/risk/riskEngine';
import type {
  BuildingFootprint,
  CorridorDataBundle,
  DatasetMetadata,
  OfficialBlackspot,
  PointOfInterest,
  RiskConfiguration,
  RoadSegment,
} from '../../types';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    throw new Error(`Received HTML fallback instead of JSON for ${url}`);
  }
  return (await res.json()) as T;
}

async function hasRealDataDirectory(): Promise<boolean> {
  try {
    const probe = await fetch('/data/dataset-metadata.json', { cache: 'no-store' });
    if (!probe.ok) return false;
    const contentType = probe.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return false;
    const parsed = await probe.json();
    return Boolean(parsed && typeof parsed === 'object' && 'totalSegments' in parsed);
  } catch {
    return false;
  }
}

async function loadBundleFromBase(
  baseUrl: '/data' | '/demo-data',
  config: RiskConfiguration
): Promise<CorridorDataBundle> {
  const [
    metadata,
    corridorGeoJson,
    segmentsGeoJson,
    buildingsGeoJson,
    poisGeoJson,
    officialBsGeo,
    syntheticBsGeo,
    validationMetadata,
  ] = await Promise.all([
    fetchJson<DatasetMetadata>(`${baseUrl}/dataset-metadata.json`),
    fetchJson<GeoJSON.FeatureCollection<GeoJSON.LineString>>(`${baseUrl}/corridor.geojson`),
    fetchJson<GeoJSON.FeatureCollection<GeoJSON.LineString>>(`${baseUrl}/segments.geojson`),
    fetchJson<GeoJSON.FeatureCollection<GeoJSON.Polygon>>(`${baseUrl}/buildings.geojson`),
    fetchJson<GeoJSON.FeatureCollection<GeoJSON.Point>>(`${baseUrl}/points-of-interest.geojson`),
    fetchJson<{ features: Array<{ properties: OfficialBlackspot; geometry: OfficialBlackspot['geometry'] }> }>(
      `${baseUrl}/validation/official-blackspots.geojson`
    ),
    fetchJson<{ features: Array<{ properties: OfficialBlackspot; geometry: OfficialBlackspot['geometry'] }> }>(
      `${baseUrl}/validation/synthetic-demo-blackspots.geojson`
    ).catch(() => ({ features: [] })),
    fetchJson<CorridorDataBundle['validationMetadata']>(
      `${baseUrl}/validation/validation-metadata.json`
    ),
  ]);

  const segments: RoadSegment[] = segmentsGeoJson.features.map((feat) => {
    const p = feat.properties as unknown as Omit<RoadSegment, 'geometry' | 'assessment'>;
    const assessment = assessSegmentRisk(p.id, p.features, config);
    // Attach computed risk fields to GeoJSON properties for fast MapLibre data-driven styling
    if (feat.properties) {
      feat.properties.riskScore = assessment.overallScore ?? -1;
      feat.properties.riskLevel = assessment.riskLevel;
      feat.properties.exposureScore = assessment.exposureScore ?? -1;
      feat.properties.speedScore = assessment.speedPotentialScore ?? -1;
      feat.properties.conflictScore = assessment.conflictPotentialScore ?? -1;
      feat.properties.completeness = assessment.dataCompleteness;
    }
    return {
      ...p,
      geometry: feat.geometry,
      assessment,
    };
  });

  const buildings: BuildingFootprint[] = buildingsGeoJson.features.map((f) => {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    return {
      id: String(props.id ?? ''),
      coordinates: f.geometry.coordinates[0] as [number, number][],
      centroid: (props.centroid as [number, number]) ?? (f.geometry.coordinates[0][0] as [number, number]),
      heightM: Number(props.heightM ?? 5),
      type: (props.type as BuildingFootprint['type']) ?? 'residential',
      source: (props.source as BuildingFootprint['source']) ?? 'SIMULATED_DEMO',
    };
  });

  const pois: PointOfInterest[] = poisGeoJson.features.map((f) => {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    return {
      id: String(props.id ?? ''),
      category: (props.category as PointOfInterest['category']) ?? 'bus_stop',
      name: String(props.name ?? 'Feature'),
      coordinates: f.geometry.coordinates as [number, number],
      segmentId: String(props.segmentId ?? ''),
      source: (props.source as PointOfInterest['source']) ?? 'SIMULATED_DEMO',
    };
  });

  const officialBlackspots: OfficialBlackspot[] = officialBsGeo.features.map((f) => ({
    ...f.properties,
    geometry: f.geometry,
  }));

  const syntheticDemoBlackspots: OfficialBlackspot[] = syntheticBsGeo.features.map((f) => ({
    ...f.properties,
    geometry: f.geometry,
  }));

  return {
    metadata,
    segments,
    segmentsGeoJson,
    corridorGeoJson,
    buildingsGeoJson,
    poisGeoJson,
    buildings,
    pois,
    officialBlackspots,
    syntheticDemoBlackspots,
    dataSourceBaseUrl: baseUrl,
    usedDemoFallback: baseUrl === '/demo-data',
    validationMetadata,
  };
}

/**
 * Loads processed geographical data from `/data/` when available and valid JSON
 * (ignoring SPA `index.html` rewrites), falling back seamlessly to `/demo-data/`.
 */
export async function loadCorridorDataset(
  config: RiskConfiguration = DEFAULT_RISK_CONFIG
): Promise<CorridorDataBundle> {
  const realDataAvailable = await hasRealDataDirectory();
  if (realDataAvailable) {
    try {
      return await loadBundleFromBase('/data', config);
    } catch {
      // If /data/ is incomplete or unreadable, safely fall back to /demo-data/
    }
  }
  return loadBundleFromBase('/demo-data', config);
}
