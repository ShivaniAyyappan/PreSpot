import { create } from 'zustand';
import { DEFAULT_RISK_CONFIG } from '../config/riskConfig';
import { formatChainage, validateCorridorDataset } from '../features/geospatial/segmentUtils';
import { canTransitionStatus, hasOpenInspectionForSegment } from '../features/inspection/workflow';
import { assessSegmentRisk } from '../features/risk/riskEngine';
import {
  BASELINE_SCENARIO,
  SCENARIO_PRESETS,
  evaluateScenario,
  isScenarioBaseline,
} from '../features/simulation/scenarioEngine';
import {
  createValidationSnapshot,
  runIndependentValidation,
} from '../features/validation/validationEngine';
import { loadCorridorDataset } from '../services/datasets/datasetLoader';
import {
  SEED_ACTIVITIES,
  SEED_CORRECTIVE_ACTIONS,
  SEED_INSPECTIONS,
  SEED_NOTIFICATIONS,
  SEED_OFFICERS,
  SEED_REPORTS,
  db,
  ensureDatabaseSeeded,
  resetDemoDatabase,
} from '../services/storage/db';
import type {
  ActivityEvent,
  AdminView,
  AlertStatus,
  AnalysisMode,
  AppNotification,
  CameraMode,
  CorrectiveAction,
  CorridorDataBundle,
  DataIntegrityReport,
  DemoSession,
  Inspection,
  InspectionPriority,
  InspectionReport,
  InspectionStatus,
  InspectionType,
  LocationVerification,
  MapLayerVisibility,
  Officer,
  OfficerView,
  PhotoEvidence,
  QualityPreset,
  RiskConfiguration,
  RiskLevel,
  RoadSegment,
  SavedScenario,
  ScenarioAssessmentResult,
  ScenarioConditions,
  UserRole,
  ValidationResult,
  ValidationSnapshot,
} from '../types';

const SESSION_KEY = 'prespot_demo_session_v1';
const SAVED_SCENARIOS_KEY = 'prespot_saved_scenarios_v1';

function loadSavedScenarios(): SavedScenario[] {
  try {
    const raw = localStorage.getItem(SAVED_SCENARIOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedScenario[]) : [];
    }
  } catch {
    // ignore storage failures
  }
  return [];
}

function persistSavedScenarios(list: SavedScenario[]) {
  try {
    localStorage.setItem(SAVED_SCENARIOS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage failures
  }
}

const DEFAULT_LAYERS: MapLayerVisibility = {
  buildings: true,
  schools: true,
  hospitals: true,
  busStops: true,
  intersections: true,
  settlements: true,
  inspections: true,
  heatmap: false,
  officialBlackspots: false,
  additionalCandidates: false,
};

function loadSavedSession(): DemoSession {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      return JSON.parse(raw) as DemoSession;
    }
  } catch {
    // ignore storage failures
  }
  return {
    isAuthenticated: false,
    role: 'ADMIN',
    activeOfficerId: 'OFF-002',
    userName: 'Rajesh Narayanan (Demo Admin)',
    employeeId: 'DEMO-NHAI-ADM-01',
    loginTimestamp: new Date().toISOString(),
  };
}

function saveSession(session: DemoSession) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage failures
  }
}

async function safeDbWrite(op: () => Promise<unknown>): Promise<void> {
  try {
    await op();
  } catch (err) {
    console.warn('[PreSpot] Browser storage write skipped; keeping state in memory:', err);
  }
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export interface GuidedDemoStage {
  step: number;
  title: string;
  caption: string;
  actionLabel?: string;
}

export const GUIDED_DEMO_STAGES: GuidedDemoStage[] = [
  { step: 1, title: 'Open PreSpot Dashboard', caption: 'Identify highway risks before they become incidents — NH 32 (Chengalpattu–Tindivanam) monitoring overview.' },
  { step: 2, title: 'Monitored Highway Network', caption: 'Contiguous 100 m NH 32 segments mapped across ~63.5 km with consistent green / amber / red priority coding.' },
  { step: 3, title: 'Select High-Risk Segment', caption: 'Focusing on the highest-priority segment highlights its canonical NH 32 chainage, locality, and surrounding infrastructure.' },
  { step: 4, title: 'Inspect Risk Classification', caption: 'Review the core Exposure (E), Speed Potential (S), and Conflict (C) sub-scores from observable geographical inputs.' },
  { step: 5, title: 'Explainability Panel', caption: 'Open "Why is this segment at risk?" to inspect each factor score, weight, weighted contribution, and data source.' },
  { step: 6, title: 'Trigger Adverse Scenario', caption: 'Risk Scenario Simulator applies combined weather, drainage, surface, congestion, and heavy-vehicle assumptions.' },
  { step: 7, title: 'Observe Risk Delta', caption: 'Compare baseline vs simulated score, save scenarios, and compare multiple saved configurations side by side.' },
  { step: 8, title: 'Updated 3D Highway Twin', caption: 'Inspect the live 3D corridor with simulated rain, reduced fog visibility, wet asphalt reflections, and updated risk bands.' },
  { step: 9, title: 'Recommended Operator Action', caption: 'Review evidence-based recommendations and on-site verification steps before dispatching field inspections.' },
  { step: 10, title: 'Proactive Risk Alerts', caption: 'Inspect the triggered simulated alert alongside baseline screening alerts, filter by status, or jump back to the segment.' },
];

interface AppState {
  isReady: boolean;
  isLoading: boolean;
  loadError: string | null;
  toast: ToastMessage | null;

  // Session & Navigation
  session: DemoSession;
  adminView: AdminView;
  officerView: OfficerView;
  sidebarCollapsed: boolean;
  recordingCleanMode: boolean;

  // Geospatial & Risk
  corridor: CorridorDataBundle | null;
  riskConfig: RiskConfiguration;
  analysisMode: AnalysisMode;
  selectedSegmentId: string | null;
  hoveredSegmentId: string | null;
  riskFilter: 'ALL' | RiskLevel;
  searchQuery: string;
  layerVisibility: MapLayerVisibility;
  qualityPreset: QualityPreset;
  cameraMode: CameraMode;
  trafficPaused: boolean;
  show3DBuildings: boolean;
  show3DRiskMarkers: boolean;
  show3DAnnotations: boolean;
  inspectModalSegmentId: string | null;
  flyToCounter: number;

  // Validation Lab
  budgetPercent: number;
  overlapToleranceM: number;
  frozenSnapshot: ValidationSnapshot | null;
  blackspotsRevealed: boolean;
  validationUseSynthetic: boolean;
  validationResult: ValidationResult | null;
  snapshotsHistory: ValidationSnapshot[];

  // Operational IndexedDB state
  officers: Officer[];
  inspections: Inspection[];
  reports: InspectionReport[];
  photos: PhotoEvidence[];
  correctiveActions: CorrectiveAction[];
  notifications: AppNotification[];
  activityEvents: ActivityEvent[];

  // Risk Scenario Simulator & Proactive Alerts
  scenarioConditions: ScenarioConditions;
  scenarioSegmentId: string | null;
  scenarioApplied: boolean;
  activeScenarioResult: ScenarioAssessmentResult | null;
  savedScenarios: SavedScenario[];
  alertStatuses: Record<string, AlertStatus>;
  dataIntegrityReport: DataIntegrityReport | null;

  // Guided Demo Director
  guidedDemoActive: boolean;
  guidedDemoStep: number;

  // Actions
  initialize: () => Promise<void>;
  showToast: (kind: ToastMessage['kind'], text: string) => void;
  clearToast: () => void;

  loginAs: (role: UserRole, officerId?: string) => void;
  logout: () => void;
  switchRole: (role: UserRole, officerId?: string) => void;
  setAdminView: (view: AdminView) => void;
  setOfficerView: (view: OfficerView) => void;
  toggleSidebar: () => void;
  setRecordingCleanMode: (val: boolean) => void;

  setAnalysisMode: (mode: AnalysisMode) => void;
  selectSegment: (segmentId: string | null, triggerFlyTo?: boolean) => void;
  setHoveredSegment: (segmentId: string | null) => void;
  setRiskFilter: (filter: 'ALL' | RiskLevel) => void;
  setSearchQuery: (q: string) => void;
  toggleLayer: (key: keyof MapLayerVisibility) => void;
  setLayerVisibility: (partial: Partial<MapLayerVisibility>) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  setCameraMode: (mode: CameraMode) => void;
  setTrafficPaused: (paused: boolean) => void;
  setShow3DBuildings: (v: boolean) => void;
  setShow3DRiskMarkers: (v: boolean) => void;
  setShow3DAnnotations: (v: boolean) => void;
  openCreateInspectionModal: (segmentId: string | null) => void;
  triggerResetCamera: () => void;

  // Validation Actions
  setBudgetPercent: (pct: number) => void;
  setOverlapToleranceM: (tol: number) => void;
  freezeCurrentPredictions: () => Promise<ValidationSnapshot | null>;
  revealValidationBlackspots: (useSynthetic: boolean) => void;
  hideValidationBlackspots: () => void;
  runExploratoryConfig: (customConfig: RiskConfiguration) => RoadSegment[];

  // Operational CRUD
  createInspection: (payload: {
    segmentId: string;
    assignedOfficerId: string | null;
    priority: InspectionPriority;
    type: InspectionType;
    dueDate: string;
    instructions: string;
    photoRequired: boolean;
  }) => Promise<{ ok: boolean; error?: string; inspection?: Inspection }>;

  transitionInspection: (
    inspectionId: string,
    toStatus: InspectionStatus,
    note: string,
    extra?: Partial<Inspection>
  ) => Promise<{ ok: boolean; error?: string }>;

  updateInspectionLocation: (
    inspectionId: string,
    verification: LocationVerification
  ) => Promise<void>;

  addPhotoEvidence: (photo: PhotoEvidence) => Promise<void>;
  removePhotoEvidence: (photoId: string) => Promise<void>;

  submitInspectionReport: (
    report: Omit<InspectionReport, 'id' | 'submittedAt'>
  ) => Promise<{ ok: boolean; error?: string }>;

  createCorrectiveAction: (payload: {
    inspectionId: string;
    description: string;
    recommendedIntervention: string;
    responsibleDepartment: string;
    priority: InspectionPriority;
    targetDate: string;
  }) => Promise<CorrectiveAction | null>;

  updateCorrectiveAction: (
    actionId: string,
    patch: Partial<CorrectiveAction>,
    note?: string
  ) => Promise<void>;

  markAllNotificationsRead: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  updateOfficerAvailability: (id: string, availability: Officer['availability']) => Promise<void>;

  resetAllDemoData: () => Promise<void>;
  clearAllPhotos: () => Promise<void>;

  // Scenario Simulator & Alerts
  setScenarioSegment: (segmentId: string | null) => void;
  setScenarioConditions: (conditions: ScenarioConditions, autoApply?: boolean) => void;
  applyScenarioToPlatform: () => void;
  resetScenario: () => void;
  saveCurrentScenario: (name: string, notes?: string) => SavedScenario | null;
  loadSavedScenario: (scenarioId: string) => void;
  deleteSavedScenario: (scenarioId: string) => void;
  setAlertStatus: (alertId: string, status: AlertStatus) => void;

  // Guided Demo
  startGuidedDemo: () => void;
  stopGuidedDemo: () => void;
  goToGuidedStep: (step: number) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  isReady: false,
  isLoading: true,
  loadError: null,
  toast: null,

  session: loadSavedSession(),
  adminView: 'overview',
  officerView: 'home',
  sidebarCollapsed: false,
  recordingCleanMode: false,

  corridor: null,
  riskConfig: DEFAULT_RISK_CONFIG,
  analysisMode: 'CORE',
  selectedSegmentId: null,
  hoveredSegmentId: null,
  riskFilter: 'ALL',
  searchQuery: '',
  layerVisibility: DEFAULT_LAYERS,
  qualityPreset: 'balanced',
  cameraMode: 'cinematic',
  trafficPaused: false,
  show3DBuildings: true,
  show3DRiskMarkers: true,
  show3DAnnotations: true,
  inspectModalSegmentId: null,
  flyToCounter: 0,

  budgetPercent: 10,
  overlapToleranceM: 250,
  frozenSnapshot: null,
  blackspotsRevealed: false,
  validationUseSynthetic: false,
  validationResult: null,
  snapshotsHistory: [],

  officers: [],
  inspections: [],
  reports: [],
  photos: [],
  correctiveActions: [],
  notifications: [],
  activityEvents: [],

  scenarioConditions: BASELINE_SCENARIO,
  scenarioSegmentId: null,
  scenarioApplied: false,
  activeScenarioResult: null,
  savedScenarios: loadSavedScenarios(),
  alertStatuses: {},
  dataIntegrityReport: null,

  guidedDemoActive: false,
  guidedDemoStep: 0,

  initialize: async () => {
    set({ isLoading: true, loadError: null });
    try {
      const corridor = await loadCorridorDataset(DEFAULT_RISK_CONFIG);

      let officers = SEED_OFFICERS;
      let inspections = SEED_INSPECTIONS;
      let reports = SEED_REPORTS;
      let photos: PhotoEvidence[] = [];
      let correctiveActions = SEED_CORRECTIVE_ACTIONS;
      let notifications = SEED_NOTIFICATIONS;
      let activityEvents = SEED_ACTIVITIES;
      let snapshots: ValidationSnapshot[] = [];
      let storageDegraded = false;

      try {
        await ensureDatabaseSeeded();
        const loaded = await Promise.all([
          db.officers.toArray(),
          db.inspections.orderBy('createdAt').reverse().toArray(),
          db.reports.orderBy('submittedAt').reverse().toArray(),
          db.photos.orderBy('uploadedAt').reverse().toArray(),
          db.correctiveActions.toArray(),
          db.notifications.orderBy('timestamp').reverse().toArray(),
          db.activityEvents.orderBy('timestamp').reverse().toArray(),
          db.snapshots.orderBy('createdAt').reverse().toArray(),
        ]);
        [
          officers,
          inspections,
          reports,
          photos,
          correctiveActions,
          notifications,
          activityEvents,
          snapshots,
        ] = loaded;
      } catch (idbErr) {
        storageDegraded = true;
        console.warn('[PreSpot] IndexedDB unavailable, falling back to in-memory seed state:', idbErr);
      }

      const latestCoreSnapshot = snapshots.find((s) => !s.isExploratory) ?? null;
      const dataIntegrityReport = validateCorridorDataset(corridor, DEFAULT_RISK_CONFIG, inspections);

      set({
        corridor,
        officers,
        inspections,
        reports,
        photos,
        correctiveActions,
        notifications,
        activityEvents,
        snapshotsHistory: snapshots,
        frozenSnapshot: latestCoreSnapshot,
        dataIntegrityReport,
        isReady: true,
        isLoading: false,
      });

      if (storageDegraded) {
        get().showToast(
          'info',
          'Browser storage is restricted; running with in-memory sample records for this session.'
        );
      }
    } catch (err) {
      set({
        isLoading: false,
        loadError: err instanceof Error ? err.message : 'Unable to load corridor dataset.',
      });
    }
  },

  showToast: (kind, text) => {
    const id = `T-${Date.now()}`;
    set({ toast: { id, kind, text } });
    window.setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3600);
  },

  clearToast: () => set({ toast: null }),

  loginAs: (role, officerId) => {
    const officers = get().officers;
    const chosenOfficer =
      officers.find((o) => o.id === (officerId || 'OFF-002')) ?? officers[0];
    const nextSession: DemoSession =
      role === 'ADMIN'
        ? {
            isAuthenticated: true,
            role: 'ADMIN',
            activeOfficerId: chosenOfficer?.id ?? 'OFF-002',
            userName: 'Rajesh Narayanan',
            employeeId: 'DEMO-NHAI-ADM-01',
            loginTimestamp: new Date().toISOString(),
          }
        : {
            isAuthenticated: true,
            role: 'FIELD_OFFICER',
            activeOfficerId: chosenOfficer?.id ?? 'OFF-002',
            userName: chosenOfficer?.name ?? 'Priya Venkatesh',
            employeeId: chosenOfficer?.employeeId ?? 'TN-NH32-209',
            loginTimestamp: new Date().toISOString(),
          };
    saveSession(nextSession);
    set({ session: nextSession, adminView: 'overview', officerView: 'home' });
  },

  logout: () => {
    const nextSession: DemoSession = { ...get().session, isAuthenticated: false };
    saveSession(nextSession);
    set({ session: nextSession, guidedDemoActive: false });
  },

  switchRole: (role, officerId) => {
    const { officers, session } = get();
    const targetId = officerId ?? session.activeOfficerId ?? 'OFF-002';
    const officer = officers.find((o) => o.id === targetId) ?? officers[0];
    const nextSession: DemoSession =
      role === 'ADMIN'
        ? {
            isAuthenticated: true,
            role: 'ADMIN',
            activeOfficerId: officer?.id ?? 'OFF-002',
            userName: 'Rajesh Narayanan',
            employeeId: 'DEMO-NHAI-ADM-01',
            loginTimestamp: session.loginTimestamp,
          }
        : {
            isAuthenticated: true,
            role: 'FIELD_OFFICER',
            activeOfficerId: officer?.id ?? 'OFF-002',
            userName: officer?.name ?? 'Priya Venkatesh',
            employeeId: officer?.employeeId ?? 'TN-NH32-209',
            loginTimestamp: session.loginTimestamp,
          };
    saveSession(nextSession);
    set({ session: nextSession });
    get().showToast(
      'info',
      role === 'ADMIN'
        ? 'Switched to NHAI Administrator (Demo)'
        : `Switched to Field Officer: ${nextSession.userName}`
    );
  },

  setAdminView: (view) => set({ adminView: view }),
  setOfficerView: (view) => set({ officerView: view }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setRecordingCleanMode: (val) => set({ recordingCleanMode: val }),

  setAnalysisMode: (mode) => {
    set({ analysisMode: mode });
    get().showToast(
      'info',
      mode === 'CORE'
        ? 'Core Analysis mode — purely geographical inputs.'
        : 'Enhanced Demo mode — showing simulated telemetry overlays (never alters frozen validation).'
    );
  },

  selectSegment: (segmentId, triggerFlyTo = true) =>
    set((s) => ({
      selectedSegmentId: segmentId,
      flyToCounter: triggerFlyTo && segmentId ? s.flyToCounter + 1 : s.flyToCounter,
    })),

  setHoveredSegment: (segmentId) => set({ hoveredSegmentId: segmentId }),
  setRiskFilter: (filter) => set({ riskFilter: filter }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  toggleLayer: (key) =>
    set((s) => ({
      layerVisibility: { ...s.layerVisibility, [key]: !s.layerVisibility[key] },
    })),
  setLayerVisibility: (partial) =>
    set((s) => ({ layerVisibility: { ...s.layerVisibility, ...partial } })),
  setQualityPreset: (preset) => set({ qualityPreset: preset }),
  setCameraMode: (mode) => set({ cameraMode: mode }),
  setTrafficPaused: (paused) => set({ trafficPaused: paused }),
  setShow3DBuildings: (v) => set({ show3DBuildings: v }),
  setShow3DRiskMarkers: (v) => set({ show3DRiskMarkers: v }),
  setShow3DAnnotations: (v) => set({ show3DAnnotations: v }),
  openCreateInspectionModal: (segmentId) => set({ inspectModalSegmentId: segmentId }),
  triggerResetCamera: () => set((s) => ({ flyToCounter: s.flyToCounter + 1, selectedSegmentId: null })),

  setBudgetPercent: (pct) => {
    const clamped = Math.max(1, Math.min(50, Math.round(pct)));
    set({ budgetPercent: clamped });
  },

  setOverlapToleranceM: (tol) => {
    set({ overlapToleranceM: tol });
    const { frozenSnapshot, corridor, blackspotsRevealed, validationUseSynthetic } = get();
    if (frozenSnapshot && corridor && blackspotsRevealed) {
      const records = validationUseSynthetic
        ? corridor.syntheticDemoBlackspots
        : corridor.officialBlackspots;
      const result = runIndependentValidation(
        frozenSnapshot,
        corridor.segments,
        records,
        tol,
        validationUseSynthetic,
        1000
      );
      set({ validationResult: result });
    }
  },

  freezeCurrentPredictions: async () => {
    const { corridor, budgetPercent, riskConfig, session } = get();
    if (!corridor) return null;

    const snapshot = createValidationSnapshot(
      corridor.segments,
      budgetPercent,
      riskConfig.version,
      corridor.metadata.datasetVersion,
      false,
      `Core Frozen Prediction — Top ${budgetPercent}%`
    );
    await safeDbWrite(() => db.snapshots.put(snapshot));

    const event: ActivityEvent = {
      id: `ACT-${Date.now()}`,
      timestamp: new Date().toISOString(),
      category: 'VALIDATION',
      actorName: session.userName,
      actorRole: session.role,
      title: `Predictions frozen at Top ${budgetPercent}% (${snapshot.selectedLengthKm} km)`,
      description: `${snapshot.selectedSegmentIds.length} segments locked under config ${snapshot.configVersion}.`,
      relatedId: snapshot.id,
    };
    await safeDbWrite(() => db.activityEvents.put(event));

    set((s) => ({
      frozenSnapshot: snapshot,
      snapshotsHistory: [snapshot, ...s.snapshotsHistory],
      activityEvents: [event, ...s.activityEvents],
      blackspotsRevealed: false,
      validationResult: null,
    }));
    get().showToast(
      'success',
      `Frozen ${snapshot.selectedSegmentIds.length} segments (${snapshot.selectedLengthKm} km).`
    );
    return snapshot;
  },

  revealValidationBlackspots: (useSynthetic) => {
    const { corridor, frozenSnapshot, overlapToleranceM, budgetPercent, riskConfig } = get();
    if (!corridor) return;

    let snap = frozenSnapshot;
    if (!snap) {
      snap = createValidationSnapshot(
        corridor.segments,
        budgetPercent,
        riskConfig.version,
        corridor.metadata.datasetVersion,
        false,
        `Core Frozen Prediction — Top ${budgetPercent}%`
      );
      db.snapshots.put(snap).catch(() => {});
      set((s) => ({
        frozenSnapshot: snap,
        snapshotsHistory: [snap!, ...s.snapshotsHistory],
      }));
    }

    const records = useSynthetic
      ? corridor.syntheticDemoBlackspots
      : corridor.officialBlackspots;
    const result = runIndependentValidation(
      snap,
      corridor.segments,
      records,
      overlapToleranceM,
      useSynthetic,
      1000
    );

    set((s) => ({
      blackspotsRevealed: true,
      validationUseSynthetic: useSynthetic,
      validationResult: result,
      layerVisibility: {
        ...s.layerVisibility,
        officialBlackspots: true,
        additionalCandidates: true,
      },
    }));

    get().showToast(
      useSynthetic ? 'info' : 'success',
      useSynthetic
        ? 'Revealed SYNTHETIC illustrative demo markers (not official records).'
        : 'Official reference leads loaded — awaiting verified coordinates.'
    );
  },

  hideValidationBlackspots: () =>
    set((s) => ({
      blackspotsRevealed: false,
      validationResult: null,
      layerVisibility: {
        ...s.layerVisibility,
        officialBlackspots: false,
        additionalCandidates: false,
      },
    })),

  runExploratoryConfig: (customConfig) => {
    const corridor = get().corridor;
    if (!corridor) return [];
    // Never mutates the core corridor dataset or frozen snapshot!
    return corridor.segments.map((seg) => ({
      ...seg,
      assessment: assessSegmentRisk(seg.id, seg.features, customConfig),
    }));
  },

  createInspection: async (payload) => {
    const { corridor, inspections, officers, session } = get();
    if (!corridor) return { ok: false, error: 'Dataset not loaded.' };

    const seg = corridor.segments.find((s) => s.id === payload.segmentId);
    if (!seg) return { ok: false, error: 'Selected road segment not found.' };

    const dup = hasOpenInspectionForSegment(inspections, payload.segmentId);
    if (dup) {
      return {
        ok: false,
        error: `An open inspection (${dup.id}) already exists for ${payload.segmentId}.`,
      };
    }

    const officer = payload.assignedOfficerId
      ? officers.find((o) => o.id === payload.assignedOfficerId) ?? null
      : null;

    const now = new Date().toISOString();
    const id = `INSP-${new Date().getFullYear()}-${String(inspections.length + 1).padStart(3, '0')}`;
    const initialStatus: InspectionStatus = officer ? 'ASSIGNED' : 'UNASSIGNED';

    const inspection: Inspection = {
      id,
      segmentId: seg.id,
      corridorRelativeKm: seg.corridorStartKm,
      approximateChainageKm: seg.approximateChainageKm,
      locality: seg.locality,
      riskScoreSnapshot: seg.assessment.overallScore,
      priority: payload.priority,
      type: payload.type,
      status: initialStatus,
      assignedOfficerId: officer?.id ?? null,
      assignedOfficerName: officer?.name ?? null,
      createdBy: session.userName,
      createdAt: now,
      updatedAt: now,
      dueDate: payload.dueDate,
      instructions: payload.instructions.trim(),
      photoRequired: payload.photoRequired,
      timeline: [
        {
          id: `TL-${Date.now()}`,
          timestamp: now,
          actorName: session.userName,
          actorRole: session.role,
          fromStatus: null,
          toStatus: initialStatus,
          note: officer
            ? `Created and assigned to ${officer.name} (${officer.jurisdiction}).`
            : 'Created as unassigned inspection request.',
        },
      ],
    };

    const event: ActivityEvent = {
      id: `ACT-${Date.now()}`,
      timestamp: now,
      category: 'INSPECTION',
      actorName: session.userName,
      actorRole: session.role,
      title: `Inspection ${id} created for ${seg.id}`,
      description: `${seg.locality} · ${payload.priority} priority${officer ? ` · Assigned to ${officer.name}` : ''}.`,
      relatedId: id,
      segmentId: seg.id,
    };

    const notif: AppNotification = {
      id: `NOTIF-${Date.now()}`,
      timestamp: now,
      targetRole: officer ? 'FIELD_OFFICER' : 'ADMIN',
      title: `New inspection ${id}`,
      message: `${seg.id} (${seg.locality}) assigned — due ${payload.dueDate}.`,
      read: false,
      relatedInspectionId: id,
      relatedSegmentId: seg.id,
    };

    await safeDbWrite(() =>
      db.transaction('rw', [db.inspections, db.activityEvents, db.notifications], async () => {
        await db.inspections.put(inspection);
        await db.activityEvents.put(event);
        await db.notifications.put(notif);
      })
    );

    set((s) => ({
      inspections: [inspection, ...s.inspections],
      activityEvents: [event, ...s.activityEvents],
      notifications: [notif, ...s.notifications],
      inspectModalSegmentId: null,
    }));
    get().showToast('success', `Inspection ${id} created${officer ? ` for ${officer.name}` : ''}.`);
    return { ok: true, inspection };
  },

  transitionInspection: async (inspectionId, toStatus, note, extra) => {
    const { inspections, session } = get();
    const existing = inspections.find((i) => i.id === inspectionId);
    if (!existing) return { ok: false, error: 'Inspection not found.' };
    if (existing.status !== toStatus && !canTransitionStatus(existing.status, toStatus)) {
      return {
        ok: false,
        error: `Invalid transition from ${existing.status} to ${toStatus}.`,
      };
    }

    const now = new Date().toISOString();
    const updated: Inspection = {
      ...existing,
      ...extra,
      status: toStatus,
      updatedAt: now,
      timeline: [
        ...existing.timeline,
        {
          id: `TL-${Date.now()}`,
          timestamp: now,
          actorName: session.userName,
          actorRole: session.role,
          fromStatus: existing.status,
          toStatus,
          note,
        },
      ],
    };

    const event: ActivityEvent = {
      id: `ACT-${Date.now()}`,
      timestamp: now,
      category: 'INSPECTION',
      actorName: session.userName,
      actorRole: session.role,
      title: `${inspectionId} → ${toStatus.replace(/_/g, ' ')}`,
      description: note,
      relatedId: inspectionId,
      segmentId: existing.segmentId,
    };

    await safeDbWrite(() =>
      db.transaction('rw', [db.inspections, db.activityEvents], async () => {
        await db.inspections.put(updated);
        await db.activityEvents.put(event);
      })
    );

    set((s) => ({
      inspections: s.inspections.map((i) => (i.id === inspectionId ? updated : i)),
      activityEvents: [event, ...s.activityEvents],
    }));

    get().showToast('success', `${inspectionId} updated to ${toStatus.replace(/_/g, ' ')}.`);
    return { ok: true };
  },

  updateInspectionLocation: async (inspectionId, verification) => {
    const existing = get().inspections.find((i) => i.id === inspectionId);
    if (!existing) return;
    const updated: Inspection = {
      ...existing,
      locationVerification: verification,
      updatedAt: new Date().toISOString(),
    };
    await safeDbWrite(() => db.inspections.put(updated));
    set((s) => ({
      inspections: s.inspections.map((i) => (i.id === inspectionId ? updated : i)),
    }));
  },

  addPhotoEvidence: async (photo) => {
    await safeDbWrite(() => db.photos.put(photo));
    set((s) => ({ photos: [photo, ...s.photos] }));
    get().showToast('success', 'Photograph saved locally for this inspection.');
  },

  removePhotoEvidence: async (photoId) => {
    await safeDbWrite(() => db.photos.delete(photoId));
    set((s) => ({ photos: s.photos.filter((p) => p.id !== photoId) }));
  },

  submitInspectionReport: async (payload) => {
    const { inspections, session } = get();
    const insp = inspections.find((i) => i.id === payload.inspectionId);
    if (!insp) return { ok: false, error: 'Linked inspection not found.' };

    const now = new Date().toISOString();
    const reportId = `REP-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
    const report: InspectionReport = {
      ...payload,
      id: reportId,
      submittedAt: now,
    };

    const nextStatus: InspectionStatus = 'SUBMITTED';
    const updatedInsp: Inspection = {
      ...insp,
      reportId,
      status: nextStatus,
      locationVerification: payload.locationVerification,
      photoExceptionReason: payload.photoExceptionReason,
      updatedAt: now,
      timeline: [
        ...insp.timeline,
        {
          id: `TL-${Date.now()}`,
          timestamp: now,
          actorName: session.userName,
          actorRole: session.role,
          fromStatus: insp.status,
          toStatus: nextStatus,
          note: `Submitted field report ${reportId} with ${payload.photoIds.length} photo(s).`,
        },
      ],
    };

    const event: ActivityEvent = {
      id: `ACT-${Date.now()}`,
      timestamp: now,
      category: 'REPORT',
      actorName: session.userName,
      actorRole: session.role,
      title: `Report ${reportId} submitted`,
      description: `${insp.segmentId} (${insp.locality}) · ${payload.severityAssessment} severity.`,
      relatedId: insp.id,
      segmentId: insp.segmentId,
    };

    const notif: AppNotification = {
      id: `NOTIF-${Date.now()}`,
      timestamp: now,
      targetRole: 'ADMIN',
      title: `Report submitted for ${insp.id}`,
      message: `${session.userName} submitted ${reportId} for ${insp.locality}. Ready for review.`,
      read: false,
      relatedInspectionId: insp.id,
      relatedSegmentId: insp.segmentId,
    };

    await safeDbWrite(() =>
      db.transaction(
        'rw',
        [db.reports, db.inspections, db.activityEvents, db.notifications],
        async () => {
          await db.reports.put(report);
          await db.inspections.put(updatedInsp);
          await db.activityEvents.put(event);
          await db.notifications.put(notif);
        }
      )
    );

    set((s) => ({
      reports: [report, ...s.reports],
      inspections: s.inspections.map((i) => (i.id === insp.id ? updatedInsp : i)),
      activityEvents: [event, ...s.activityEvents],
      notifications: [notif, ...s.notifications],
    }));

    get().showToast('success', `Report ${reportId} submitted for administrator review.`);
    return { ok: true };
  },

  createCorrectiveAction: async (payload) => {
    const { inspections, correctiveActions, session } = get();
    const insp = inspections.find((i) => i.id === payload.inspectionId);
    if (!insp) return null;
    const now = new Date().toISOString();
    const id = `CA-${new Date().getFullYear()}-${String(correctiveActions.length + 1).padStart(3, '0')}`;
    const action: CorrectiveAction = {
      id,
      inspectionId: insp.id,
      segmentId: insp.segmentId,
      locality: insp.locality,
      description: payload.description,
      recommendedIntervention: payload.recommendedIntervention,
      responsibleDepartment: payload.responsibleDepartment,
      priority: payload.priority,
      targetDate: payload.targetDate,
      status: 'PENDING',
      progressPercent: 0,
      beforePhotoIds: get()
        .photos.filter((p) => p.inspectionId === insp.id && p.stage !== 'AFTER_ACTION')
        .map((p) => p.id),
      afterPhotoIds: [],
      historicalRiskScore: insp.riskScoreSnapshot,
      currentRiskScore: insp.riskScoreSnapshot,
      reassessmentStatus: 'PENDING_GEO_REASSESSMENT',
      createdAt: now,
      updatedAt: now,
    };

    const updatedInsp: Inspection = {
      ...insp,
      correctiveActionId: id,
      status: 'CORRECTIVE_ACTION_PENDING',
      updatedAt: now,
      timeline: [
        ...insp.timeline,
        {
          id: `TL-${Date.now()}`,
          timestamp: now,
          actorName: session.userName,
          actorRole: session.role,
          fromStatus: insp.status,
          toStatus: 'CORRECTIVE_ACTION_PENDING',
          note: `Corrective action ${id} created — risk score remains unchanged until verified geographical reassessment.`,
        },
      ],
    };

    const event: ActivityEvent = {
      id: `ACT-${Date.now()}`,
      timestamp: now,
      category: 'ACTION',
      actorName: session.userName,
      actorRole: session.role,
      title: `Corrective action ${id} created`,
      description: `${insp.segmentId} · Assigned to ${payload.responsibleDepartment}.`,
      relatedId: id,
      segmentId: insp.segmentId,
    };

    await safeDbWrite(() =>
      db.transaction('rw', [db.correctiveActions, db.inspections, db.activityEvents], async () => {
        await db.correctiveActions.put(action);
        await db.inspections.put(updatedInsp);
        await db.activityEvents.put(event);
      })
    );

    set((s) => ({
      correctiveActions: [action, ...s.correctiveActions],
      inspections: s.inspections.map((i) => (i.id === insp.id ? updatedInsp : i)),
      activityEvents: [event, ...s.activityEvents],
    }));

    get().showToast('success', `Corrective action ${id} created.`);
    return action;
  },

  updateCorrectiveAction: async (actionId, patch, note) => {
    const existing = get().correctiveActions.find((a) => a.id === actionId);
    if (!existing) return;
    const now = new Date().toISOString();
    const updated: CorrectiveAction = { ...existing, ...patch, updatedAt: now };
    await safeDbWrite(() => db.correctiveActions.put(updated));

    if (note) {
      const event: ActivityEvent = {
        id: `ACT-${Date.now()}`,
        timestamp: now,
        category: 'ACTION',
        actorName: get().session.userName,
        actorRole: get().session.role,
        title: `Action ${actionId} updated (${updated.status.replace(/_/g, ' ')})`,
        description: note,
        relatedId: actionId,
        segmentId: existing.segmentId,
      };
      await safeDbWrite(() => db.activityEvents.put(event));
      set((s) => ({ activityEvents: [event, ...s.activityEvents] }));
    }

    set((s) => ({
      correctiveActions: s.correctiveActions.map((a) => (a.id === actionId ? updated : a)),
    }));
    get().showToast('success', `${actionId} updated.`);
  },

  markAllNotificationsRead: async () => {
    const all = get().notifications.map((n) => ({ ...n, read: true }));
    await safeDbWrite(() => db.notifications.bulkPut(all));
    set({ notifications: all });
  },

  markNotificationRead: async (id) => {
    const existing = get().notifications.find((n) => n.id === id);
    if (!existing) return;
    const updated = { ...existing, read: true };
    await safeDbWrite(() => db.notifications.put(updated));
    set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? updated : n)) }));
  },

  updateOfficerAvailability: async (id, availability) => {
    const existing = get().officers.find((o) => o.id === id);
    if (!existing) return;
    const updated: Officer = {
      ...existing,
      availability,
      lastUpdated: new Date().toISOString(),
    };
    await safeDbWrite(() => db.officers.put(updated));
    set((s) => ({ officers: s.officers.map((o) => (o.id === id ? updated : o)) }));
    get().showToast('info', `${existing.name} marked ${availability.replace(/_/g, ' ').toLowerCase()}.`);
  },

  resetAllDemoData: async () => {
    let officers = SEED_OFFICERS;
    let inspections = SEED_INSPECTIONS;
    let reports = SEED_REPORTS;
    let correctiveActions = SEED_CORRECTIVE_ACTIONS;
    let notifications = SEED_NOTIFICATIONS;
    let activityEvents = SEED_ACTIVITIES;

    try {
      await resetDemoDatabase();
      [officers, inspections, reports, correctiveActions, notifications, activityEvents] =
        await Promise.all([
          db.officers.toArray(),
          db.inspections.orderBy('createdAt').reverse().toArray(),
          db.reports.orderBy('submittedAt').reverse().toArray(),
          db.correctiveActions.toArray(),
          db.notifications.orderBy('timestamp').reverse().toArray(),
          db.activityEvents.orderBy('timestamp').reverse().toArray(),
        ]);
    } catch (err) {
      console.warn('[PreSpot] Reset fell back to in-memory seed records:', err);
    }

    set({
      officers,
      inspections,
      reports,
      photos: [],
      correctiveActions,
      notifications,
      activityEvents,
      frozenSnapshot: null,
      snapshotsHistory: [],
      blackspotsRevealed: false,
      validationResult: null,
      selectedSegmentId: null,
      layerVisibility: DEFAULT_LAYERS,
    });
    get().showToast('success', 'Demonstration data reset to initial sample state.');
  },

  clearAllPhotos: async () => {
    await safeDbWrite(() => db.photos.clear());
    set({ photos: [] });
    get().showToast('info', 'All locally uploaded photographs cleared.');
  },

  setScenarioSegment: (segmentId) => {
    const { corridor, scenarioConditions, scenarioApplied } = get();
    const seg = corridor?.segments.find((s) => s.id === segmentId);
    const result = seg ? evaluateScenario(seg, scenarioConditions) : null;
    set({
      scenarioSegmentId: segmentId,
      selectedSegmentId: segmentId ?? get().selectedSegmentId,
      activeScenarioResult: scenarioApplied && result && !isScenarioBaseline(scenarioConditions) ? result : null,
    });
  },

  setScenarioConditions: (conditions, autoApply = true) => {
    const { corridor, scenarioSegmentId, selectedSegmentId } = get();
    const targetId = scenarioSegmentId ?? selectedSegmentId ?? corridor?.segments[0]?.id ?? null;
    const seg = corridor?.segments.find((s) => s.id === targetId);
    const baseline = isScenarioBaseline(conditions);
    const result = seg && !baseline ? evaluateScenario(seg, conditions) : null;
    set({
      scenarioSegmentId: targetId,
      scenarioConditions: conditions,
      scenarioApplied: autoApply && !baseline,
      activeScenarioResult: autoApply ? result : get().activeScenarioResult,
    });
  },

  applyScenarioToPlatform: () => {
    const { corridor, scenarioSegmentId, selectedSegmentId, scenarioConditions } = get();
    const targetId = scenarioSegmentId ?? selectedSegmentId ?? corridor?.segments[0]?.id ?? null;
    const seg = corridor?.segments.find((s) => s.id === targetId);
    if (!seg) return;
    if (isScenarioBaseline(scenarioConditions)) {
      set({ scenarioApplied: false, activeScenarioResult: null });
      get().showToast('info', 'Baseline (dry) conditions active — no simulated modifiers applied.');
      return;
    }
    const result = evaluateScenario(seg, scenarioConditions);
    set({
      scenarioSegmentId: seg.id,
      selectedSegmentId: seg.id,
      scenarioApplied: true,
      activeScenarioResult: result,
    });
    get().showToast(
      'info',
      `Applied simulated scenario "${result.presetLabel}" to ${seg.id} (3D Twin & Alerts updated).`
    );
  },

  resetScenario: () => {
    set({
      scenarioConditions: BASELINE_SCENARIO,
      scenarioApplied: false,
      activeScenarioResult: null,
    });
    get().showToast('info', 'Simulated scenario cleared — showing dry baseline screening.');
  },

  saveCurrentScenario: (name, notes) => {
    const { corridor, scenarioSegmentId, selectedSegmentId, scenarioConditions, savedScenarios } = get();
    const targetId = scenarioSegmentId ?? selectedSegmentId ?? corridor?.segments[0]?.id ?? null;
    const seg = corridor?.segments.find((s) => s.id === targetId);
    if (!seg) {
      get().showToast('error', 'Select a highway segment before saving a scenario.');
      return null;
    }
    const cleanName = name.trim() || `${seg.id} · ${formatChainage(seg)} scenario`;
    const evalResult = evaluateScenario(seg, scenarioConditions);
    const entry: SavedScenario = {
      id: `SCEN-${Date.now()}`,
      name: cleanName,
      segmentId: seg.id,
      locality: seg.locality,
      chainageLabel: formatChainage(seg),
      conditions: { ...evalResult.conditions },
      baselineScore: evalResult.baselineScore,
      simulatedScore: evalResult.simulatedScore,
      scoreDelta: evalResult.scoreDelta,
      baselineLevel: evalResult.baselineLevel,
      simulatedLevel: evalResult.simulatedLevel,
      savedAt: new Date().toISOString(),
      notes: notes?.trim() || undefined,
    };
    const next = [entry, ...savedScenarios].slice(0, 25);
    persistSavedScenarios(next);
    set({ savedScenarios: next });
    get().showToast('success', `Saved scenario "${cleanName}".`);
    return entry;
  },

  loadSavedScenario: (scenarioId) => {
    const { savedScenarios, corridor } = get();
    const found = savedScenarios.find((s) => s.id === scenarioId);
    if (!found || !corridor) return;
    const seg = corridor.segments.find((s) => s.id === found.segmentId);
    if (!seg) {
      get().showToast('error', `Segment ${found.segmentId} no longer found in dataset.`);
      return;
    }
    const baseline = isScenarioBaseline(found.conditions);
    const res = baseline ? null : evaluateScenario(seg, found.conditions);
    set({
      scenarioSegmentId: seg.id,
      selectedSegmentId: seg.id,
      scenarioConditions: { ...found.conditions },
      scenarioApplied: !baseline,
      activeScenarioResult: res,
    });
    get().showToast('info', `Loaded scenario "${found.name}" on ${seg.id}.`);
  },

  deleteSavedScenario: (scenarioId) => {
    const next = get().savedScenarios.filter((s) => s.id !== scenarioId);
    persistSavedScenarios(next);
    set({ savedScenarios: next });
    get().showToast('info', 'Saved scenario removed.');
  },

  setAlertStatus: (alertId, status) => {
    set((s) => ({
      alertStatuses: { ...s.alertStatuses, [alertId]: status },
    }));
    get().showToast('success', `Alert ${alertId} marked ${status.toLowerCase()}.`);
  },

  startGuidedDemo: () => {
    get().goToGuidedStep(0);
    set({ guidedDemoActive: true, guidedDemoStep: 0 });
  },

  stopGuidedDemo: () => set({ guidedDemoActive: false }),

  goToGuidedStep: (step) => {
    const bounded = Math.max(0, Math.min(GUIDED_DEMO_STAGES.length - 1, step));
    const st = get();
    const segs = st.corridor?.segments ?? [];
    const topSeg = [...segs]
      .filter((s) => s.assessment.overallScore !== null)
      .sort((a, b) => (b.assessment.overallScore ?? 0) - (a.assessment.overallScore ?? 0))[0];

    set({ guidedDemoStep: bounded });

    if (st.session.role !== 'ADMIN') st.switchRole('ADMIN');

    if (bounded === 0) {
      set({
        adminView: 'overview',
        riskFilter: 'ALL',
        selectedSegmentId: null,
        scenarioConditions: BASELINE_SCENARIO,
        scenarioApplied: false,
        activeScenarioResult: null,
      });
      st.triggerResetCamera();
    } else if (bounded === 1) {
      set({ adminView: 'overview', riskFilter: 'CRITICAL', selectedSegmentId: null });
    } else if (bounded === 2 || bounded === 3 || bounded === 4) {
      set({ adminView: 'overview', riskFilter: 'ALL' });
      if (topSeg) st.selectSegment(topSeg.id, bounded === 2);
    } else if (bounded === 5 || bounded === 6) {
      const combined = SCENARIO_PRESETS.find((p) => p.id === 'combined-adverse')!.conditions;
      if (topSeg) {
        const res = evaluateScenario(topSeg, combined);
        set({
          adminView: 'scenario',
          selectedSegmentId: topSeg.id,
          scenarioSegmentId: topSeg.id,
          scenarioConditions: combined,
          scenarioApplied: true,
          activeScenarioResult: res,
        });
      } else {
        set({ adminView: 'scenario' });
      }
    } else if (bounded === 7) {
      if (topSeg && !st.selectedSegmentId) st.selectSegment(topSeg.id, false);
      set({ adminView: 'explorer3d', cameraMode: 'cinematic' });
    } else if (bounded === 8) {
      if (topSeg) st.selectSegment(topSeg.id, false);
      set({ adminView: 'scenario' });
    } else if (bounded === 9) {
      set({ adminView: 'alerts' });
    }
  },
}));
