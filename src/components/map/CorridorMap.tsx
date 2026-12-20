import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerCode from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import {
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { RISK_COLORS, RISK_LABELS, VALIDATION_COLORS } from '../../config/riskConfig';
import { formatChainage } from '../../features/geospatial/segmentUtils';
import { useAppStore } from '../../stores/useAppStore';
import type { MapLayerVisibility } from '../../types';

// Vite pre-bundles maplibre-gl into .vite/deps without its sibling worker file,
// and proxied/module worker URLs can be blocked by auth or stale SW caches.
// Create a single same-origin Blob URL from the self-contained worker script once.
if (typeof window !== 'undefined' && typeof Blob !== 'undefined' && maplibreWorkerCode) {
  const workerBlob = new Blob([maplibreWorkerCode], { type: 'text/javascript' });
  maplibregl.setWorkerUrl(URL.createObjectURL(workerBlob));
}

interface CorridorMapProps {
  compact?: boolean;
  validationOverlay?: boolean;
  className?: string;
}

const DEFAULT_CENTER: [number, number] = [79.845, 12.465];
const DEFAULT_ZOOM = 9.8;

const LAYER_META: Array<{ key: keyof MapLayerVisibility; label: string; color: string }> = [
  { key: 'buildings', label: 'Buildings', color: '#6F7368' },
  { key: 'schools', label: 'Schools', color: '#EFB11D' },
  { key: 'hospitals', label: 'Hospitals', color: '#E43D12' },
  { key: 'busStops', label: 'Bus stops', color: '#E43D12' },
  { key: 'intersections', label: 'Intersections', color: '#D6536D' },
  { key: 'settlements', label: 'Settlements', color: '#8F6504' },
  { key: 'inspections', label: 'Inspections', color: '#E43D12' },
  { key: 'heatmap', label: 'Risk density', color: '#E43D12' },
];

export const CorridorMap: React.FC<CorridorMapProps> = ({
  compact = false,
  validationOverlay = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [basemapFallback, setBasemapFallback] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [basemapStyle, setBasemapStyle] = useState<'voyager' | 'dark'>('voyager');

  const corridor = useAppStore((s) => s.corridor);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const riskFilter = useAppStore((s) => s.riskFilter);
  const layerVisibility = useAppStore((s) => s.layerVisibility);
  const inspections = useAppStore((s) => s.inspections);
  const flyToCounter = useAppStore((s) => s.flyToCounter);
  const blackspotsRevealed = useAppStore((s) => s.blackspotsRevealed);
  const validationResult = useAppStore((s) => s.validationResult);
  const validationUseSynthetic = useAppStore((s) => s.validationUseSynthetic);
  const frozenSnapshot = useAppStore((s) => s.frozenSnapshot);
  const scenarioApplied = useAppStore((s) => s.scenarioApplied);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);

  const selectSegment = useAppStore((s) => s.selectSegment);
  const toggleLayer = useAppStore((s) => s.toggleLayer);

  const scenarioRef = useRef({ applied: scenarioApplied, result: activeScenarioResult });
  scenarioRef.current = { applied: scenarioApplied, result: activeScenarioResult };

  const scenarioHighlightGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(() => {
    if (!corridor || !scenarioApplied || !activeScenarioResult) {
      return { type: 'FeatureCollection', features: [] };
    }
    const seg = corridor.segments.find((s) => s.id === activeScenarioResult.segmentId);
    if (!seg) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            id: seg.id,
            simulatedLevel: activeScenarioResult.simulatedLevel,
            simulatedScore: activeScenarioResult.simulatedScore ?? -1,
            scoreDelta: activeScenarioResult.scoreDelta,
            presetLabel: activeScenarioResult.presetLabel,
          },
          geometry: seg.geometry,
        },
      ],
    };
  }, [corridor, scenarioApplied, activeScenarioResult]);

  const inspectionPointsGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    if (!corridor) return { type: 'FeatureCollection', features: [] };
    const segById = new Map(corridor.segments.map((s) => [s.id, s]));
    return {
      type: 'FeatureCollection',
      features: inspections
        .map((insp) => {
          const seg = segById.get(insp.segmentId);
          if (!seg) return null;
          return {
            type: 'Feature' as const,
            properties: {
              id: insp.id,
              segmentId: insp.segmentId,
              status: insp.status,
              priority: insp.priority,
              locality: insp.locality,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: seg.midpoint,
            },
          };
        })
        .filter((f): f is NonNullable<typeof f> => f !== null),
    };
  }, [corridor, inspections]);

  const heatmapGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    if (!corridor) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: corridor.segments
        .filter((s) => s.assessment.overallScore !== null)
        .map((s) => ({
          type: 'Feature' as const,
          properties: {
            weight: (s.assessment.overallScore ?? 0) / 100,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: s.midpoint,
          },
        })),
    };
  }, [corridor]);

  const blackspotGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    if (!corridor || !(validationOverlay || blackspotsRevealed)) {
      return { type: 'FeatureCollection', features: [] };
    }
    const list = validationResult?.matchDetails ?? [];
    if (list.length > 0) {
      return {
        type: 'FeatureCollection',
        features: list
          .filter((d) => d.blackspot.latitude !== null && d.blackspot.longitude !== null)
          .map((d) => ({
            type: 'Feature' as const,
            properties: {
              id: d.blackspot.id,
              name: d.blackspot.locationName,
              matched: d.matched ? 1 : 0,
              synthetic: d.blackspot.isSyntheticDemo ? 1 : 0,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: [d.blackspot.longitude!, d.blackspot.latitude!],
            },
          })),
      };
    }
    if (validationUseSynthetic) {
      return {
        type: 'FeatureCollection',
        features: corridor.syntheticDemoBlackspots
          .filter((b) => b.latitude !== null && b.longitude !== null)
          .map((b) => ({
            type: 'Feature' as const,
            properties: { id: b.id, name: b.locationName, matched: 0, synthetic: 1 },
            geometry: { type: 'Point' as const, coordinates: [b.longitude!, b.latitude!] },
          })),
      };
    }
    return { type: 'FeatureCollection', features: [] };
  }, [corridor, validationOverlay, blackspotsRevealed, validationResult, validationUseSynthetic]);

  const candidatesGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    if (!validationResult || !blackspotsRevealed) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: validationResult.additionalCandidateStretches.map((c) => ({
        type: 'Feature' as const,
        properties: {
          id: c.id,
          locality: c.locality,
          peakScore: c.peakScore,
          lengthM: c.lengthM,
          firstSegId: c.segmentIds[0],
        },
        geometry: {
          type: 'Point' as const,
          coordinates: c.midpoint,
        },
      })),
    };
  }, [validationResult, blackspotsRevealed]);

  // Initialize MapLibre map once
  useEffect(() => {
    if (!containerRef.current || !corridor || mapRef.current) return;

    const cartoApiKey = (import.meta.env.VITE_CARTO_BASEMAP_API_KEY ?? '').trim();
    const encodedCartoKey = cartoApiKey ? encodeURIComponent(cartoApiKey) : '';
    const hasCartoKey = Boolean(encodedCartoKey);

    if (!hasCartoKey) {
      setBasemapFallback(true);
    }

    const sources: maplibregl.StyleSpecification['sources'] = hasCartoKey
      ? {
          cartoVoyager: {
            type: 'raster',
            tiles: ['a', 'b', 'c', 'd'].map(
              (sub) =>
                `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=${encodedCartoKey}`
            ),
            tileSize: 256,
            attribution:
              '© OpenStreetMap contributors · © CARTO · PreSpot illustrative demo geometry',
          },
          cartoDark: {
            type: 'raster',
            tiles: ['a', 'b', 'c', 'd'].map(
              (sub) =>
                `https://${sub}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}@2x.png?key=${encodedCartoKey}`
            ),
            tileSize: 256,
            attribution:
              '© OpenStreetMap contributors · © CARTO · PreSpot illustrative demo geometry',
          },
        }
      : {};

    const layers: maplibregl.StyleSpecification['layers'] = [
      {
        id: 'bg-fallback',
        type: 'background',
        paint: { 'background-color': '#EBE9E1' },
      },
      ...(hasCartoKey
        ? [
            {
              id: 'carto-voyager-tiles',
              type: 'raster' as const,
              source: 'cartoVoyager',
              layout: { visibility: basemapStyle === 'voyager' ? ('visible' as const) : ('none' as const) },
              paint: {
                'raster-opacity': 1,
                'raster-contrast': 0.08,
                'raster-saturation': -0.08,
                'raster-brightness-max': 0.96,
              },
            },
            {
              id: 'carto-dark-tiles',
              type: 'raster' as const,
              source: 'cartoDark',
              layout: { visibility: basemapStyle === 'dark' ? ('visible' as const) : ('none' as const) },
              paint: {
                'raster-opacity': 0.92,
                'raster-saturation': -0.88,
                'raster-contrast': 0.28,
                'raster-brightness-max': 0.68,
                'raster-brightness-min': 0.08,
              },
            },
          ]
        : []),
    ];

    const style: maplibregl.StyleSpecification = {
      version: 8,
      name: 'PreSpot Corridor Map',
      sources,
      layers,
    };

    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: DEFAULT_CENTER,
      zoom: compact ? 9.2 : DEFAULT_ZOOM,
      pitch: compact ? 0 : 28,
      bearing: -16,
      maxZoom: 18,
      minZoom: 7.5,
      attributionControl: { compact: true },
    });

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });
    popupRef.current = popup;
    mapRef.current = map;

    map.on('error', (e) => {
      // If external tiles fail (offline / blocked network), silently degrade to local dark background
      if (e && e.error && /tile|fetch|network|status/i.test(String(e.error.message ?? ''))) {
        setBasemapFallback(true);
      }
    });

    map.on('load', () => {
      // Corridor glow backdrop
      map.addSource('corridor-line', {
        type: 'geojson',
        data: corridor.corridorGeoJson,
      });
      map.addLayer({
        id: 'corridor-casing',
        type: 'line',
        source: 'corridor-line',
        paint: {
          'line-color': basemapStyle === 'voyager' ? '#261410' : '#B33952',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 11, 12, 17, 14, 26],
          'line-opacity': 0.88,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      // Buildings layer
      map.addSource('buildings', {
        type: 'geojson',
        data: corridor.buildingsGeoJson,
      });
      map.addLayer({
        id: 'buildings-extrusion',
        type: 'fill-extrusion',
        source: 'buildings',
        minzoom: 12,
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'type'],
            'institutional',
            '#334E68',
            'commercial',
            '#2B4157',
            '#1D2B3A',
          ],
          'fill-extrusion-height': ['get', 'heightM'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.78,
        },
      });
      map.addLayer({
        id: 'buildings-flat',
        type: 'fill',
        source: 'buildings',
        maxzoom: 12,
        paint: {
          'fill-color': '#25374A',
          'fill-opacity': 0.65,
        },
      });

      // Risk density heatmap
      map.addSource('risk-heatmap', {
        type: 'geojson',
        data: heatmapGeoJson,
      });
      map.addLayer({
        id: 'risk-heatmap-layer',
        type: 'heatmap',
        source: 'risk-heatmap',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 8, 0.7, 14, 1.8],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 8, 16, 14, 34],
          'heatmap-opacity': 0.52,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(11, 17, 32, 0)',
            0.25,
            '#2B7A63',
            0.55,
            '#EFB11D',
            0.8,
            '#D6536D',
            1,
            '#E43D12',
          ],
        },
      });

      // Primary highway 100 m segments
      map.addSource('segments', {
        type: 'geojson',
        data: corridor.segmentsGeoJson,
      });

      map.addLayer({
        id: 'segments-selected-halo',
        type: 'line',
        source: 'segments',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': '#D6536D',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 18, 14, 32],
          'line-opacity': 0.36,
          'line-blur': 4,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      // Soft restrained illumination underneath highway risk segments
      map.addLayer({
        id: 'segments-ambient-glow',
        type: 'line',
        source: 'segments',
        paint: {
          'line-color': [
            'match',
            ['get', 'riskLevel'],
            'CRITICAL',
            RISK_COLORS.CRITICAL,
            'HIGH',
            RISK_COLORS.HIGH,
            'MODERATE',
            RISK_COLORS.MODERATE,
            'LOWER',
            RISK_COLORS.LOWER,
            RISK_COLORS.INSUFFICIENT_DATA,
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 10, 12, 16, 15, 24],
          'line-opacity': 0.28,
          'line-blur': 5,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addLayer({
        id: 'segments-line',
        type: 'line',
        source: 'segments',
        paint: {
          'line-color': [
            'match',
            ['get', 'riskLevel'],
            'CRITICAL',
            RISK_COLORS.CRITICAL,
            'HIGH',
            RISK_COLORS.HIGH,
            'MODERATE',
            RISK_COLORS.MODERATE,
            'LOWER',
            RISK_COLORS.LOWER,
            RISK_COLORS.INSUFFICIENT_DATA,
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.5, 12, 7.5, 15, 12],
          'line-opacity': 0.96,
        },
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
      });

      map.addLayer({
        id: 'segments-selected-core',
        type: 'line',
        source: 'segments',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': '#261410',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 6.5, 14, 15],
          'line-opacity': 0.95,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      // Live simulated scenario target highlight (synchronized with 3D Twin & Simulator)
      map.addSource('scenario-highlight', {
        type: 'geojson',
        data: scenarioHighlightGeoJson,
      });
      map.addLayer({
        id: 'scenario-highlight-halo',
        type: 'line',
        source: 'scenario-highlight',
        paint: {
          'line-color': '#E43D12',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 18, 14, 34],
          'line-opacity': 0.42,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
      map.addLayer({
        id: 'scenario-highlight-line',
        type: 'line',
        source: 'scenario-highlight',
        paint: {
          'line-color': [
            'match',
            ['get', 'simulatedLevel'],
            'CRITICAL',
            RISK_COLORS.CRITICAL,
            'HIGH',
            RISK_COLORS.HIGH,
            'MODERATE',
            RISK_COLORS.MODERATE,
            'LOWER',
            RISK_COLORS.LOWER,
            '#EFB11D',
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 7, 12, 11, 15, 16],
          'line-opacity': 1,
          'line-dasharray': [2, 1],
        },
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
      });

      // Invisible wider hit target for effortless clicking
      map.addLayer({
        id: 'segments-hit',
        type: 'line',
        source: 'segments',
        paint: {
          'line-color': '#000000',
          'line-opacity': 0,
          'line-width': 22,
        },
      });

      // POIs source
      map.addSource('pois', {
        type: 'geojson',
        data: corridor.poisGeoJson,
      });

      map.addLayer({
        id: 'pois-schools',
        type: 'circle',
        source: 'pois',
        minzoom: 11,
        filter: ['==', ['get', 'category'], 'school'],
        paint: {
          'circle-radius': 4.5,
          'circle-color': '#EFB11D',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#EBE9E1',
        },
      });
      map.addLayer({
        id: 'pois-hospitals',
        type: 'circle',
        source: 'pois',
        minzoom: 11,
        filter: ['==', ['get', 'category'], 'hospital'],
        paint: {
          'circle-radius': 4.5,
          'circle-color': '#E43D12',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#EBE9E1',
        },
      });
      map.addLayer({
        id: 'pois-busStops',
        type: 'circle',
        source: 'pois',
        minzoom: 11.5,
        filter: ['==', ['get', 'category'], 'bus_stop'],
        paint: {
          'circle-radius': 4,
          'circle-color': '#E43D12',
          'circle-stroke-width': 1,
          'circle-stroke-color': '#EBE9E1',
        },
      });
      map.addLayer({
        id: 'pois-intersections',
        type: 'circle',
        source: 'pois',
        minzoom: 11.5,
        filter: ['==', ['get', 'category'], 'intersection'],
        paint: {
          'circle-radius': 3.5,
          'circle-color': '#D6536D',
          'circle-stroke-width': 1,
          'circle-stroke-color': '#EBE9E1',
        },
      });
      map.addLayer({
        id: 'pois-settlements',
        type: 'symbol',
        source: 'pois',
        filter: ['==', ['get', 'category'], 'settlement'],
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-offset': [0, 0.8],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': basemapStyle === 'voyager' ? '#261410' : '#EBE9E1',
          'text-halo-color': basemapStyle === 'voyager' ? 'rgba(255,255,255,0.94)' : '#261410',
          'text-halo-width': 2.0,
        },
      });

      // Inspections layer
      map.addSource('inspections', {
        type: 'geojson',
        data: inspectionPointsGeoJson,
      });
      map.addLayer({
        id: 'inspections-layer',
        type: 'circle',
        source: 'inspections',
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#E43D12',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#EBE9E1',
        },
      });

      // Validation blackspots layer
      map.addSource('blackspots', {
        type: 'geojson',
        data: blackspotGeoJson,
      });
      map.addLayer({
        id: 'blackspots-ring',
        type: 'circle',
        source: 'blackspots',
        paint: {
          'circle-radius': 13,
          'circle-color': [
            'case',
            ['==', ['get', 'matched'], 1],
            VALIDATION_COLORS.overlapCaptured,
            VALIDATION_COLORS.missedBlackspot,
          ],
          'circle-opacity': 0.24,
          'circle-stroke-width': 2.2,
          'circle-stroke-color': [
            'case',
            ['==', ['get', 'matched'], 1],
            VALIDATION_COLORS.overlapCaptured,
            VALIDATION_COLORS.missedBlackspot,
          ],
        },
      });
      map.addLayer({
        id: 'blackspots-core',
        type: 'circle',
        source: 'blackspots',
        paint: {
          'circle-radius': 5.5,
          'circle-color': VALIDATION_COLORS.officialBlackspot,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#EBE9E1',
        },
      });

      // Additional candidate stretches layer
      map.addSource('candidates', {
        type: 'geojson',
        data: candidatesGeoJson,
      });
      map.addLayer({
        id: 'candidates-layer',
        type: 'circle',
        source: 'candidates',
        paint: {
          'circle-radius': 6,
          'circle-color': VALIDATION_COLORS.additionalCandidate,
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#EBE9E1',
        },
      });

      // Hover & click interactions
      map.on('mouseenter', 'segments-hit', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'segments-hit', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });
      map.on('mousemove', 'segments-hit', (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const p = feat.properties ?? {};
        const score = Number(p.riskScore);
        const level = String(p.riskLevel ?? 'INSUFFICIENT_DATA') as keyof typeof RISK_COLORS;
        const scoreText = score >= 0 ? `${score.toFixed(1)} / 100` : 'Insufficient data';
        const segId = String(p.id ?? '');
        const segObj = corridor.segments.find((s) => s.id === segId);
        const chainageLabel = segObj
          ? `${formatChainage(segObj)} (${segObj.corridorStartKm.toFixed(1)} km offset)`
          : `KM ${Number(p.approximateChainageKm ?? p.corridorStartKm ?? 0).toFixed(1)}`;
        const color = RISK_COLORS[level] ?? '#5B423B';

        // Safe DOM construction with textContent
        const div = document.createElement('div');
        div.style.minWidth = '205px';
        div.style.fontFamily = 'var(--font-sans)';
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:4px;';
        const idEl = document.createElement('span');
        idEl.style.cssText = 'font-family:var(--font-mono);font-size:11px;font-weight:600;color:#261410;';
        idEl.textContent = segId;
        const scoreEl = document.createElement('span');
        scoreEl.style.cssText = `font-family:var(--font-mono);font-size:11px;font-weight:600;color:${color};`;
        scoreEl.textContent = scoreText;
        header.append(idEl, scoreEl);

        const loc = document.createElement('div');
        loc.style.cssText = 'font-size:11px;color:#261410;margin-bottom:3px;';
        loc.textContent = String(p.locality ?? '');

        const meta = document.createElement('div');
        meta.style.cssText = 'font-size:10px;color:#5B423B;';
        meta.textContent = `${RISK_LABELS[level]} · ${chainageLabel}`;
        div.append(header, loc, meta);

        const liveSim = scenarioRef.current;
        if (
          liveSim.applied &&
          liveSim.result &&
          segId === liveSim.result.segmentId
        ) {
          const simEl = document.createElement('div');
          simEl.style.cssText =
            'margin-top:4px;padding-top:4px;border-top:1px solid #C8C0B0;font-size:10px;color:#EFB11D;font-family:var(--font-mono);';
          simEl.textContent = `Simulated: ${liveSim.result.simulatedScore?.toFixed(1) ?? 'N/A'}/100 (${liveSim.result.scoreDelta >= 0 ? '+' : ''}${liveSim.result.scoreDelta.toFixed(1)})`;
          div.append(simEl);
        }

        popup.setLngLat(e.lngLat).setDOMContent(div).addTo(map);
      });

      map.on('click', 'segments-hit', (e) => {
        const feat = e.features?.[0];
        const segId = feat?.properties?.id;
        if (segId) {
          selectSegment(String(segId), true);
        }
      });

      map.on('click', 'inspections-layer', (e) => {
        const segId = e.features?.[0]?.properties?.segmentId;
        if (segId) selectSegment(String(segId), true);
      });

      map.on('click', 'candidates-layer', (e) => {
        const segId = e.features?.[0]?.properties?.firstSegId;
        if (segId) selectSegment(String(segId), true);
      });

      setMapReady(true);
    });

    const resizeTarget = containerRef.current;
    const ro = resizeTarget
      ? new ResizeObserver(() => {
          try {
            map.resize();
          } catch {
            // ignore resize during teardown
          }
        })
      : null;
    if (ro && resizeTarget) ro.observe(resizeTarget);

    return () => {
      ro?.disconnect();
      popup.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [corridor]);

  // Sync dynamic sources
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      (map.getSource('inspections') as maplibregl.GeoJSONSource | undefined)?.setData(
        inspectionPointsGeoJson
      );
      (map.getSource('blackspots') as maplibregl.GeoJSONSource | undefined)?.setData(
        blackspotGeoJson
      );
      (map.getSource('candidates') as maplibregl.GeoJSONSource | undefined)?.setData(
        candidatesGeoJson
      );
      (map.getSource('scenario-highlight') as maplibregl.GeoJSONSource | undefined)?.setData(
        scenarioHighlightGeoJson
      );
    } catch {
      // ignore transient source update race during style reload
    }
  }, [mapReady, inspectionPointsGeoJson, blackspotGeoJson, candidatesGeoJson, scenarioHighlightGeoJson]);

  // Switch between high-contrast daylight Voyager and brightened Dark Matter basemaps
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      if (map.getLayer('carto-voyager-tiles')) {
        map.setLayoutProperty(
          'carto-voyager-tiles',
          'visibility',
          basemapStyle === 'voyager' ? 'visible' : 'none'
        );
      }
      if (map.getLayer('carto-dark-tiles')) {
        map.setLayoutProperty(
          'carto-dark-tiles',
          'visibility',
          basemapStyle === 'dark' ? 'visible' : 'none'
        );
      }
      if (map.getLayer('corridor-casing')) {
        map.setPaintProperty(
          'corridor-casing',
          'line-color',
          basemapStyle === 'voyager' ? '#261410' : '#FFA2B6'
        );
      }
      if (map.getLayer('pois-settlements')) {
        map.setPaintProperty(
          'pois-settlements',
          'text-color',
          basemapStyle === 'voyager' ? '#261410' : '#EBE9E1'
        );
        map.setPaintProperty(
          'pois-settlements',
          'text-halo-color',
          basemapStyle === 'voyager' ? 'rgba(255,255,255,0.94)' : '#261410'
        );
      }
    } catch {
      // ignore transient style race
    }
  }, [mapReady, basemapStyle]);

  // Sync selected highlight, risk filter, and frozen validation highlight
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    try {
      const selFilter: maplibregl.FilterSpecification = ['==', ['get', 'id'], selectedSegmentId ?? ''];
      if (map.getLayer('segments-selected-halo')) map.setFilter('segments-selected-halo', selFilter);
      if (map.getLayer('segments-selected-core')) map.setFilter('segments-selected-core', selFilter);

      if (map.getLayer('segments-line')) {
        if (validationOverlay && frozenSnapshot && frozenSnapshot.selectedSegmentIds.length > 0) {
          map.setPaintProperty('segments-line', 'line-opacity', [
            'case',
            ['in', ['get', 'id'], ['literal', frozenSnapshot.selectedSegmentIds]],
            0.98,
            0.22,
          ]);
          if (map.getLayer('segments-ambient-glow')) {
            map.setPaintProperty('segments-ambient-glow', 'line-opacity', [
              'case',
              ['in', ['get', 'id'], ['literal', frozenSnapshot.selectedSegmentIds]],
              0.32,
              0.04,
            ]);
          }
        } else if (riskFilter !== 'ALL') {
          map.setPaintProperty('segments-line', 'line-opacity', [
            'case',
            ['==', ['get', 'riskLevel'], riskFilter],
            0.98,
            0.16,
          ]);
          if (map.getLayer('segments-ambient-glow')) {
            map.setPaintProperty('segments-ambient-glow', 'line-opacity', [
              'case',
              ['==', ['get', 'riskLevel'], riskFilter],
              0.34,
              0.03,
            ]);
          }
        } else {
          map.setPaintProperty('segments-line', 'line-opacity', 0.96);
          if (map.getLayer('segments-ambient-glow')) {
            map.setPaintProperty('segments-ambient-glow', 'line-opacity', 0.28);
          }
        }
      }
    } catch {
      // ignore transient layer update race
    }
  }, [mapReady, selectedSegmentId, riskFilter, validationOverlay, frozenSnapshot]);

  // Sync layer visibility toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = (b: boolean) => (b ? 'visible' : 'none');

    try {
      if (map.getLayer('buildings-extrusion'))
        map.setLayoutProperty('buildings-extrusion', 'visibility', vis(layerVisibility.buildings));
      if (map.getLayer('buildings-flat'))
        map.setLayoutProperty('buildings-flat', 'visibility', vis(layerVisibility.buildings));
      if (map.getLayer('pois-schools'))
        map.setLayoutProperty('pois-schools', 'visibility', vis(layerVisibility.schools));
      if (map.getLayer('pois-hospitals'))
        map.setLayoutProperty('pois-hospitals', 'visibility', vis(layerVisibility.hospitals));
      if (map.getLayer('pois-busStops'))
        map.setLayoutProperty('pois-busStops', 'visibility', vis(layerVisibility.busStops));
      if (map.getLayer('pois-intersections'))
        map.setLayoutProperty('pois-intersections', 'visibility', vis(layerVisibility.intersections));
      if (map.getLayer('pois-settlements'))
        map.setLayoutProperty('pois-settlements', 'visibility', vis(layerVisibility.settlements));
      if (map.getLayer('inspections-layer'))
        map.setLayoutProperty('inspections-layer', 'visibility', vis(layerVisibility.inspections));
      if (map.getLayer('risk-heatmap-layer'))
        map.setLayoutProperty('risk-heatmap-layer', 'visibility', vis(layerVisibility.heatmap));
    } catch {
      // ignore transient visibility update race
    }
  }, [mapReady, layerVisibility]);

  // Smooth flyTo on selection or reset camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !corridor) return;
    if (flyToCounter === 0) return;

    if (!selectedSegmentId) {
      map.flyTo({
        center: DEFAULT_CENTER,
        zoom: compact ? 9.2 : DEFAULT_ZOOM,
        pitch: compact ? 0 : 28,
        bearing: -16,
        duration: 900,
      });
      return;
    }

    const seg = corridor.segments.find((s) => s.id === selectedSegmentId);
    if (!seg) return;
    map.flyTo({
      center: seg.midpoint,
      zoom: 14.3,
      pitch: 42,
      bearing: seg.bearingDeg - 180,
      duration: 950,
    });
  }, [flyToCounter, selectedSegmentId, mapReady, corridor, compact]);

  // Zoom out smoothly when validation blackspots are revealed
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !validationOverlay || !blackspotsRevealed) return;
    map.flyTo({
      center: DEFAULT_CENTER,
      zoom: 9.7,
      pitch: 18,
      bearing: -12,
      duration: 1100,
    });
  }, [blackspotsRevealed, validationOverlay, mapReady]);

  const toggleFullscreen = async () => {
    const el = mapWrapRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen may be blocked in sandboxed iframe
    }
  };

  return (
    <div
      ref={mapWrapRef}
      className={`relative w-full h-full overflow-hidden bg-[#EBE9E1] ${className}`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Subtle top-left fallback notice only when external tiles are unreachable */}
      {basemapFallback && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md glass-panel px-2.5 py-1 text-[11px] text-[#5B423B]">
          Local corridor geometry mode — external basemap unavailable
        </div>
      )}

      {/* Elegant floating glassmorphic map controls (top-right) */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-md glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-md glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() =>
            mapRef.current?.flyTo({
              center: DEFAULT_CENTER,
              zoom: compact ? 9.2 : DEFAULT_ZOOM,
              pitch: compact ? 0 : 28,
              bearing: -16,
              duration: 750,
            })
          }
          title="Reset camera"
          aria-label="Reset camera"
          className="flex h-8 w-8 items-center justify-center rounded-md glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setBasemapStyle((s) => (s === 'voyager' ? 'dark' : 'voyager'))}
          title={basemapStyle === 'voyager' ? 'Switch to dark basemap' : 'Switch to light map'}
          aria-label="Toggle basemap contrast"
          className="flex h-8 w-8 items-center justify-center rounded-md glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
        >
          {basemapStyle === 'voyager' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-[#5B423B]" />}
        </button>
        <button
          type="button"
          onClick={() => setLayersOpen((o) => !o)}
          title="Toggle map layers"
          aria-label="Toggle map layers"
          className={`flex h-8 w-8 items-center justify-center rounded-md border backdrop-blur-md transition-all cursor-pointer ${
            layersOpen
              ? 'border-[#E43D12] bg-[#FFA2B6]/15 text-[#C2310C] shadow-[0_8px_24px_rgba(2,6,23,0.4)]'
              : 'glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
        </button>
        {!compact && (
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
            aria-label="Toggle fullscreen"
            className="flex h-8 w-8 items-center justify-center rounded-md glass-panel text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Layer toggle popover */}
      {layersOpen && (
        <div className="absolute top-3 right-13 z-20 w-48 rounded-md glass-panel p-3 animate-view-enter">
          <div className="mb-2 text-[11px] font-semibold text-[#261410]">Map layers</div>
          <div className="flex flex-col gap-1">
            {LAYER_META.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleLayer(item.key)}
                className="flex items-center justify-between rounded px-1.5 py-1 text-left text-xs hover:bg-[#FFE4EA]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-[#261410]">
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: layerVisibility[item.key] ? item.color : '#C8C0B0' }}
                  />
                  {item.label}
                </span>
                <span className="text-[10px] font-mono text-[#5B423B]">
                  {layerVisibility[item.key] ? 'ON' : 'OFF'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clean horizontal glassmorphic legend pinned bottom-left */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md glass-panel px-3 py-1.5 text-[11px] text-[#5B423B]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[1px]" style={{ backgroundColor: RISK_COLORS.CRITICAL }} />
          Critical (80+)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[1px]" style={{ backgroundColor: RISK_COLORS.HIGH }} />
          High (60–79)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[1px]" style={{ backgroundColor: RISK_COLORS.MODERATE }} />
          Moderate (40–59)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[1px]" style={{ backgroundColor: RISK_COLORS.LOWER }} />
          Lower (&lt;40)
        </span>
        {scenarioApplied && activeScenarioResult && (
          <>
            <span className="text-[#C8C0B0]">|</span>
            <span className="inline-flex items-center gap-1.5 text-[#8F6504]">
              <span
                className="h-2 w-4 rounded-[1px] border border-[#8F6504]"
                style={{ backgroundColor: RISK_COLORS[activeScenarioResult.simulatedLevel] }}
              />
              Simulated: {activeScenarioResult.segmentId} ({activeScenarioResult.simulatedScore?.toFixed(1)})
            </span>
          </>
        )}
        {validationOverlay && blackspotsRevealed && (
          <>
            <span className="text-[#C8C0B0]">|</span>
            <span className="inline-flex items-center gap-1.5 text-[#261410]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: VALIDATION_COLORS.officialBlackspot }} />
              {validationUseSynthetic ? 'Synthetic marker' : 'Official lead'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#2B7A63]">
              <Crosshair className="w-3 h-3" />
              Captured overlap
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#8F6504]">
              <span className="h-2.5 w-2.5 rounded-full border border-[#8F6504]" />
              Missed
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#AD334D]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D6536D]" />
              Additional candidate
            </span>
          </>
        )}
      </div>
    </div>
  );
};
