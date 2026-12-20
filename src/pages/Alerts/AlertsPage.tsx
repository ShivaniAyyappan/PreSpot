import React, { useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ClipboardPlus,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { RISK_COLORS, RISK_LABELS } from '../../config/riskConfig';
import { buildProactiveAlerts } from '../../features/alerts/alertEngine';
import { useAppStore } from '../../stores/useAppStore';
import type { AlertStatus, RiskAlert } from '../../types';

type AlertFilter = 'ALL' | 'HIGH' | 'MODERATE' | 'LOW' | 'ACTIVE' | 'RESOLVED';

export const AlertsPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);
  const inspections = useAppStore((s) => s.inspections);
  const alertStatuses = useAppStore((s) => s.alertStatuses);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);

  const setAlertStatus = useAppStore((s) => s.setAlertStatus);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const setScenarioSegment = useAppStore((s) => s.setScenarioSegment);
  const openCreateInspectionModal = useAppStore((s) => s.openCreateInspectionModal);

  const [filter, setFilter] = useState<AlertFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);

  const alerts = useMemo(() => {
    if (!corridor) return [];
    return buildProactiveAlerts(
      corridor.segments,
      inspections,
      corridor.metadata.processingDate,
      alertStatuses,
      activeScenarioResult
    );
  }, [corridor, inspections, alertStatuses, activeScenarioResult]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (filter === 'HIGH' && a.riskTier !== 'HIGH') return false;
      if (filter === 'MODERATE' && a.riskTier !== 'MODERATE') return false;
      if (filter === 'LOW' && a.riskTier !== 'LOW') return false;
      if (filter === 'ACTIVE' && a.status === 'RESOLVED') return false;
      if (filter === 'RESOLVED' && a.status !== 'RESOLVED') return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.segmentId.toLowerCase().includes(q) ||
        a.locality.toLowerCase().includes(q) ||
        a.recommendedAction.toLowerCase().includes(q)
      );
    });
  }, [alerts, filter, search]);

  const counts = useMemo(() => {
    return {
      all: alerts.length,
      active: alerts.filter((a) => a.status !== 'RESOLVED').length,
      high: alerts.filter((a) => a.riskTier === 'HIGH').length,
      moderate: alerts.filter((a) => a.riskTier === 'MODERATE').length,
      low: alerts.filter((a) => a.riskTier === 'LOW').length,
      resolved: alerts.filter((a) => a.status === 'RESOLVED').length,
      simulated: alerts.filter((a) => a.origin === 'SCENARIO_SIMULATION').length,
    };
  }, [alerts]);

  const selectedAlert: RiskAlert | null =
    filtered.find((a) => a.id === selectedAlertId) ?? filtered[0] ?? null;

  const statusColor = (status: AlertStatus) =>
    status === 'ACTIVE' ? '#E43D12' : status === 'ACKNOWLEDGED' ? '#EFB11D' : '#2B7A63';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#EBE9E1]">
      {/* Header & Summary */}
      <div className="shrink-0 border-b border-[#C8C0B0] bg-[#F5F3EC] px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-[#261410]">Proactive Risk Alerts</h1>
            <p className="mt-0.5 text-xs text-[#5B423B]">
              Generated from corridor geospatial screening, active inspections, and simulated scenario
              runs. Not connected to live highway sensors.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-[#5B423B]">Active </span>
              <span className="font-mono font-semibold text-[#C2310C] tabular-nums">{counts.active}</span>
            </div>
            <div>
              <span className="text-[#5B423B]">High risk </span>
              <span className="font-mono font-semibold text-[#AD334D] tabular-nums">{counts.high}</span>
            </div>
            <div>
              <span className="text-[#5B423B]">Resolved </span>
              <span className="font-mono font-semibold text-[#2B7A63] tabular-nums">{counts.resolved}</span>
            </div>
            {counts.simulated > 0 && (
              <div>
                <span className="text-[#8F6504]">Simulated active: </span>
                <span className="font-mono font-semibold text-[#8F6504] tabular-nums">{counts.simulated}</span>
              </div>
            )}
          </div>
        </div>

        {/* Filter bar + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded border border-[#C8C0B0] bg-[#FFFFFF] p-0.5">
            {(
              [
                { id: 'ALL', label: `All (${counts.all})` },
                { id: 'HIGH', label: `High risk (${counts.high})` },
                { id: 'MODERATE', label: `Moderate (${counts.moderate})` },
                { id: 'LOW', label: `Low risk (${counts.low})` },
                { id: 'ACTIVE', label: `Active (${counts.active})` },
                { id: 'RESOLVED', label: `Resolved (${counts.resolved})` },
              ] as Array<{ id: AlertFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  filter === f.id
                    ? 'bg-[#E43D12] text-[#FFFFFF]'
                    : 'text-[#5B423B] hover:text-[#261410]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5B423B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alert ID, segment, town…"
              className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] pl-8 pr-2.5 py-1.5 text-xs text-[#261410] placeholder-[#745A52]"
            />
          </div>
        </div>
      </div>

      {/* Main Split: Alert Queue + Alert Detail Panel */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex h-full items-center justify-center p-8 text-xs text-[#5B423B]">
              No alerts match the selected filter criteria.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#C8C0B0] bg-[#F5F3EC] text-[#5B423B]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Alert ID</th>
                  <th className="px-4 py-2.5 font-medium">Segment</th>
                  <th className="px-4 py-2.5 font-medium">Priority</th>
                  <th className="px-4 py-2.5 font-medium">Classification</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Contributing factors</th>
                  <th className="px-4 py-2.5 font-medium text-right">Score</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell text-right">Detected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBD5C8]">
                {filtered.map((a) => {
                  const selected = selectedAlert?.id === a.id;
                  const rColor = RISK_COLORS[a.riskLevel];
                  return (
                    <tr
                      key={a.id}
                      onClick={() => setSelectedAlertId(a.id)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#FFFFFF]' : 'hover:bg-[#E8ECE7]'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-medium text-[#261410] whitespace-nowrap">
                        <div>{a.id}</div>
                        <div className={`text-[10px] font-sans ${a.origin === 'SCENARIO_SIMULATION' ? 'text-[#8F6504]' : 'text-[#5B423B]'}`}>
                          {a.originLabel}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-[#C2310C]">{a.segmentId}</div>
                        <div className="text-[11px] text-[#5B423B]">{a.locality}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] font-medium" style={{ color: rColor }}>
                        {a.riskLevel === 'CRITICAL'
                          ? 'P1 · Critical'
                          : a.riskLevel === 'HIGH'
                            ? 'P2 · High'
                            : a.riskLevel === 'MODERATE'
                              ? 'P3 · Medium'
                              : 'P4 · Low'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium" style={{ color: rColor }}>
                        {RISK_LABELS[a.riskLevel]}
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell text-[#5B423B] max-w-[260px] truncate">
                        {a.contributingFactors.join(' · ')}
                      </td>
                      <td className="px-4 py-3 font-mono text-right font-semibold tabular-nums" style={{ color: rColor }}>
                        {a.riskScore?.toFixed(1) ?? 'N/A'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] font-medium" style={{ color: statusColor(a.status) }}>
                        {a.status}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-right font-mono text-[11px] text-[#5B423B] tabular-nums whitespace-nowrap">
                        {a.detectedAt.slice(0, 10)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Right Detail Panel */}
        {selectedAlert && (
          <aside className="hidden md:flex w-[360px] shrink-0 flex-col border-l border-[#C8C0B0] bg-[#F5F3EC] overflow-y-auto">
            <div className="border-b border-[#C8C0B0] p-5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-mono text-[#5B423B]">{selectedAlert.id}</span>
                <span className="font-medium" style={{ color: statusColor(selectedAlert.status) }}>
                  {selectedAlert.status}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-mono text-base font-semibold text-[#261410]">
                  {selectedAlert.segmentId}
                </h2>
                <span
                  className="font-mono text-lg font-semibold tabular-nums"
                  style={{ color: RISK_COLORS[selectedAlert.riskLevel] }}
                >
                  {selectedAlert.riskScore?.toFixed(1) ?? 'N/A'} / 100
                </span>
              </div>
              <div className="text-xs text-[#5B423B]">
                {selectedAlert.locality} · KM {selectedAlert.corridorKm.toFixed(1)} ·{' '}
                {RISK_LABELS[selectedAlert.riskLevel]}
              </div>
              <div className={`text-[11px] ${selectedAlert.origin === 'SCENARIO_SIMULATION' ? 'text-[#8F6504]' : 'text-[#5B423B]'}`}>
                Source: {selectedAlert.originLabel}
              </div>
            </div>

            <div className="border-b border-[#C8C0B0] p-5 space-y-2">
              <h3 className="text-xs font-semibold text-[#261410]">Detected contributing factors</h3>
              <ul className="space-y-1.5">
                {selectedAlert.contributingFactors.map((f) => (
                  <li key={f} className="text-xs text-[#261410] leading-snug">
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-b border-[#C8C0B0] p-5 space-y-2">
              <h3 className="text-xs font-semibold text-[#261410]">Recommended operator action</h3>
              <p className="text-xs text-[#261410] leading-relaxed">
                {selectedAlert.recommendedAction}
              </p>
              <p className="text-[11px] text-[#5B423B] leading-relaxed">
                Rationale: prioritised at{' '}
                <span className="font-mono text-[#261410]">
                  {selectedAlert.riskScore?.toFixed(1) ?? 'N/A'}/100
                </span>{' '}
                based on {selectedAlert.contributingFactors.slice(0, 2).join(' and ').toLowerCase()}.
              </p>
              <div className="text-[11px] text-[#5B423B] pt-1">
                Detected: <span className="font-mono tabular-nums">{selectedAlert.detectedAt.slice(0, 19).replace('T', ' ')}</span>
              </div>
            </div>

            {/* Alert Status Actions */}
            <div className="border-b border-[#C8C0B0] p-5 space-y-2">
              <h3 className="text-xs font-semibold text-[#261410]">Update alert status</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {(['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'] as AlertStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAlertStatus(selectedAlert.id, st)}
                    className={`inline-flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      selectedAlert.status === st
                        ? 'border-[#E43D12] bg-[#FFE4EA] text-[#261410]'
                        : 'border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B] hover:text-[#261410]'
                    }`}
                  >
                    {st === 'RESOLVED' && <CheckCircle2 className="w-3 h-3 text-[#2B7A63]" />}
                    {st === 'ACTIVE' ? 'Active' : st === 'ACKNOWLEDGED' ? 'Ack' : 'Resolved'}
                  </button>
                ))}
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="mt-auto p-4 space-y-2 bg-[#EBE9E1]">
              <button
                type="button"
                onClick={() => {
                  selectSegment(selectedAlert.segmentId, true);
                  setAdminView('overview');
                }}
                className="flex w-full items-center justify-center gap-2 rounded bg-[#E43D12] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" />
                Locate segment on 2D Map
              </button>
              <button
                type="button"
                onClick={() => {
                  selectSegment(selectedAlert.segmentId, false);
                  setAdminView('explorer3d');
                }}
                className="flex w-full items-center justify-center gap-2 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer"
              >
                <Box className="w-3.5 h-3.5 text-[#C2310C]" />
                Inspect in 3D Digital Twin
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setScenarioSegment(selectedAlert.segmentId);
                    setAdminView('scenario');
                  }}
                  className="flex items-center justify-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] hover:border-[#8F6504] cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#8F6504]" />
                  Simulate
                </button>
                <button
                  type="button"
                  onClick={() => openCreateInspectionModal(selectedAlert.segmentId)}
                  className="flex items-center justify-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] hover:border-[#E43D12] cursor-pointer"
                >
                  <ClipboardPlus className="w-3.5 h-3.5 text-[#C2310C]" />
                  Inspect
                </button>
              </div>
              <button
                type="button"
                onClick={() => setAdminView('actions')}
                className="flex w-full items-center justify-center rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-1.5 text-[11px] text-[#5B423B] hover:border-[#E43D12] hover:text-[#261410] cursor-pointer"
              >
                Open Corrective Actions Queue
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
