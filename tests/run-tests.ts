/**
 * PreSpot automated unit test suite (no external test runner required).
 * Run with: npm test  (tsx tests/run-tests.ts)
 */
import assert from 'node:assert/strict';
import { DEFAULT_RISK_CONFIG } from '../src/config/riskConfig';
import {
  haversineDistanceM,
  lonLatToLocalMeters,
  pointToLineDistanceM,
} from '../src/features/geospatial/geoUtils';
import {
  canTransitionStatus,
  hasOpenInspectionForSegment,
  isInspectionOpen,
  recommendOfficers,
} from '../src/features/inspection/workflow';
import { buildProactiveAlerts } from '../src/features/alerts/alertEngine';
import {
  formatChainage,
  getDisplayChainageKm,
  validateCorridorDataset,
} from '../src/features/geospatial/segmentUtils';
import {
  assessSegmentRisk,
  clamp01,
  classifyRiskLevel,
  computeCompositeRiskScore,
  computeFactorContributions,
  computeLengthWeightedCorridorIndex,
} from '../src/features/risk/riskEngine';
import {
  BASELINE_SCENARIO,
  SCENARIO_PRESETS,
  evaluateScenario,
} from '../src/features/simulation/scenarioEngine';
import {
  createValidationSnapshot,
  groupAdditionalCandidateStretches,
  runIndependentValidation,
  selectTopSegmentsByBudget,
} from '../src/features/validation/validationEngine';
import type {
  Inspection,
  Officer,
  OfficialBlackspot,
  RiskFeatures,
  RoadSegment,
} from '../src/types';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error('       ', err instanceof Error ? err.message : err);
  }
}

function baseFeatures(overrides: Partial<RiskFeatures> = {}): RiskFeatures {
  return {
    buildingCount50m: 12,
    buildingCount100m: 22,
    buildingCount250m: 58,
    buildingFootprintAreaM2: 3400,
    buildingDensityScore: 0.85,
    settlementProximityM: 35,
    settlementName: 'Sample Town',
    schoolsWithin250m: 1,
    nearestSchoolM: 80,
    hospitalsWithin250m: 0,
    nearestHospitalM: 1200,
    busStopsWithin150m: 1,
    nearestBusStopM: 50,
    commercialCount100m: 6,
    intersectionsWithin100m: 2,
    sideRoadsWithin100m: 3,
    medianOpenings: 1,
    laneCount: 6,
    roadWidthM: 21,
    postedSpeedLimitKmh: 80,
    curvatureDegPer100m: 1.5,
    straightnessIndex: 0.96,
    dividedCarriageway: true,
    hasPedestrianCrossingMapped: null,
    hasSpeedCalmingMapped: null,
    featureSources: {
      buildings: 'SIMULATED_DEMO',
      pois: 'SIMULATED_DEMO',
      curvature: 'DERIVED_FEATURE',
    },
    ...overrides,
  };
}

function makeSegment(
  index: number,
  lengthM: number,
  lat: number,
  lng: number,
  features: RiskFeatures,
  jurisdiction = 'Chengalpattu Division'
): RoadSegment {
  const assessment = assessSegmentRisk(`NH32-${String(index + 1).padStart(3, '0')}`, features);
  return {
    id: `NH32-${String(index + 1).padStart(3, '0')}`,
    index,
    corridorId: 'nh32-demo',
    corridorStartKm: Number(((index * 100) / 1000).toFixed(2)),
    corridorEndKm: Number(((index * 100 + lengthM) / 1000).toFixed(2)),
    approximateChainageKm: Number((51 + (index * 100) / 1000).toFixed(2)),
    lengthM,
    midpoint: [lng, lat],
    bearingDeg: 215,
    geometry: {
      type: 'LineString',
      coordinates: [
        [lng, lat],
        [lng - 0.0005, lat - 0.0007],
      ],
    },
    locality: `Locality ${index + 1}`,
    jurisdiction,
    features,
    dataClassification: 'SIMULATED_DEMO',
    assessment,
  };
}

console.log('Running PreSpot unit tests...\n');

// --- 1. Risk Formula & Engine ---
test('Exact composite risk formula: E=0.90, S=0.95, C=0.80 => 83.85', () => {
  const score = computeCompositeRiskScore(0.9, 0.95, 0.8, DEFAULT_RISK_CONFIG);
  assert.equal(score, 83.85);
});

test('Composite risk score clamps out-of-range and NaN inputs safely', () => {
  assert.equal(computeCompositeRiskScore(1.5, 2, 1.2), 100);
  assert.equal(computeCompositeRiskScore(-0.5, -1, -0.2), 0);
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01(Number.POSITIVE_INFINITY), 0);
});

test('Risk level classification thresholds match configuration', () => {
  assert.equal(classifyRiskLevel(null), 'INSUFFICIENT_DATA');
  assert.equal(classifyRiskLevel(80), 'CRITICAL');
  assert.equal(classifyRiskLevel(79.99), 'HIGH');
  assert.equal(classifyRiskLevel(60), 'HIGH');
  assert.equal(classifyRiskLevel(40), 'MODERATE');
  assert.equal(classifyRiskLevel(39.99), 'LOWER');
});

test('Missing geographical features yield INSUFFICIENT_DATA rather than artificial low risk', () => {
  const sparse = baseFeatures({
    buildingCount50m: null,
    buildingCount100m: null,
    buildingCount250m: null,
    buildingFootprintAreaM2: null,
    buildingDensityScore: null,
    settlementProximityM: null,
    schoolsWithin250m: null,
    nearestSchoolM: null,
    hospitalsWithin250m: null,
    nearestHospitalM: null,
    busStopsWithin150m: null,
    nearestBusStopM: null,
    commercialCount100m: null,
    intersectionsWithin100m: null,
    sideRoadsWithin100m: null,
    medianOpenings: null,
    laneCount: null,
    roadWidthM: null,
    postedSpeedLimitKmh: null,
    curvatureDegPer100m: null,
    straightnessIndex: null,
  });
  const res = assessSegmentRisk('NH32-SPARSE', sparse);
  assert.equal(res.riskLevel, 'INSUFFICIENT_DATA');
  assert.equal(res.overallScore, null);
  assert.equal(res.isEligibleForValidation, false);
  assert.ok(res.missingFields.length >= 6);
});

test('Null pedestrian crossing tag is tracked as unknown, never penalized as absent', () => {
  const withNull = assessSegmentRisk('S1', baseFeatures({ hasPedestrianCrossingMapped: null }));
  const withTrue = assessSegmentRisk('S1', baseFeatures({ hasPedestrianCrossingMapped: true }));
  const withFalse = assessSegmentRisk('S1', baseFeatures({ hasPedestrianCrossingMapped: false }));
  assert.equal(withNull.overallScore, withTrue.overallScore);
  assert.equal(withNull.overallScore, withFalse.overallScore);
  assert.ok(
    withNull.missingFields.some((f) => f.toLowerCase().includes('crossing')),
    'null crossing tag should be flagged as unknown in missingFields'
  );
});

test('Strict isolation: simulatedTelemetry never influences core risk score', () => {
  const core = assessSegmentRisk('S-ISO', baseFeatures());
  const withTelemetry = assessSegmentRisk(
    'S-ISO',
    baseFeatures({
      simulatedTelemetry: {
        avgSimulatedSpeedKmh: 150,
        harshBrakingEventsPerDay: 99,
        trafficVolumePcuHr: 9500,
        citizenReportsCount: 40,
        behaviouralRiskDelta: 35,
      },
    })
  );
  assert.equal(withTelemetry.overallScore, core.overallScore);
  assert.equal(withTelemetry.exposureScore, core.exposureScore);
  assert.equal(withTelemetry.speedPotentialScore, core.speedPotentialScore);
  assert.equal(withTelemetry.conflictPotentialScore, core.conflictPotentialScore);
});

// --- 2. Geospatial Utilities ---
test('Haversine distance and local ENU conversion are metrically accurate', () => {
  const d = haversineDistanceM(12.691, 79.976, 12.692, 79.976);
  assert.ok(d > 108 && d < 115, `expected ~111m for 0.001 deg lat, got ${d}`);

  const enu = lonLatToLocalMeters(79.976, 12.692, 79.976, 12.691);
  assert.ok(Math.abs(enu.east) < 0.01);
  assert.ok(enu.north > 108 && enu.north < 115);

  const lineDist = pointToLineDistanceM(
    [79.976, 12.6915],
    [
      [79.975, 12.6915],
      [79.977, 12.6915],
    ]
  );
  assert.ok(lineDist < 1, `point on horizontal segment should have ~0m distance, got ${lineDist}`);
});

// --- 3. Validation Engine ---
test('Budget selection accounts for actual segment lengths including shorter end segments', () => {
  const segs: RoadSegment[] = [
    makeSegment(0, 100, 12.69, 79.97, baseFeatures({ buildingDensityScore: 0.9 })),
    makeSegment(1, 100, 12.689, 79.969, baseFeatures({ buildingDensityScore: 0.8 })),
    makeSegment(2, 100, 12.688, 79.968, baseFeatures({ buildingDensityScore: 0.5 })),
    makeSegment(3, 100, 12.687, 79.967, baseFeatures({ buildingDensityScore: 0.2 })),
    makeSegment(4, 40, 12.686, 79.966, baseFeatures({ buildingDensityScore: 0.1 })), // shorter end segment
  ];
  const scoreById: Record<string, number> = {
    'NH32-001': 90,
    'NH32-002': 80,
    'NH32-003': 70,
    'NH32-004': 50,
    'NH32-005': 20,
  };
  const sel = selectTopSegmentsByBudget(segs, scoreById, 40);
  assert.equal(sel.totalLengthKm, 0.44);
  assert.equal(sel.selectedLengthKm, 0.2);
  assert.deepEqual(sel.selectedIds, ['NH32-001', 'NH32-002']);
});

test('Official PENDING_GEOCODING blackspots never produce fabricated recall', () => {
  const segs = Array.from({ length: 10 }, (_, i) =>
    makeSegment(i, 100, 12.69 - i * 0.001, 79.97 - i * 0.001, baseFeatures())
  );
  const pendingLeads: OfficialBlackspot[] = [
    {
      id: 'TN (02)-441',
      locationName: 'Test Pending Lead',
      highway: 'NH 32',
      latitude: null,
      longitude: null,
      startChainageKm: null,
      endChainageKm: null,
      corridorRelativeKm: null,
      geometry: null,
      assessmentPeriod: 'Ref',
      sourceDocument: 'NHAI MIS',
      sourceUrl: 'https://example.com',
      sourcePage: 'p.1',
      verificationStatus: 'PENDING_GEOCODING',
      remedialAction: null,
      locationUncertaintyM: null,
      eligibleForValidation: false,
      notes: 'Pending geocoding',
    },
  ];
  const snap = createValidationSnapshot(segs, 20, 'v1', 'demo');
  const res = runIndependentValidation(snap, segs, pendingLeads, 250, false, 200);
  assert.equal(res.totalEligibleBlackspots, 0);
  assert.equal(res.pendingVerificationCount, 1);
  assert.equal(res.recall, null);
});

test('Deduplication counts overlapping blackspot once and seeded random baseline is deterministic', () => {
  const high = baseFeatures({ buildingDensityScore: 0.95, schoolsWithin250m: 2, busStopsWithin150m: 2 });
  const low = baseFeatures({
    buildingCount100m: 1,
    buildingDensityScore: 0.05,
    schoolsWithin250m: 0,
    nearestSchoolM: 3000,
    busStopsWithin150m: 0,
    nearestBusStopM: 2000,
    commercialCount100m: 0,
    intersectionsWithin100m: 0,
    sideRoadsWithin100m: 0,
    medianOpenings: 0,
  });
  const segs = [
    makeSegment(0, 100, 12.690, 79.970, high),
    makeSegment(1, 100, 12.6902, 79.9701, high), // very close to same blackspot
    makeSegment(2, 100, 12.680, 79.960, low),
    makeSegment(3, 100, 12.679, 79.959, high), // candidate stretch
    makeSegment(4, 100, 12.678, 79.958, high), // contiguous with index 3
    makeSegment(5, 100, 12.670, 79.950, low),
    makeSegment(6, 100, 12.669, 79.949, low),
    makeSegment(7, 100, 12.668, 79.948, low),
    makeSegment(8, 100, 12.667, 79.947, low),
    makeSegment(9, 100, 12.666, 79.946, low),
  ];
  const syntheticBs: OfficialBlackspot[] = [
    {
      id: 'SYN-1',
      locationName: 'Synthetic Overlap Test',
      highway: 'NH 32',
      latitude: 12.6901,
      longitude: 79.97005,
      startChainageKm: null,
      endChainageKm: null,
      corridorRelativeKm: null,
      geometry: { type: 'Point', coordinates: [79.97005, 12.6901] },
      assessmentPeriod: 'Demo',
      sourceDocument: 'Synthetic fixture',
      sourceUrl: '',
      sourcePage: 'N/A',
      verificationStatus: 'SYNTHETIC_DEMO',
      remedialAction: null,
      locationUncertaintyM: 50,
      eligibleForValidation: true,
      isSyntheticDemo: true,
      notes: 'Unit test fixture',
    },
  ];
  const snap = createValidationSnapshot(segs, 40, 'v1', 'demo', false);
  const run1 = runIndependentValidation(snap, segs, syntheticBs, 250, true, 500);
  const run2 = runIndependentValidation(snap, segs, syntheticBs, 250, true, 500);

  assert.equal(run1.capturedCount, 1);
  assert.equal(run1.matchDetails[0].matchedSegmentIds.length, 2);
  const r1 = run1.benchmarks.find((b) => b.method === 'RANDOM_BASELINE')!;
  const r2 = run2.benchmarks.find((b) => b.method === 'RANDOM_BASELINE')!;
  assert.equal(r1.recallMean, r2.recallMean);
  assert.equal(r1.recallStdDev, r2.recallStdDev);

  const grouped = groupAdditionalCandidateStretches(
    segs,
    new Set(snap.selectedSegmentIds),
    new Set(run1.matchDetails[0].matchedSegmentIds)
  );
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].segmentIds.length, 2);
});

// --- 4. Inspection Workflow & Officer Assignment ---
test('Inspection state machine enforces valid transitions and blocks jumps straight to RESOLVED', () => {
  assert.equal(canTransitionStatus('ASSIGNED', 'RESOLVED'), false);
  assert.equal(canTransitionStatus('SUBMITTED', 'RESOLVED'), false);
  assert.equal(canTransitionStatus('IN_PROGRESS', 'RESOLVED'), false);
  assert.equal(canTransitionStatus('ASSIGNED', 'ACKNOWLEDGED'), true);
  assert.equal(canTransitionStatus('ACKNOWLEDGED', 'IN_PROGRESS'), true);
  assert.equal(canTransitionStatus('IN_PROGRESS', 'SUBMITTED'), true);
  assert.equal(canTransitionStatus('SUBMITTED', 'UNDER_REVIEW'), true);
  assert.equal(canTransitionStatus('UNDER_REVIEW', 'APPROVED'), true);
  assert.equal(canTransitionStatus('VERIFICATION_PENDING', 'RESOLVED'), true);
  assert.equal(canTransitionStatus('RESOLVED', 'IN_PROGRESS'), false);
  assert.equal(isInspectionOpen('RESOLVED'), false);
  assert.equal(isInspectionOpen('CLOSED_WITH_JUSTIFICATION'), false);
  assert.equal(isInspectionOpen('IN_PROGRESS'), true);
});

test('Duplicate open inspection guard detects open tasks and allows new tasks after resolution', () => {
  const mk = (id: string, status: Inspection['status']): Inspection => ({
    id,
    segmentId: 'NH32-010',
    corridorRelativeKm: 1.0,
    approximateChainageKm: 52.0,
    locality: 'Test',
    riskScoreSnapshot: 81,
    priority: 'CRITICAL',
    type: 'PEDESTRIAN_SAFETY_AUDIT',
    status,
    assignedOfficerId: 'OFF-1',
    assignedOfficerName: 'Officer A',
    createdBy: 'Admin',
    createdAt: '',
    updatedAt: '',
    dueDate: '2026-12-30',
    instructions: 'Check shoulder',
    photoRequired: true,
    timeline: [],
  });
  assert.equal(hasOpenInspectionForSegment([mk('1', 'RESOLVED')], 'NH32-010'), undefined);
  assert.equal(hasOpenInspectionForSegment([mk('2', 'ASSIGNED')], 'NH32-010')?.id, '2');
});

test('Officer recommendation prioritizes available matching-jurisdiction officer with lower workload', () => {
  const seg = makeSegment(0, 100, 12.69, 79.97, baseFeatures(), 'Chengalpattu Division');
  const officers: Officer[] = [
    {
      id: 'OFF-LEAVE',
      employeeId: 'TN-1',
      name: 'On Leave Officer',
      roleTitle: 'JE',
      jurisdiction: 'Chengalpattu Division',
      availability: 'ON_LEAVE',
      phone: '',
      email: '',
      sampleLocation: [79.97, 12.69],
      sampleLocationLabel: 'Same town',
      completedCount: 10,
      lastUpdated: '',
      isSampleAccount: true,
    },
    {
      id: 'OFF-BEST',
      employeeId: 'TN-2',
      name: 'Available Officer',
      roleTitle: 'AE',
      jurisdiction: 'Chengalpattu Division',
      availability: 'AVAILABLE',
      phone: '',
      email: '',
      sampleLocation: [79.98, 12.68],
      sampleLocationLabel: 'Nearby',
      completedCount: 5,
      lastUpdated: '',
      isSampleAccount: true,
    },
    {
      id: 'OFF-FAR',
      employeeId: 'TN-3',
      name: 'Other Division Officer',
      roleTitle: 'AE',
      jurisdiction: 'Tindivanam Division',
      availability: 'AVAILABLE',
      phone: '',
      email: '',
      sampleLocation: [79.65, 12.23],
      sampleLocationLabel: 'Far',
      completedCount: 5,
      lastUpdated: '',
      isSampleAccount: true,
    },
  ];
  const recs = recommendOfficers(officers, [], seg);
  assert.equal(recs[0].officer.id, 'OFF-BEST');
  assert.equal(recs[2].officer.id, 'OFF-LEAVE');
});

// --- 5. Scenario Simulator & Proactive Alerts ---
test('Scenario baseline matches core score identically without mutating core segment', () => {
  const seg = makeSegment(0, 100, 12.69, 79.97, baseFeatures({ buildingDensityScore: 0.45, schoolsWithin250m: 0, nearestSchoolM: 900 }));
  const coreBefore = seg.assessment.overallScore;
  const baselineRes = evaluateScenario(seg, BASELINE_SCENARIO);
  assert.equal(baselineRes.isBaseline, true);
  assert.equal(baselineRes.simulatedScore, coreBefore);
  assert.equal(baselineRes.scoreDelta, 0);
  assert.equal(baselineRes.factorDeltas.length, 0);
});

test('Combined adverse scenario deterministically raises risk score and generates operator checklist', () => {
  const seg = makeSegment(1, 100, 12.68, 79.96, baseFeatures({ buildingDensityScore: 0.48, schoolsWithin250m: 1, busStopsWithin150m: 1 }));
  const combined = SCENARIO_PRESETS.find((p) => p.id === 'combined-adverse')!.conditions;
  const run1 = evaluateScenario(seg, combined);
  const run2 = evaluateScenario(seg, combined);
  assert.equal(run1.simulatedScore, run2.simulatedScore);
  assert.ok(run1.scoreDelta > 0, `expected positive risk delta under combined adverse conditions, got ${run1.scoreDelta}`);
  assert.ok(run1.factorDeltas.length >= 4);
  assert.ok(run1.recommendations.length >= 1);
  assert.ok(run1.recommendations[0].verifyChecklist.length >= 2);
});

test('Proactive alerts include simulated alert at top and respect status overrides', () => {
  const seg = makeSegment(0, 100, 12.69, 79.97, baseFeatures({ buildingDensityScore: 0.65 }));
  const combined = SCENARIO_PRESETS.find((p) => p.id === 'combined-adverse')!.conditions;
  const simRes = evaluateScenario(seg, combined);
  const alerts = buildProactiveAlerts([seg], [], '2026-12-20T00:00:00Z', { [`ALT-SIM-${seg.id}`]: 'ACKNOWLEDGED' }, simRes);
  assert.equal(alerts[0].id, `ALT-SIM-${seg.id}`);
  assert.equal(alerts[0].origin, 'SCENARIO_SIMULATION');
  assert.equal(alerts[0].status, 'ACKNOWLEDGED');
});

// --- 6. Canonical Chainage, Data Integrity & Reproducible Math ---
test('Canonical chainage matches identically across segment formatter and proactive alerts', () => {
  const seg = makeSegment(608, 100, 12.23, 79.66, baseFeatures({ buildingDensityScore: 0.8 }));
  seg.approximateChainageKm = 118.0;
  seg.corridorStartKm = 60.8;
  assert.equal(getDisplayChainageKm(seg), 118.0);
  assert.equal(formatChainage(seg), 'KM 118.0');
  const alerts = buildProactiveAlerts([seg], [], '2026-12-20T00:00:00Z', {});
  assert.equal(alerts[0].corridorKm, 118.0);
});

test('Boundary risk classification covers 0, 39, 40, 59, 60, 79, 80, 100 cleanly', () => {
  assert.equal(classifyRiskLevel(0), 'LOWER');
  assert.equal(classifyRiskLevel(39), 'LOWER');
  assert.equal(classifyRiskLevel(40), 'MODERATE');
  assert.equal(classifyRiskLevel(59), 'MODERATE');
  assert.equal(classifyRiskLevel(60), 'HIGH');
  assert.equal(classifyRiskLevel(79), 'HIGH');
  assert.equal(classifyRiskLevel(80), 'CRITICAL');
  assert.equal(classifyRiskLevel(100), 'CRITICAL');
  assert.equal(classifyRiskLevel(Number.NaN), 'INSUFFICIENT_DATA');
});

test('Factor contributions sum accurately to overall segment risk score', () => {
  const seg = makeSegment(0, 100, 12.69, 79.97, baseFeatures());
  const breakdown = computeFactorContributions(seg.assessment, DEFAULT_RISK_CONFIG);
  assert.equal(breakdown.items.length, 2);
  const sumPts = breakdown.items.reduce((acc, i) => acc + i.weightedContribution, 0);
  assert.ok(
    Math.abs(sumPts - (seg.assessment.overallScore ?? 0)) <= 0.05,
    `expected sum ${sumPts} ≈ overall ${seg.assessment.overallScore}`
  );
});

test('Length-weighted corridor risk index weights by physical length and excludes null scores', () => {
  const mkScore = (lengthM: number, overallScore: number | null) => ({
    lengthM,
    assessment: { ...makeSegment(0, lengthM, 12.69, 79.97, baseFeatures()).assessment, overallScore },
  });
  const res = computeLengthWeightedCorridorIndex(
    [mkScore(100, 80), mkScore(300, 40), mkScore(100, null)],
    '2026-12-20'
  );
  // Weighted: (100*80 + 300*40) / 400 = 20000 / 400 = 50.0; Simple mean: (80+40)/2 = 60.0
  assert.equal(res.index, 50.0);
  assert.equal(res.simpleMean, 60.0);
  assert.equal(res.includedCount, 2);
  assert.equal(res.excludedCount, 1);
  assert.equal(res.totalLengthKm, 0.5);
  assert.equal(res.includedLengthKm, 0.4);
});

test('Dataset integrity validator detects duplicates, bad coords, bad scores, and orphan alerts', () => {
  const good = makeSegment(0, 100, 12.69, 79.97, baseFeatures());
  const dup = { ...good };
  const badCoord = makeSegment(1, 100, 999, 79.97, baseFeatures());
  const badScore = makeSegment(2, 100, 12.68, 79.96, baseFeatures());
  badScore.assessment = { ...badScore.assessment, overallScore: 145 };

  const bundle = {
    metadata: {
      datasetId: 'test',
      datasetVersion: '1',
      corridorName: 'NH 32',
      highwayRef: 'NH 32',
      formerRef: 'NH 45',
      region: 'TN',
      isVerifiedRealData: false,
      classification: 'SIMULATED_DEMO' as const,
      classificationLabel: 'Demo',
      processingDate: '2026-12-20',
      sourceDescription: '',
      crsProjected: '',
      crsGeographic: '',
      segmentResolutionM: 100,
      totalSegments: 4,
      totalLengthKm: 0.4,
      completenessAverage: 1,
      missingFields: [],
      reproducibilityCommand: '',
      limitations: [],
      sources: [],
      chainageNote: '',
    },
    segments: [good, dup, badCoord, badScore],
    segmentsGeoJson: { type: 'FeatureCollection' as const, features: [] },
    corridorGeoJson: { type: 'FeatureCollection' as const, features: [] },
    buildingsGeoJson: { type: 'FeatureCollection' as const, features: [] },
    poisGeoJson: { type: 'FeatureCollection' as const, features: [] },
    buildings: [],
    pois: [],
    officialBlackspots: [],
    syntheticDemoBlackspots: [],
    dataSourceBaseUrl: '/demo-data' as const,
    usedDemoFallback: true,
    validationMetadata: {
      officialReferenceDocuments: [],
      overlapToleranceDefaultM: 250,
      pendingNotice: '',
      syntheticDemoDisclaimer: '',
      remedialCaveat: '',
    },
  };

  const report = validateCorridorDataset(bundle, DEFAULT_RISK_CONFIG, [], [
    {
      id: 'ALT-ORPHAN',
      segmentId: 'NH32-9999',
      locality: 'Nowhere',
      corridorKm: 0,
      riskLevel: 'HIGH',
      riskTier: 'HIGH',
      riskScore: 70,
      contributingFactors: [],
      detectedAt: '',
      recommendedAction: '',
      status: 'ACTIVE',
      origin: 'BASELINE_SCREENING',
      originLabel: 'Test',
    },
  ]);

  assert.equal(report.isHealthy, false);
  assert.ok(report.issues.some((i) => i.code === 'DUPLICATE_SEGMENT_ID'));
  assert.ok(report.issues.some((i) => i.code === 'INVALID_COORDINATES'));
  assert.ok(report.issues.some((i) => i.code === 'OUT_OF_RANGE_SCORE'));
  assert.ok(report.issues.some((i) => i.code === 'INVALID_ALERT_LINK'));
});

test('Expanded scenario parameters drive deterministic delta, clamp [0,100], and produce evidence-based recommendations', () => {
  const seg = makeSegment(10, 100, 12.6, 79.9, baseFeatures({ buildingDensityScore: 0.4, schoolsWithin250m: 0, busStopsWithin150m: 0, intersectionsWithin100m: 0 }));
  const custom = {
    rainfall: 'HEAVY' as const,
    visibility: 'LOW_FOG' as const,
    surface: 'WORN' as const,
    trafficSurge: 'ELEVATED' as const,
    temperatureC: 44,
    drainageCondition: 'POOR' as const,
    surfaceDeterioration: 'HIGH' as const,
    congestionLevel: 'HEAVY' as const,
    heavyVehiclePct: 48,
  };
  const r1 = evaluateScenario(seg, custom);
  const r2 = evaluateScenario(seg, custom);
  assert.equal(r1.simulatedScore, r2.simulatedScore);
  assert.ok(r1.simulatedScore !== null && r1.simulatedScore >= 0 && r1.simulatedScore <= 100);
  assert.ok(r1.scoreDelta > 0);
  assert.ok(r1.recommendations.some((rec) => rec.segmentId === seg.id && Boolean(rec.verificationStep) && Boolean(rec.identifiedRisk)));
  assert.ok(r1.recommendations.some((rec) => rec.id.startsWith('REC-DRN-')));
  assert.ok(r1.recommendations.some((rec) => rec.id.startsWith('REC-VIS-')));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
