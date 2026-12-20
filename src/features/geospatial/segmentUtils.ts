import { classifyRiskLevel } from '../risk/riskEngine';
import type {
  CorridorDataBundle,
  DataIntegrityIssue,
  DataIntegrityReport,
  Inspection,
  RiskAlert,
  RiskConfiguration,
  RoadSegment,
} from '../../types';

/**
 * Single canonical chainage source used across every PreSpot view:
 * 2D map, 3D scene milestones/gantries/callouts, ranking tables, alerts,
 * inspections, risk analysis, and simulator.
 *
 * Uses the historical NH 32 reference chainage (`approximateChainageKm`, KM 51–121)
 * as the primary highway marker so a segment like NH32-0609 ALWAYS shows the same
 * KM value (e.g. KM 118.0) everywhere, while corridor-relative distance (0–63.5 km)
 * is explicitly labeled as "corridor offset" when shown in detail views.
 */
export function getDisplayChainageKm(segment: Pick<RoadSegment, 'approximateChainageKm' | 'corridorStartKm'>): number {
  const val = segment.approximateChainageKm;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.round(val * 10) / 10;
  }
  return Math.round((segment.corridorStartKm ?? 0) * 10) / 10;
}

export function formatChainage(
  segment: Pick<RoadSegment, 'approximateChainageKm' | 'corridorStartKm'>,
  options?: { prefix?: string }
): string {
  const prefix = options?.prefix ?? 'KM ';
  return `${prefix}${getDisplayChainageKm(segment).toFixed(1)}`;
}

export function formatCorridorOffset(
  segment: Pick<RoadSegment, 'corridorStartKm' | 'corridorEndKm'>
): string {
  return `${segment.corridorStartKm.toFixed(1)}–${segment.corridorEndKm.toFixed(1)} km offset`;
}

export function formatChainageDetail(
  segment: Pick<RoadSegment, 'approximateChainageKm' | 'corridorStartKm' | 'corridorEndKm'>
): string {
  return `${formatChainage(segment)} (approx. NH 32) · ${segment.corridorStartKm.toFixed(1)} km from corridor start`;
}

export function formatSegmentHeadline(segment: RoadSegment): string {
  return `${segment.id} · ${segment.locality} · ${formatChainage(segment)}`;
}

function isValidCoordPair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const [lng, lat] = coord;
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Validates the loaded corridor dataset, alerts, and inspections for structural
 * and mathematical consistency. Never throws; returns a structured report.
 */
export function validateCorridorDataset(
  corridor: CorridorDataBundle,
  config: RiskConfiguration,
  inspections: Inspection[] = [],
  alerts: RiskAlert[] = []
): DataIntegrityReport {
  const issues: DataIntegrityIssue[] = [];
  const seenIds = new Set<string>();
  const segmentMap = new Map<string, RoadSegment>();

  let validCoordsCount = 0;
  let validScoresCount = 0;
  let validChainageCount = 0;

  for (const seg of corridor.segments) {
    // 1. Duplicate IDs
    if (!seg.id || typeof seg.id !== 'string') {
      issues.push({
        severity: 'ERROR',
        code: 'MISSING_SEGMENT_ID',
        message: `Segment at index ${seg.index} has a missing or invalid ID.`,
      });
      continue;
    }
    if (seenIds.has(seg.id)) {
      issues.push({
        severity: 'ERROR',
        code: 'DUPLICATE_SEGMENT_ID',
        segmentId: seg.id,
        message: `Duplicate segment ID detected: ${seg.id}.`,
      });
    } else {
      seenIds.add(seg.id);
      segmentMap.set(seg.id, seg);
    }

    // 2. Coordinates & geometry alignment
    const coordsValid =
      isValidCoordPair(seg.midpoint) &&
      seg.geometry?.type === 'LineString' &&
      Array.isArray(seg.geometry.coordinates) &&
      seg.geometry.coordinates.length >= 2 &&
      seg.geometry.coordinates.every(isValidCoordPair);

    if (!coordsValid) {
      issues.push({
        severity: 'ERROR',
        code: 'INVALID_COORDINATES',
        segmentId: seg.id,
        message: `${seg.id} contains missing or out-of-range geographic coordinates.`,
      });
    } else {
      validCoordsCount += 1;
    }

    // 3. Chainage & length sanity
    const chainageValid =
      Number.isFinite(seg.corridorStartKm) &&
      Number.isFinite(seg.corridorEndKm) &&
      seg.corridorStartKm >= 0 &&
      seg.corridorEndKm >= seg.corridorStartKm &&
      Number.isFinite(seg.approximateChainageKm) &&
      seg.approximateChainageKm >= 0 &&
      Number.isFinite(seg.lengthM) &&
      seg.lengthM > 0;

    if (!chainageValid) {
      issues.push({
        severity: 'ERROR',
        code: 'INVALID_CHAINAGE',
        segmentId: seg.id,
        message: `${seg.id} has invalid chainage or segment length values.`,
      });
    } else {
      validChainageCount += 1;
    }

    // 4. Risk score & category consistency
    const score = seg.assessment?.overallScore ?? null;
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
      issues.push({
        severity: 'ERROR',
        code: 'OUT_OF_RANGE_SCORE',
        segmentId: seg.id,
        message: `${seg.id} has out-of-range risk score: ${String(score)}.`,
      });
    } else {
      validScoresCount += 1;
    }

    if (!seg.assessment?.riskLevel) {
      issues.push({
        severity: 'ERROR',
        code: 'MISSING_RISK_CATEGORY',
        segmentId: seg.id,
        message: `${seg.id} is missing a risk classification category.`,
      });
    } else {
      const expected = classifyRiskLevel(score, config);
      if (seg.assessment.riskLevel !== expected) {
        issues.push({
          severity: 'WARNING',
          code: 'RISK_CATEGORY_MISMATCH',
          segmentId: seg.id,
          message: `${seg.id} category "${seg.assessment.riskLevel}" does not match score ${score} (expected "${expected}").`,
        });
      }
    }
  }

  // 5. Inspection-to-segment reference integrity
  let invalidInspectionRefs = 0;
  for (const insp of inspections) {
    if (!segmentMap.has(insp.segmentId)) {
      invalidInspectionRefs += 1;
      issues.push({
        severity: 'WARNING',
        code: 'ORPHAN_INSPECTION_REF',
        segmentId: insp.segmentId,
        message: `Inspection ${insp.id} references unknown segment ${insp.segmentId}.`,
      });
    }
  }

  // 6. Alert-to-segment reference integrity
  let invalidAlertRefs = 0;
  for (const alert of alerts) {
    if (!segmentMap.has(alert.segmentId)) {
      invalidAlertRefs += 1;
      issues.push({
        severity: 'ERROR',
        code: 'INVALID_ALERT_LINK',
        segmentId: alert.segmentId,
        message: `Alert ${alert.id} references unknown segment ${alert.segmentId}.`,
      });
    }
  }

  // 7. Metadata segment count match
  if (corridor.metadata.totalSegments !== corridor.segments.length) {
    issues.push({
      severity: 'WARNING',
      code: 'METADATA_COUNT_MISMATCH',
      message: `Metadata reports ${corridor.metadata.totalSegments} segments, but ${corridor.segments.length} were loaded.`,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'ERROR').length;
  const warningCount = issues.filter((i) => i.severity === 'WARNING').length;

  return {
    checkedAt: new Date().toISOString(),
    isHealthy: errorCount === 0,
    totalSegments: corridor.segments.length,
    uniqueIds: seenIds.size,
    validCoordsCount,
    validChainageCount,
    validScoresCount,
    invalidInspectionRefs,
    invalidAlertRefs,
    errorCount,
    warningCount,
    issues: issues.slice(0, 50),
  };
}
