import { haversineDistanceM } from '../geospatial/geoUtils';
import type {
  Inspection,
  InspectionStatus,
  Officer,
  OfficerRecommendation,
  RoadSegment,
} from '../../types';

/**
 * Explicit validated workflow transition graph for PreSpot inspections.
 * Ensures an inspection cannot jump straight to RESOLVED just because a photo was uploaded.
 */
export const ALLOWED_TRANSITIONS: Record<InspectionStatus, InspectionStatus[]> = {
  UNASSIGNED: ['ASSIGNED', 'CLOSED_WITH_JUSTIFICATION'],
  ASSIGNED: ['ACKNOWLEDGED', 'IN_PROGRESS', 'CLOSED_WITH_JUSTIFICATION'],
  ACKNOWLEDGED: ['IN_PROGRESS', 'CLOSED_WITH_JUSTIFICATION'],
  IN_PROGRESS: ['SUBMITTED', 'CLOSED_WITH_JUSTIFICATION'],
  SUBMITTED: ['UNDER_REVIEW'],
  UNDER_REVIEW: [
    'APPROVED',
    'CHANGES_REQUESTED',
    'REINSPECTION_REQUIRED',
    'CORRECTIVE_ACTION_PENDING',
    'CLOSED_WITH_JUSTIFICATION',
  ],
  CHANGES_REQUESTED: ['IN_PROGRESS', 'SUBMITTED', 'CLOSED_WITH_JUSTIFICATION'],
  REINSPECTION_REQUIRED: ['ASSIGNED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'SUBMITTED'],
  APPROVED: ['CORRECTIVE_ACTION_PENDING', 'VERIFICATION_PENDING', 'RESOLVED', 'CLOSED_WITH_JUSTIFICATION'],
  CORRECTIVE_ACTION_PENDING: ['VERIFICATION_PENDING', 'CLOSED_WITH_JUSTIFICATION'],
  VERIFICATION_PENDING: ['RESOLVED', 'REINSPECTION_REQUIRED', 'CLOSED_WITH_JUSTIFICATION'],
  RESOLVED: [],
  CLOSED_WITH_JUSTIFICATION: [],
};

export const TERMINAL_STATUSES: InspectionStatus[] = ['RESOLVED', 'CLOSED_WITH_JUSTIFICATION'];

export const STATUS_LABELS: Record<InspectionStatus, string> = {
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  ACKNOWLEDGED: 'Acknowledged',
  IN_PROGRESS: 'In Progress',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  CHANGES_REQUESTED: 'Changes Requested',
  REINSPECTION_REQUIRED: 'Reinspection Required',
  APPROVED: 'Approved',
  CORRECTIVE_ACTION_PENDING: 'Corrective Action Pending',
  VERIFICATION_PENDING: 'Verification Pending',
  RESOLVED: 'Resolved',
  CLOSED_WITH_JUSTIFICATION: 'Closed (Justified)',
};

export function canTransitionStatus(from: InspectionStatus, to: InspectionStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isInspectionOpen(status: InspectionStatus): boolean {
  return !TERMINAL_STATUSES.includes(status);
}

export function hasOpenInspectionForSegment(
  inspections: Inspection[],
  segmentId: string
): Inspection | undefined {
  return inspections.find((i) => i.segmentId === segmentId && isInspectionOpen(i.status));
}

/**
 * Transparent officer recommendation engine based on:
 * - Jurisdiction match (+40)
 * - Availability (+25 available, +8 busy, -50 on leave)
 * - Pending workload (fewer open inspections = higher score)
 * - Distance from demonstration sample location (explicitly labelled sample location)
 */
export function recommendOfficers(
  officers: Officer[],
  inspections: Inspection[],
  segment: RoadSegment
): OfficerRecommendation[] {
  const recs: OfficerRecommendation[] = officers.map((officer) => {
    const pendingCount = inspections.filter(
      (i) => i.assignedOfficerId === officer.id && isInspectionOpen(i.status)
    ).length;

    const jurisdictionMatch = officer.jurisdiction === segment.jurisdiction;
    const distM = haversineDistanceM(
      officer.sampleLocation[1],
      officer.sampleLocation[0],
      segment.midpoint[1],
      segment.midpoint[0]
    );
    const distanceKm = Math.round((distM / 1000) * 10) / 10;

    let score = 0;
    const reasons: string[] = [];

    if (jurisdictionMatch) {
      score += 40;
      reasons.push(`Covers ${segment.jurisdiction}`);
    } else {
      reasons.push(`Cross-division backup (${officer.jurisdiction})`);
    }

    if (officer.availability === 'AVAILABLE') {
      score += 25;
      reasons.push('Currently available');
    } else if (officer.availability === 'BUSY') {
      score += 8;
      reasons.push('Currently busy on active task');
    } else {
      score -= 50;
      reasons.push('Marked on leave');
    }

    const workloadScore = Math.max(0, 20 - pendingCount * 5);
    score += workloadScore;
    reasons.push(`${pendingCount} pending inspection${pendingCount === 1 ? '' : 's'}`);

    const proximityScore = Math.max(0, 15 - distanceKm * 0.35);
    score += proximityScore;
    reasons.push(`~${distanceKm} km from sample base location`);

    return {
      officer,
      score: Math.round(score),
      distanceKm,
      pendingCount,
      jurisdictionMatch,
      reasons,
    };
  });

  return recs.sort((a, b) => b.score - a.score);
}
