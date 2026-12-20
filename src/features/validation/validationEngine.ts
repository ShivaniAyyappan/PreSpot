import { haversineDistanceM } from '../geospatial/geoUtils';
import type {
  BaselineBenchmark,
  BlackspotMatchDetail,
  CandidateStretch,
  OfficialBlackspot,
  RoadSegment,
  ValidationResult,
  ValidationSnapshot,
} from '../../types';

/**
 * Seeded deterministic PRNG (Mulberry32) so random baseline trials are 100% reproducible.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Selects top-ranked segments up to the specified road-length budget percentage,
 * accurately accounting for actual individual segment lengths (including shorter end segments).
 */
export function selectTopSegmentsByBudget(
  segments: RoadSegment[],
  scoreById: Record<string, number>,
  budgetPercent: number
): { selectedIds: string[]; selectedLengthKm: number; totalLengthKm: number } {
  const eligible = segments.filter(
    (s) => s.assessment.isEligibleForValidation && Number.isFinite(scoreById[s.id])
  );
  const totalM = eligible.reduce((sum, s) => sum + s.lengthM, 0);
  const targetM = totalM * (Math.max(1, Math.min(100, budgetPercent)) / 100);

  const ranked = [...eligible].sort((a, b) => {
    const diff = (scoreById[b.id] ?? -1) - (scoreById[a.id] ?? -1);
    if (Math.abs(diff) > 1e-6) return diff;
    return a.index - b.index; // Deterministic tie-break
  });

  const selectedIds: string[] = [];
  let accumM = 0;
  for (const seg of ranked) {
    if (accumM >= targetM && selectedIds.length > 0) break;
    selectedIds.push(seg.id);
    accumM += seg.lengthM;
  }

  return {
    selectedIds,
    selectedLengthKm: Math.round((accumM / 1000) * 100) / 100,
    totalLengthKm: Math.round((totalM / 1000) * 100) / 100,
  };
}

export function createValidationSnapshot(
  segments: RoadSegment[],
  budgetPercent: number,
  configVersion: string,
  datasetVersion: string,
  isExploratory = false,
  label = 'Core Independent Prediction'
): ValidationSnapshot {
  const segmentScores: Record<string, number> = {};
  for (const seg of segments) {
    if (seg.assessment.overallScore !== null) {
      segmentScores[seg.id] = seg.assessment.overallScore;
    }
  }
  const { selectedIds, selectedLengthKm, totalLengthKm } = selectTopSegmentsByBudget(
    segments,
    segmentScores,
    budgetPercent
  );
  return {
    id: `SNAP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
    configVersion,
    datasetVersion,
    budgetPercent,
    totalEligibleSegments: segments.filter((s) => s.assessment.isEligibleForValidation).length,
    totalLengthKm,
    selectedLengthKm,
    selectedSegmentIds: selectedIds,
    segmentScores,
    isFrozen: true,
    isExploratory,
    label,
  };
}

function getBlackspotPoint(bs: OfficialBlackspot): [number, number] | null {
  if (bs.latitude !== null && bs.longitude !== null) {
    return [bs.longitude, bs.latitude];
  }
  if (bs.geometry && bs.geometry.type === 'Point') {
    return bs.geometry.coordinates;
  }
  return null;
}

/**
 * Computes deduplicated blackspot match statistics against a selected segment ID set.
 * Each eligible blackspot is counted ONCE even if multiple selected segments fall within tolerance.
 */
function evaluateSetAgainstBlackspots(
  selectedSet: Set<string>,
  segments: RoadSegment[],
  eligibleBlackspots: OfficialBlackspot[],
  toleranceM: number
): { capturedCount: number; details: BlackspotMatchDetail[] } {
  const details: BlackspotMatchDetail[] = [];
  let capturedCount = 0;

  for (const bs of eligibleBlackspots) {
    const pt = getBlackspotPoint(bs);
    if (!pt) {
      details.push({
        blackspot: bs,
        matched: false,
        matchedSegmentIds: [],
        nearestSegmentId: null,
        nearestDistanceM: null,
        highestOverlapScore: null,
      });
      continue;
    }

    let nearestId: string | null = null;
    let nearestDist = Infinity;
    const matchedIds: string[] = [];
    let highestScore: number | null = null;

    for (const seg of segments) {
      const d = haversineDistanceM(pt[1], pt[0], seg.midpoint[1], seg.midpoint[0]);
      if (d < nearestDist) {
        nearestDist = d;
        nearestId = seg.id;
      }
      if (d <= toleranceM && selectedSet.has(seg.id)) {
        matchedIds.push(seg.id);
        const sc = seg.assessment.overallScore ?? null;
        if (sc !== null && (highestScore === null || sc > highestScore)) {
          highestScore = sc;
        }
      }
    }

    const matched = matchedIds.length > 0;
    if (matched) capturedCount++;
    details.push({
      blackspot: bs,
      matched,
      matchedSegmentIds: matchedIds,
      nearestSegmentId: nearestId,
      nearestDistanceM: Number.isFinite(nearestDist) ? Math.round(nearestDist) : null,
      highestOverlapScore: highestScore,
    });
  }

  return { capturedCount, details };
}

/**
 * Groups adjacent selected high-risk segments that do NOT overlap any known blackspot
 * into contiguous candidate stretches so counts are not artificially inflated.
 */
export function groupAdditionalCandidateStretches(
  segments: RoadSegment[],
  selectedSet: Set<string>,
  matchedSegmentIds: Set<string>
): CandidateStretch[] {
  const sorted = [...segments].sort((a, b) => a.index - b.index);
  const stretches: CandidateStretch[] = [];
  let current: RoadSegment[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const midSeg = current[Math.floor(current.length / 2)];
    const scores = current
      .map((s) => s.assessment.overallScore)
      .filter((v): v is number => v !== null);
    const lengthM = current.reduce((sum, s) => sum + s.lengthM, 0);
    stretches.push({
      id: `CAND-${current[0].index + 1}-${current[current.length - 1].index + 1}`,
      segmentIds: current.map((s) => s.id),
      startKm: current[0].corridorStartKm,
      endKm: current[current.length - 1].corridorEndKm,
      lengthM: Math.round(lengthM),
      peakScore: scores.length > 0 ? Math.max(...scores) : 0,
      avgScore:
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
          : 0,
      locality: midSeg.locality,
      midpoint: midSeg.midpoint,
    });
    current = [];
  };

  for (const seg of sorted) {
    if (selectedSet.has(seg.id) && !matchedSegmentIds.has(seg.id)) {
      if (current.length === 0 || seg.index === current[current.length - 1].index + 1) {
        current.push(seg);
      } else {
        flush();
        current.push(seg);
      }
    } else {
      flush();
    }
  }
  flush();

  return stretches.sort((a, b) => b.peakScore - a.peakScore);
}

/**
 * Runs a reproducible multi-trial random selection baseline at the identical road-length budget.
 */
function runRandomBaseline(
  segments: RoadSegment[],
  eligibleBlackspots: OfficialBlackspot[],
  budgetPercent: number,
  toleranceM: number,
  trials = 1000,
  seed = 20261220
): BaselineBenchmark {
  const eligible = segments.filter((s) => s.assessment.isEligibleForValidation);
  const totalM = eligible.reduce((sum, s) => sum + s.lengthM, 0);
  const targetCount = Math.max(
    1,
    Math.round(eligible.length * (Math.max(1, Math.min(100, budgetPercent)) / 100))
  );

  // Precompute which segment indices cover each blackspot for fast 1000-trial evaluation
  const bsCoverageSets: number[][] = eligibleBlackspots.map((bs) => {
    const pt = getBlackspotPoint(bs);
    if (!pt) return [];
    const indices: number[] = [];
    for (let i = 0; i < eligible.length; i++) {
      const seg = eligible[i];
      if (haversineDistanceM(pt[1], pt[0], seg.midpoint[1], seg.midpoint[0]) <= toleranceM) {
        indices.push(i);
      }
    }
    return indices;
  });

  if (eligibleBlackspots.length === 0 || totalM <= 0) {
    return {
      method: 'RANDOM_BASELINE',
      label: 'Random Selection (1,000 trials)',
      recallMean: 0,
      recallStdDev: 0,
      recallMin: 0,
      recallMax: 0,
      capturedCount: 0,
      totalEligible: 0,
      trials,
    };
  }

  const rand = mulberry32(seed);
  const n = eligible.length;
  const order = Array.from({ length: n }, (_, i) => i);
  const recalls: number[] = [];

  for (let t = 0; t < trials; t++) {
    // Partial Fisher-Yates shuffle for targetCount items
    for (let i = 0; i < targetCount; i++) {
      const j = i + Math.floor(rand() * (n - i));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    const chosen = new Uint8Array(n);
    for (let i = 0; i < targetCount; i++) chosen[order[i]] = 1;

    let hits = 0;
    for (const coverList of bsCoverageSets) {
      for (const idx of coverList) {
        if (chosen[idx] === 1) {
          hits++;
          break;
        }
      }
    }
    recalls.push(hits / eligibleBlackspots.length);
  }

  const mean = recalls.reduce((a, b) => a + b, 0) / recalls.length;
  const variance =
    recalls.reduce((sum, r) => sum + (r - mean) * (r - mean), 0) / recalls.length;
  return {
    method: 'RANDOM_BASELINE',
    label: `Random Selection (${trials.toLocaleString()} seeded trials)`,
    recallMean: Math.round(mean * 1000) / 1000,
    recallStdDev: Math.round(Math.sqrt(variance) * 1000) / 1000,
    recallMin: Math.round(Math.min(...recalls) * 1000) / 1000,
    recallMax: Math.round(Math.max(...recalls) * 1000) / 1000,
    capturedCount: Math.round(mean * eligibleBlackspots.length * 10) / 10,
    totalEligible: eligibleBlackspots.length,
    trials,
  };
}

export function runIndependentValidation(
  snapshot: ValidationSnapshot,
  segments: RoadSegment[],
  blackspotRecords: OfficialBlackspot[],
  overlapToleranceM: number,
  isSyntheticDataset: boolean,
  randomTrials = 1000
): ValidationResult {
  const eligibleBlackspots = blackspotRecords.filter((b) => b.eligibleForValidation && getBlackspotPoint(b) !== null);
  const pendingCount = blackspotRecords.filter((b) => b.verificationStatus === 'PENDING_GEOCODING').length;
  const selectedSet = new Set(snapshot.selectedSegmentIds);

  const prespotEval = evaluateSetAgainstBlackspots(
    selectedSet,
    segments,
    eligibleBlackspots,
    overlapToleranceM
  );

  const allMatchedSegIds = new Set<string>();
  for (const d of prespotEval.details) {
    for (const sid of d.matchedSegmentIds) allMatchedSegIds.add(sid);
  }

  const candidateStretches = groupAdditionalCandidateStretches(
    segments,
    selectedSet,
    allMatchedSegIds
  );

  // Building-density-only baseline at identical budget
  const buildingScores: Record<string, number> = {};
  for (const seg of segments) {
    if (seg.features.buildingDensityScore !== null) {
      buildingScores[seg.id] = seg.features.buildingDensityScore;
    } else if (seg.features.buildingCount100m !== null) {
      buildingScores[seg.id] = seg.features.buildingCount100m;
    }
  }
  const buildingSel = selectTopSegmentsByBudget(
    segments,
    buildingScores,
    snapshot.budgetPercent
  );
  const buildingEval = evaluateSetAgainstBlackspots(
    new Set(buildingSel.selectedIds),
    segments,
    eligibleBlackspots,
    overlapToleranceM
  );

  const randomBench = runRandomBaseline(
    segments,
    eligibleBlackspots,
    snapshot.budgetPercent,
    overlapToleranceM,
    randomTrials
  );

  const totalEligible = eligibleBlackspots.length;
  const recall = totalEligible > 0 ? Math.round((prespotEval.capturedCount / totalEligible) * 1000) / 1000 : null;

  const benchmarks: BaselineBenchmark[] = [
    {
      method: 'PRESPOT',
      label: 'PreSpot Full Model',
      recallMean: recall ?? 0,
      recallStdDev: 0,
      capturedCount: prespotEval.capturedCount,
      totalEligible,
    },
    {
      method: 'BUILDING_DENSITY',
      label: 'Building Density Only',
      recallMean: totalEligible > 0 ? Math.round((buildingEval.capturedCount / totalEligible) * 1000) / 1000 : 0,
      recallStdDev: 0,
      capturedCount: buildingEval.capturedCount,
      totalEligible,
    },
    randomBench,
  ];

  // Tolerance sensitivity comparison (transparently shows how matching radius affects recall)
  const sensitivityByTolerance = [100, 250, 500].map((tol) => {
    if (totalEligible === 0) return { toleranceM: tol, captured: 0, recall: null };
    const ev = evaluateSetAgainstBlackspots(selectedSet, segments, eligibleBlackspots, tol);
    return {
      toleranceM: tol,
      captured: ev.capturedCount,
      recall: Math.round((ev.capturedCount / totalEligible) * 1000) / 1000,
    };
  });

  const limitations = [
    'This is a small retrospective proof-of-concept evaluation — statistical significance cannot be claimed from four reference sites.',
    'Historical remedial measures (flyovers, underpasses, service roads) may have altered present-day road geometry compared with historical crash periods.',
    'Additional candidate stretches are NOT confirmed accident blackspots; they require field safety audits.',
  ];
  if (isSyntheticDataset) {
    limitations.unshift(
      'SYNTHETIC ILLUSTRATIVE RUN: Markers used here are fictional demonstration fixtures, NOT verified official NHAI/MoRTH coordinates.'
    );
  } else if (totalEligible === 0) {
    limitations.unshift(
      'No verified blackspot geometries are currently loaded. Genuine recall metrics are disabled until official coordinates/polygons are provided.'
    );
  }

  return {
    snapshotId: snapshot.id,
    evaluatedAt: new Date().toISOString(),
    isSyntheticDataset,
    datasetModeLabel: isSyntheticDataset
      ? 'Synthetic Illustrative Demo Fixtures'
      : 'Official Leads (Verification Pending)',
    overlapToleranceM,
    totalLengthKm: snapshot.totalLengthKm,
    eligibleSegmentsCount: snapshot.totalEligibleSegments,
    selectedLengthKm: snapshot.selectedLengthKm,
    selectedBudgetPercent: snapshot.budgetPercent,
    totalOfficialRecords: blackspotRecords.length,
    totalEligibleBlackspots: totalEligible,
    pendingVerificationCount: pendingCount,
    capturedCount: prespotEval.capturedCount,
    missedCount: Math.max(0, totalEligible - prespotEval.capturedCount),
    recall,
    additionalCandidateStretches: candidateStretches,
    matchDetails: prespotEval.details,
    benchmarks,
    sensitivityByTolerance,
    limitations,
  };
}
