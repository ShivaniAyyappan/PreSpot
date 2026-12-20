import { getDisplayChainageKm } from '../geospatial/segmentUtils';
import { buildOperatorRecommendations, isScenarioBaseline } from '../simulation/scenarioEngine';
import type {
  AlertStatus,
  Inspection,
  RiskAlert,
  RiskLevel,
  RoadSegment,
  ScenarioAssessmentResult,
} from '../../types';

export function mapLevelToTier(level: RiskLevel): 'HIGH' | 'MODERATE' | 'LOW' {
  if (level === 'CRITICAL' || level === 'HIGH') return 'HIGH';
  if (level === 'MODERATE') return 'MODERATE';
  return 'LOW';
}

/**
 * Deterministically builds a structured proactive risk alert queue from:
 *  1. Active simulated scenario alert (if applied and non-baseline)
 *  2. Highest-priority highway segments from corridor screening (explicitly NOT live sensor alerts)
 *  3. Moderate/lower reference alerts so operators can exercise all risk-level filters
 */
export function buildProactiveAlerts(
  segments: RoadSegment[],
  inspections: Inspection[],
  datasetProcessingDate: string,
  alertStatuses: Record<string, AlertStatus>,
  activeScenario?: ScenarioAssessmentResult | null
): RiskAlert[] {
  const alerts: RiskAlert[] = [];

  // 1. Active scenario-triggered alert (always at top when non-baseline)
  if (activeScenario && !isScenarioBaseline(activeScenario.conditions)) {
    const seg = segments.find((s) => s.id === activeScenario.segmentId);
    if (seg) {
      const id = `ALT-SIM-${seg.id}`;
      const defaultStatus: AlertStatus = 'ACTIVE';
      alerts.push({
        id,
        segmentId: seg.id,
        locality: seg.locality,
        corridorKm: getDisplayChainageKm(seg),
        riskLevel: activeScenario.simulatedLevel,
        riskTier: mapLevelToTier(activeScenario.simulatedLevel),
        riskScore: activeScenario.simulatedScore,
        contributingFactors: [
          ...activeScenario.factorDeltas.map((d) => `${d.label} (${d.parameterValue})`),
          ...seg.assessment.factors.slice(0, 2).map((f) => f.label),
        ],
        detectedAt: activeScenario.evaluatedAt,
        recommendedAction:
          activeScenario.recommendations[0]?.recommendedAction ??
          'Verify road conditions and post advisory warning.',
        status: alertStatuses[id] ?? defaultStatus,
        origin: 'SCENARIO_SIMULATION',
        originLabel: `Simulated: ${activeScenario.presetLabel}`,
      });
    }
  }

  // 2. Screening-based priority alerts (top Critical/High, representative Moderate, representative Lower)
  const scored = [...segments]
    .filter((s) => s.assessment.overallScore !== null)
    .sort((a, b) => (b.assessment.overallScore ?? 0) - (a.assessment.overallScore ?? 0));

  const highPicks = scored
    .filter((s) => s.assessment.riskLevel === 'CRITICAL' || s.assessment.riskLevel === 'HIGH')
    .slice(0, 12);
  const modPicks = scored
    .filter((s) => s.assessment.riskLevel === 'MODERATE')
    .filter((_, i) => i % 15 === 0)
    .slice(0, 6);
  const lowPicks = scored
    .filter((s) => s.assessment.riskLevel === 'LOWER')
    .filter((_, i) => i % 25 === 0)
    .slice(0, 4);

  const combined = [...highPicks, ...modPicks, ...lowPicks];

  for (const seg of combined) {
    const id = `ALT-${seg.id}`;
    const linkedInsp = inspections.find((i) => i.segmentId === seg.id);
    let defaultStatus: AlertStatus = 'ACTIVE';
    if (linkedInsp?.status === 'RESOLVED' || linkedInsp?.status === 'CLOSED_WITH_JUSTIFICATION') {
      defaultStatus = 'RESOLVED';
    } else if (linkedInsp && linkedInsp.status !== 'UNASSIGNED') {
      defaultStatus = 'ACKNOWLEDGED';
    }

    const recs = buildOperatorRecommendations(seg);
    alerts.push({
      id,
      segmentId: seg.id,
      locality: seg.locality,
      corridorKm: getDisplayChainageKm(seg),
      riskLevel: seg.assessment.riskLevel,
      riskTier: mapLevelToTier(seg.assessment.riskLevel),
      riskScore: seg.assessment.overallScore,
      contributingFactors: seg.assessment.factors.slice(0, 3).map((f) => f.label),
      detectedAt: linkedInsp?.updatedAt ?? datasetProcessingDate,
      recommendedAction: recs[0]?.recommendedAction ?? seg.assessment.recommendedInspectionType,
      status: alertStatuses[id] ?? defaultStatus,
      origin: linkedInsp ? 'INSPECTION_WORKFLOW' : 'BASELINE_SCREENING',
      originLabel: linkedInsp ? `Linked ${linkedInsp.id}` : 'Geospatial screening (snapshot)',
      relatedInspectionId: linkedInsp?.id,
    });
  }

  return alerts;
}
