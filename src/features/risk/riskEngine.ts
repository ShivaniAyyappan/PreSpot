import { DEFAULT_RISK_CONFIG } from '../../config/riskConfig';
import type {
  CorridorRiskIndex,
  FactorContributionItem,
  RiskAssessment,
  RiskConfiguration,
  RiskExplanationFactor,
  RiskFeatures,
  RiskLevel,
  RoadSegment,
} from '../../types';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Inverse distance decay transform: 1 at 0m, decaying smoothly toward 0 beyond scaleM.
 */
export function proximityScore(distanceM: number | null, maxEffectiveM: number): number | null {
  if (distanceM === null || !Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM >= maxEffectiveM) return 0;
  const ratio = 1 - distanceM / maxEffectiveM;
  return clamp01(ratio * ratio * (3 - 2 * ratio)); // smoothstep decay
}

/**
 * Bounded saturation transform to prevent a single extreme outlier from dominating.
 * Uses 1 - exp(-x / halfScale).
 */
export function boundedSaturation(value: number | null, scale: number): number | null {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  return clamp01(1 - Math.exp(-value / scale));
}

/**
 * Availability-aware weighted mean: only sums available components and tracks
 * the fraction of weight that was actually observable.
 */
function weightedMeanAvailable(
  items: Array<{ value: number | null; weight: number }>
): { score: number | null; coverage: number } {
  let num = 0;
  let den = 0;
  let totalW = 0;
  for (const item of items) {
    totalW += item.weight;
    if (item.value !== null && Number.isFinite(item.value)) {
      num += clamp01(item.value) * item.weight;
      den += item.weight;
    }
  }
  const coverage = totalW > 0 ? den / totalW : 0;
  if (den <= 0) return { score: null, coverage: 0 };
  return { score: clamp01(num / den), coverage };
}

/**
 * Core deterministic PreSpot risk formula:
 * Risk Score = 100 * (w_interaction * E * S + w_conflict * C)
 * With default weights w_interaction = 0.70, w_conflict = 0.30.
 *
 * Example: E = 0.90, S = 0.95, C = 0.80 -> 100 * (0.70 * 0.90 * 0.95 + 0.30 * 0.80) = 83.85
 */
export function computeCompositeRiskScore(
  exposure: number,
  speedPotential: number,
  conflictPotential: number,
  config: RiskConfiguration = DEFAULT_RISK_CONFIG
): number {
  const e = clamp01(exposure);
  const s = clamp01(speedPotential);
  const c = clamp01(conflictPotential);
  const { interactionWeight, conflictWeight } = config.formulaWeights;
  const raw = 100 * (interactionWeight * e * s + conflictWeight * c);
  return Math.round(Math.max(0, Math.min(100, raw)) * 100) / 100;
}

export function classifyRiskLevel(
  score: number | null,
  config: RiskConfiguration = DEFAULT_RISK_CONFIG
): RiskLevel {
  if (score === null || !Number.isFinite(score)) return 'INSUFFICIENT_DATA';
  if (score >= config.thresholds.critical) return 'CRITICAL';
  if (score >= config.thresholds.high) return 'HIGH';
  if (score >= config.thresholds.moderate) return 'MODERATE';
  return 'LOWER';
}

/**
 * Evaluates a single road segment purely from observable geographical features.
 *
 * STRICT ISOLATION GUARANTEE:
 * - Never reads official blackspot identifiers, coordinates, or historical crash counts.
 * - Never reads `features.simulatedTelemetry` (Enhanced Demo data is strictly ignored).
 * - Never interprets null OSM tags (e.g., `hasPedestrianCrossingMapped === null`) as verified absence.
 */
export function assessSegmentRisk(
  segmentId: string,
  features: RiskFeatures,
  config: RiskConfiguration = DEFAULT_RISK_CONFIG
): RiskAssessment {
  const missingFields: string[] = [];
  if (features.buildingDensityScore === null && features.buildingCount100m === null) {
    missingFields.push('Building density (100m)');
  }
  if (features.nearestSchoolM === null) missingFields.push('School proximity');
  if (features.nearestHospitalM === null) missingFields.push('Hospital proximity');
  if (features.nearestBusStopM === null) missingFields.push('Bus stop proximity');
  if (features.intersectionsWithin100m === null) missingFields.push('Intersections');
  if (features.laneCount === null) missingFields.push('Lane count');
  if (features.postedSpeedLimitKmh === null) missingFields.push('Posted speed limit');
  if (features.straightnessIndex === null) missingFields.push('Road straightness');
  if (features.hasPedestrianCrossingMapped === null) {
    missingFields.push('Pedestrian crossing tag (unknown, not assumed absent)');
  }

  // 1. EXPOSURE (E)
  const buildingScore =
    features.buildingDensityScore !== null
      ? clamp01(features.buildingDensityScore)
      : boundedSaturation(features.buildingCount100m, 14);
  const schoolScore = proximityScore(features.nearestSchoolM, 350);
  const hospitalScore = proximityScore(features.nearestHospitalM, 350);
  const busStopScore = proximityScore(features.nearestBusStopM, 250);
  const commercialScore = boundedSaturation(features.commercialCount100m, 4.5);
  const settlementScore = proximityScore(features.settlementProximityM, 500);

  const expResult = weightedMeanAvailable([
    { value: buildingScore, weight: config.exposureWeights.buildingDensity },
    { value: schoolScore, weight: config.exposureWeights.schoolProximity },
    { value: hospitalScore, weight: config.exposureWeights.hospitalProximity },
    { value: busStopScore, weight: config.exposureWeights.busStopProximity },
    { value: commercialScore, weight: config.exposureWeights.commercialDensity },
    { value: settlementScore, weight: config.exposureWeights.settlementProximity },
  ]);

  // 2. SPEED POTENTIAL (S) — estimated from road characteristics, NOT measured speed
  const laneNorm =
    features.laneCount !== null ? clamp01((features.laneCount - 1) / 5) : null;
  const speedLimitNorm =
    features.postedSpeedLimitKmh !== null
      ? clamp01((features.postedSpeedLimitKmh - 20) / 80)
      : null;

  const spdResult = weightedMeanAvailable([
    { value: features.straightnessIndex, weight: config.speedWeights.straightness },
    { value: laneNorm, weight: config.speedWeights.laneCount },
    { value: speedLimitNorm, weight: config.speedWeights.speedLimit },
  ]);

  // 3. CONFLICT POTENTIAL (C)
  // Note: Missing pedestrian crossing tag (null) is NEVER penalized as missing infrastructure.
  const intersectionScore = boundedSaturation(features.intersectionsWithin100m, 1.1);
  const sideRoadScore = boundedSaturation(features.sideRoadsWithin100m, 1.8);
  const medianOpeningScore =
    features.medianOpenings !== null ? boundedSaturation(features.medianOpenings, 0.7) : null;
  // Pedestrian demand proxy derives strictly from mapped activity generators (bus stops / schools / commercial)
  const demandComponents: number[] = [];
  if (features.busStopsWithin150m !== null) demandComponents.push(clamp01(features.busStopsWithin150m * 0.65));
  if (features.schoolsWithin250m !== null) demandComponents.push(clamp01(features.schoolsWithin250m * 0.75));
  if (features.commercialCount100m !== null) demandComponents.push(clamp01(features.commercialCount100m / 6));
  const pedDemandScore =
    demandComponents.length > 0
      ? clamp01(demandComponents.reduce((a, b) => a + b, 0) / demandComponents.length)
      : null;

  const confResult = weightedMeanAvailable([
    { value: intersectionScore, weight: config.conflictWeights.intersections },
    { value: sideRoadScore, weight: config.conflictWeights.sideRoads },
    { value: medianOpeningScore, weight: config.conflictWeights.medianOpenings },
    { value: pedDemandScore, weight: config.conflictWeights.pedestrianDemand },
  ]);

  const dataCompleteness = Math.round(((expResult.coverage + spdResult.coverage + confResult.coverage) / 3) * 100) / 100;

  const hasEnoughData =
    dataCompleteness >= config.minimumCompletenessForScoring &&
    expResult.score !== null &&
    spdResult.score !== null &&
    confResult.score !== null;

  const overallScore = hasEnoughData
    ? computeCompositeRiskScore(expResult.score!, spdResult.score!, confResult.score!, config)
    : null;

  const riskLevel = classifyRiskLevel(overallScore, config);

  // Build deterministic human-readable explanations grounded strictly in actual segment features
  const factors: RiskExplanationFactor[] = [];

  if (!hasEnoughData) {
    factors.push({
      id: 'insufficient-data',
      component: 'DATA_QUALITY',
      label: 'Limited mapped geographical information',
      detail: `Only ${Math.round(dataCompleteness * 100)}% of core geographical inputs are populated. Missing data is never treated as evidence of safety.`,
      impact: 'INFO',
      source: 'MISSING',
      valueLabel: `${Math.round(dataCompleteness * 100)}% complete`,
    });
  } else {
    if (features.buildingCount100m !== null && features.buildingCount100m >= 16) {
      factors.push({
        id: 'dense-buildings',
        component: 'EXPOSURE',
        label: 'Dense roadside settlement within 100 metres',
        detail: `${features.buildingCount100m} mapped structures lie within the 100 m analysis buffer (${features.buildingCount50m ?? 0} within 50 m).`,
        impact: 'HIGH',
        source: features.featureSources.buildings ?? 'SIMULATED_DEMO',
        valueLabel: `${features.buildingCount100m} structures`,
      });
    } else if (features.buildingCount100m !== null && features.buildingCount100m >= 8) {
      factors.push({
        id: 'mod-buildings',
        component: 'EXPOSURE',
        label: 'Moderate roadside development nearby',
        detail: `${features.buildingCount100m} structures within 100 m indicate intermittent roadside activity.`,
        impact: 'MEDIUM',
        source: features.featureSources.buildings ?? 'SIMULATED_DEMO',
        valueLabel: `${features.buildingCount100m} structures`,
      });
    }

    if (features.schoolsWithin250m !== null && features.schoolsWithin250m > 0) {
      factors.push({
        id: 'school-zone',
        component: 'EXPOSURE',
        label: 'Nearby mapped school zone',
        detail: `${features.schoolsWithin250m} school indicator(s) within 250 m (nearest ~${Math.round(features.nearestSchoolM ?? 0)} m). High vulnerable-user crossing demand.`,
        impact: 'HIGH',
        source: features.featureSources.pois ?? 'SIMULATED_DEMO',
        valueLabel: `~${Math.round(features.nearestSchoolM ?? 0)} m`,
      });
    }

    if (features.busStopsWithin150m !== null && features.busStopsWithin150m > 0) {
      factors.push({
        id: 'bus-stop',
        component: 'CONFLICT',
        label: 'Roadside bus stop generating pedestrian crossings',
        detail: `${features.busStopsWithin150m} bus stop(s) within 150 m (nearest ~${Math.round(features.nearestBusStopM ?? 0)} m).`,
        impact: 'HIGH',
        source: features.featureSources.pois ?? 'SIMULATED_DEMO',
        valueLabel: `${features.busStopsWithin150m} stop(s)`,
      });
    }

    if (features.intersectionsWithin100m !== null && features.intersectionsWithin100m > 0) {
      factors.push({
        id: 'intersections',
        component: 'CONFLICT',
        label: 'Highway intersection / cross-road conflict',
        detail: `${features.intersectionsWithin100m} mapped intersection(s) and ${features.sideRoadsWithin100m ?? 0} side-road access connection(s) within 100 m.`,
        impact: features.intersectionsWithin100m >= 2 ? 'HIGH' : 'MEDIUM',
        source: features.featureSources.pois ?? 'SIMULATED_DEMO',
        valueLabel: `${features.intersectionsWithin100m} junction(s)`,
      });
    }

    if (features.straightnessIndex !== null && features.straightnessIndex >= 0.85) {
      factors.push({
        id: 'straight-alignment',
        component: 'SPEED',
        label: 'Straight alignment supporting elevated speed potential',
        detail: `Straightness index ${(features.straightnessIndex * 100).toFixed(0)}% (curvature ${features.curvatureDegPer100m ?? 0}°/100 m) on a ${features.laneCount ?? '—'}-lane carriageway.`,
        impact: expResult.score! >= 0.55 ? 'HIGH' : 'MEDIUM',
        source: features.featureSources.curvature ?? 'DERIVED_FEATURE',
        valueLabel: `${(features.straightnessIndex * 100).toFixed(0)}% straight`,
      });
    }

    if (features.medianOpenings !== null && features.medianOpenings > 0) {
      factors.push({
        id: 'median-opening',
        component: 'CONFLICT',
        label: 'Estimated median opening / turning gap',
        detail: `${features.medianOpenings} median opening(s) estimated near this stretch, creating right-turn and crossing conflict exposure.`,
        impact: 'MEDIUM',
        source: features.featureSources.pois ?? 'ESTIMATED',
        valueLabel: `${features.medianOpenings} opening(s)`,
      });
    }

    if (expResult.score! >= 0.65 && spdResult.score! >= 0.65) {
      factors.unshift({
        id: 'exp-speed-interaction',
        component: 'EXPOSURE',
        label: 'High exposure paired with high speed potential',
        detail: `The interaction term (0.70 × E × S) is elevated (${(0.7 * expResult.score! * spdResult.score! * 100).toFixed(1)} pts), highlighting kinetic-energy risk around vulnerable road users.`,
        impact: 'HIGH',
        source: 'DERIVED_FEATURE',
        valueLabel: `${(expResult.score! * spdResult.score! * 100).toFixed(0)} E×S`,
      });
    }

    if (factors.length === 0) {
      factors.push({
        id: 'lower-conflict',
        component: 'EXPOSURE',
        label: 'Relatively lower mapped settlement and conflict density',
        detail: 'Fewer nearby structures and access junctions are present compared with urban bypass stretches. Still warrants periodic corridor monitoring.',
        impact: 'LOW',
        source: 'DERIVED_FEATURE',
        valueLabel: 'Lower priority',
      });
    }
  }

  let recommendedInspectionType = 'General Corridor Inspection';
  if (!hasEnoughData) {
    recommendedInspectionType = 'Data Verification & Baseline Survey';
  } else if ((features.schoolsWithin250m ?? 0) > 0 || (features.busStopsWithin150m ?? 0) > 0) {
    recommendedInspectionType = 'Pedestrian Safety Audit';
  } else if ((features.intersectionsWithin100m ?? 0) > 0) {
    recommendedInspectionType = 'Junction Conflict Assessment';
  } else if ((spdResult.score ?? 0) > 0.72) {
    recommendedInspectionType = 'Speed Management Review';
  }

  return {
    segmentId,
    configVersion: config.version,
    overallScore,
    exposureScore: expResult.score !== null ? Math.round(expResult.score * 1000) / 1000 : null,
    speedPotentialScore: spdResult.score !== null ? Math.round(spdResult.score * 1000) / 1000 : null,
    conflictPotentialScore: confResult.score !== null ? Math.round(confResult.score * 1000) / 1000 : null,
    dataCompleteness,
    riskLevel,
    missingFields,
    factors: factors.slice(0, 5),
    recommendedInspectionType,
    isEligibleForValidation: hasEnoughData,
    isScoreProvisional: true,
    labelNote: 'Inspection priority indicator — not an accident probability.',
  };
}

/**
 * Returns the exact mathematical contribution breakdown for a segment's overall
 * risk score under: Risk Score = 100 * (w_interaction * (E * S) + w_conflict * C).
 * The weightedContribution values sum cleanly to overallScore (within 0.02 rounding).
 */
export function computeFactorContributions(
  assessment: RiskAssessment,
  config: RiskConfiguration = DEFAULT_RISK_CONFIG
): {
  items: FactorContributionItem[];
  total: number | null;
  eScore: number | null;
  sScore: number | null;
  cScore: number | null;
} {
  const e = assessment.exposureScore;
  const s = assessment.speedPotentialScore;
  const c = assessment.conflictPotentialScore;
  if (e === null || s === null || c === null || assessment.overallScore === null) {
    return { items: [], total: null, eScore: e, sScore: s, cScore: c };
  }

  const wInt = config.formulaWeights.interactionWeight;
  const wConf = config.formulaWeights.conflictWeight;
  const esProduct = clamp01(e * s);
  const intPoints = Math.round(100 * wInt * esProduct * 100) / 100;
  const confPoints = Math.round(100 * wConf * c * 100) / 100;
  const total = Math.round((intPoints + confPoints) * 100) / 100;

  return {
    items: [
      {
        id: 'interaction-es',
        component: 'INTERACTION_ES',
        label: 'Exposure × Speed Potential (E × S)',
        factorScore: Math.round(esProduct * 1000) / 1000,
        weight: wInt,
        weightedContribution: intPoints,
        formulaNote: `100 × ${wInt.toFixed(2)} × (${e.toFixed(2)} × ${s.toFixed(2)})`,
        sourceLabel: 'Observable geospatial features (provisional weights)',
      },
      {
        id: 'conflict-c',
        component: 'CONFLICT_C',
        label: 'Conflict Potential (C)',
        factorScore: Math.round(c * 1000) / 1000,
        weight: wConf,
        weightedContribution: confPoints,
        formulaNote: `100 × ${wConf.toFixed(2)} × ${c.toFixed(2)}`,
        sourceLabel: 'Junctions, side roads, median gaps & activity proxies',
      },
    ],
    total,
    eScore: e,
    sScore: s,
    cScore: c,
  };
}

/**
 * Reproducible length-weighted corridor risk index.
 * Weights each scored segment by its actual physical length (lengthM) so
 * uneven end-segments cannot skew corridor-level summaries.
 */
export function computeLengthWeightedCorridorIndex(
  segments: Pick<RoadSegment, 'lengthM' | 'assessment'>[],
  assessmentDate = 'Not recorded'
): CorridorRiskIndex {
  let weightedSum = 0;
  let includedLengthM = 0;
  let totalLengthM = 0;
  let simpleSum = 0;
  let includedCount = 0;
  let excludedCount = 0;

  for (const seg of segments) {
    const len = Number.isFinite(seg.lengthM) && seg.lengthM > 0 ? seg.lengthM : 0;
    totalLengthM += len;
    const score = seg.assessment?.overallScore;
    if (score !== null && Number.isFinite(score) && len > 0) {
      weightedSum += score * len;
      includedLengthM += len;
      simpleSum += score;
      includedCount += 1;
    } else {
      excludedCount += 1;
    }
  }

  return {
    index: includedLengthM > 0 ? Math.round((weightedSum / includedLengthM) * 10) / 10 : null,
    simpleMean: includedCount > 0 ? Math.round((simpleSum / includedCount) * 10) / 10 : null,
    method: 'LENGTH_WEIGHTED_MEAN',
    methodLabel: 'Length-weighted mean (Σ scoreᵢ·Lᵢ / Σ Lᵢ)',
    includedCount,
    excludedCount,
    totalLengthKm: Math.round((totalLengthM / 1000) * 100) / 100,
    includedLengthKm: Math.round((includedLengthM / 1000) * 100) / 100,
    assessmentDate,
  };
}

