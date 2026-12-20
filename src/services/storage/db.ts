import Dexie, { type Table } from 'dexie';
import type {
  ActivityEvent,
  AppNotification,
  CorrectiveAction,
  Inspection,
  InspectionReport,
  Officer,
  PhotoEvidence,
  ValidationSnapshot,
} from '../../types';

export interface StoredPreference {
  key: string;
  value: string;
}

class PreSpotDatabase extends Dexie {
  officers!: Table<Officer, string>;
  inspections!: Table<Inspection, string>;
  reports!: Table<InspectionReport, string>;
  photos!: Table<PhotoEvidence, string>;
  correctiveActions!: Table<CorrectiveAction, string>;
  notifications!: Table<AppNotification, string>;
  activityEvents!: Table<ActivityEvent, string>;
  snapshots!: Table<ValidationSnapshot, string>;
  preferences!: Table<StoredPreference, string>;

  constructor() {
    super('prespot_command_db_v1');
    this.version(1).stores({
      officers: 'id, employeeId, jurisdiction, availability',
      inspections: 'id, segmentId, status, assignedOfficerId, priority, createdAt',
      reports: 'id, inspectionId, segmentId, officerId, submittedAt',
      photos: 'id, inspectionId, segmentId, stage, uploadedAt',
      correctiveActions: 'id, inspectionId, segmentId, status, priority',
      notifications: 'id, targetRole, read, timestamp',
      activityEvents: 'id, category, timestamp, segmentId',
      snapshots: 'id, createdAt, isFrozen, isExploratory',
      preferences: 'key',
    });
  }
}

export const db = new PreSpotDatabase();

const nowIso = () => new Date().toISOString();
const daysAgoIso = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const daysAheadIso = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export const SEED_OFFICERS: Officer[] = [
  {
    id: 'OFF-001',
    employeeId: 'TN-NH32-104',
    name: 'Karthik Subramanian',
    roleTitle: 'Senior Field Safety Inspector',
    jurisdiction: 'Chengalpattu Division',
    availability: 'AVAILABLE',
    phone: '+91 98400 00104 (sample)',
    email: 'karthik.subramanian@prespot-demo.example',
    sampleLocation: [79.969, 12.678],
    sampleLocationLabel: 'Chengalpattu Field Office (sample)',
    completedCount: 14,
    lastUpdated: daysAgoIso(0.2),
    isSampleAccount: true,
  },
  {
    id: 'OFF-002',
    employeeId: 'TN-NH32-209',
    name: 'Priya Venkatesh',
    roleTitle: 'Corridor Safety Engineer',
    jurisdiction: 'Maduranthagam Division',
    availability: 'AVAILABLE',
    phone: '+91 98400 00209 (sample)',
    email: 'priya.venkatesh@prespot-demo.example',
    sampleLocation: [79.884, 12.513],
    sampleLocationLabel: 'Maduranthagam Sub-Division (sample)',
    completedCount: 19,
    lastUpdated: daysAgoIso(0.1),
    isSampleAccount: true,
  },
  {
    id: 'OFF-003',
    employeeId: 'TN-NH32-215',
    name: 'Senthil Murugan',
    roleTitle: 'Junior Inspection Officer',
    jurisdiction: 'Maduranthagam Division',
    availability: 'BUSY',
    phone: '+91 98400 00215 (sample)',
    email: 'senthil.murugan@prespot-demo.example',
    sampleLocation: [79.845, 12.438],
    sampleLocationLabel: 'Melmaruvathur Field Post (sample)',
    completedCount: 9,
    lastUpdated: daysAgoIso(0.4),
    isSampleAccount: true,
  },
  {
    id: 'OFF-004',
    employeeId: 'TN-NH32-312',
    name: 'Anitha Rajendran',
    roleTitle: 'Field Safety Inspector',
    jurisdiction: 'Tindivanam Division',
    availability: 'AVAILABLE',
    phone: '+91 98400 00312 (sample)',
    email: 'anitha.rajendran@prespot-demo.example',
    sampleLocation: [79.669, 12.249],
    sampleLocationLabel: 'Tindivanam Highway Unit (sample)',
    completedCount: 12,
    lastUpdated: daysAgoIso(0.15),
    isSampleAccount: true,
  },
];

export const SEED_INSPECTIONS: Inspection[] = [
  {
    id: 'INSP-2026-001',
    segmentId: 'NH32-0264',
    corridorRelativeKm: 26.3,
    approximateChainageKm: 79.9,
    locality: 'Maduranthagam Bypass & Town',
    riskScoreSnapshot: 84.2,
    priority: 'CRITICAL',
    type: 'PEDESTRIAN_SAFETY_AUDIT',
    status: 'ASSIGNED',
    assignedOfficerId: 'OFF-002',
    assignedOfficerName: 'Priya Venkatesh',
    createdBy: 'Admin Demonstration Account',
    createdAt: daysAgoIso(2),
    updatedAt: daysAgoIso(2),
    dueDate: daysAheadIso(3),
    instructions:
      'Audit pedestrian crossing demand, bus bay sightlines, and median opening exposure from the safe road shoulder. Do not stand on live carriageway lanes.',
    photoRequired: true,
    timeline: [
      {
        id: 'TL-001',
        timestamp: daysAgoIso(2),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: null,
        toStatus: 'ASSIGNED',
        note: 'Initial sample inspection seeded for Maduranthagam Bypass high-priority screening stretch.',
      },
    ],
  },
  {
    id: 'INSP-2026-002',
    segmentId: 'NH32-0390',
    corridorRelativeKm: 38.9,
    approximateChainageKm: 93.8,
    locality: 'Melmaruvathur Temple & College Zone',
    riskScoreSnapshot: 86.7,
    priority: 'CRITICAL',
    type: 'JUNCTION_CONFLICT_ASSESSMENT',
    status: 'UNDER_REVIEW',
    assignedOfficerId: 'OFF-002',
    assignedOfficerName: 'Priya Venkatesh',
    createdBy: 'Admin Demonstration Account',
    createdAt: daysAgoIso(6),
    updatedAt: daysAgoIso(1),
    dueDate: daysAheadIso(1),
    instructions:
      'Verify side-road merging visibility, frontage commercial encroachment, and pedestrian barrier continuity.',
    photoRequired: true,
    reportId: 'REP-2026-002',
    locationVerification: {
      status: 'DEMO_SIMULATED',
      latitude: 12.4212,
      longitude: 79.8328,
      accuracyM: 28,
      distanceToSegmentM: 42,
      toleranceM: 250,
      permissionState: 'prompt',
      verifiedAt: daysAgoIso(1.2),
    },
    timeline: [
      {
        id: 'TL-002A',
        timestamp: daysAgoIso(6),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: null,
        toStatus: 'ASSIGNED',
        note: 'Assigned following corridor screening.',
      },
      {
        id: 'TL-002B',
        timestamp: daysAgoIso(4),
        actorName: 'Priya Venkatesh',
        actorRole: 'FIELD_OFFICER',
        fromStatus: 'ASSIGNED',
        toStatus: 'IN_PROGRESS',
        note: 'Commenced roadside shoulder assessment (sample log).',
      },
      {
        id: 'TL-002C',
        timestamp: daysAgoIso(1),
        actorName: 'Priya Venkatesh',
        actorRole: 'FIELD_OFFICER',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'SUBMITTED',
        note: 'Submitted sample field observation report.',
      },
      {
        id: 'TL-002D',
        timestamp: daysAgoIso(0.8),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: 'SUBMITTED',
        toStatus: 'UNDER_REVIEW',
        note: 'Opened for administrator review.',
      },
    ],
  },
  {
    id: 'INSP-2026-003',
    segmentId: 'NH32-0535',
    corridorRelativeKm: 53.4,
    approximateChainageKm: 109.8,
    locality: 'Kooteripattu Crossroads',
    riskScoreSnapshot: 76.4,
    priority: 'HIGH',
    type: 'JUNCTION_CONFLICT_ASSESSMENT',
    status: 'CORRECTIVE_ACTION_PENDING',
    assignedOfficerId: 'OFF-004',
    assignedOfficerName: 'Anitha Rajendran',
    createdBy: 'Admin Demonstration Account',
    createdAt: daysAgoIso(12),
    updatedAt: daysAgoIso(3),
    dueDate: daysAheadIso(7),
    instructions: 'Check advance warning signage and cross-road rumble strip condition.',
    photoRequired: true,
    correctiveActionId: 'CA-2026-001',
    timeline: [
      {
        id: 'TL-003A',
        timestamp: daysAgoIso(12),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: null,
        toStatus: 'ASSIGNED',
        note: 'Seeded sample case.',
      },
      {
        id: 'TL-003B',
        timestamp: daysAgoIso(5),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: 'UNDER_REVIEW',
        toStatus: 'APPROVED',
        note: 'Report approved; corrective action logged.',
      },
      {
        id: 'TL-003C',
        timestamp: daysAgoIso(3),
        actorName: 'Admin Demonstration Account',
        actorRole: 'ADMIN',
        fromStatus: 'APPROVED',
        toStatus: 'CORRECTIVE_ACTION_PENDING',
        note: 'Linked to CA-2026-001.',
      },
    ],
  },
];

export const SEED_REPORTS: InspectionReport[] = [
  {
    id: 'REP-2026-002',
    inspectionId: 'INSP-2026-002',
    segmentId: 'NH32-0390',
    officerId: 'OFF-002',
    officerName: 'Priya Venkatesh',
    submittedAt: daysAgoIso(1),
    observedIssue: 'Unchannelised pedestrian crossing near bus bay and commercial frontage',
    detailedObservations:
      'SAMPLE RECORD: Observed concentrated pedestrian crossing activity between the east-side commercial strip and westbound bus stop during morning peak. Guardrail gap allows mid-block crossing without marked refuge or advance speed-calming signs.',
    existingInfrastructure: ['Street lighting', 'Divided carriageway median', 'Unmarked bus lay-by'],
    severityAssessment: 'HIGH',
    recommendedMeasure: 'Install continuous pedestrian guardrail, raised zebra refuge with solar flasher, and advance rumble strips.',
    additionalRemarks: 'Assessment completed safely from service shoulder; no personal faces or license plates collected.',
    photoIds: [],
    photoExceptionReason: 'Seeded sample record prior to field image attachment.',
    locationVerification: {
      status: 'DEMO_SIMULATED',
      latitude: 12.4212,
      longitude: 79.8328,
      accuracyM: 28,
      distanceToSegmentM: 42,
      toleranceM: 250,
      permissionState: 'prompt',
      verifiedAt: daysAgoIso(1.2),
    },
    declarationAccepted: true,
  },
];

export const SEED_CORRECTIVE_ACTIONS: CorrectiveAction[] = [
  {
    id: 'CA-2026-001',
    inspectionId: 'INSP-2026-003',
    segmentId: 'NH32-0535',
    locality: 'Kooteripattu Crossroads',
    description: 'Faded junction warning markings and absent transverse rumble strips on northern approach.',
    recommendedIntervention: 'Repaint thermoplastic stop/yield bars and install 2 sets of rumble strips on both approaches.',
    responsibleDepartment: 'Highway Maintenance Contractor (Sample Unit)',
    priority: 'HIGH',
    targetDate: daysAheadIso(18),
    status: 'IN_PROGRESS',
    progressPercent: 45,
    beforePhotoIds: [],
    afterPhotoIds: [],
    historicalRiskScore: 76.4,
    currentRiskScore: 76.4,
    reassessmentStatus: 'PENDING_GEO_REASSESSMENT',
    createdAt: daysAgoIso(3),
    updatedAt: daysAgoIso(1),
  },
];

export const SEED_ACTIVITIES: ActivityEvent[] = [
  {
    id: 'ACT-001',
    timestamp: daysAgoIso(0.8),
    category: 'REPORT',
    actorName: 'Priya Venkatesh',
    actorRole: 'FIELD_OFFICER',
    title: 'Sample inspection report awaiting review',
    description: 'Report REP-2026-002 submitted for NH32-0390 (Melmaruvathur Temple & College Zone).',
    relatedId: 'INSP-2026-002',
    segmentId: 'NH32-0390',
  },
  {
    id: 'ACT-002',
    timestamp: daysAgoIso(2),
    category: 'INSPECTION',
    actorName: 'Admin Demonstration Account',
    actorRole: 'ADMIN',
    title: 'Seeded assignment created for Maduranthagam Bypass',
    description: 'Assigned NH32-0264 pedestrian safety audit to Priya Venkatesh.',
    relatedId: 'INSP-2026-001',
    segmentId: 'NH32-0264',
  },
  {
    id: 'ACT-003',
    timestamp: daysAgoIso(3),
    category: 'ACTION',
    actorName: 'Admin Demonstration Account',
    actorRole: 'ADMIN',
    title: 'Corrective action CA-2026-001 opened',
    description: 'Kooteripattu Crossroads signage & rumble strip intervention tracked at 45%.',
    relatedId: 'CA-2026-001',
    segmentId: 'NH32-0535',
  },
];

export const SEED_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'NOTIF-001',
    timestamp: daysAgoIso(0.8),
    targetRole: 'ADMIN',
    title: 'Report ready for review',
    message: 'INSP-2026-002 (NH32-0390) submitted by Priya Venkatesh is awaiting administrator review.',
    read: false,
    relatedInspectionId: 'INSP-2026-002',
    relatedSegmentId: 'NH32-0390',
  },
  {
    id: 'NOTIF-002',
    timestamp: daysAgoIso(2),
    targetRole: 'FIELD_OFFICER',
    title: 'New high-priority audit assigned',
    message: 'INSP-2026-001 at Maduranthagam Bypass requires roadside pedestrian audit.',
    read: false,
    relatedInspectionId: 'INSP-2026-001',
    relatedSegmentId: 'NH32-0264',
  },
];

export async function ensureDatabaseSeeded(): Promise<void> {
  const initialized = await db.preferences.get('seeded_v1');
  if (initialized) return;

  await db.transaction(
    'rw',
    [db.officers, db.inspections, db.reports, db.correctiveActions, db.activityEvents, db.notifications, db.preferences],
    async () => {
      await db.officers.bulkPut(SEED_OFFICERS);
      await db.inspections.bulkPut(SEED_INSPECTIONS);
      await db.reports.bulkPut(SEED_REPORTS);
      await db.correctiveActions.bulkPut(SEED_CORRECTIVE_ACTIONS);
      await db.activityEvents.bulkPut(SEED_ACTIVITIES);
      await db.notifications.bulkPut(SEED_NOTIFICATIONS);
      await db.preferences.put({ key: 'seeded_v1', value: nowIso() });
    }
  );
}

export async function resetDemoDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.officers,
      db.inspections,
      db.reports,
      db.photos,
      db.correctiveActions,
      db.activityEvents,
      db.notifications,
      db.snapshots,
      db.preferences,
    ],
    async () => {
      await Promise.all([
        db.officers.clear(),
        db.inspections.clear(),
        db.reports.clear(),
        db.photos.clear(),
        db.correctiveActions.clear(),
        db.activityEvents.clear(),
        db.notifications.clear(),
        db.snapshots.clear(),
        db.preferences.clear(),
      ]);
      await db.officers.bulkPut(SEED_OFFICERS);
      await db.inspections.bulkPut(SEED_INSPECTIONS);
      await db.reports.bulkPut(SEED_REPORTS);
      await db.correctiveActions.bulkPut(SEED_CORRECTIVE_ACTIONS);
      await db.activityEvents.bulkPut(SEED_ACTIVITIES);
      await db.notifications.bulkPut(SEED_NOTIFICATIONS);
      await db.preferences.put({ key: 'seeded_v1', value: nowIso() });
    }
  );
}

export async function exportDemoCaseData(): Promise<string> {
  const [officers, inspections, reports, correctiveActions, snapshots, activityEvents, photos] =
    await Promise.all([
      db.officers.toArray(),
      db.inspections.toArray(),
      db.reports.toArray(),
      db.correctiveActions.toArray(),
      db.snapshots.toArray(),
      db.activityEvents.toArray(),
      db.photos.toArray(),
    ]);

  return JSON.stringify(
    {
      exportedAt: nowIso(),
      note: 'PreSpot local browser demonstration dataset export. Contains NO verified official blackspot coordinates.',
      officers,
      inspections,
      reports,
      correctiveActions,
      snapshots,
      activityEvents,
      photoCount: photos.length,
    },
    null,
    2
  );
}
