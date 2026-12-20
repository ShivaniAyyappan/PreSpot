import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RISK_COLORS } from '../../config/riskConfig';
import { buildProactiveAlerts } from '../../features/alerts/alertEngine';
import { formatChainage, getDisplayChainageKm } from '../../features/geospatial/segmentUtils';
import { STATUS_LABELS } from '../../features/inspection/workflow';
import { computeLengthWeightedCorridorIndex } from '../../features/risk/riskEngine';
import { computeCorridorScenarioSensitivity } from '../../features/simulation/scenarioEngine';
import { useAppStore } from '../../stores/useAppStore';

export const RiskAnalysisPage: React.FC = () => {
  const corridor = useAppStore((s) => s.corridor);
  const inspections = useAppStore((s) => s.inspections);
  const alertStatuses = useAppStore((s) => s.alertStatuses);
  const activeScenarioResult = useAppStore((s) => s.activeScenarioResult);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);

  const profileData = useMemo(() => {
    if (!corridor) return [];
    const bins: Array<{
      km: string;
      avgScore: number;
      maxScore: number;
      demoPcu: number;
      demoSpeed: number;
    }> = [];
    const step = 10;
    for (let i = 0; i < corridor.segments.length; i += step) {
      const slice = corridor.segments.slice(i, i + step);
      const valid = slice.filter((s) => s.assessment.overallScore !== null);
      if (valid.length === 0) continue;
      const avg =
        valid.reduce((sum, s) => sum + (s.assessment.overallScore ?? 0), 0) / valid.length;
      const mx = Math.max(...valid.map((s) => s.assessment.overallScore ?? 0));
      const withTel = slice.filter((s) => s.features.simulatedTelemetry);
      const pcu =
        withTel.length > 0
          ? Math.round(
              withTel.reduce(
                (sum, s) => sum + (s.features.simulatedTelemetry?.trafficVolumePcuHr ?? 0),
                0
              ) / withTel.length
            )
          : 0;
      const spd =
        withTel.length > 0
          ? Math.round(
              withTel.reduce(
                (sum, s) => sum + (s.features.simulatedTelemetry?.avgSimulatedSpeedKmh ?? 0),
                0
              ) / withTel.length
            )
          : 0;
      bins.push({
        km: `KM ${getDisplayChainageKm(slice[0]).toFixed(0)}`,
        avgScore: Math.round(avg * 10) / 10,
        maxScore: Math.round(mx * 10) / 10,
        demoPcu: pcu,
        demoSpeed: spd,
      });
    }
    return bins;
  }, [corridor]);

  const distributionData = useMemo(() => {
    if (!corridor) return [];
    const counts = { CRITICAL: 0, HIGH: 0, MODERATE: 0, LOWER: 0, INSUFFICIENT_DATA: 0 };
    corridor.segments.forEach((s) => {
      counts[s.assessment.riskLevel]++;
    });
    return [
      { label: 'Critical (80+)', count: counts.CRITICAL, color: RISK_COLORS.CRITICAL },
      { label: 'High (60–79)', count: counts.HIGH, color: RISK_COLORS.HIGH },
      { label: 'Moderate (40–59)', count: counts.MODERATE, color: RISK_COLORS.MODERATE },
      { label: 'Lower (<40)', count: counts.LOWER, color: RISK_COLORS.LOWER },
      { label: 'Insufficient', count: counts.INSUFFICIENT_DATA, color: RISK_COLORS.INSUFFICIENT_DATA },
    ];
  }, [corridor]);

  const inspectionStatusData = useMemo(() => {
    const map = new Map<string, number>();
    inspections.forEach((i) => {
      const lbl = STATUS_LABELS[i.status] ?? i.status;
      map.set(lbl, (map.get(lbl) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);
  }, [inspections]);

  const topSegments = useMemo(() => {
    if (!corridor) return [];
    return [...corridor.segments]
      .filter((s) => s.assessment.overallScore !== null)
      .sort((a, b) => (b.assessment.overallScore ?? 0) - (a.assessment.overallScore ?? 0))
      .slice(0, 15);
  }, [corridor]);

  const corridorIndex = useMemo(() => {
    if (!corridor) return null;
    return computeLengthWeightedCorridorIndex(
      corridor.segments,
      corridor.metadata.processingDate.slice(0, 10)
    );
  }, [corridor]);

  const averages = useMemo(() => {
    if (!corridor) return { e: 0, s: 0, c: 0, completeness: 0 };
    const valid = corridor.segments.filter((x) => x.assessment.overallScore !== null);
    const n = Math.max(1, valid.length);
    return {
      e: (valid.reduce((a, b) => a + (b.assessment.exposureScore ?? 0), 0) / n) * 100,
      s: (valid.reduce((a, b) => a + (b.assessment.speedPotentialScore ?? 0), 0) / n) * 100,
      c: (valid.reduce((a, b) => a + (b.assessment.conflictPotentialScore ?? 0), 0) / n) * 100,
      completeness:
        (corridor.segments.reduce((a, b) => a + b.assessment.dataCompleteness, 0) /
          Math.max(1, corridor.segments.length)) *
        100,
    };
  }, [corridor]);

  const sensitivityData = useMemo(() => {
    if (!corridor) return [];
    return computeCorridorScenarioSensitivity(corridor.segments);
  }, [corridor]);

  const factorComparisonData = useMemo(() => {
    return topSegments.slice(0, 8).map((s) => ({
      segment: s.id.replace('NH32-', ''),
      Exposure: Math.round((s.assessment.exposureScore ?? 0) * 100),
      Speed: Math.round((s.assessment.speedPotentialScore ?? 0) * 100),
      Conflict: Math.round((s.assessment.conflictPotentialScore ?? 0) * 100),
    }));
  }, [topSegments]);

  const alertBreakdownData = useMemo(() => {
    if (!corridor) return [];
    const alerts = buildProactiveAlerts(
      corridor.segments,
      inspections,
      corridor.metadata.processingDate,
      alertStatuses,
      activeScenarioResult
    );
    return [
      { status: 'Active high risk', count: alerts.filter((a) => a.riskTier === 'HIGH' && a.status !== 'RESOLVED').length, color: RISK_COLORS.CRITICAL },
      { status: 'Active moderate', count: alerts.filter((a) => a.riskTier === 'MODERATE' && a.status !== 'RESOLVED').length, color: RISK_COLORS.MODERATE },
      { status: 'Active low risk', count: alerts.filter((a) => a.riskTier === 'LOW' && a.status !== 'RESOLVED').length, color: RISK_COLORS.LOWER },
      { status: 'Resolved', count: alerts.filter((a) => a.status === 'RESOLVED').length, color: '#E43D12' },
    ];
  }, [corridor, inspections, alertStatuses, activeScenarioResult]);

  if (!corridor || !corridorIndex) return null;

  const tooltipStyle = {
    backgroundColor: '#E1DDD2',
    border: '1px solid #C8C0B0',
    borderRadius: '4px',
    fontSize: 11,
    color: '#261410',
  };

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[#261410]">Corridor risk analysis</h1>
          <p className="mt-1 text-xs text-[#5B423B]">
            {corridor.metadata.corridorName} · {corridorIndex.includedCount} scored segments (
            {corridorIndex.includedLengthKm.toFixed(1)} km included, {corridorIndex.excludedCount} excluded) ·
            Assessed {corridorIndex.assessmentDate}
          </p>
        </div>
        <span className="text-[11px] text-[#745A52]">
          {corridorIndex.methodLabel} · Offline screening build
        </span>
      </div>

      {/* Compact KPI summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: 'Corridor index (len-wt.)',
            value: corridorIndex.index !== null ? corridorIndex.index.toFixed(1) : 'N/A',
            sub: `Simple mean: ${corridorIndex.simpleMean?.toFixed(1) ?? 'N/A'}`,
            color: '#261410',
          },
          { label: 'Mean exposure (E)', value: averages.e.toFixed(1), sub: '0–100 scale', color: '#D6536D' },
          { label: 'Mean speed pot. (S)', value: averages.s.toFixed(1), sub: '0–100 scale', color: '#EFB11D' },
          { label: 'Mean conflict (C)', value: averages.c.toFixed(1), sub: '0–100 scale', color: '#E43D12' },
          { label: 'Data completeness', value: `${averages.completeness.toFixed(0)}%`, sub: 'Input coverage', color: '#2B7A63' },
        ].map((m) => (
          <div key={m.label} className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] px-4 py-3">
            <div className="text-[11px] text-[#5B423B]">{m.label}</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums" style={{ color: m.color }}>
              {m.value}
            </div>
            <div className="mt-0.5 text-[10px] text-[#745A52]">{m.sub}</div>
          </div>
        ))}
      </div>

      {/* Primary analytics grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#261410]">Priority profile along NH 32 (1 km bins)</h2>
            <span className="text-[11px] text-[#5B423B]">Peak vs mean score</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={profileData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="peakGradEarth" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E43D12" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#E43D12" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="avgGradEarth" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E43D12" stopOpacity={0.26} />
                    <stop offset="100%" stopColor="#E43D12" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                <XAxis dataKey="km" tick={{ fill: '#5B423B', fontSize: 10 }} interval={8} />
                <YAxis domain={[0, 100]} tick={{ fill: '#5B423B', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="maxScore" name="Peak score" stroke="#E43D12" fill="url(#peakGradEarth)" strokeWidth={1.7} />
                <Area type="monotone" dataKey="avgScore" name="Mean score" stroke="#E43D12" fill="url(#avgGradEarth)" strokeWidth={1.7} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <h2 className="text-sm font-semibold text-[#261410] mb-3">Risk category distribution</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distributionData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#5B423B', fontSize: 10 }} />
                <YAxis type="category" dataKey="label" width={94} tick={{ fill: '#261410', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Segments" radius={[0, 2, 2, 0]}>
                  {distributionData.map((d) => (
                    <Cell key={d.label} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary analytics grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#261410]">Traffic volume profile (PCU/hr)</h2>
            <span className="text-[11px] text-[#8F6504]">Simulated demo context · excluded from core score</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={profileData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                <XAxis dataKey="km" tick={{ fill: '#5B423B', fontSize: 10 }} interval={8} />
                <YAxis tick={{ fill: '#5B423B', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey="demoPcu" name="Demo PCU/hr" stroke="#8F6504" dot={false} strokeWidth={1.8} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <h2 className="text-sm font-semibold text-[#261410] mb-3">Inspection workflow status</h2>
          {inspectionStatusData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-[#5B423B]">
              No inspections recorded yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inspectionStatusData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#5B423B', fontSize: 10 }} />
                  <YAxis type="category" dataKey="status" width={110} tick={{ fill: '#261410', fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Inspections" fill="#E43D12" radius={[0, 2, 2, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Weather / Surface Sensitivity & Factor Comparison Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold text-[#261410]">Weather &amp; condition sensitivity</h2>
            <span className="text-[10px] text-[#8F6504] whitespace-nowrap">Simulated</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sensitivityData} margin={{ top: 8, right: 8, left: -16, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                <XAxis
                  dataKey="scenario"
                  tick={{ fill: '#5B423B', fontSize: 9 }}
                  interval={0}
                  angle={-22}
                  textAnchor="end"
                  height={44}
                />
                <YAxis domain={[0, 100]} tick={{ fill: '#5B423B', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="avgScore" name="Mean corridor score" radius={[2, 2, 0, 0]}>
                  {sensitivityData.map((d) => (
                    <Cell key={d.id} fill={d.isSimulated ? '#E43D12' : '#E43D12'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold text-[#261410]">Segment-wise E / S / C comparison</h2>
            <span className="text-[10px] text-[#5B423B] whitespace-nowrap">Top 8</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={factorComparisonData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" vertical={false} />
                <XAxis dataKey="segment" tick={{ fill: '#5B423B', fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#5B423B', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 10, color: '#5B423B' }} />
                <Bar dataKey="Exposure" fill="#D6536D" radius={[1, 1, 0, 0]} />
                <Bar dataKey="Speed" fill="#8F6504" radius={[1, 1, 0, 0]} />
                <Bar dataKey="Conflict" fill="#E43D12" radius={[1, 1, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold text-[#261410]">Proactive alert breakdown</h2>
            <button
              type="button"
              onClick={() => setAdminView('alerts')}
              className="text-[11px] text-[#261410] hover:underline cursor-pointer"
            >
              Open queue
            </button>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={alertBreakdownData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DBD5C8" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: '#5B423B', fontSize: 10 }} />
                <YAxis type="category" dataKey="status" width={104} tick={{ fill: '#261410', fontSize: 10 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Alerts" radius={[0, 2, 2, 0]}>
                  {alertBreakdownData.map((d) => (
                    <Cell key={d.status} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top 15 segments table */}
      <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
        <div className="border-b border-[#C8C0B0] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#261410]">Top 15 inspection priority segments</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#C8C0B0] bg-[#E1DDD2] text-[#5B423B]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Segment ID</th>
                <th className="px-4 py-2.5 font-medium">Locality</th>
                <th className="px-4 py-2.5 font-medium text-right">NH 32 chainage</th>
                <th className="px-4 py-2.5 font-medium text-right">Exposure</th>
                <th className="px-4 py-2.5 font-medium text-right">Speed pot.</th>
                <th className="px-4 py-2.5 font-medium text-right">Conflict</th>
                <th className="px-4 py-2.5 font-medium text-right">Score</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DBD5C8]">
              {topSegments.map((seg) => (
                <tr key={seg.id} className="hover:bg-[#FFE4EA]/70 transition-colors">
                  <td className="px-4 py-2.5 font-mono font-medium text-[#261410]">{seg.id}</td>
                  <td className="px-4 py-2.5 text-[#261410]/90">{seg.locality}</td>
                  <td className="px-4 py-2.5 font-mono text-right text-[#261410] tabular-nums">
                    {formatChainage(seg)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-right tabular-nums text-[#AD334D]">
                    {Math.round((seg.assessment.exposureScore ?? 0) * 100)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-right tabular-nums text-[#8F6504]">
                    {Math.round((seg.assessment.speedPotentialScore ?? 0) * 100)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-right tabular-nums text-[#C2310C]">
                    {Math.round((seg.assessment.conflictPotentialScore ?? 0) * 100)}
                  </td>
                  <td
                    className="px-4 py-2.5 font-mono text-right font-semibold tabular-nums"
                    style={{ color: RISK_COLORS[seg.assessment.riskLevel] }}
                  >
                    {seg.assessment.overallScore?.toFixed(1)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        selectSegment(seg.id, true);
                        setAdminView('overview');
                      }}
                      className="text-xs font-medium text-[#261410] hover:underline cursor-pointer"
                    >
                      Locate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
