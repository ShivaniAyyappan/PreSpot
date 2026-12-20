import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bookmark,
  Box,
  CheckCircle2,
  ClipboardPlus,
  CloudRain,
  Droplets,
  Eye,
  Gauge,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Thermometer,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Highway3DScene } from '../../components/highway3d/Highway3DScene';
import { RISK_COLORS, RISK_LABELS } from '../../config/riskConfig';
import { formatChainage, formatCorridorOffset } from '../../features/geospatial/segmentUtils';
import {
  CONGESTION_LABELS,
  DETERIORATION_LABELS,
  DRAINAGE_LABELS,
  RAINFALL_LABELS,
  SCENARIO_PRESETS,
  SURFACE_LABELS,
  TRAFFIC_LABELS,
  VISIBILITY_LABELS,
  evaluateScenario,
  isScenarioBaseline,
  normalizeScenarioConditions,
} from '../../features/simulation/scenarioEngine';
import { useAppStore } from '../../stores/useAppStore';
import type {
  CongestionLevel,
  DrainageCondition,
  RainfallLevel,
  SurfaceCondition,
  SurfaceDeteriorationLevel,
  TrafficSurgeLevel,
  VisibilityLevel,
} from '../../types';

export const RiskScenarioSimulatorPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const scenarioSegmentId = useAppStore((s) => s.scenarioSegmentId);
  const scenarioConditions = useAppStore((s) => s.scenarioConditions);
  const scenarioApplied = useAppStore((s) => s.scenarioApplied);
  const savedScenarios = useAppStore((s) => s.savedScenarios);

  const setScenarioSegment = useAppStore((s) => s.setScenarioSegment);
  const setScenarioConditions = useAppStore((s) => s.setScenarioConditions);
  const applyScenarioToPlatform = useAppStore((s) => s.applyScenarioToPlatform);
  const resetScenario = useAppStore((s) => s.resetScenario);
  const saveCurrentScenario = useAppStore((s) => s.saveCurrentScenario);
  const loadSavedScenario = useAppStore((s) => s.loadSavedScenario);
  const deleteSavedScenario = useAppStore((s) => s.deleteSavedScenario);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const openCreateInspectionModal = useAppStore((s) => s.openCreateInspectionModal);

  const [rightTab, setRightTab] = useState<'3d' | 'chart'>('3d');
  const [scenarioName, setScenarioName] = useState('');

  const topSegments = useMemo(() => {
    if (!corridor) return [];
    return [...corridor.segments]
      .filter((s) => s.assessment.overallScore !== null)
      .sort((a, b) => (b.assessment.overallScore ?? 0) - (a.assessment.overallScore ?? 0))
      .slice(0, 40);
  }, [corridor]);

  const activeSeg = useMemo(() => {
    if (!corridor) return null;
    const id = scenarioSegmentId ?? selectedSegmentId ?? topSegments[0]?.id;
    return corridor.segments.find((s) => s.id === id) ?? topSegments[0] ?? null;
  }, [corridor, scenarioSegmentId, selectedSegmentId, topSegments]);

  const normalized = useMemo(
    () => normalizeScenarioConditions(scenarioConditions),
    [scenarioConditions]
  );

  const result = useMemo(() => {
    if (!activeSeg) return null;
    return evaluateScenario(activeSeg, normalized);
  }, [activeSeg, normalized]);

  const comparisonData = useMemo(() => {
    if (!result) return [];
    return [
      {
        metric: 'Exposure (E)',
        Baseline: Math.round(result.exposureBefore * 100),
        Simulated: Math.round(result.exposureAfter * 100),
      },
      {
        metric: 'Speed pot. (S)',
        Baseline: Math.round(result.speedBefore * 100),
        Simulated: Math.round(result.speedAfter * 100),
      },
      {
        metric: 'Conflict (C)',
        Baseline: Math.round(result.conflictBefore * 100),
        Simulated: Math.round(result.conflictAfter * 100),
      },
      {
        metric: 'Overall score',
        Baseline: Math.round((result.baselineScore ?? 0) * 10) / 10,
        Simulated: Math.round((result.simulatedScore ?? 0) * 10) / 10,
      },
    ];
  }, [result]);

  if (!corridor || !activeSeg || !result) {
    return (
      <div className="flex h-full items-center justify-center bg-[#EBE9E1] p-6 text-xs text-[#5B423B]">
        Corridor dataset is still loading…
      </div>
    );
  }

  const isBaseline = isScenarioBaseline(normalized);
  const baseColor = RISK_COLORS[result.baselineLevel];
  const simColor = RISK_COLORS[result.simulatedLevel];
  const deltaStr =
    result.scoreDelta > 0 ? `+${result.scoreDelta.toFixed(1)}` : result.scoreDelta.toFixed(1);

  const handleSaveScenario = (e: React.FormEvent) => {
    e.preventDefault();
    const defaultLabel = `${result.presetLabel} · ${activeSeg.id}`;
    saveCurrentScenario(scenarioName.trim() || defaultLabel);
    setScenarioName('');
  };

  const tooltipStyle = {
    backgroundColor: '#E1DDD2',
    border: '1px solid #C8C0B0',
    borderRadius: '4px',
    fontSize: 11,
    color: '#261410',
  };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#C8C0B0] pb-4">
        <div>
          <h1 className="text-lg font-semibold text-[#261410]">Risk Scenario Simulator</h1>
          <p className="mt-1 text-xs text-[#5B423B] max-w-2xl">
            Evaluate how simulated rainfall, visibility, temperature, drainage, pavement wear,
            traffic volume, congestion, and heavy-vehicle share shift a segment&apos;s screening score.
            Baseline values come from mapped geography; all adjustments are deterministic simulated
            assumptions (not calibrated predictions).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={resetScenario}
            disabled={isBaseline}
            className="inline-flex items-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#261410] hover:border-[#E43D12] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset baseline
          </button>
          <button
            type="button"
            onClick={() => {
              selectSegment(activeSeg.id, false);
              applyScenarioToPlatform();
              setAdminView('explorer3d');
            }}
            className="inline-flex items-center gap-1.5 rounded bg-[#E43D12] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer whitespace-nowrap"
          >
            <Box className="w-3.5 h-3.5" />
            Open in 3D Digital Twin
          </button>
        </div>
      </div>

      {/* Main split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Target segment, Presets, Expanded Controls */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
            <label htmlFor="sim-segment-select" className="block text-xs font-semibold text-[#261410]">
              Target highway segment
            </label>
            <select
              id="sim-segment-select"
              value={activeSeg.id}
              onChange={(e) => setScenarioSegment(e.target.value)}
              className="w-full rounded border border-[#C8C0B0] bg-[#E1DDD2] px-3 py-2 text-xs text-[#261410]"
            >
              {topSegments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.locality} ({formatChainage(s)} · Score {s.assessment.overallScore?.toFixed(1)})
                </option>
              ))}
            </select>
            <div className="text-[11px] text-[#5B423B] flex items-center justify-between">
              <span>{activeSeg.jurisdiction}</span>
              <span className="font-mono tabular-nums text-[#261410]">
                {formatChainage(activeSeg)} · {formatCorridorOffset(activeSeg)}
              </span>
            </div>
          </div>

          {/* One-click Presets */}
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#261410]">Scenario presets</h2>
              <span className="text-[11px] text-[#8F6504]">Simulated</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SCENARIO_PRESETS.map((preset) => {
                const active = result.presetLabel === preset.label;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setScenarioConditions(preset.conditions, true)}
                    className={`rounded border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#E43D12] bg-[#FFE4EA] text-[#261410]'
                        : 'border-[#C8C0B0] bg-[#E1DDD2] text-[#5B423B] hover:text-[#261410] hover:border-[#E43D12]/60'
                    }`}
                  >
                    <div className="text-[11px] font-medium whitespace-nowrap truncate">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weather & Environment Parameters */}
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#261410]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#C2310C]" />
              <span>Weather, road &amp; traffic assumptions</span>
            </div>

            {/* Rainfall */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <CloudRain className="w-3.5 h-3.5" /> Rainfall
                </span>
                <span className="text-[#261410] font-medium">{RAINFALL_LABELS[normalized.rainfall]}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['NONE', 'MODERATE', 'HEAVY'] as RainfallLevel[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, rainfall: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.rainfall === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'NONE' ? 'Dry' : val === 'MODERATE' ? 'Mod' : 'Heavy'}
                  </button>
                ))}
              </div>
            </div>

            {/* Visibility */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <Eye className="w-3.5 h-3.5" /> Road visibility
                </span>
                <span className="text-[#261410] font-medium">{VISIBILITY_LABELS[normalized.visibility]}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['CLEAR', 'HAZE', 'LOW_FOG'] as VisibilityLevel[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, visibility: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.visibility === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'CLEAR' ? 'Clear' : val === 'HAZE' ? 'Haze' : 'Fog'}
                  </button>
                ))}
              </div>
            </div>

            {/* Temperature */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <Thermometer className="w-3.5 h-3.5" /> Ambient temperature (sim.)
                </span>
                <span className="font-mono text-[#261410] tabular-nums">{normalized.temperatureC}°C</span>
              </div>
              <input
                type="range"
                min={10}
                max={48}
                step={1}
                aria-label="Ambient temperature"
                value={normalized.temperatureC}
                onChange={(e) =>
                  setScenarioConditions({ ...normalized, temperatureC: Number(e.target.value) }, true)
                }
                className="w-full accent-[#E43D12] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[#745A52]">
                <span>10°C (mist)</span>
                <span>30°C baseline</span>
                <span>48°C (heat stress)</span>
              </div>
            </div>

            {/* Drainage */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <Droplets className="w-3.5 h-3.5" /> Drainage condition
                </span>
                <span className="text-[#261410] font-medium">{DRAINAGE_LABELS[normalized.drainageCondition]}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['GOOD', 'PARTIAL', 'POOR'] as DrainageCondition[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, drainageCondition: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.drainageCondition === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'GOOD' ? 'Good' : val === 'PARTIAL' ? 'Silted' : 'Poor'}
                  </button>
                ))}
              </div>
            </div>

            {/* Surface & Deterioration */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <AlertTriangle className="w-3.5 h-3.5" /> Road surface
                </span>
                <span className="text-[#261410] font-medium">{SURFACE_LABELS[normalized.surface]}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['GOOD', 'WORN', 'DAMAGED_WET'] as SurfaceCondition[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, surface: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.surface === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'GOOD' ? 'Sound' : val === 'WORN' ? 'Worn' : 'Poor'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#5B423B]">Surface deterioration</span>
                <span className="text-[#261410] font-medium">
                  {DETERIORATION_LABELS[normalized.surfaceDeterioration]}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['LOW', 'MODERATE', 'HIGH'] as SurfaceDeteriorationLevel[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      setScenarioConditions({ ...normalized, surfaceDeterioration: val }, true)
                    }
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.surfaceDeterioration === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'LOW' ? 'Low' : val === 'MODERATE' ? 'Mod' : 'High'}
                  </button>
                ))}
              </div>
            </div>

            {/* Traffic Volume & Congestion */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <Gauge className="w-3.5 h-3.5" /> Traffic volume
                </span>
                <span className="text-[#261410] font-medium">{TRAFFIC_LABELS[normalized.trafficSurge]}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['NORMAL', 'ELEVATED', 'CONGESTED'] as TrafficSurgeLevel[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, trafficSurge: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.trafficSurge === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'NORMAL' ? 'Normal' : val === 'ELEVATED' ? '+30%' : '+65%'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#5B423B]">Congestion level</span>
                <span className="text-[#261410] font-medium">
                  {CONGESTION_LABELS[normalized.congestionLevel]}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                {(['FREE_FLOW', 'MODERATE', 'HEAVY'] as CongestionLevel[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setScenarioConditions({ ...normalized, congestionLevel: val }, true)}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      normalized.congestionLevel === val
                        ? 'bg-[#E43D12] text-[#FFFFFF]'
                        : 'text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {val === 'FREE_FLOW' ? 'Free' : val === 'MODERATE' ? 'Mod' : 'Heavy'}
                  </button>
                ))}
              </div>
            </div>

            {/* Heavy vehicle proportion */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5B423B]">
                  <Truck className="w-3.5 h-3.5" /> Heavy vehicle share (sim.)
                </span>
                <span className="font-mono text-[#261410] tabular-nums">{normalized.heavyVehiclePct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={2}
                aria-label="Heavy vehicle proportion"
                value={normalized.heavyVehiclePct}
                onChange={(e) =>
                  setScenarioConditions({ ...normalized, heavyVehiclePct: Number(e.target.value) }, true)
                }
                className="w-full accent-[#E43D12] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[#745A52]">
                <span>0%</span>
                <span>22% baseline</span>
                <span>60%</span>
              </div>
            </div>

            {/* Save Scenario form */}
            <form onSubmit={handleSaveScenario} className="border-t border-[#C8C0B0] pt-3 space-y-2">
              <label htmlFor="save-scen-name" className="block text-[11px] font-medium text-[#261410]">
                Save current scenario snapshot
              </label>
              <div className="flex gap-2">
                <input
                  id="save-scen-name"
                  type="text"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={`${result.presetLabel} · ${activeSeg.id}`}
                  className="flex-1 min-w-0 rounded border border-[#C8C0B0] bg-[#E1DDD2] px-2.5 py-1.5 text-xs text-[#261410] placeholder-[#745A52]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded bg-[#E43D12] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer shrink-0"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </form>

            <p className="text-[11px] text-[#745A52] leading-relaxed border-t border-[#C8C0B0] pt-3">
              {result.disclaimer}
            </p>
          </div>
        </div>

        {/* Right: Score comparison + Live 3D/Chart + Factor Deltas */}
        <div className="xl:col-span-8 space-y-4">
          {/* Before -> After Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
              <div className="text-[11px] text-[#5B423B]">Baseline core score (measured geo)</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold tabular-nums" style={{ color: baseColor }}>
                  {result.baselineScore?.toFixed(1) ?? 'N/A'}
                </span>
                <span className="text-xs text-[#5B423B]">/ 100</span>
              </div>
              <div className="mt-1 text-[11px] font-medium" style={{ color: baseColor }}>
                {RISK_LABELS[result.baselineLevel]}
              </div>
            </div>

            <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
              <div className="text-[11px] text-[#8F6504]">
                {isBaseline ? 'Simulated scenario (inactive)' : `Simulated: ${result.presetLabel}`}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold tabular-nums" style={{ color: simColor }}>
                  {result.simulatedScore?.toFixed(1) ?? 'N/A'}
                </span>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    result.scoreDelta > 0 ? 'text-[#C2310C]' : 'text-[#2B7A63]'
                  }`}
                >
                  {result.scoreDelta !== 0 ? `(${deltaStr} pts)` : '(0.0)'}
                </span>
              </div>
              <div className="mt-1 text-[11px] font-medium" style={{ color: simColor }}>
                {RISK_LABELS[result.simulatedLevel]}
                {result.baselineLevel !== result.simulatedLevel && (
                  <span className="ml-1.5 text-[#261410]">
                    {result.scoreDelta > 0 ? '↑ escalated' : '↓ reduced'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4 flex flex-col justify-between">
              <div className="text-[11px] text-[#5B423B]">Synchronized alert &amp; workflow</div>
              <div className="mt-1 text-xs text-[#261410]">
                {scenarioApplied && !isBaseline
                  ? `Active simulated alert ALT-SIM-${activeSeg.id}`
                  : 'No simulated alert active'}
              </div>
              <div className="mt-2 flex items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAdminView('alerts')}
                  className="inline-flex items-center gap-1 font-medium text-[#261410] hover:underline cursor-pointer"
                >
                  View Alerts <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => openCreateInspectionModal(activeSeg.id)}
                  className="inline-flex items-center gap-1 font-medium text-[#261410] hover:underline cursor-pointer"
                >
                  <ClipboardPlus className="w-3 h-3" /> Assign inspection
                </button>
              </div>
            </div>
          </div>

          {/* Interactive 3D Digital Twin / Sub-score Comparison Chart */}
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#C8C0B0] px-4 py-2.5">
              <div className="text-xs font-semibold text-[#261410]">
                {rightTab === '3d'
                  ? `Live 3D highway preview · ${activeSeg.id} (${activeSeg.locality} · ${formatChainage(activeSeg)})`
                  : `Baseline vs simulated E / S / C comparison · ${activeSeg.id}`}
              </div>
              <div className="flex items-center gap-1 rounded border border-[#C8C0B0] bg-[#E1DDD2] p-0.5">
                <button
                  type="button"
                  onClick={() => setRightTab('3d')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    rightTab === '3d' ? 'bg-[#E43D12] text-[#FFFFFF]' : 'text-[#5B423B] hover:text-[#261410]'
                  }`}
                >
                  <Box className="w-3 h-3" /> 3D Twin
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('chart')}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    rightTab === 'chart' ? 'bg-[#E43D12] text-[#FFFFFF]' : 'text-[#5B423B] hover:text-[#261410]'
                  }`}
                >
                  <BarChart3 className="w-3 h-3" /> Factor chart
                </button>
              </div>
            </div>
            <div className="h-[340px] w-full">
              {rightTab === '3d' ? (
                <Highway3DScene className="w-full h-full" />
              ) : (
                <div className="h-full w-full p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                      <XAxis dataKey="metric" tick={{ fill: '#261410', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#5B423B', fontSize: 10 }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 11, color: '#5B423B' }} />
                      <Bar dataKey="Baseline" fill="#E43D12" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="Simulated" fill="#E43D12" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Factor-by-factor explanation table */}
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#C8C0B0] px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#261410]">
                What changed the score? (Factor-by-factor breakdown)
              </h2>
              <span className="font-mono text-[11px] text-[#5B423B]">
                100 × (0.70·E·S + 0.30·C)
              </span>
            </div>
            {result.factorDeltas.length === 0 ? (
              <div className="px-4 py-5 text-xs text-[#5B423B]">
                Baseline dry conditions are active. Select a preset or adjust weather, drainage,
                surface, or traffic parameters to inspect each applied modifier.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#C8C0B0] bg-[#E1DDD2] text-[#5B423B]">
                    <tr>
                      <th className="px-4 py-2 font-medium">Simulated input</th>
                      <th className="px-4 py-2 font-medium">Applied modifier</th>
                      <th className="px-4 py-2 font-medium">Why it matters</th>
                      <th className="px-4 py-2 font-medium text-right">Origin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DBD5C8]">
                    {result.factorDeltas.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-2.5 font-medium text-[#261410] whitespace-nowrap">
                          {d.label}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#8F6504] whitespace-nowrap tabular-nums">
                          {d.parameterValue}
                        </td>
                        <td className="px-4 py-2.5 text-[#5B423B]">{d.explanation}</td>
                        <td className="px-4 py-2.5 text-right text-[11px] text-[#8F6504] whitespace-nowrap">
                          Simulated
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Saved Scenarios Comparison Panel */}
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#C8C0B0] px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#261410]">
                Saved scenarios &amp; side-by-side comparison ({savedScenarios.length})
              </h2>
              <span className="text-[11px] text-[#745A52]">Stored locally in browser</span>
            </div>
            {savedScenarios.length === 0 ? (
              <div className="px-4 py-4 text-xs text-[#5B423B]">
                No saved scenarios yet. Adjust parameters on the left and click Save to compare
                multiple what-if runs side by side.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#C8C0B0] bg-[#E1DDD2] text-[#5B423B]">
                    <tr>
                      <th className="px-4 py-2 font-medium">Scenario name</th>
                      <th className="px-3 py-2 font-medium">Segment</th>
                      <th className="px-3 py-2 font-medium text-right">Baseline</th>
                      <th className="px-3 py-2 font-medium text-right">Simulated</th>
                      <th className="px-3 py-2 font-medium text-right">Delta</th>
                      <th className="px-4 py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DBD5C8]">
                    {savedScenarios.map((sc) => (
                      <tr key={sc.id} className="hover:bg-[#FFE4EA]/60">
                        <td className="px-4 py-2.5 text-[#261410]">
                          <div className="font-medium">{sc.name}</div>
                          <div className="text-[10px] text-[#745A52]">
                            {new Date(sc.savedAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#261410] whitespace-nowrap">
                          {sc.segmentId} · {sc.chainageLabel}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[#5B423B] tabular-nums">
                          {sc.baselineScore?.toFixed(1) ?? 'N/A'}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums"
                          style={{ color: RISK_COLORS[sc.simulatedLevel] }}
                        >
                          {sc.simulatedScore?.toFixed(1) ?? 'N/A'}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            sc.scoreDelta > 0 ? 'text-[#C2310C]' : 'text-[#2B7A63]'
                          }`}
                        >
                          {sc.scoreDelta > 0 ? `+${sc.scoreDelta.toFixed(1)}` : sc.scoreDelta.toFixed(1)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => loadSavedScenario(sc.id)}
                            className="text-[11px] font-medium text-[#261410] hover:underline cursor-pointer"
                          >
                            Reopen
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedScenario(sc.id)}
                            aria-label={`Delete ${sc.name}`}
                            className="inline-flex items-center text-[#745A52] hover:text-[#C2310C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Decision-Support Recommendations Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#261410] inline-flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#C2310C]" />
            Evidence-Based Operator Recommendations
          </h2>
          <span className="text-[11px] text-[#5B423B]">
            Advisory only — never auto-prescribes closures or marks actions complete without operator verification.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {result.recommendations.map((rec) => {
            const pColor =
              rec.priority === 'CRITICAL'
                ? '#E43D12'
                : rec.priority === 'HIGH'
                  ? '#D6536D'
                  : rec.priority === 'MEDIUM'
                    ? '#EFB11D'
                    : '#2B7A63';
            return (
              <div
                key={rec.id}
                className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium" style={{ color: pColor }}>
                      {rec.priority} priority
                      <span className="text-[#5B423B]"> · {rec.segmentId ?? activeSeg.id}</span>
                      {rec.isSimulatedContext ? (
                        <span className="text-[#8F6504]"> · Simulated condition</span>
                      ) : (
                        <span className="text-[#745A52]"> · Geographical baseline</span>
                      )}
                    </div>
                    <h3 className="mt-0.5 text-sm font-semibold text-[#261410]">
                      {rec.identifiedRisk ?? rec.problem}
                    </h3>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[#5B423B]">Supporting evidence: </span>
                    <span className="text-[#261410]/90">
                      {(rec.supportingEvidence ?? rec.contributingConditions).join(' · ')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5B423B]">Recommended action: </span>
                    <span className="text-[#261410]">{rec.recommendedAction}</span>
                  </div>
                  <div>
                    <span className="text-[#5B423B]">Reason: </span>
                    <span className="text-[#5B423B]">{rec.reason}</span>
                  </div>
                </div>

                <div className="border-t border-[#C8C0B0] pt-2.5 mt-auto space-y-1.5">
                  <div className="text-[11px] font-medium text-[#261410]">
                    Verification step
                  </div>
                  {rec.verificationStep && (
                    <p className="text-[11px] text-[#261410]">{rec.verificationStep}</p>
                  )}
                  <ul className="space-y-1">
                    {rec.verifyChecklist.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-[11px] text-[#5B423B]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2B7A63] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
