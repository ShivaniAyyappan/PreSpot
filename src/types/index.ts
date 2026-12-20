export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOWER' | 'INSUFFICIENT_DATA';

export type AnalysisMode = 'CORE' | 'ENHANCED_DEMO';

export type UserRole = 'ADMIN' | 'FIELD_OFFICER';

export type QualityPreset = 'low' | 'balanced' | 'high';

export type CameraMode = 'cinematic' | 'elevated' | 'topdown' | 'orbit' | 'follow';

export type AdminView =
  | 'overview'
  | 'explorer3d'
  | 'scenario'
  | 'alerts'
  | 'analysis'
  | 'validation'
  | 'inspections'
  | 'officers'
  | 'actions'
  | 'history'
  | 'methodology'
  | 'settings';

export type OfficerView = 'home' | 'inspections' | 'history' | 'profile';

export type DataClassification =
  | 'VERIFIED_GEOGRAPHICAL'
  | 'DERIVED_FEATURE'
  | 'ESTIMATED'
  | 'MISSING'
  | 'SIMULATED_DEMO';

export interface DataSource {
  id: string;
  name: string;
  type: DataClassification;
  url?: string;
  retrievedAt?: string;
  description: string;
}

export interface RoadGeometry {
  type: 'LineString';
  coordinates: [number, number][]; // [lng, lat]
}

export interface RoadSegmentFeatures {
  buildingCount50m: number | null;
  buildingCount100m: number | null;
  buildingCount250m: number | null;
  buildingFootprintAreaM2: number | null;
  buildingDensityScore: number | null; // 0-1
  settlementProximityM: number | null;
  settlementName: string | null;
  schoolsWithin250m: number | null;
  nearestSchoolM: number | null;
  hospitalsWithin250m: number | null;
  nearestHospitalM: number | null;
  busStopsWithin150m: number | null;
  nearestBusStopM: number | null;
  commercialCount100m: number | null;
  intersectionsWithin100m: number | null;
  sideRoadsWithin100m: number | null;
  medianOpenings: number | null;
  laneCount: number | null;
  roadWidthM: number | null;
  postedSpeedLimitKmh: number | null;
  curvatureDegPer100m: number | null;
  straightnessIndex: number | null; // 0-1 (1 = perfectly straight)
  dividedCarriageway: boolean | null;
  hasPedestrianCrossingMapped: boolean | null; // null = untagged/unknown, NEVER treated as absent
  hasSpeedCalmingMapped: boolean | null;
  featureSources: Record<string, DataClassification>;
}

export interface EnhancedDemoTelemetry {
  avgSimulatedSpeedKmh: number;
  harshBrakingEventsPerDay: number;
  trafficVolumePcuHr: number;
  citizenReportsCount: number;
  behaviouralRiskDelta: number;
}

export interface RiskFeatures extends RoadSegmentFeatures {
  // Explicitly separated optional simulated behavioural data — NEVER used in core scoring
  simulatedTelemetry?: EnhancedDemoTelemetry;
}

export interface RiskExplanationFactor {
  id: string;
  component: 'EXPOSURE' | 'SPEED' | 'CONFLICT' | 'DATA_QUALITY';
  label: string;
  detail: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  source: DataClassification;
  valueLabel: string;
}

export interface RiskAssessment {
  segmentId: string;
  configVersion: string;
  overallScore: number | null; // 0-100, null if insufficient data
  exposureScore: number | null; // 0-1
  speedPotentialScore: number | null; // 0-1
  conflictPotentialScore: number | null; // 0-1
  dataCompleteness: number; // 0-1
  riskLevel: RiskLevel;
  missingFields: string[];
  factors: RiskExplanationFactor[];
  recommendedInspectionType: string;
  isEligibleForValidation: boolean;
  isScoreProvisional: true;
  labelNote: string; // Always reminds that score = inspection priority indicator, not accident probability
}

export interface RoadSegment {
  id: string;
  index: number;
  corridorId: string;
  corridorStartKm: number; // Corridor-relative distance from geometry start
  corridorEndKm: number;
  approximateChainageKm: number; // Historical reference KM 51–121 (clearly flagged approximate)
  lengthM: number;
  midpoint: [number, number]; // [lng, lat]
  bearingDeg: number;
  geometry: RoadGeometry;
  locality: string;
  jurisdiction: string;
  features: RiskFeatures;
  dataClassification: DataClassification;
  assessment: RiskAssessment;
}

export interface BuildingFootprint {
  id: string;
  coordinates: [number, number][];
  centroid: [number, number];
  heightM: number;
  type: 'residential' | 'commercial' | 'institutional' | 'industrial';
  source: DataClassification;
}

export interface PointOfInterest {
  id: string;
  category: 'school' | 'hospital' | 'bus_stop' | 'intersection' | 'settlement' | 'commercial_hub';
  name: string;
  coordinates: [number, number];
  segmentId: string;
  source: DataClassification;
}

export interface RiskConfiguration {
  version: string;
  label: string;
  description: string;
  isProvisional: boolean;
  formulaWeights: {
    interactionWeight: number; // 0.70 in 100 * (0.70 * E * S + 0.30 * C)
    conflictWeight: number; // 0.30
  };
  exposureWeights: {
    buildingDensity: number;
    schoolProximity: number;
    hospitalProximity: number;
    busStopProximity: number;
    commercialDensity: number;
    settlementProximity: number;
  };
  speedWeights: {
    straightness: number;
    laneCount: number;
    speedLimit: number;
  };
  conflictWeights: {
    intersections: number;
    sideRoads: number;
    medianOpenings: number;
    pedestrianDemand: number;
  };
  thresholds: {
    critical: number; // 80
    high: number; // 60
    moderate: number; // 40
  };
  minimumCompletenessForScoring: number; // 0.45
}

export interface DatasetMetadata {
  datasetId: string;
  datasetVersion: string;
  corridorName: string;
  highwayRef: string;
  formerRef: string;
  region: string;
  isVerifiedRealData: boolean;
  classification: DataClassification;
  classificationLabel: string;
  processingDate: string;
  sourceDescription: string;
  crsProjected: string;
  crsGeographic: string;
  segmentResolutionM: number;
  totalSegments: number;
  totalLengthKm: number;
  completenessAverage: number;
  missingFields: string[];
  reproducibilityCommand: string;
  limitations: string[];
  sources: DataSource[];
  chainageNote: string;
}

export interface OfficialBlackspot {
  id: string;
  locationName: string;
  highway: string;
  latitude: number | null;
  longitude: number | null;
  startChainageKm: number | null;
  endChainageKm: number | null;
  corridorRelativeKm: number | null;
  geometry: RoadGeometry | { type: 'Point'; coordinates: [number, number] } | null;
  assessmentPeriod: string;
  sourceDocument: string;
  sourceUrl: string;
  sourcePage: string;
  verificationStatus: 'VERIFIED' | 'PENDING_GEOCODING' | 'SYNTHETIC_DEMO';
  remedialAction: string | null;
  locationUncertaintyM: number | null;
  eligibleForValidation: boolean;
  isSyntheticDemo?: boolean;
  notes: string;
}

export interface ValidationSnapshot {
  id: string;
  createdAt: string;
  configVersion: string;
  datasetVersion: string;
  budgetPercent: number;
  totalEligibleSegments: number;
  totalLengthKm: number;
  selectedLengthKm: number;
  selectedSegmentIds: string[];
  segmentScores: Record<string, number>;
  isFrozen: boolean;
  isExploratory: boolean;
  label: string;
}

export interface CandidateStretch {
  id: string;
  segmentIds: string[];
  startKm: number;
  endKm: number;
  lengthM: number;
  peakScore: number;
  avgScore: number;
  locality: string;
  midpoint: [number, number];
}

export interface BaselineBenchmark {
  method: 'PRESPOT' | 'BUILDING_DENSITY' | 'RANDOM_BASELINE';
  label: string;
  recallMean: number;
  recallStdDev: number;
  recallMin?: number;
  recallMax?: number;
  capturedCount: number;
  totalEligible: number;
  trials?: number;
}

export interface BlackspotMatchDetail {
  blackspot: OfficialBlackspot;
  matched: boolean;
  matchedSegmentIds: string[];
  nearestSegmentId: string | null;
  nearestDistanceM: number | null;
  highestOverlapScore: number | null;
}

export interface ValidationResult {
  snapshotId: string;
  evaluatedAt: string;
  isSyntheticDataset: boolean;
  datasetModeLabel: string;
  overlapToleranceM: number;
  totalLengthKm: number;
  eligibleSegmentsCount: number;
  selectedLengthKm: number;
  selectedBudgetPercent: number;
  totalOfficialRecords: number;
  totalEligibleBlackspots: number;
  pendingVerificationCount: number;
  capturedCount: number;
  missedCount: number;
  recall: number | null; // null when 0 eligible verified blackspots
  additionalCandidateStretches: CandidateStretch[];
  matchDetails: BlackspotMatchDetail[];
  benchmarks: BaselineBenchmark[];
  sensitivityByTolerance: { toleranceM: number; captured: number; recall: number | null }[];
  limitations: string[];
}

export type InspectionStatus =
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'ACKNOWLEDGED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'REINSPECTION_REQUIRED'
  | 'APPROVED'
  | 'CORRECTIVE_ACTION_PENDING'
  | 'VERIFICATION_PENDING'
  | 'RESOLVED'
  | 'CLOSED_WITH_JUSTIFICATION';

export type InspectionPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type InspectionType =
  | 'PEDESTRIAN_SAFETY_AUDIT'
  | 'JUNCTION_CONFLICT_ASSESSMENT'
  | 'SPEED_MANAGEMENT_REVIEW'
  | 'GENERAL_CORRIDOR_INSPECTION'
  | 'POST_REMEDIATION_VERIFICATION';

export interface Officer {
  id: string;
  employeeId: string;
  name: string;
  roleTitle: string;
  jurisdiction: string;
  availability: 'AVAILABLE' | 'BUSY' | 'ON_LEAVE';
  phone: string;
  email: string;
  sampleLocation: [number, number]; // [lng, lat] — clearly flagged as demonstration sample location
  sampleLocationLabel: string;
  completedCount: number;
  lastUpdated: string;
  isSampleAccount: true;
}

export interface OfficerRecommendation {
  officer: Officer;
  score: number;
  distanceKm: number | null;
  pendingCount: number;
  jurisdictionMatch: boolean;
  reasons: string[];
}

export interface LocationVerification {
  status: 'VERIFIED_REAL_GPS' | 'DEMO_SIMULATED' | 'EXCEPTION_LOGGED' | 'NOT_VERIFIED';
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  distanceToSegmentM: number | null;
  toleranceM: number;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported' | 'unknown';
  verifiedAt: string;
  exceptionReason?: string;
  exceptionNotes?: string;
}

export interface PhotoEvidence {
  id: string;
  inspectionId: string;
  segmentId: string;
  dataUrl: string; // Compressed JPEG/WebP stored locally in IndexedDB
  fileName: string;
  captureMethod: 'CAMERA_CAPTURE' | 'FILE_UPLOAD';
  mimeType: string;
  sizeBytes: number;
  caption: string;
  uploadedAt: string;
  officerId: string;
  officerName: string;
  locationStatus: LocationVerification['status'];
  coordinates: [number, number] | null;
  stage: 'INSPECTION' | 'BEFORE_ACTION' | 'AFTER_ACTION';
}

export interface InspectionTimelineEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  fromStatus: InspectionStatus | null;
  toStatus: InspectionStatus;
  note: string;
}

export interface Inspection {
  id: string;
  segmentId: string;
  corridorRelativeKm: number;
  approximateChainageKm: number;
  locality: string;
  riskScoreSnapshot: number | null;
  priority: InspectionPriority;
  type: InspectionType;
  status: InspectionStatus;
  assignedOfficerId: string | null;
  assignedOfficerName: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  dueDate: string;
  instructions: string;
  photoRequired: boolean;
  photoExceptionReason?: string;
  locationVerification?: LocationVerification;
  reportId?: string;
  correctiveActionId?: string;
  timeline: InspectionTimelineEntry[];
  reviewNotes?: string;
  closureJustification?: string;
}

export interface InspectionReport {
  id: string;
  inspectionId: string;
  segmentId: string;
  officerId: string;
  officerName: string;
  submittedAt: string;
  observedIssue: string;
  detailedObservations: string;
  existingInfrastructure: string[];
  severityAssessment: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'MINOR';
  recommendedMeasure: string;
  additionalRemarks: string;
  photoIds: string[];
  photoExceptionReason?: string;
  locationVerification: LocationVerification;
  declarationAccepted: boolean;
}

export interface CorrectiveAction {
  id: string;
  inspectionId: string;
  segmentId: string;
  locality: string;
  description: string;
  recommendedIntervention: string;
  responsibleDepartment: string;
  priority: InspectionPriority;
  targetDate: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED_AWAITING_VERIFICATION' | 'VERIFIED' | 'CLOSED';
  progressPercent: number;
  beforePhotoIds: string[];
  afterPhotoIds: string[];
  historicalRiskScore: number | null;
  currentRiskScore: number | null;
  reassessmentStatus: 'PENDING_GEO_REASSESSMENT' | 'NO_INPUT_CHANGE' | 'REASSESSED';
  verificationNotes?: string;
  closureJustification?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  category: 'ANALYSIS' | 'VALIDATION' | 'INSPECTION' | 'REPORT' | 'ACTION' | 'SYSTEM';
  actorName: string;
  actorRole: UserRole;
  title: string;
  description: string;
  relatedId?: string;
  segmentId?: string;
}

export interface AppNotification {
  id: string;
  timestamp: string;
  targetRole: UserRole | 'ALL';
  title: string;
  message: string;
  read: boolean;
  relatedSegmentId?: string;
  relatedInspectionId?: string;
}

export interface DemoSession {
  isAuthenticated: boolean;
  role: UserRole;
  activeOfficerId: string;
  userName: string;
  employeeId: string;
  loginTimestamp: string;
}

export interface MapLayerVisibility {
  buildings: boolean;
  schools: boolean;
  hospitals: boolean;
  busStops: boolean;
  intersections: boolean;
  settlements: boolean;
  inspections: boolean;
  heatmap: boolean;
  officialBlackspots: boolean;
  additionalCandidates: boolean;
}

export interface CorridorDataBundle {
  metadata: DatasetMetadata;
  segments: RoadSegment[];
  segmentsGeoJson: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  corridorGeoJson: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  buildingsGeoJson: GeoJSON.FeatureCollection<GeoJSON.Polygon>;
  poisGeoJson: GeoJSON.FeatureCollection<GeoJSON.Point>;
  buildings: BuildingFootprint[];
  pois: PointOfInterest[];
  officialBlackspots: OfficialBlackspot[];
  syntheticDemoBlackspots: OfficialBlackspot[];
  dataSourceBaseUrl: '/data' | '/demo-data';
  usedDemoFallback: boolean;
  validationMetadata: {
    officialReferenceDocuments: { title: string; url: string; note: string }[];
    overlapToleranceDefaultM: number;
    pendingNotice: string;
    syntheticDemoDisclaimer: string;
    remedialCaveat: string;
  };
}

export type RainfallLevel = 'NONE' | 'MODERATE' | 'HEAVY';
export type VisibilityLevel = 'CLEAR' | 'HAZE' | 'LOW_FOG';
export type SurfaceCondition = 'GOOD' | 'WORN' | 'DAMAGED_WET';
export type TrafficSurgeLevel = 'NORMAL' | 'ELEVATED' | 'CONGESTED';
export type DrainageCondition = 'GOOD' | 'PARTIAL' | 'POOR';
export type SurfaceDeteriorationLevel = 'LOW' | 'MODERATE' | 'HIGH';
export type CongestionLevel = 'FREE_FLOW' | 'MODERATE' | 'HEAVY';

export interface ScenarioConditions {
  rainfall: RainfallLevel;
  visibility: VisibilityLevel;
  surface: SurfaceCondition;
  trafficSurge: TrafficSurgeLevel;
  temperatureC?: number; // °C ambient simulated (default 30°C baseline)
  drainageCondition?: DrainageCondition;
  surfaceDeterioration?: SurfaceDeteriorationLevel;
  congestionLevel?: CongestionLevel;
  heavyVehiclePct?: number; // 0–60% (default 22% corridor baseline)
}

export interface SavedScenario {
  id: string;
  name: string;
  segmentId: string;
  locality: string;
  chainageLabel: string;
  conditions: ScenarioConditions;
  baselineScore: number | null;
  simulatedScore: number | null;
  scoreDelta: number;
  baselineLevel: RiskLevel;
  simulatedLevel: RiskLevel;
  savedAt: string;
  notes?: string;
}

export interface ScenarioFactorDelta {
  id: string;
  label: string;
  parameterValue: string;
  component: 'EXPOSURE' | 'SPEED' | 'CONFLICT';
  deltaNormalized: number;
  explanation: string;
  source: 'SIMULATED_DEMO';
}

export interface OperatorRecommendation {
  id: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  problem: string;
  identifiedRisk?: string;
  supportingEvidence?: string[];
  contributingConditions: string[];
  recommendedAction: string;
  reason: string;
  segmentId?: string;
  verificationStep?: string;
  verifyChecklist: string[];
  isSimulatedContext: boolean;
}

export interface FactorContributionItem {
  id: string;
  component: 'INTERACTION_ES' | 'CONFLICT_C';
  label: string;
  factorScore: number; // 0–1
  weight: number; // 0–1
  weightedContribution: number; // points on 0–100 scale
  formulaNote: string;
  sourceLabel: string;
}

export interface CorridorRiskIndex {
  index: number | null;
  simpleMean: number | null;
  method: 'LENGTH_WEIGHTED_MEAN';
  methodLabel: string;
  includedCount: number;
  excludedCount: number;
  totalLengthKm: number;
  includedLengthKm: number;
  assessmentDate: string;
}

export interface DataIntegrityIssue {
  severity: 'ERROR' | 'WARNING';
  code: string;
  segmentId?: string;
  message: string;
}

export interface DataIntegrityReport {
  checkedAt: string;
  isHealthy: boolean;
  totalSegments: number;
  uniqueIds: number;
  validCoordsCount: number;
  validChainageCount: number;
  validScoresCount: number;
  invalidInspectionRefs: number;
  invalidAlertRefs: number;
  errorCount: number;
  warningCount: number;
  issues: DataIntegrityIssue[];
}

export interface ScenarioAssessmentResult {
  segmentId: string;
  presetLabel: string;
  conditions: ScenarioConditions;
  isBaseline: boolean;
  baselineScore: number | null;
  simulatedScore: number | null;
  scoreDelta: number;
  baselineLevel: RiskLevel;
  simulatedLevel: RiskLevel;
  exposureBefore: number;
  exposureAfter: number;
  speedBefore: number;
  speedAfter: number;
  conflictBefore: number;
  conflictAfter: number;
  factorDeltas: ScenarioFactorDelta[];
  recommendations: OperatorRecommendation[];
  evaluatedAt: string;
  disclaimer: string;
}

export type AlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface RiskAlert {
  id: string;
  segmentId: string;
  locality: string;
  corridorKm: number;
  riskLevel: RiskLevel;
  riskTier: 'HIGH' | 'MODERATE' | 'LOW';
  riskScore: number | null;
  contributingFactors: string[];
  detectedAt: string;
  recommendedAction: string;
  status: AlertStatus;
  origin: 'BASELINE_SCREENING' | 'SCENARIO_SIMULATION' | 'INSPECTION_WORKFLOW';
  originLabel: string;
  relatedInspectionId?: string;
}
