import type { RiskConfiguration, RiskLevel } from '../types';

export const DEFAULT_RISK_CONFIG: RiskConfiguration = {
  version: 'v0.1.0-provisional',
  label: 'Initial Engineering Hypothesis',
  description:
    'Deterministic geospatial screening model combining Exposure (E), Speed Potential (S), and Conflict Potential (C) without using historical accident records. All weights are provisional engineering hypotheses pending multi-corridor calibration.',
  isProvisional: true,
  formulaWeights: {
    interactionWeight: 0.7,
    conflictWeight: 0.3,
  },
  exposureWeights: {
    buildingDensity: 0.34,
    schoolProximity: 0.2,
    hospitalProximity: 0.1,
    busStopProximity: 0.14,
    commercialDensity: 0.12,
    settlementProximity: 0.1,
  },
  speedWeights: {
    straightness: 0.45,
    laneCount: 0.3,
    speedLimit: 0.25,
  },
  conflictWeights: {
    intersections: 0.35,
    sideRoads: 0.25,
    medianOpenings: 0.2,
    pedestrianDemand: 0.2,
  },
  thresholds: {
    critical: 80,
    high: 60,
    moderate: 40,
  },
  minimumCompletenessForScoring: 0.45,
};

export const RISK_COLORS: Record<RiskLevel, string> = {
  CRITICAL: '#E43D12',
  HIGH: '#D6536D',
  MODERATE: '#EFB11D',
  LOWER: '#2B7A63',
  INSUFFICIENT_DATA: '#745A52',
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  CRITICAL: 'Critical priority',
  HIGH: 'High priority',
  MODERATE: 'Moderate priority',
  LOWER: 'Lower priority',
  INSUFFICIENT_DATA: 'Insufficient data',
};

export const VALIDATION_COLORS = {
  predictionHigh: '#E43D12',
  officialBlackspot: '#261410',
  overlapCaptured: '#2B7A63',
  missedBlackspot: '#EFB11D',
  additionalCandidate: '#D6536D',
};

export const DEMO_GPS_TOLERANCE_M = 250;

export const OFFICIAL_REFERENCE_DOCS = [
  {
    title: 'NHAI MIS Report — Under Implementation (December 2025)',
    url: 'https://nhai.gov.in/nhai/sites/default/files/mix_file/MIS_report_under_implementation-12-2025.pdf',
    note: 'Referenced for corridor context and blackspot identification leads along NH 32 (formerly NH 45).',
  },
  {
    title: 'MoRTH Circular — Sanction/Approval of Permanent Long-Term Remedial Measures for Blackspots',
    url: 'https://www.morth.gov.in/sites/default/files/circulars_document/12-Sanction_approval_of_permanent_long_term_remedial_measures_for_removal_of_identified_road_accident.pdf',
    note: 'Referenced for historical blackspot identifiers including TN-028 (Maduranthagam Bypass).',
  },
];
