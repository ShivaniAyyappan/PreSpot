import { DEFAULT_RISK_CONFIG } from '../../config/riskConfig';
import { clamp01, classifyRiskLevel, computeCompositeRiskScore } from '../risk/riskEngine';
import type {
  CongestionLevel,
  DrainageCondition,
  OperatorRecommendation,
  RainfallLevel,
  RoadSegment,
  ScenarioAssessmentResult,
  ScenarioConditions,
  ScenarioFactorDelta,
  SurfaceCondition,
  SurfaceDeteriorationLevel,
  TrafficSurgeLevel,
  VisibilityLevel,
} from '../../types';

/**
 * Centralized deterministic illustrative modifiers for what-if scenario exploration.
 * These weights are provisional engineering assumptions for operational sensitivity
 * testing only — they are NOT scientifically calibrated or derived from live sensors.
 */
export const SCENARIO_WEIGHTS = {
  rainfall: {
    NONE: { dE: 0, dS: 0, dC: 0 },
    MODERATE: { dE: 0, dS: 0.05, dC: 0.08 },
    HEAVY: { dE: 0, dS: 0.1, dC: 0.16 },
  },
  visibility: {
    CLEAR: { dE: 0, dS: 0, dC: 0 },
    HAZE: { dE: 0, dS: 0.02, dC: 0.06 },
    LOW_FOG: { dE: 0, dS: 0.07, dC: 0.14 },
  },
  surface: {
    GOOD: { dE: 0, dS: 0, dC: 0 },
    WORN: { dE: 0, dS: 0.04, dC: 0.05 },
    DAMAGED_WET: { dE: 0, dS: 0.08, dC: 0.12 },
  },
  drainage: {
    GOOD: { dE: 0, dS: 0, dC: 0 },
    PARTIAL: { dE: 0, dS: 0.02, dC: 0.04 },
    POOR: { dE: 0, dS: 0.05, dC: 0.09 },
  },
  deterioration: {
    LOW: { dE: 0, dS: 0, dC: 0 },
    MODERATE: { dE: 0, dS: 0.03, dC: 0.04 },
    HIGH: { dE: 0, dS: 0.06, dC: 0.09 },
  },
  trafficSurge: {
    NORMAL: { dE: 0, dS: 0, dC: 0 },
    ELEVATED: { dE: 0.07, dS: 0, dC: 0.06 },
    CONGESTED: { dE: 0.14, dS: 0, dC: 0.12 },
  },
  congestion: {
    FREE_FLOW: { dE: 0, dS: 0, dC: 0 },
    MODERATE: { dE: 0.04, dS: -0.02, dC: 0.05 },
    HEAVY: { dE: 0.08, dS: -0.04, dC: 0.1 },
  },
  temperatureBaselineC: 30,
  temperatureHeatThresholdC: 38,
  temperatureHeatDeltaPerDeg: 0.008, // up to ~+0.08 C/S at 48°C (thermal stress / tire blowout risk)
  temperatureColdThresholdC: 16,
  temperatureColdDeltaPerDeg: 0.006, // dew/condensation haze risk at cool dawn temps
  heavyVehicleBaselinePct: 22,
  heavyVehicleDeltaPer10Pct: 0.035,
} as const;

export const BASELINE_SCENARIO: ScenarioConditions = {
  rainfall: 'NONE',
  visibility: 'CLEAR',
  surface: 'GOOD',
  trafficSurge: 'NORMAL',
  temperatureC: 30,
  drainageCondition: 'GOOD',
  surfaceDeterioration: 'LOW',
  congestionLevel: 'FREE_FLOW',
  heavyVehiclePct: 22,
};

export function normalizeScenarioConditions(c: ScenarioConditions): Required<ScenarioConditions> {
  return {
    rainfall: c.rainfall,
    visibility: c.visibility,
    surface: c.surface,
    trafficSurge: c.trafficSurge,
    temperatureC: typeof c.temperatureC === 'number' && Number.isFinite(c.temperatureC)
      ? Math.max(5, Math.min(50, Math.round(c.temperatureC)))
      : BASELINE_SCENARIO.temperatureC!,
    drainageCondition: c.drainageCondition ?? 'GOOD',
    surfaceDeterioration: c.surfaceDeterioration ?? 'LOW',
    congestionLevel: c.congestionLevel ?? 'FREE_FLOW',
    heavyVehiclePct: typeof c.heavyVehiclePct === 'number' && Number.isFinite(c.heavyVehiclePct)
      ? Math.max(0, Math.min(60, Math.round(c.heavyVehiclePct)))
      : BASELINE_SCENARIO.heavyVehiclePct!,
  };
}

export interface ScenarioPreset {
  id: string;
  label: string;
  shortDesc: string;
  conditions: ScenarioConditions;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'baseline',
    label: 'Baseline (dry)',
    shortDesc: 'Core geographical screening with no simulated modifiers.',
    conditions: { ...BASELINE_SCENARIO },
  },
  {
    id: 'heavy-rain',
    label: 'Heavy rainfall',
    shortDesc: 'Monsoon downpour with impaired roadside drainage reducing grip and sightlines.',
    conditions: {
      ...BASELINE_SCENARIO,
      rainfall: 'HEAVY',
      visibility: 'HAZE',
      drainageCondition: 'POOR',
      temperatureC: 24,
    },
  },
  {
    id: 'low-visibility',
    label: 'Reduced visibility',
    shortDesc: 'Cool coastal mist or dawn fog reducing forward sight distance.',
    conditions: {
      ...BASELINE_SCENARIO,
      visibility: 'LOW_FOG',
      temperatureC: 18,
    },
  },
  {
    id: 'poor-surface',
    label: 'Poor road surface',
    shortDesc: 'Worn rutted asphalt with high surface deterioration and wheel-track ponding.',
    conditions: {
      ...BASELINE_SCENARIO,
      surface: 'DAMAGED_WET',
      surfaceDeterioration: 'HIGH',
      drainageCondition: 'PARTIAL',
    },
  },
  {
    id: 'high-traffic',
    label: 'Increased traffic volume',
    shortDesc: 'Peak holiday/commuter congestion with elevated heavy-vehicle share.',
    conditions: {
      ...BASELINE_SCENARIO,
      trafficSurge: 'CONGESTED',
      congestionLevel: 'HEAVY',
      heavyVehiclePct: 40,
    },
  },
  {
    id: 'combined-adverse',
    label: 'Combined adverse',
    shortDesc: 'Heavy rain, poor drainage, fog, deteriorated surface, congestion, and high HCV load.',
    conditions: {
      rainfall: 'HEAVY',
      visibility: 'LOW_FOG',
      surface: 'DAMAGED_WET',
      trafficSurge: 'CONGESTED',
      temperatureC: 22,
      drainageCondition: 'POOR',
      surfaceDeterioration: 'HIGH',
      congestionLevel: 'HEAVY',
      heavyVehiclePct: 42,
    },
  },
];

export const RAINFALL_LABELS: Record<RainfallLevel, string> = {
  NONE: 'None (dry)',
  MODERATE: 'Moderate rain',
  HEAVY: 'Heavy rainfall',
};

export const VISIBILITY_LABELS: Record<VisibilityLevel, string> = {
  CLEAR: 'Clear sightlines',
  HAZE: 'Light haze / spray',
  LOW_FOG: 'Low visibility / fog',
};

export const SURFACE_LABELS: Record<SurfaceCondition, string> = {
  GOOD: 'Sound bituminous surface',
  WORN: 'Worn / polished wheel tracks',
  DAMAGED_WET: 'Rutted / ponding pavement',
};

export const DRAINAGE_LABELS: Record<DrainageCondition, string> = {
  GOOD: 'Clear roadside drainage',
  PARTIAL: 'Partially silted drains',
  POOR: 'Blocked / poor drainage',
};

export const DETERIORATION_LABELS: Record<SurfaceDeteriorationLevel, string> = {
  LOW: 'Low wear / sound',
  MODERATE: 'Moderate ravelling / cracks',
  HIGH: 'High rutting / potholes',
};

export const TRAFFIC_LABELS: Record<TrafficSurgeLevel, string> = {
  NORMAL: 'Normal corridor flow',
  ELEVATED: 'Elevated flow (+30%)',
  CONGESTED: 'Heavy surge (+65%)',
};

export const CONGESTION_LABELS: Record<CongestionLevel, string> = {
  FREE_FLOW: 'Free-flow spacing',
  MODERATE: 'Moderate platooning',
  HEAVY: 'Heavy queue-end congestion',
};

export function isScenarioBaseline(c: ScenarioConditions): boolean {
  const n = normalizeScenarioConditions(c);
  return (
    n.rainfall === 'NONE' &&
    n.visibility === 'CLEAR' &&
    n.surface === 'GOOD' &&
    n.trafficSurge === 'NORMAL' &&
    n.drainageCondition === 'GOOD' &&
    n.surfaceDeterioration === 'LOW' &&
    n.congestionLevel === 'FREE_FLOW' &&
    n.temperatureC === BASELINE_SCENARIO.temperatureC &&
    n.heavyVehiclePct === BASELINE_SCENARIO.heavyVehiclePct
  );
}

export function matchPresetLabel(c: ScenarioConditions): string {
  const n = normalizeScenarioConditions(c);
  const exact = SCENARIO_PRESETS.find((p) => {
    const pn = normalizeScenarioConditions(p.conditions);
    return (
      pn.rainfall === n.rainfall &&
      pn.visibility === n.visibility &&
      pn.surface === n.surface &&
      pn.trafficSurge === n.trafficSurge &&
      pn.drainageCondition === n.drainageCondition &&
      pn.surfaceDeterioration === n.surfaceDeterioration &&
      pn.congestionLevel === n.congestionLevel &&
      pn.temperatureC === n.temperatureC &&
      pn.heavyVehiclePct === n.heavyVehiclePct
    );
  });
  return exact ? exact.label : 'Custom simulated scenario';
}

/**
 * Generates structured, evidence-based operator recommendations tied strictly to
 * observable segment features and any active simulated adverse conditions.
 * Never auto-prescribes road closures or claims completion without operator input.
 */
export function buildOperatorRecommendations(
  segment: RoadSegment,
  rawConditions: ScenarioConditions = BASELINE_SCENARIO,
  simulatedScoreOverride?: number | null
): OperatorRecommendation[] {
  const conditions = normalizeScenarioConditions(rawConditions);
  const recs: OperatorRecommendation[] = [];
  const f = segment.features;
  const effectiveScore = simulatedScoreOverride ?? segment.assessment.overallScore ?? 0;
  const isSim = !isScenarioBaseline(conditions);

  // 1. Rainfall & drainage -> waterlogging / culvert check
  if (conditions.rainfall !== 'NONE' || conditions.drainageCondition !== 'GOOD') {
    const evidence: string[] = [];
    if (conditions.rainfall !== 'NONE') {
      evidence.push(`Simulated ${RAINFALL_LABELS[conditions.rainfall].toLowerCase()}`);
    }
    if (conditions.drainageCondition !== 'GOOD') {
      evidence.push(`Simulated ${DRAINAGE_LABELS[conditions.drainageCondition].toLowerCase()}`);
    }
    if (f.straightnessIndex !== null && f.straightnessIndex >= 0.8) {
      evidence.push(`Mapped straight alignment (${Math.round(f.straightnessIndex * 100)}%) supporting high wet-approach speeds`);
    }
    recs.push({
      id: `REC-DRN-${segment.id}`,
      segmentId: segment.id,
      priority:
        conditions.rainfall === 'HEAVY' && conditions.drainageCondition === 'POOR'
          ? 'CRITICAL'
          : conditions.rainfall === 'HEAVY' || conditions.drainageCondition === 'POOR'
            ? 'HIGH'
            : 'MEDIUM',
      problem: 'Elevated surface waterlogging and wet braking-distance exposure',
      identifiedRisk: 'Hydroplaning and ponding along kerbside carriageway lanes during rainfall',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Dispatch drainage inspection crew to clear culvert grates and roadside channels; consider temporary wet-road advisory signage until site conditions are verified.',
      reason:
        'Poorly draining highway shoulders retain standing water during rain, sharply lowering tire-pavement friction and increasing stopping distance.',
      verificationStep:
        'Log culvert clearance status with timestamped kerb-lane photographs showing unobstructed runoff flow.',
      verifyChecklist: [
        'Inspect culvert inlets and roadside shoulder drains for silt blockage',
        'Check standing-water pockets along outer wheel tracks',
        'Confirm wet-pavement advisory board visibility from 150 m',
      ],
      isSimulatedContext: true,
    });
  }

  // 2. Visibility -> signage, lighting & delineators
  if (conditions.visibility !== 'CLEAR') {
    const evidence: string[] = [`Simulated ${VISIBILITY_LABELS[conditions.visibility].toLowerCase()}`];
    if (conditions.temperatureC <= 20) {
      evidence.push(`Simulated ambient temperature ${conditions.temperatureC}°C (condensation/mist prone)`);
    }
    if ((f.intersectionsWithin100m ?? 0) > 0) {
      evidence.push(`${f.intersectionsWithin100m} mapped intersection(s) within 100 m`);
    }
    recs.push({
      id: `REC-VIS-${segment.id}`,
      segmentId: segment.id,
      priority: conditions.visibility === 'LOW_FOG' ? 'HIGH' : 'MEDIUM',
      problem: 'Impaired forward sight distance near junctions and roadside activity',
      identifiedRisk: 'Delayed hazard recognition and rear-end collision potential in haze/fog',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Verify streetlighting operation, reflective chevron signage, lane cat-eyes, and overhead gantry legibility; assess whether fog-advisory messaging is warranted pending field confirmation.',
      reason:
        'Reduced optical contrast leaves less reaction time for approaching vehicles to adjust to merging traffic or pedestrian crossings.',
      verificationStep:
        'Conduct dusk/low-visibility luminance drive-through check and document non-functional lamps or faded delineators.',
      verifyChecklist: [
        'Confirm highway streetlight luminaires are operational across the stretch',
        'Verify retro-reflective chevron boards and raised pavement markers',
        'Check variable message sign readability without imposing unverified closures',
      ],
      isSimulatedContext: true,
    });
  }

  // 3. Road surface & deterioration -> inspection / maintenance
  if (conditions.surface !== 'GOOD' || conditions.surfaceDeterioration !== 'LOW') {
    const evidence: string[] = [];
    if (conditions.surface !== 'GOOD') evidence.push(`Simulated ${SURFACE_LABELS[conditions.surface].toLowerCase()}`);
    if (conditions.surfaceDeterioration !== 'LOW') {
      evidence.push(`Simulated deterioration: ${DETERIORATION_LABELS[conditions.surfaceDeterioration].toLowerCase()}`);
    }
    if (conditions.heavyVehiclePct >= 30) {
      evidence.push(`Simulated heavy vehicle share ${conditions.heavyVehiclePct}% accelerating rut wear`);
    }
    recs.push({
      id: `REC-SRF-${segment.id}`,
      segmentId: segment.id,
      priority:
        conditions.surface === 'DAMAGED_WET' || conditions.surfaceDeterioration === 'HIGH'
          ? 'HIGH'
          : 'MEDIUM',
      problem: 'Degraded pavement grip and structural wear along wheel tracks',
      identifiedRisk: 'Extended braking distances and sudden lane-swerve hazards from rutting or potholes',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Schedule a targeted pavement surface inspection covering rut depth, skid resistance, and pothole patching priority; keep road open only under verified surface condition advisories.',
      reason:
        'Polished or cracked bituminous surfaces diminish friction, particularly for heavy commercial vehicles and two-wheelers braking near bus bays.',
      verificationStep:
        'Record straightedge rut measurements (mm) and mark affected chainage sub-sections before releasing maintenance sign-off.',
      verifyChecklist: [
        'Measure rut depth and inspect edge cracking near paved shoulders',
        'Verify lane marking retro-reflectivity across distressed patches',
        'Confirm field crew uploads before/after maintenance photos',
      ],
      isSimulatedContext: true,
    });
  }

  // 4. Traffic volume, congestion & heavy vehicles -> corridor monitoring
  if (
    conditions.trafficSurge !== 'NORMAL' ||
    conditions.congestionLevel !== 'FREE_FLOW' ||
    conditions.heavyVehiclePct >= 32
  ) {
    const evidence: string[] = [];
    if (conditions.trafficSurge !== 'NORMAL') evidence.push(`Simulated ${TRAFFIC_LABELS[conditions.trafficSurge].toLowerCase()}`);
    if (conditions.congestionLevel !== 'FREE_FLOW') evidence.push(`Simulated ${CONGESTION_LABELS[conditions.congestionLevel].toLowerCase()}`);
    if (conditions.heavyVehiclePct >= 32) evidence.push(`Simulated heavy vehicle proportion: ${conditions.heavyVehiclePct}%`);
    recs.push({
      id: `REC-TRF-${segment.id}`,
      segmentId: segment.id,
      priority:
        conditions.congestionLevel === 'HEAVY' || conditions.trafficSurge === 'CONGESTED'
          ? 'HIGH'
          : 'MEDIUM',
      problem: 'Elevated mixed-traffic density and queue-end speed differentials',
      identifiedRisk: 'Overtaking pressure, lane-change conflicts, and rear-end shocks around heavy vehicles',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Increase patrol monitoring during peak hours, check queue-warning advance signage placement, and evaluate lane-discipline enforcement for slow-moving heavy vehicles.',
      reason:
        'High heavy-vehicle proportions paired with congestion create frequent speed differentials and compress crossing gaps for local traffic.',
      verificationStep:
        'Validate peak-period queue lengths and heavy-vehicle lane compliance via timed manual observation log.',
      verifyChecklist: [
        'Observe peak-hour queue tail location relative to upstream curves/junctions',
        'Confirm advance warning signage precedes typical congestion build-up',
        'Verify service-road merge control where available',
      ],
      isSimulatedContext: true,
    });
  }

  // 5. High ambient heat -> thermal pavement/tire check
  if (conditions.temperatureC >= SCENARIO_WEIGHTS.temperatureHeatThresholdC) {
    const evidence = [`Simulated ambient temperature ${conditions.temperatureC}°C`];
    recs.push({
      id: `REC-TMP-${segment.id}`,
      segmentId: segment.id,
      priority: conditions.temperatureC >= 43 ? 'HIGH' : 'MEDIUM',
      problem: 'Extreme ambient heat stress on pavement binder and heavy-vehicle tires',
      identifiedRisk: 'Binder bleeding reducing skid resistance and elevated tire-failure incidence',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Include heat-related bleeding checks in scheduled road inspections and review rest-area/breakdown bay readiness for heavy vehicles.',
      reason:
        'Sustained high temperatures soften asphalt surface dressing and increase thermal tire stress along long straight NH 32 approaches.',
      verificationStep:
        'Inspect outer lanes for flushed/shiny asphalt patches and verify breakdown bay markings.',
      verifyChecklist: [
        'Check asphalt surface for bleeding or shoving near braking zones',
        'Confirm highway patrol breakdown-response contact signage is visible',
      ],
      isSimulatedContext: true,
    });
  }

  // 6. Observable baseline — vulnerable road user exposure
  if ((f.schoolsWithin250m ?? 0) > 0 || (f.busStopsWithin150m ?? 0) > 0) {
    const evidence: string[] = [];
    if ((f.schoolsWithin250m ?? 0) > 0) evidence.push(`${f.schoolsWithin250m} mapped school(s) within 250 m`);
    if ((f.busStopsWithin150m ?? 0) > 0) evidence.push(`${f.busStopsWithin150m} mapped bus stop(s) within 150 m`);
    recs.push({
      id: `REC-VRU-${segment.id}`,
      segmentId: segment.id,
      priority: effectiveScore >= 75 ? 'CRITICAL' : 'HIGH',
      problem: 'Frequent pedestrian crossings intersecting high-speed carriageway',
      identifiedRisk: 'Vulnerable road user exposure near mapped school/bus-stop activity hubs',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Conduct a Pedestrian Safety Audit to assess rumble strips, raised zebra markings, school-hour speed signage, and formal crossing channelization.',
      reason:
        'Mapped school and bus-stop activity generators concentrate pedestrians adjacent to multi-lane highway traffic.',
      verificationStep:
        'On-site audit confirming physical crossing markings, pedestrian guardrails, and dusk lighting (unmapped tags are unknown, not assumed absent).',
      verifyChecklist: [
        'Check whether physical zebra markings, railings, or footbridges exist on site',
        'Observe peak-hour pedestrian crossing gaps near bus bay',
        'Verify streetlighting coverage after dusk',
      ],
      isSimulatedContext: isSim && conditions.trafficSurge !== 'NORMAL',
    });
  }

  // 7. Observable baseline — intersection / median opening conflict
  if ((f.intersectionsWithin100m ?? 0) > 0 || (f.medianOpenings ?? 0) > 0) {
    const evidence: string[] = [];
    if ((f.intersectionsWithin100m ?? 0) > 0) evidence.push(`${f.intersectionsWithin100m} intersection(s) within 100 m`);
    if ((f.sideRoadsWithin100m ?? 0) > 0) evidence.push(`${f.sideRoadsWithin100m} side-road access point(s)`);
    if ((f.medianOpenings ?? 0) > 0) evidence.push(`${f.medianOpenings} estimated median opening(s)`);
    recs.push({
      id: `REC-JCT-${segment.id}`,
      segmentId: segment.id,
      priority: effectiveScore >= 70 ? 'HIGH' : 'MEDIUM',
      problem: 'Cross-traffic merging and right-turn conflict exposure',
      identifiedRisk: 'Side-impact and merging conflicts at junctions or median openings',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        'Perform a Junction Conflict Assessment: verify sight triangles, advance junction warning boards, and review uncontrolled median openings for consolidation.',
      reason:
        'Side-road merges and median gaps create high speed-differential crossings on divided national highways.',
      verificationStep:
        'Document sightline obstructions and reflective chevron condition at each mapped junction approach.',
      verifyChecklist: [
        'Inspect vegetation or hoarding obstructing side-road sightlines',
        'Check condition of reflective chevron boards and barrier end-treatments',
        'Note unauthorized two-wheeler median gaps',
      ],
      isSimulatedContext: false,
    });
  }

  // 8. Fallback baseline monitoring
  if (recs.length === 0) {
    const evidence = [
      `Straightness ${f.straightnessIndex !== null ? `${Math.round(f.straightnessIndex * 100)}%` : 'unknown'}`,
      `${f.buildingCount100m ?? 0} mapped building(s) within 100 m`,
    ];
    recs.push({
      id: `REC-SPD-${segment.id}`,
      segmentId: segment.id,
      priority: effectiveScore >= 80 ? 'CRITICAL' : effectiveScore >= 60 ? 'HIGH' : 'LOW',
      problem:
        effectiveScore >= 60
          ? 'Straight high-speed geometry near roadside activity'
          : 'Routine corridor monitoring stretch',
      identifiedRisk:
        effectiveScore >= 60
          ? 'Speed transition exposure entering built-up approach'
          : 'Lower mapped conflict density under dry baseline conditions',
      supportingEvidence: evidence,
      contributingConditions: evidence,
      recommendedAction:
        effectiveScore >= 60
          ? 'Review posted speed transition signage and consider speed-radar display ahead of the built-up approach.'
          : 'Maintain scheduled corridor inspection cycle and verify any untagged signage or crossing attributes during routine patrol.',
      reason:
        effectiveScore >= 60
          ? 'Long straight approaches encourage higher operating speeds entering semi-urban roadside zones.'
          : 'Observable mapped exposure and conflict density remain moderate-to-low under current dry baseline conditions.',
      verificationStep:
        'Verify posted speed-limit sign spacing and intact guardrail/delineator alignment on next scheduled patrol.',
      verifyChecklist: [
        'Verify posted speed-limit sign visibility and spacing',
        'Confirm guardrails and lane delineators are intact',
      ],
      isSimulatedContext: isSim,
    });
  }

  return recs.slice(0, 5);
}

/**
 * Transparent, deterministic what-if scenario evaluation built strictly on top of
 * PreSpot's core E / S / C formula: 100 * (0.70 * E_sim * S_sim + 0.30 * C_sim).
 *
 * Strictly labeled as SIMULATED_DEMO — never mutates core corridor data or validation snapshots.
 */
export function evaluateScenario(
  segment: RoadSegment,
  rawConditions: ScenarioConditions
): ScenarioAssessmentResult {
  const conditions = normalizeScenarioConditions(rawConditions);
  const baseE = segment.assessment.exposureScore ?? 0;
  const baseS = segment.assessment.speedPotentialScore ?? 0;
  const baseC = segment.assessment.conflictPotentialScore ?? 0;
  const baselineScore = segment.assessment.overallScore;
  const baselineLevel = segment.assessment.riskLevel;

  let dE = 0;
  let dS = 0;
  let dC = 0;
  const factorDeltas: ScenarioFactorDelta[] = [];

  const applyModifier = (
    id: string,
    label: string,
    component: 'EXPOSURE' | 'SPEED' | 'CONFLICT',
    mod: { dE: number; dS: number; dC: number },
    explanation: string
  ) => {
    if (mod.dE === 0 && mod.dS === 0 && mod.dC === 0) return;
    dE += mod.dE;
    dS += mod.dS;
    dC += mod.dC;
    const parts: string[] = [];
    if (mod.dE !== 0) parts.push(`${mod.dE > 0 ? '+' : ''}${Math.round(mod.dE * 100)}% E`);
    if (mod.dS !== 0) parts.push(`${mod.dS > 0 ? '+' : ''}${Math.round(mod.dS * 100)}% S`);
    if (mod.dC !== 0) parts.push(`${mod.dC > 0 ? '+' : ''}${Math.round(mod.dC * 100)}% C`);
    factorDeltas.push({
      id,
      label,
      parameterValue: parts.join(', '),
      component,
      deltaNormalized: Math.max(Math.abs(mod.dE), Math.abs(mod.dS), Math.abs(mod.dC)),
      explanation,
      source: 'SIMULATED_DEMO',
    });
  };

  applyModifier(
    `sim-rain-${conditions.rainfall.toLowerCase()}`,
    RAINFALL_LABELS[conditions.rainfall],
    'CONFLICT',
    SCENARIO_WEIGHTS.rainfall[conditions.rainfall],
    'Wet pavement increases braking distance and splash-induced lane conflicts.'
  );

  applyModifier(
    `sim-vis-${conditions.visibility.toLowerCase()}`,
    VISIBILITY_LABELS[conditions.visibility],
    'CONFLICT',
    SCENARIO_WEIGHTS.visibility[conditions.visibility],
    'Shortened forward sight distance reduces reaction time at junctions and crossings.'
  );

  applyModifier(
    `sim-srf-${conditions.surface.toLowerCase()}`,
    SURFACE_LABELS[conditions.surface],
    'SPEED',
    SCENARIO_WEIGHTS.surface[conditions.surface],
    'Polished or rutted asphalt lowers tire-pavement friction and stability during braking.'
  );

  applyModifier(
    `sim-drn-${conditions.drainageCondition.toLowerCase()}`,
    DRAINAGE_LABELS[conditions.drainageCondition],
    'CONFLICT',
    SCENARIO_WEIGHTS.drainage[conditions.drainageCondition],
    'Impaired roadside drainage retains water along outer lanes, elevating hydroplaning exposure.'
  );

  applyModifier(
    `sim-det-${conditions.surfaceDeterioration.toLowerCase()}`,
    `Deterioration: ${DETERIORATION_LABELS[conditions.surfaceDeterioration]}`,
    'SPEED',
    SCENARIO_WEIGHTS.deterioration[conditions.surfaceDeterioration],
    'Cracking, ravelling, and rutting encourage sudden evasive maneuvers and destabilize braking.'
  );

  applyModifier(
    `sim-trf-${conditions.trafficSurge.toLowerCase()}`,
    TRAFFIC_LABELS[conditions.trafficSurge],
    'EXPOSURE',
    SCENARIO_WEIGHTS.trafficSurge[conditions.trafficSurge],
    'Higher vehicle flow increases interaction opportunities along roadside settlements.'
  );

  applyModifier(
    `sim-cng-${conditions.congestionLevel.toLowerCase()}`,
    CONGESTION_LABELS[conditions.congestionLevel],
    'CONFLICT',
    SCENARIO_WEIGHTS.congestion[conditions.congestionLevel],
    'Queue-end platooning slightly lowers free-flow speed potential while raising rear-end and merge conflicts.'
  );

  // Ambient temperature modifier (illustrative extremes only)
  if (conditions.temperatureC >= SCENARIO_WEIGHTS.temperatureHeatThresholdC) {
    const excess = conditions.temperatureC - (SCENARIO_WEIGHTS.temperatureHeatThresholdC - 1);
    const delta = Math.min(0.08, Math.round(excess * SCENARIO_WEIGHTS.temperatureHeatDeltaPerDeg * 1000) / 1000);
    applyModifier(
      'sim-temp-heat',
      `High ambient heat (${conditions.temperatureC}°C)`,
      'SPEED',
      { dE: 0, dS: delta * 0.6, dC: delta * 0.4 },
      'Elevated surface temperature softens binder and increases thermal tire stress for heavy vehicles.'
    );
  } else if (conditions.temperatureC <= SCENARIO_WEIGHTS.temperatureColdThresholdC) {
    const below = SCENARIO_WEIGHTS.temperatureColdThresholdC + 1 - conditions.temperatureC;
    const delta = Math.min(0.06, Math.round(below * SCENARIO_WEIGHTS.temperatureColdDeltaPerDeg * 1000) / 1000);
    applyModifier(
      'sim-temp-cool',
      `Cool dawn temp (${conditions.temperatureC}°C)`,
      'CONFLICT',
      { dE: 0, dS: 0, dC: delta },
      'Lower overnight temperatures increase condensation/mist formation along low-lying corridor stretches.'
    );
  }

  // Heavy vehicle proportion modifier relative to corridor baseline (22%)
  const hvDiff = conditions.heavyVehiclePct - SCENARIO_WEIGHTS.heavyVehicleBaselinePct;
  if (Math.abs(hvDiff) >= 5) {
    const rawHvDelta = (hvDiff / 10) * SCENARIO_WEIGHTS.heavyVehicleDeltaPer10Pct;
    const clampedHv = Math.max(-0.06, Math.min(0.14, Math.round(rawHvDelta * 1000) / 1000));
    applyModifier(
      'sim-hcv-share',
      `Heavy vehicle share (${conditions.heavyVehiclePct}%)`,
      'EXPOSURE',
      { dE: clampedHv * 0.6, dS: 0, dC: clampedHv * 0.8 },
      'Changes in truck/bus share alter stopping distances, sightline occlusion, and overtaking pressure.'
    );
  }

  const isBaseline = isScenarioBaseline(conditions);
  const exposureAfter = clamp01(baseE + dE);
  const speedAfter = clamp01(baseS + dS);
  const conflictAfter = clamp01(baseC + dC);

  const simulatedScore =
    baselineScore === null
      ? null
      : isBaseline
        ? baselineScore
        : computeCompositeRiskScore(exposureAfter, speedAfter, conflictAfter, DEFAULT_RISK_CONFIG);

  const scoreDelta =
    baselineScore !== null && simulatedScore !== null
      ? Math.round((simulatedScore - baselineScore) * 100) / 100
      : 0;

  const simulatedLevel = classifyRiskLevel(simulatedScore, DEFAULT_RISK_CONFIG);
  const recommendations = buildOperatorRecommendations(segment, conditions, simulatedScore);

  return {
    segmentId: segment.id,
    presetLabel: matchPresetLabel(conditions),
    conditions,
    isBaseline,
    baselineScore,
    simulatedScore,
    scoreDelta,
    baselineLevel,
    simulatedLevel,
    exposureBefore: Math.round(baseE * 1000) / 1000,
    exposureAfter: Math.round(exposureAfter * 1000) / 1000,
    speedBefore: Math.round(baseS * 1000) / 1000,
    speedAfter: Math.round(speedAfter * 1000) / 1000,
    conflictBefore: Math.round(baseC * 1000) / 1000,
    conflictAfter: Math.round(conflictAfter * 1000) / 1000,
    factorDeltas,
    recommendations,
    evaluatedAt: new Date().toISOString(),
    disclaimer:
      'Simulated what-if assessment using deterministic illustrative modifiers on top of the core E/S/C formula. Provisional assumptions only — not calibrated or driven by live sensors.',
  };
}

/**
 * Evaluates average corridor score sensitivity across key scenario presets for analytics charts.
 */
export function computeCorridorScenarioSensitivity(segments: RoadSegment[]) {
  const scored = segments.filter((s) => s.assessment.overallScore !== null);
  const n = Math.max(1, scored.length);
  return SCENARIO_PRESETS.map((preset) => {
    let sum = 0;
    let highCount = 0;
    for (const seg of scored) {
      const res = evaluateScenario(seg, preset.conditions);
      sum += res.simulatedScore ?? 0;
      if (res.simulatedLevel === 'CRITICAL' || res.simulatedLevel === 'HIGH') {
        highCount += 1;
      }
    }
    return {
      id: preset.id,
      scenario: preset.label.replace(' (dry)', ''),
      avgScore: Math.round((sum / n) * 10) / 10,
      highRiskSegments: highCount,
      isSimulated: preset.id !== 'baseline',
    };
  });
}
