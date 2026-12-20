import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  Search,
} from 'lucide-react';
import { SegmentDetailsPanel } from '../../components/dashboard/SegmentDetailsPanel';
import { Highway3DScene } from '../../components/highway3d/Highway3DScene';
import { CorridorMap } from '../../components/map/CorridorMap';
import { RISK_COLORS, RISK_LABELS } from '../../config/riskConfig';
import { formatChainage, getDisplayChainageKm } from '../../features/geospatial/segmentUtils';
import { isInspectionOpen } from '../../features/inspection/workflow';
import { computeLengthWeightedCorridorIndex } from '../../features/risk/riskEngine';
import { useAppStore } from '../../stores/useAppStore';
import type { RiskLevel } from '../../types';

type DateWindow = 'all' | '7d' | '30d';
type RankSort = 'risk-desc' | 'risk-asc' | 'km-asc';

export const OverviewPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);
  const inspections = useAppStore((s) => s.inspections);
  const activityEvents = useAppStore((s) => s.activityEvents);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const riskFilter = useAppStore((s) => s.riskFilter);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const layerVisibility = useAppStore((s) => s.layerVisibility);
  const scenarioApplied = useAppStore((s) => s.scenarioApplied);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);
  const dataIntegrityReport = useAppStore((s) => s.dataIntegrityReport);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setRiskFilter = useAppStore((s) => s.setRiskFilter);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const toggleLayer = useAppStore((s) => s.toggleLayer);
  const resetScenario = useAppStore((s) => s.resetScenario);

  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [rankingOpen, setRankingOpen] = useState(true);
  const [railTab, setRailTab] = useState<'segments' | 'alerts'>('segments');
  const [dateWindow, setDateWindow] = useState<DateWindow>('all');
  const [rankSort, setRankSort] = useState<RankSort>('risk-desc');

  const stats = useMemo(() => {
    const segs = corridor?.segments ?? [];
    const corridorIndex = computeLengthWeightedCorridorIndex(
      segs,
      corridor?.metadata.processingDate.slice(0, 10) ?? 'Unknown'
    );
    const criticalCount = segs.filter((s) => s.assessment.riskLevel === 'CRITICAL').length;
    const highCount = segs.filter((s) => s.assessment.riskLevel === 'HIGH').length;
    const activeInsp = inspections.filter((i) => isInspectionOpen(i.status)).length;
    const overdueInsp = inspections.filter(
      (i) => isInspectionOpen(i.status) && i.dueDate < new Date().toISOString().slice(0, 10)
    ).length;
    const withTelemetry = segs.filter((s) => s.features.simulatedTelemetry);
    const avgDemoPcu =
      withTelemetry.length > 0
        ? Math.round(
            withTelemetry.reduce(
              (acc, s) => acc + (s.features.simulatedTelemetry?.trafficVolumePcuHr ?? 0),
              0
            ) / withTelemetry.length
          )
        : null;
    return {
      totalKm: corridorIndex.totalLengthKm,
      analysed: corridorIndex.includedCount,
      excluded: corridorIndex.excludedCount,
      weightedIndex: corridorIndex.index,
      methodLabel: corridorIndex.methodLabel,
      assessmentDate: corridorIndex.assessmentDate,
      criticalCount,
      highCount,
      activeInsp,
      overdueInsp,
      avgDemoPcu,
    };
  }, [corridor, inspections]);

  const globalRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!corridor) return map;
    [...corridor.segments]
      .sort((a, b) => (b.assessment.overallScore ?? -1) - (a.assessment.overallScore ?? -1))
      .forEach((seg, idx) => map.set(seg.id, idx + 1));
    return map;
  }, [corridor]);

  const rankedSegments = useMemo(() => {
    if (!corridor) return [];
    const q = searchQuery.trim().toLowerCase();
    return corridor.segments
      .filter((seg) => {
        if (riskFilter !== 'ALL' && seg.assessment.riskLevel !== riskFilter) return false;
        if (!q) return true;
        return (
          seg.id.toLowerCase().includes(q) ||
          seg.locality.toLowerCase().includes(q) ||
          getDisplayChainageKm(seg).toFixed(1).includes(q) ||
          seg.corridorStartKm.toFixed(1).includes(q)
        );
      })
      .sort((a, b) => {
        if (rankSort === 'risk-asc') {
          return (a.assessment.overallScore ?? 999) - (b.assessment.overallScore ?? 999);
        }
        if (rankSort === 'km-asc') {
          return getDisplayChainageKm(a) - getDisplayChainageKm(b);
        }
        return (b.assessment.overallScore ?? -1) - (a.assessment.overallScore ?? -1);
      })
      .slice(0, 80);
  }, [corridor, riskFilter, searchQuery, rankSort]);

  const filteredAlerts = useMemo(() => {
    const now = Date.now();
    const maxAgeMs =
      dateWindow === '7d' ? 7 * 86400000 : dateWindow === '30d' ? 30 * 86400000 : Infinity;
    const q = searchQuery.trim().toLowerCase();
    return activityEvents
      .filter((ev) => {
        const ts = new Date(ev.timestamp).getTime();
        if (Number.isFinite(ts) && now - ts > maxAgeMs) return false;
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.description.toLowerCase().includes(q) ||
          (ev.segmentId ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [activityEvents, dateWindow, searchQuery]);

  const riskIndexColor =
    stats.weightedIndex === null
      ? '#745A52'
      : stats.weightedIndex >= 80
        ? '#E43D12'
        : stats.weightedIndex >= 60
          ? '#D6536D'
          : stats.weightedIndex >= 40
            ? '#EFB11D'
            : '#2B7A63';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#EBE9E1]">
      {/* Compact Midnight Intelligence operations strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C8C0B0] bg-[#F5F3EC]/82 backdrop-blur-md px-4 py-2 shrink-0">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
          <div
            title={`${stats.methodLabel} · ${stats.analysed} included, ${stats.excluded} excluded · Updated ${stats.assessmentDate}`}
          >
            <div className="text-[10px] text-[#5B423B]">Corridor risk index (length-wt.)</div>
            <div
              className="font-mono text-sm font-semibold tabular-nums"
              style={{ color: riskIndexColor }}
            >
              {stats.weightedIndex !== null ? `${stats.weightedIndex.toFixed(1)} / 100` : 'N/A'}
            </div>
          </div>
          <div className="h-6 w-px bg-[#C8C0B0] hidden sm:block" aria-hidden="true" />
          <div>
            <div className="text-[10px] text-[#5B423B]">Monitored segments</div>
            <div className="font-mono text-sm font-semibold text-[#261410] tabular-nums">
              {stats.analysed}
              <span className="ml-1 text-[11px] font-normal text-[#5B423B]">
                ({stats.totalKm.toFixed(1)} km)
              </span>
            </div>
          </div>
          <div className="h-6 w-px bg-[#C8C0B0] hidden sm:block" aria-hidden="true" />
          <div>
            <div className="text-[10px] text-[#5B423B]">Critical / high</div>
            <div className="font-mono text-sm font-semibold tabular-nums">
              <span className="text-[#C2310C]">{stats.criticalCount}</span>
              <span className="mx-1 text-[#745A52] font-normal">/</span>
              <span className="text-[#AD334D]">{stats.highCount}</span>
            </div>
          </div>
          <div className="h-6 w-px bg-[#C8C0B0] hidden md:block" aria-hidden="true" />
          <div className="hidden md:block">
            <div className="text-[10px] text-[#5B423B]">Active inspections</div>
            <div className="font-mono text-sm font-semibold text-[#8F6504] tabular-nums">
              {stats.activeInsp}
              {stats.overdueInsp > 0 && (
                <span className="ml-1 text-[10px] font-normal text-[#C2310C]">
                  ({stats.overdueInsp} overdue)
                </span>
              )}
            </div>
          </div>
          <div className="h-6 w-px bg-[#C8C0B0] hidden xl:block" aria-hidden="true" />
          <div className="hidden xl:block">
            <div className="text-[10px] text-[#5B423B]">Est. traffic (demo)</div>
            <div className="font-mono text-sm font-semibold text-[#261410] tabular-nums">
              {stats.avgDemoPcu !== null ? `${stats.avgDemoPcu.toLocaleString()} PCU/h` : 'Offline'}
            </div>
          </div>
          {dataIntegrityReport && !dataIntegrityReport.isHealthy && (
            <div className="inline-flex items-center gap-1 rounded border border-[#E43D12]/50 bg-[#E43D12]/12 px-2 py-0.5 text-[10px] text-[#C2310C]">
              <AlertTriangle className="w-3 h-3" />
              {dataIntegrityReport.errorCount} data check issue(s)
            </div>
          )}
        </div>

        {/* Interactive filter bar, heatmap toggle & 2D/3D switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
            {(['ALL', 'CRITICAL', 'HIGH', 'MODERATE', 'LOWER'] as Array<'ALL' | RiskLevel>).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRiskFilter(f)}
                className={`rounded px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  riskFilter === f
                    ? 'bg-[#E43D12] text-[#FFFFFF] shadow-[0_1px_2px_rgba(38,20,16,0.16)]'
                    : 'text-[#5B423B] hover:bg-[#FFFFFF]/70 hover:text-[#261410]'
                }`}
              >
                {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          {viewMode === '2d' && (
            <button
              type="button"
              onClick={() => toggleLayer('heatmap')}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                layerVisibility.heatmap
                  ? 'border-[#C9900B] bg-[#EFB11D] text-[#261410] shadow-[0_1px_2px_rgba(38,20,16,0.12)]'
                  : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B] hover:border-[#EFB11D] hover:text-[#261410]'
              }`}
            >
              Heatmap
            </button>
          )}

          <div className="flex items-center gap-0.5 rounded-md border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === '2d'
                  ? 'bg-[#D6536D] text-[#FFFFFF] shadow-[0_1px_2px_rgba(38,20,16,0.16)]'
                  : 'text-[#5B423B] hover:bg-[#FFFFFF]/70 hover:text-[#261410]'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              2D Map
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === '3d'
                  ? 'bg-[#D6536D] text-[#FFFFFF] shadow-[0_1px_2px_rgba(38,20,16,0.16)]'
                  : 'text-[#5B423B] hover:bg-[#FFFFFF]/70 hover:text-[#261410]'
              }`}
            >
              <Box className="w-3 h-3" />
              3D Digital Twin
            </button>
          </div>
        </div>
      </div>

      {/* Quiet banner when a simulated adverse scenario is applied */}
      {scenarioApplied && activeScenarioResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C9900B] bg-[#EFB11D]/25 px-4 py-1.5 text-[11px] shrink-0">
          <div className="text-[#261410] font-medium">
            Simulated scenario active on{' '}
            <span className="font-mono font-semibold">{activeScenarioResult.segmentId}</span>:{' '}
            {activeScenarioResult.presetLabel} ({activeScenarioResult.simulatedScore?.toFixed(1)} / 100,{' '}
            {activeScenarioResult.scoreDelta >= 0 ? '+' : ''}
            {activeScenarioResult.scoreDelta.toFixed(1)} pts) · Core screening data unchanged
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAdminView('scenario')}
              className="text-[#261410] hover:underline cursor-pointer"
            >
              Adjust scenario
            </button>
            <button
              type="button"
              onClick={() => setAdminView('alerts')}
              className="text-[#261410] hover:underline cursor-pointer"
            >
              View alert
            </button>
            <button
              type="button"
              onClick={resetScenario}
              className="text-[#5B423B] hover:text-[#261410] cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main viewport */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {rankingOpen ? (
          <div className="hidden md:flex w-[278px] shrink-0 flex-col border-r border-[#C8C0B0] bg-[#EBE9E1]">
            <div className="flex items-center justify-between border-b border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-2 gap-2">
              <div className="flex items-center gap-0.5 rounded-md border border-[#C8C0B0] bg-[#E1DDD2] p-0.5 flex-1">
                <button
                  type="button"
                  onClick={() => setRailTab('segments')}
                  className={`flex-1 rounded py-1 text-[11px] font-semibold cursor-pointer transition-all ${
                    railTab === 'segments'
                      ? 'bg-[#FFFFFF] text-[#261410] shadow-[0_1px_2px_rgba(38,20,16,0.1)]'
                      : 'text-[#5B423B] hover:text-[#261410]'
                  }`}
                >
                  Segments
                </button>
                <button
                  type="button"
                  onClick={() => setRailTab('alerts')}
                  className={`flex-1 rounded py-1 text-[11px] font-semibold cursor-pointer transition-all ${
                    railTab === 'alerts'
                      ? 'bg-[#FFFFFF] text-[#261410] shadow-[0_1px_2px_rgba(38,20,16,0.1)]'
                      : 'text-[#5B423B] hover:text-[#261410]'
                  }`}
                >
                  Activity ({filteredAlerts.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setRankingOpen(false)}
                title="Collapse operations rail"
                aria-label="Collapse operations rail"
                className="rounded p-1 text-[#5B423B] hover:bg-[#FFFFFF] hover:text-[#261410] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 border-b border-[#C8C0B0] space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#745A52]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={railTab === 'segments' ? 'Search ID, town or KM…' : 'Search events…'}
                  className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] pl-8 pr-2.5 py-1.5 text-xs text-[#261410] placeholder-[#745A52]"
                />
              </div>
              {railTab === 'segments' ? (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#5B423B]">Sort</span>
                  <select
                    aria-label="Sort priority ranking"
                    value={rankSort}
                    onChange={(e) => setRankSort(e.target.value as RankSort)}
                    className="rounded border border-[#C8C0B0] bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#261410] cursor-pointer"
                  >
                    <option value="risk-desc">Highest risk first</option>
                    <option value="risk-asc">Lowest risk first</option>
                    <option value="km-asc">NH 32 chainage</option>
                  </select>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-[#5B423B]">Window</span>
                  <div className="flex items-center gap-0.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] p-0.5">
                    {(['all', '7d', '30d'] as DateWindow[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setDateWindow(w)}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium uppercase cursor-pointer ${
                          dateWindow === w
                            ? 'bg-[#C8C0B0] text-[#261410]'
                            : 'text-[#5B423B] hover:text-[#261410]'
                        }`}
                      >
                        {w === 'all' ? 'All' : w}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#DBD5C8]">
              {railTab === 'segments' ? (
                rankedSegments.length === 0 ? (
                  <div className="p-4 text-xs text-[#5B423B]">No matching road segments found.</div>
                ) : (
                  rankedSegments.map((seg) => {
                    const selected = seg.id === selectedSegmentId;
                    const c = RISK_COLORS[seg.assessment.riskLevel];
                    const globalRank = globalRankMap.get(seg.id) ?? 0;
                    const lastUpd = corridor?.metadata.processingDate.slice(0, 10) ?? '';
                    return (
                      <div
                        key={seg.id}
                        className={`group flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-all ${
                          selected
                            ? 'bg-[#FFA2B6]/45 ring-1 ring-inset ring-[#D6536D]/60'
                            : 'bg-[#FFFFFF] hover:bg-[#FFE4EA]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => selectSegment(seg.id, true)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-[#745A52] tabular-nums w-7 shrink-0">
                              #{globalRank}
                            </span>
                            <span className="font-mono text-xs font-medium text-[#261410]">
                              {seg.id}
                            </span>
                            <span className="text-[10px] font-mono text-[#261410] tabular-nums">
                              {formatChainage(seg)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 pl-7 text-[11px] text-[#5B423B]">
                            <span className="truncate">{seg.locality}</span>
                            {lastUpd && (
                              <span className="shrink-0 font-mono text-[9px] text-[#745A52]">
                                {lastUpd}
                              </span>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            title="Inspect in 3D Digital Twin"
                            aria-label={`Open ${seg.id} in 3D`}
                            onClick={() => {
                              selectSegment(seg.id, false);
                              setViewMode('3d');
                            }}
                            className="rounded p-1 text-[#745A52] hover:bg-[#C8C0B0] hover:text-[#261410] cursor-pointer opacity-75 group-hover:opacity-100"
                          >
                            <Box className="w-3 h-3" />
                          </button>
                          <div className="text-right">
                            <div
                              className="font-mono text-xs font-semibold tabular-nums"
                              style={{ color: c }}
                            >
                              {seg.assessment.overallScore !== null
                                ? seg.assessment.overallScore.toFixed(1)
                                : 'N/A'}
                            </div>
                            <div className="text-[10px] text-[#5B423B]">
                              {RISK_LABELS[seg.assessment.riskLevel].split(' ')[0]}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )
              ) : filteredAlerts.length === 0 ? (
                <div className="p-4 text-xs text-[#5B423B]">No recorded events in this period.</div>
              ) : (
                filteredAlerts.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      if (ev.segmentId) selectSegment(ev.segmentId, true);
                      else setAdminView('history');
                    }}
                    className="block w-full px-3 py-2.5 text-left hover:bg-[#FFFFFF] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#5B423B]">
                      <span className="font-mono text-[#261410]">{ev.segmentId ?? ev.category}</span>
                      <span className="tabular-nums">{new Date(ev.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[#261410] leading-snug">
                      {ev.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5B423B] line-clamp-2">
                      {ev.description}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRankingOpen(true)}
            title="Expand operations rail"
            className="hidden md:flex absolute top-3 left-3 z-20 items-center gap-1 rounded-md glass-panel px-2.5 py-1.5 text-xs text-[#261410] hover:border-[#E43D12]/70 hover:text-[#C2310C] transition-all cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
            Corridor panel
          </button>
        )}

        <div className="relative flex-1 min-w-0 h-full">
          {viewMode === '2d' ? (
            <CorridorMap className="w-full h-full" />
          ) : (
            <Highway3DScene
              onReturnToMap={() => setViewMode('2d')}
              className="w-full h-full"
            />
          )}
        </div>

        {selectedSegmentId && (
          <div className="absolute inset-y-0 right-0 z-30 lg:relative lg:z-auto w-full sm:w-[372px] h-full shadow-2xl lg:shadow-none">
            <SegmentDetailsPanel
              onViewIn3D={() => setViewMode('3d')}
              onViewHistory={() => setAdminView('inspections')}
            />
          </div>
        )}
      </div>
    </div>
  );
};
