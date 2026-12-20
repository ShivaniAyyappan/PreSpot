import React from 'react';
import {
  Box,
  CheckCircle2,
  ClipboardPlus,
  Download,
  History,
  MapPin,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { RISK_COLORS, RISK_LABELS } from '../../config/riskConfig';
import {
  formatChainage,
  formatCorridorOffset,
} from '../../features/geospatial/segmentUtils';
import { STATUS_LABELS, hasOpenInspectionForSegment } from '../../features/inspection/workflow';
import { computeFactorContributions } from '../../features/risk/riskEngine';
import {
  buildOperatorRecommendations,
  isScenarioBaseline,
} from '../../features/simulation/scenarioEngine';
import { useAppStore } from '../../stores/useAppStore';

interface SegmentDetailsPanelProps {
  onViewIn3D: () => void;
  onViewHistory: () => void;
}

export const SegmentDetailsPanel: React.FC<SegmentDetailsPanelProps> = ({
  onViewIn3D,
  onViewHistory,
}) => {
  const corridor = useAppStore((s) => s.corridor);
  const riskConfig = useAppStore((s) => s.riskConfig);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const inspections = useAppStore((s) => s.inspections);
  const correctiveActions = useAppStore((s) => s.correctiveActions);
  const analysisMode = useAppStore((s) => s.analysisMode);
  const scenarioApplied = useAppStore((s) => s.scenarioApplied);
  const scenarioConditions = useAppStore((s) => s.scenarioConditions);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const openCreateInspectionModal = useAppStore((s) => s.openCreateInspectionModal);
  const setScenarioSegment = useAppStore((s) => s.setScenarioSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const showToast = useAppStore((s) => s.showToast);

  if (!selectedSegmentId || !corridor) return null;
  const segment = corridor.segments.find((s) => s.id === selectedSegmentId);
  if (!segment) return null;

  const { assessment, features } = segment;
  const isSimTarget =
    scenarioApplied &&
    activeScenarioResult?.segmentId === segment.id &&
    !isScenarioBaseline(scenarioConditions);
  const recommendations = buildOperatorRecommendations(
    segment,
    isSimTarget ? scenarioConditions : undefined,
    isSimTarget ? activeScenarioResult?.simulatedScore : undefined
  );
  const contributions = computeFactorContributions(assessment, riskConfig);
  const color = RISK_COLORS[assessment.riskLevel];
  const segInspections = inspections.filter((i) => i.segmentId === segment.id);
  const openInsp = hasOpenInspectionForSegment(inspections, segment.id);
  const latestInsp = segInspections[0];
  const activeAction = correctiveActions.find(
    (a) => a.segmentId === segment.id && a.status !== 'CLOSED'
  );
  const lastUpdatedDate = corridor.metadata.processingDate.slice(0, 10);

  const exportSummary = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      segmentId: segment.id,
      locality: segment.locality,
      jurisdiction: segment.jurisdiction,
      chainageCanonical: formatChainage(segment),
      corridorOffsetKm: formatCorridorOffset(segment),
      dataClassification: segment.dataClassification,
      assessment,
      factorContributions: contributions.items,
      features: {
        ...features,
        simulatedTelemetry: undefined, // Never mix simulated telemetry into exported core summary
      },
      note: 'Score is an inspection priority indicator — not an accident probability.',
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${segment.id}-summary.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `Exported ${segment.id}-summary.json`);
  };

  const scorePct = (val: number | null) =>
    val !== null ? `${Math.round(val * 100)}` : '—';

  return (
    <aside
      aria-label="Road segment details"
      className="flex h-full w-full sm:w-[372px] shrink-0 flex-col border-l border-[#C8C0B0] bg-[#E1DDD2] text-[#261410] overflow-y-auto"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#C8C0B0] bg-[#E1DDD2] px-5 py-4">
        <div className="min-w-0">
          <div className="text-[11px] font-medium" style={{ color }}>
            {RISK_LABELS[assessment.riskLevel]}
            <span className="text-[#5B423B]">
              {' '}
              · {segment.dataClassification === 'SIMULATED_DEMO' ? 'Demo data' : 'Derived'}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <h2 className="font-mono text-lg font-semibold tracking-tight text-[#261410] tabular-nums">
              {segment.id}
            </h2>
            <span className="font-mono text-sm font-semibold tabular-nums" style={{ color }}>
              {assessment.overallScore !== null
                ? `${assessment.overallScore.toFixed(1)} / 100`
                : 'N/A'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#5B423B] truncate">
            {segment.locality} · <span className="font-mono text-[#261410]">{formatChainage(segment)}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectSegment(null, false)}
          aria-label="Close segment details"
          className="rounded p-1.5 text-[#5B423B] hover:bg-[#FFE4EA] hover:text-[#261410] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Location & Metadata Strip */}
      <div className="border-b border-[#C8C0B0] px-5 py-3 text-xs text-[#5B423B] space-y-1">
        <div className="flex justify-between">
          <span>NH 32 chainage</span>
          <span className="font-mono text-[#261410] tabular-nums">
            {formatChainage(segment)} (approx.)
          </span>
        </div>
        <div className="flex justify-between">
          <span>Corridor offset</span>
          <span className="font-mono text-[#261410] tabular-nums">
            {formatCorridorOffset(segment)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Segment length</span>
          <span className="font-mono text-[#261410] tabular-nums">{Math.round(segment.lengthM)} m</span>
        </div>
        <div className="flex justify-between">
          <span>Division</span>
          <span className="text-[#261410]">{segment.jurisdiction}</span>
        </div>
        <div className="flex justify-between">
          <span>Coordinates</span>
          <span className="font-mono text-[#5B423B] tabular-nums">
            {segment.midpoint[1].toFixed(5)}, {segment.midpoint[0].toFixed(5)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Data source</span>
          <span className="text-[#261410]">
            {corridor.usedDemoFallback ? 'Bundled demo snapshot' : 'Corridor geospatial dataset'}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Last updated</span>
          <span className="font-mono text-[#261410] tabular-nums">{lastUpdatedDate}</span>
        </div>
      </div>

      {isSimTarget && activeScenarioResult && (
        <div className="border-b border-[#C8C0B0] bg-[#FFFFFF] px-5 py-3 text-xs space-y-1">
          <div className="flex items-center justify-between text-[#8F6504] font-medium">
            <span>Simulated scenario active</span>
            <span className="font-mono tabular-nums">
              {activeScenarioResult.simulatedScore?.toFixed(1)} / 100 (
              {activeScenarioResult.scoreDelta >= 0 ? '+' : ''}
              {activeScenarioResult.scoreDelta.toFixed(1)})
            </span>
          </div>
          <div className="text-[11px] text-[#5B423B]">
            Preset: {activeScenarioResult.presetLabel}. Core baseline score remains unchanged.
          </div>
        </div>
      )}

      {/* Sub-scores */}
      <div className="border-b border-[#C8C0B0] px-5 py-4">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div className="font-mono text-xl font-semibold text-[#261410] tabular-nums">
              {scorePct(assessment.exposureScore)}
            </div>
            <div className="mt-0.5 text-[11px] text-[#5B423B]">Exposure (E)</div>
            <div className="mt-1.5 h-1 w-full rounded bg-[#FFE4EA] overflow-hidden">
              <div
                className="h-full bg-[#D6536D]"
                style={{ width: `${Math.round((assessment.exposureScore ?? 0) * 100)}%` }}
              />
            </div>
          </div>
          <div>
            <div className="font-mono text-xl font-semibold text-[#261410] tabular-nums">
              {scorePct(assessment.speedPotentialScore)}
            </div>
            <div className="mt-0.5 text-[11px] text-[#5B423B]">Speed pot. (S)</div>
            <div className="mt-1.5 h-1 w-full rounded bg-[#FFE4EA] overflow-hidden">
              <div
                className="h-full bg-[#EFB11D]"
                style={{ width: `${Math.round((assessment.speedPotentialScore ?? 0) * 100)}%` }}
              />
            </div>
          </div>
          <div>
            <div className="font-mono text-xl font-semibold text-[#261410] tabular-nums">
              {scorePct(assessment.conflictPotentialScore)}
            </div>
            <div className="mt-0.5 text-[11px] text-[#5B423B]">Conflict (C)</div>
            <div className="mt-1.5 h-1 w-full rounded bg-[#FFE4EA] overflow-hidden">
              <div
                className="h-full bg-[#E43D12]"
                style={{ width: `${Math.round((assessment.conflictPotentialScore ?? 0) * 100)}%` }}
              />
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-[#5B423B]">
          <span>Data completeness</span>
          <span className="font-mono text-[#261410] tabular-nums">
            {Math.round(assessment.dataCompleteness * 100)}%
          </span>
        </div>
        <p className="mt-2 text-[11px] text-[#745A52] leading-snug">
          {assessment.labelNote} Model version: {assessment.configVersion}.
        </p>
      </div>

      {/* Explainability Panel with Exact Factor Contribution Math */}
      <div className="border-b border-[#C8C0B0] px-5 py-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[#261410]">
            Why is this segment at risk?
          </h3>
          <p className="mt-1 text-[11px] text-[#5B423B] leading-relaxed">
            Historical crash records are excluded from core scoring and reserved for independent
            validation. Data completeness reflects populated inputs only — statistical confidence
            percentages are not claimed or fabricated.
          </p>
        </div>

        {/* Exact mathematical breakdown */}
        {contributions.items.length > 0 && (
          <div className="rounded border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#C8C0B0] px-3 py-1.5 text-[10px] font-medium text-[#5B423B] flex justify-between">
              <span>Score contribution breakdown</span>
              <span className="font-mono">100×(0.70·E·S + 0.30·C)</span>
            </div>
            <table className="w-full text-[11px]">
              <thead className="bg-[#E1DDD2] text-[#745A52]">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-medium">Factor</th>
                  <th className="px-2 py-1.5 text-right font-medium">Score</th>
                  <th className="px-2 py-1.5 text-right font-medium">Wt</th>
                  <th className="px-2.5 py-1.5 text-right font-medium">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBD5C8]">
                {contributions.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-2.5 py-1.5 text-[#261410]">
                      <div>{item.component === 'INTERACTION_ES' ? 'E × S interaction' : 'Conflict (C)'}</div>
                      <div className="text-[10px] font-mono text-[#745A52]">{item.formulaNote}</div>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#5B423B] tabular-nums">
                      {item.factorScore.toFixed(2)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#5B423B] tabular-nums">
                      {item.weight.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-[#261410] tabular-nums">
                      {item.weightedContribution.toFixed(2)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#E1DDD2]">
                  <td colSpan={3} className="px-2.5 py-1.5 font-medium text-[#261410]">
                    Total score ({RISK_LABELS[assessment.riskLevel]})
                  </td>
                  <td
                    className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums"
                    style={{ color }}
                  >
                    {assessment.overallScore !== null ? assessment.overallScore.toFixed(2) : 'N/A'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono text-[#5B423B] tabular-nums">
          <span>
            Measured:{' '}
            <span className="text-[#261410]">
              {assessment.factors.filter((f) => f.source === 'VERIFIED_GEOGRAPHICAL').length}
            </span>
          </span>
          <span>
            Derived:{' '}
            <span className="text-[#261410]">
              {assessment.factors.filter((f) => f.source === 'DERIVED_FEATURE').length}
            </span>
          </span>
          <span>
            Estimated:{' '}
            <span className="text-[#261410]">
              {assessment.factors.filter((f) => f.source === 'ESTIMATED').length}
            </span>
          </span>
          <span>
            Missing:{' '}
            <span className="text-[#8F6504]">
              {assessment.factors.filter((f) => f.source === 'MISSING').length}
            </span>
          </span>
        </div>

        <div className="space-y-2.5">
          {assessment.factors.map((f) => {
            const originText =
              f.source === 'VERIFIED_GEOGRAPHICAL'
                ? 'Measured'
                : f.source === 'DERIVED_FEATURE'
                  ? 'Derived'
                  : f.source === 'ESTIMATED'
                    ? 'Estimated'
                    : f.source === 'MISSING'
                      ? 'Missing'
                      : 'Demo data';
            return (
              <div key={f.id} className="space-y-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[#261410]">{f.label}</span>
                  <span className="font-mono text-[10px] text-[#261410] shrink-0 tabular-nums">
                    {f.valueLabel}
                  </span>
                </div>
                <p className="text-[11px] text-[#5B423B] leading-relaxed">{f.detail}</p>
                <div className="text-[10px] text-[#745A52]">
                  {f.component} · {f.impact.toLowerCase()} impact · {originText} · updated {lastUpdatedDate}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Structured evidence-based recommendation */}
      {recommendations.length > 0 && (
        <div className="border-b border-[#C8C0B0] px-5 py-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#261410]">Recommended operator action</h3>
            <span className="text-[10px] font-mono text-[#261410]">
              {recommendations[0].priority}
            </span>
          </div>
          <div className="text-xs font-medium text-[#261410]">
            {recommendations[0].identifiedRisk ?? recommendations[0].problem}
          </div>
          <p className="text-[11px] text-[#261410]/90 leading-relaxed">
            {recommendations[0].recommendedAction}
          </p>
          <p className="text-[11px] text-[#5B423B] leading-relaxed">
            Evidence: {(recommendations[0].supportingEvidence ?? recommendations[0].contributingConditions).join(' · ')}
          </p>
          {recommendations[0].verificationStep && (
            <div className="flex items-start gap-1.5 text-[11px] text-[#5B423B] pt-0.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#2B7A63] shrink-0 mt-0.5" />
              <span>{recommendations[0].verificationStep}</span>
            </div>
          )}
        </div>
      )}

      {/* Mapped Infrastructure */}
      <div className="border-b border-[#C8C0B0] px-5 py-4">
        <h3 className="text-xs font-semibold text-[#261410]">Nearby mapped infrastructure</h3>
        <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Buildings (100 m)</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.buildingCount100m ?? 'Unknown'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Schools (250 m)</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.schoolsWithin250m ?? 'Unknown'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Bus stops (150 m)</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.busStopsWithin150m ?? 'Unknown'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Intersections</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.intersectionsWithin100m ?? 'Unknown'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Hospitals (250 m)</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.hospitalsWithin250m ?? 'Unknown'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5B423B]">Straightness</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {features.straightnessIndex !== null
                ? `${Math.round(features.straightnessIndex * 100)}%`
                : 'Unknown'}
            </span>
          </div>
        </div>
        {features.hasPedestrianCrossingMapped === null && (
          <p className="mt-2.5 text-[11px] text-[#745A52]">
            Pedestrian crossing tag is unmapped here — treated as unknown, never as verified absence.
          </p>
        )}
      </div>

      {/* Optional Enhanced Demo telemetry (clearly separated!) */}
      {analysisMode === 'ENHANCED_DEMO' && features.simulatedTelemetry && (
        <div className="border-b border-[#C8C0B0] bg-[#FFFFFF] px-5 py-3.5">
          <div className="text-[11px] font-semibold text-[#8F6504]">
            Enhanced Demo — Simulated telemetry (excluded from core score)
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Sim. speed</span>
              <span className="font-mono text-[#261410] tabular-nums">
                {features.simulatedTelemetry.avgSimulatedSpeedKmh} km/h
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Harsh braking</span>
              <span className="font-mono text-[#261410] tabular-nums">
                {features.simulatedTelemetry.harshBrakingEventsPerDay}/day
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Traffic PCU/hr</span>
              <span className="font-mono text-[#261410] tabular-nums">
                {features.simulatedTelemetry.trafficVolumePcuHr}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Citizen notes</span>
              <span className="font-mono text-[#261410] tabular-nums">
                {features.simulatedTelemetry.citizenReportsCount}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Inspection Status */}
      <div className="border-b border-[#C8C0B0] px-5 py-4 text-xs space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-[#261410]">Inspection status</h3>
          <span className="text-[#261410] font-medium">
            {latestInsp ? STATUS_LABELS[latestInsp.status] : 'No inspection yet'}
          </span>
        </div>
        <div className="text-[#5B423B]">
          Recommended: <span className="text-[#261410]">{assessment.recommendedInspectionType}</span>
        </div>
        {latestInsp && (
          <div className="text-[#5B423B]">
            {latestInsp.id} · {latestInsp.assignedOfficerName ?? 'Unassigned'} · Due {latestInsp.dueDate}
          </div>
        )}
        {activeAction && (
          <div className="text-[#8F6504]">
            Action {activeAction.id}: {activeAction.progressPercent}% complete
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-auto p-4 space-y-2 bg-[#EBE9E1]">
        <button
          type="button"
          onClick={onViewIn3D}
          className="flex w-full items-center justify-center gap-2 rounded bg-[#E43D12] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] transition-colors cursor-pointer"
        >
          <Box className="w-3.5 h-3.5" />
          Explore in 3D Highway View
        </button>
        <button
          type="button"
          onClick={() => {
            setScenarioSegment(segment.id);
            setAdminView('scenario');
          }}
          className="flex w-full items-center justify-center gap-2 rounded border border-[#8F6504]/50 bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#8F6504] hover:border-[#8F6504] transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Simulate adverse conditions
        </button>
        <button
          type="button"
          onClick={() => openCreateInspectionModal(segment.id)}
          disabled={Boolean(openInsp)}
          className="flex w-full items-center justify-center gap-2 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ClipboardPlus className="w-3.5 h-3.5 text-[#C2310C]" />
          {openInsp ? `Open inspection (${openInsp.id})` : 'Create inspection request'}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onViewHistory}
            className="flex items-center justify-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            History ({segInspections.length})
          </button>
          <button
            type="button"
            onClick={exportSummary}
            className="flex items-center justify-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
        <a
          href={`https://www.openstreetmap.org/?mlat=${segment.midpoint[1]}&mlon=${segment.midpoint[0]}#map=16/${segment.midpoint[1]}/${segment.midpoint[0]}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-1.5 py-1 text-[11px] text-[#5B423B] hover:text-[#261410] transition-colors"
        >
          <MapPin className="w-3 h-3" />
          Open coordinates in OpenStreetMap
        </a>
      </div>
    </aside>
  );
};
