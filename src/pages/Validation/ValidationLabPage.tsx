import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, Eye, EyeOff, Lock, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { CorridorMap } from '../../components/map/CorridorMap';
import { DEFAULT_RISK_CONFIG, VALIDATION_COLORS } from '../../config/riskConfig';
import { useAppStore } from '../../stores/useAppStore';

export const ValidationLabPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);
  const budgetPercent = useAppStore((s) => s.budgetPercent);
  const overlapToleranceM = useAppStore((s) => s.overlapToleranceM);
  const frozenSnapshot = useAppStore((s) => s.frozenSnapshot);
  const blackspotsRevealed = useAppStore((s) => s.blackspotsRevealed);
  const validationUseSynthetic = useAppStore((s) => s.validationUseSynthetic);
  const validationResult = useAppStore((s) => s.validationResult);

  const setBudgetPercent = useAppStore((s) => s.setBudgetPercent);
  const setOverlapToleranceM = useAppStore((s) => s.setOverlapToleranceM);
  const freezeCurrentPredictions = useAppStore((s) => s.freezeCurrentPredictions);
  const revealValidationBlackspots = useAppStore((s) => s.revealValidationBlackspots);
  const hideValidationBlackspots = useAppStore((s) => s.hideValidationBlackspots);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const runExploratoryConfig = useAppStore((s) => s.runExploratoryConfig);

  // Separate exploratory sensitivity sliders (never mutate frozenSnapshot)
  const [showExploratory, setShowExploratory] = useState(false);
  const [expWeight, setExpWeight] = useState(DEFAULT_RISK_CONFIG.formulaWeights.interactionWeight);

  const exploratorySummary = useMemo(() => {
    if (!showExploratory || !corridor) return null;
    const customConfig = {
      ...DEFAULT_RISK_CONFIG,
      version: `exploratory-${Math.round(expWeight * 100)}`,
      formulaWeights: {
        interactionWeight: expWeight,
        conflictWeight: Math.round((1 - expWeight) * 100) / 100,
      },
    };
    const reScored = runExploratoryConfig(customConfig);
    const crit = reScored.filter((s) => s.assessment.riskLevel === 'CRITICAL').length;
    const high = reScored.filter((s) => s.assessment.riskLevel === 'HIGH').length;
    return { crit, high, version: customConfig.version };
  }, [showExploratory, expWeight, corridor, runExploratoryConfig]);

  const benchmarkChartData = useMemo(() => {
    if (!validationResult) return [];
    return validationResult.benchmarks.map((b) => ({
      name:
        b.method === 'PRESPOT'
          ? 'PreSpot Model'
          : b.method === 'BUILDING_DENSITY'
            ? 'Building Density'
            : 'Random (1k trials)',
      recallPct: Math.round(b.recallMean * 1000) / 10,
      stdDevPct: Math.round(b.recallStdDev * 1000) / 10,
      color:
        b.method === 'PRESPOT'
          ? '#E43D12'
          : b.method === 'BUILDING_DENSITY'
            ? '#EFB11D'
            : '#745A52',
    }));
  }, [validationResult]);

  if (!corridor) return null;

  return (
    <div className="flex h-full w-full flex-col lg:flex-row overflow-hidden bg-[#EBE9E1]">
      {/* Left Interactive Validation Map (dominates visual space) */}
      <div className="relative h-[44vh] lg:h-full lg:flex-1 min-w-0 border-b lg:border-b-0 lg:border-r border-[#C8C0B0]">
        <CorridorMap validationOverlay className="w-full h-full" />
        <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-md rounded border border-[#C8C0B0] bg-[#F5F3EC]/92 px-3 py-1.5 text-[11px] text-[#261410]">
          {blackspotsRevealed
            ? validationUseSynthetic
              ? 'Synthetic illustrative demo markers revealed — NOT official NHAI/MoRTH coordinates'
              : 'Official leads checked — all 4 records currently await verified coordinates'
            : frozenSnapshot
              ? `Predictions frozen: Top ${frozenSnapshot.budgetPercent}% (${frozenSnapshot.selectedLengthKm} km) · Blackspots hidden`
              : 'Stage 1–2: Freeze core geographical predictions before revealing reference records'}
        </div>
      </div>

      {/* Right Control & Honest Evaluation Lab Panel */}
      <div className="flex-1 lg:flex-none lg:w-[460px] h-full overflow-y-auto bg-[#F5F3EC] p-5 space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-[#261410]">Validation Lab</h1>
          <p className="mt-1 text-xs text-[#5B423B] leading-relaxed">
            Independent retrospective evaluation keeping historical blackspot records strictly
            isolated from PreSpot geographical scoring.
          </p>
        </div>

        {/* Direct link to interactive Highway Risk Scenario Simulator */}
        <section className="rounded-lg border border-[#8F6504]/35 bg-[#FFFFFF] p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#261410]">
              Highway Risk Scenario Simulator
            </div>
            <p className="mt-0.5 text-[11px] text-[#5B423B] leading-snug">
              Test adverse rain, fog, night, surface, or traffic surges interactively without
              altering frozen validation snapshots.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAdminView('scenario')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded border border-[#8F6504]/60 bg-[#EFB11D]/10 px-3 py-1.5 text-[11px] font-medium text-[#8F6504] hover:bg-[#EFB11D]/20 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Open simulator
          </button>
        </section>

        {/* Stage 2: Budget & Freeze */}
        <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#261410]">1. Freeze road-length budget</h2>
            {frozenSnapshot && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#C2310C]">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {[5, 10, 20].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setBudgetPercent(pct)}
                className={`flex-1 rounded border py-1.5 text-xs font-mono font-medium transition-colors cursor-pointer ${
                  budgetPercent === pct
                    ? 'border-[#E43D12] bg-[#FFA2B6]/15 text-[#C2310C]'
                    : 'border-[#C8C0B0] bg-[#F5F3EC] text-[#5B423B] hover:text-[#261410]'
                }`}
              >
                Top {pct}%
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={50}
              aria-label="Custom budget percentage"
              value={budgetPercent}
              onChange={(e) => setBudgetPercent(Number(e.target.value) || 10)}
              className="w-16 rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2 py-1.5 text-center font-mono text-xs text-[#261410] tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => freezeCurrentPredictions()}
            className="flex w-full items-center justify-center gap-2 rounded border border-[#C8C0B0] bg-[#FFE4EA] py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-[#C2310C]" />
            {frozenSnapshot ? `Re-freeze snapshot (Top ${budgetPercent}%)` : `Freeze predictions (Top ${budgetPercent}%)`}
          </button>
          {frozenSnapshot && (
            <div className="text-[11px] font-mono text-[#5B423B] tabular-nums">
              {frozenSnapshot.selectedSegmentIds.length} segments · {frozenSnapshot.selectedLengthKm} /{' '}
              {frozenSnapshot.totalLengthKm} km · {frozenSnapshot.configVersion}
            </div>
          )}
        </section>

        {/* Stage 3: Explicit Reveal Actions */}
        <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#261410]">2. Independent reveal</h2>
          <button
            type="button"
            onClick={() => revealValidationBlackspots(false)}
            className="flex w-full items-center justify-center gap-2 rounded bg-[#8F6504] px-4 py-2.5 text-xs font-semibold text-[#EBE9E1] hover:bg-[#8F6504] transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            Reveal Official Blackspots
          </button>
          <button
            type="button"
            onClick={() => revealValidationBlackspots(true)}
            className="flex w-full items-center justify-center gap-2 rounded border border-[#E43D12]/50 bg-[#FFA2B6]/10 px-4 py-2 text-xs font-medium text-[#C2310C] hover:bg-[#FFA2B6]/20 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Run Synthetic Illustrative Reveal (demo fixtures)
          </button>
          {blackspotsRevealed && (
            <button
              type="button"
              onClick={hideValidationBlackspots}
              className="flex w-full items-center justify-center gap-1.5 py-1 text-[11px] text-[#5B423B] hover:text-[#261410] cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
              Hide overlay & return to blind predictions
            </button>
          )}
        </section>

        {/* Stage 4: Evaluation Metrics & Honest Status */}
        {validationResult && (
          <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-[#261410]">3. Computed evaluation metrics</h2>
                <p className="text-[11px] text-[#5B423B]">{validationResult.datasetModeLabel}</p>
              </div>
              <select
                aria-label="Overlap tolerance"
                value={overlapToleranceM}
                onChange={(e) => setOverlapToleranceM(Number(e.target.value))}
                className="rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2 py-1 font-mono text-[11px] text-[#261410]"
              >
                <option value={100}>±100 m</option>
                <option value={250}>±250 m</option>
                <option value={500}>±500 m</option>
              </select>
            </div>

            {validationResult.totalEligibleBlackspots === 0 ? (
              <div className="rounded border border-[#8F6504]/40 bg-[#EFB11D]/10 p-3 text-xs text-[#8F6504] leading-relaxed">
                <strong>Genuine recall disabled (0 / 4 geocoded).</strong>{' '}
                {corridor.validationMetadata.pendingNotice}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-2.5">
                    <div className="font-mono text-lg font-semibold text-[#C2310C] tabular-nums">
                      {validationResult.recall !== null
                        ? `${(validationResult.recall * 100).toFixed(0)}%`
                        : '—'}
                    </div>
                    <div className="text-[10px] text-[#5B423B]">
                      Recall at {validationResult.selectedBudgetPercent}%
                    </div>
                  </div>
                  <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-2.5">
                    <div className="font-mono text-lg font-semibold text-[#2B7A63] tabular-nums">
                      {validationResult.capturedCount}/{validationResult.totalEligibleBlackspots}
                    </div>
                    <div className="text-[10px] text-[#5B423B]">Captured</div>
                  </div>
                  <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-2.5">
                    <div className="font-mono text-lg font-semibold text-[#8F6504] tabular-nums">
                      {validationResult.missedCount}
                    </div>
                    <div className="text-[10px] text-[#5B423B]">Missed</div>
                  </div>
                </div>

                {/* Stage 5: Benchmark comparison chart */}
                <div>
                  <h3 className="text-[11px] font-semibold text-[#261410] mb-2">
                    Baseline benchmark (same {validationResult.selectedLengthKm} km budget)
                  </h3>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={benchmarkChartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#5B423B', fontSize: 10 }} axisLine={{ stroke: '#C8C0B0' }} />
                        <YAxis domain={[0, 100]} tick={{ fill: '#5B423B', fontSize: 10 }} unit="%" axisLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#F5F3EC',
                            border: '1px solid #C8C0B0',
                            fontSize: 11,
                            color: '#261410',
                          }}
                          formatter={(val: unknown) => [`${String(val)}%`, 'Recall']}
                        />
                        <Bar dataKey="recallPct" radius={[3, 3, 0, 0]}>
                          {benchmarkChartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="mt-1 text-[10px] text-[#5B423B]">
                    Random baseline mean:{' '}
                    {(validationResult.benchmarks[2].recallMean * 100).toFixed(1)}% ±{' '}
                    {(validationResult.benchmarks[2].recallStdDev * 100).toFixed(1)}% (1,000 seeded
                    trials).
                  </p>
                </div>

                {/* Tolerance Sensitivity */}
                <div>
                  <h3 className="text-[11px] font-semibold text-[#261410] mb-1.5">
                    Matching tolerance sensitivity
                  </h3>
                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    {validationResult.sensitivityByTolerance.map((row) => (
                      <div
                        key={row.toleranceM}
                        className="rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 flex justify-between"
                      >
                        <span className="text-[#5B423B]">±{row.toleranceM}m</span>
                        <span className="text-[#261410]">
                          {row.captured}/{validationResult.totalEligibleBlackspots}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Per-site breakdown */}
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold text-[#261410]">Site-level outcomes</h3>
                  {validationResult.matchDetails.map((d) => (
                    <div
                      key={d.blackspot.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-[#261410]">{d.blackspot.id}</div>
                        <div className="text-[10px] text-[#5B423B] truncate">
                          {d.blackspot.locationName}
                        </div>
                      </div>
                      <span
                        className="shrink-0 text-[11px] font-medium"
                        style={{
                          color: d.matched
                            ? VALIDATION_COLORS.overlapCaptured
                            : VALIDATION_COLORS.missedBlackspot,
                        }}
                      >
                        {d.matched ? 'Captured' : 'Missed'}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Additional Candidate Stretches */}
                {validationResult.additionalCandidateStretches.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-semibold text-[#C2310C] mb-1.5">
                      Additional candidate stretches ({validationResult.additionalCandidateStretches.length} — require field audit)
                    </h3>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {validationResult.additionalCandidateStretches.slice(0, 8).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            selectSegment(c.segmentIds[0], true);
                            setAdminView('overview');
                          }}
                          className="flex w-full items-center justify-between rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-left text-xs hover:border-[#E43D12] cursor-pointer"
                        >
                          <span className="truncate text-[#261410]">
                            {c.locality}{' '}
                            <span className="text-[10px] font-mono text-[#5B423B]">
                              ({c.lengthM} m)
                            </span>
                          </span>
                          <span className="font-mono text-[#C2310C] tabular-nums shrink-0 ml-2">
                            {c.peakScore.toFixed(1)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="space-y-1 text-[10px] text-[#5B423B] leading-relaxed border-t border-[#C8C0B0] pt-3">
              {validationResult.limitations.map((lim, i) => (
                <p key={i}>· {lim}</p>
              ))}
            </div>
          </section>
        )}

        {/* Official Reference Leads Table */}
        <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#261410]">
            Official historical reference leads (un-geocoded)
          </h2>
          <p className="text-[11px] text-[#5B423B]">
            Identifiers retained from public NHAI/MoRTH documentation without inventing coordinates.
          </p>
          <div className="divide-y divide-[#DBD5C8]">
            {corridor.officialBlackspots.map((bs) => (
              <div key={bs.id} className="py-2 text-xs flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-medium text-[#261410]">{bs.id}</div>
                  <div className="text-[11px] text-[#261410]">{bs.locationName}</div>
                  <div className="text-[10px] text-[#5B423B]">{bs.verificationStatus.replace(/_/g, ' ')}</div>
                </div>
                <a
                  href={bs.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] text-[#C2310C] hover:underline shrink-0"
                >
                  Source <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* Exploratory sensitivity run (strictly separated from frozen snapshot) */}
        <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-2.5">
          <button
            type="button"
            onClick={() => setShowExploratory((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold text-[#261410] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#5B423B]" />
              Exploratory weight sensitivity
            </span>
            <span className="text-[10px] text-[#5B423B]">{showExploratory ? 'Hide' : 'Open'}</span>
          </button>
          {showExploratory && (
            <div className="space-y-3 pt-2 border-t border-[#C8C0B0]">
              <p className="text-[11px] text-[#8F6504]">
                Exploratory run only — never overwrites frozen core validation snapshots.
              </p>
              <div>
                <div className="flex justify-between text-[11px] text-[#5B423B] mb-1">
                  <span>E×S Interaction weight</span>
                  <span className="font-mono text-[#261410] tabular-nums">
                    {expWeight.toFixed(2)} / Conflict {(1 - expWeight).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.95}
                  step={0.05}
                  value={expWeight}
                  onChange={(e) => setExpWeight(Number(e.target.value))}
                  className="w-full accent-[#E43D12]"
                />
              </div>
              {exploratorySummary && (
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#261410]">
                  <span>Critical: {exploratorySummary.crit}</span>
                  <span>High: {exploratorySummary.high}</span>
                  <button
                    type="button"
                    onClick={() => setExpWeight(DEFAULT_RISK_CONFIG.formulaWeights.interactionWeight)}
                    className="inline-flex items-center gap-1 font-sans text-[11px] text-[#C2310C] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
