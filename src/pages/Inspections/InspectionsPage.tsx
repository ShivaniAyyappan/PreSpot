import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { STATUS_LABELS } from '../../features/inspection/workflow';
import { useAppStore } from '../../stores/useAppStore';
import type { InspectionStatus } from '../../types';

export const InspectionsPage: React.FC = () => {
  const inspections = useAppStore((s) => s.inspections);
  const reports = useAppStore((s) => s.reports);
  const photos = useAppStore((s) => s.photos);
  const corridor = useAppStore((s) => s.corridor);

  const openCreateInspectionModal = useAppStore((s) => s.openCreateInspectionModal);
  const transitionInspection = useAppStore((s) => s.transitionInspection);
  const createCorrectiveAction = useAppStore((s) => s.createCorrectiveAction);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InspectionStatus>('ALL');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [actionDesc, setActionDesc] = useState('');
  const [actionDept, setActionDept] = useState('Highway Maintenance Contractor (Sample Unit)');
  const [actionDue, setActionDue] = useState(
    new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10)
  );
  const [showActionForm, setShowActionForm] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inspections.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      if (!q) return true;
      return (
        i.id.toLowerCase().includes(q) ||
        i.segmentId.toLowerCase().includes(q) ||
        i.locality.toLowerCase().includes(q) ||
        (i.assignedOfficerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [inspections, query, statusFilter]);

  const active = inspections.find((i) => i.id === activeId) ?? null;
  const activeReport = active?.reportId ? reports.find((r) => r.id === active.reportId) ?? null : null;
  const activePhotos = active ? photos.filter((p) => p.inspectionId === active.id) : [];

  const handleNewRequest = () => {
    const fallbackSeg =
      corridor?.segments.find((s) => s.assessment.riskLevel === 'CRITICAL')?.id ??
      corridor?.segments[0]?.id ??
      null;
    if (fallbackSeg) openCreateInspectionModal(fallbackSeg);
  };

  return (
    <div className="flex h-full overflow-hidden bg-[#EBE9E1]">
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl font-semibold text-[#261410]">Inspections & report review</h1>
            <p className="mt-0.5 text-xs text-[#5B423B]">
              {inspections.length} total case(s) · Stored locally in browser IndexedDB and shared
              with Field Officer view.
            </p>
          </div>
          <button
            type="button"
            onClick={handleNewRequest}
            className="inline-flex items-center gap-2 rounded bg-[#E43D12] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] transition-colors cursor-pointer"
          >
            <ClipboardPlus className="w-3.5 h-3.5" />
            New inspection
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-2.5 mb-4">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5B423B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, segment, locality or officer…"
              className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] pl-8 pr-3 py-1.5 text-xs text-[#261410]"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InspectionStatus)}
            className="rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#261410]"
          >
            <option value="ALL">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto rounded-lg border border-[#C8C0B0] bg-[#FFFFFF]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5B423B]">
              No inspections match the active filter.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#C8C0B0] bg-[#F5F3EC] text-[#5B423B]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Inspection ID</th>
                  <th className="px-4 py-2.5 font-medium">Segment</th>
                  <th className="px-4 py-2.5 font-medium">Priority</th>
                  <th className="px-4 py-2.5 font-medium">Officer</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBD5C8]">
                {filtered.map((insp) => {
                  const isActive = insp.id === activeId;
                  return (
                    <tr
                      key={insp.id}
                      onClick={() => {
                        setActiveId(insp.id);
                        setShowActionForm(false);
                        setReviewNote('');
                      }}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-[#FFE4EA]' : 'hover:bg-[#FFE4EA]/60'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-medium text-[#261410]">{insp.id}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[#261410]">{insp.segmentId}</div>
                        <div className="text-[11px] text-[#5B423B] truncate max-w-[200px]">
                          {insp.locality}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#261410]">{insp.priority}</td>
                      <td className="px-4 py-3 text-[#261410]">
                        {insp.assignedOfficerName ?? 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-[#C2310C] font-medium">
                        {STATUS_LABELS[insp.status]}
                      </td>
                      <td className="px-4 py-3 font-mono text-right text-[#5B423B] tabular-nums">
                        {insp.dueDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right Inspection Review Drawer */}
      {active && (
        <aside className="w-full sm:w-[420px] shrink-0 border-l border-[#C8C0B0] bg-[#F5F3EC] overflow-y-auto p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[#C8C0B0] pb-3">
            <div>
              <div className="text-[11px] text-[#C2310C] font-medium">
                {STATUS_LABELS[active.status]}
              </div>
              <h2 className="mt-0.5 font-mono text-base font-semibold text-[#261410]">
                {active.id}
              </h2>
              <p className="text-xs text-[#5B423B]">
                {active.segmentId} · {active.locality}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveId(null)}
              className="rounded p-1 text-[#5B423B] hover:text-[#261410] cursor-pointer"
              aria-label="Close review drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Assigned officer</span>
              <span className="text-[#261410]">{active.assignedOfficerName ?? 'Unassigned'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Risk score snapshot</span>
              <span className="font-mono text-[#261410] tabular-nums">
                {active.riskScoreSnapshot !== null ? `${active.riskScoreSnapshot.toFixed(1)} / 100` : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B423B]">Deadline</span>
              <span className="font-mono text-[#261410]">{active.dueDate}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                selectSegment(active.segmentId, true);
                setAdminView('overview');
              }}
              className="text-[11px] text-[#C2310C] hover:underline cursor-pointer"
            >
              View segment on corridor map
            </button>
          </div>

          <div className="rounded border border-[#C8C0B0] bg-[#FFFFFF] p-3 text-xs">
            <div className="font-medium text-[#261410] mb-1">Instructions</div>
            <p className="text-[#5B423B] leading-relaxed">{active.instructions}</p>
          </div>

          {/* Location Verification Status */}
          {active.locationVerification && (
            <div className="rounded border border-[#C8C0B0] bg-[#FFFFFF] p-3 text-xs space-y-1">
              <div className="font-medium text-[#261410]">Location verification</div>
              <div
                className={
                  active.locationVerification.status === 'VERIFIED_REAL_GPS'
                    ? 'text-[#2B7A63] font-medium'
                    : 'text-[#8F6504] font-medium'
                }
              >
                {active.locationVerification.status === 'VERIFIED_REAL_GPS'
                  ? 'Verified real browser GPS'
                  : active.locationVerification.status === 'DEMO_SIMULATED'
                    ? 'Demonstration simulated GPS (not real verified position)'
                    : 'Exception / Not verified'}
              </div>
              {active.locationVerification.distanceToSegmentM !== null && (
                <div className="text-[#5B423B] font-mono tabular-nums">
                  Distance: {active.locationVerification.distanceToSegmentM} m · Accuracy: ±
                  {active.locationVerification.accuracyM ?? '?'} m
                </div>
              )}
              {active.locationVerification.exceptionReason && (
                <div className="text-[#8F6504] text-[11px]">
                  Exception: {active.locationVerification.exceptionReason}
                </div>
              )}
            </div>
          )}

          {/* Submitted Field Report */}
          {activeReport && (
            <div className="rounded border border-[#C8C0B0] bg-[#FFFFFF] p-3.5 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="font-semibold text-[#261410]">Field report ({activeReport.id})</span>
                <span className="text-[#AD334D] font-medium">{activeReport.severityAssessment}</span>
              </div>
              <div className="text-[#261410] font-medium">{activeReport.observedIssue}</div>
              <p className="text-[#5B423B] leading-relaxed">{activeReport.detailedObservations}</p>
              <div className="text-[#261410]">
                <span className="text-[#5B423B]">Recommended: </span>
                {activeReport.recommendedMeasure}
              </div>
            </div>
          )}

          {/* Uploaded Photo Evidence */}
          {activePhotos.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#261410]">
                Evidence photos ({activePhotos.length})
              </div>
              <div className="grid grid-cols-2 gap-2">
                {activePhotos.map((p) => (
                  <div key={p.id} className="rounded border border-[#C8C0B0] bg-[#FFFFFF] overflow-hidden">
                    <img
                      src={p.dataUrl}
                      alt={p.caption || p.fileName}
                      className="h-24 w-full object-cover"
                    />
                    <div className="p-1.5 text-[10px] text-[#5B423B]">
                      <div className="truncate text-[#261410]">{p.caption || p.fileName}</div>
                      <div>{p.captureMethod === 'CAMERA_CAPTURE' ? 'Camera' : 'Uploaded file'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Admin Review Actions */}
          {(active.status === 'SUBMITTED' || active.status === 'UNDER_REVIEW') && (
            <div className="space-y-2.5 border-t border-[#C8C0B0] pt-3">
              <label className="block text-xs font-medium text-[#261410]">Review note</label>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Enter review findings, clarification request, or justification…"
                className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#261410]"
              />
              {active.status === 'SUBMITTED' ? (
                <button
                  type="button"
                  onClick={() =>
                    transitionInspection(
                      active.id,
                      'UNDER_REVIEW',
                      reviewNote || 'Opened for administrator review.'
                    )
                  }
                  className="w-full rounded bg-[#E43D12] py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer"
                >
                  Begin review
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      transitionInspection(
                        active.id,
                        'APPROVED',
                        reviewNote || 'Report verified and approved.'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded bg-[#E43D12] py-2 text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      transitionInspection(
                        active.id,
                        'CHANGES_REQUESTED',
                        reviewNote || 'Returned for additional detail.'
                      )
                    }
                    className="rounded border border-[#8F6504]/50 bg-[#EFB11D]/10 py-2 text-xs font-medium text-[#8F6504] cursor-pointer"
                  >
                    Request info
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      transitionInspection(
                        active.id,
                        'REINSPECTION_REQUIRED',
                        reviewNote || 'Reinspection requested.'
                      )
                    }
                    className="rounded border border-[#D6536D]/50 bg-[#D6536D]/10 py-2 text-xs font-medium text-[#AD334D] cursor-pointer"
                  >
                    Reinspect
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowActionForm(true)}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[#E43D12]/50 bg-[#FFA2B6]/10 py-2 text-xs font-medium text-[#C2310C] cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" /> Action
                  </button>
                </div>
              )}
            </div>
          )}

          {active.status === 'APPROVED' && !active.correctiveActionId && (
            <button
              type="button"
              onClick={() => setShowActionForm(true)}
              className="flex w-full items-center justify-center gap-2 rounded bg-[#E43D12] py-2 text-xs font-semibold text-[#FFFFFF] cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" /> Create corrective action
            </button>
          )}

          {showActionForm && (
            <div className="rounded border border-[#E43D12]/40 bg-[#FFFFFF] p-3 space-y-2.5 text-xs">
              <div className="font-semibold text-[#261410]">New corrective action</div>
              <textarea
                rows={2}
                value={actionDesc}
                onChange={(e) => setActionDesc(e.target.value)}
                placeholder="Describe engineering intervention (e.g., pedestrian refuge, rumble strips)…"
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-xs text-[#261410]"
              />
              <input
                type="text"
                value={actionDept}
                onChange={(e) => setActionDept(e.target.value)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-xs text-[#261410]"
              />
              <input
                type="date"
                value={actionDue}
                onChange={(e) => setActionDue(e.target.value)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-xs text-[#261410]"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!actionDesc.trim()) return;
                  await createCorrectiveAction({
                    inspectionId: active.id,
                    description: actionDesc.trim(),
                    recommendedIntervention: activeReport?.recommendedMeasure ?? actionDesc.trim(),
                    responsibleDepartment: actionDept,
                    priority: active.priority,
                    targetDate: actionDue,
                  });
                  setShowActionForm(false);
                  setActionDesc('');
                }}
                className="w-full rounded bg-[#E43D12] py-2 text-xs font-semibold text-[#261410] cursor-pointer"
              >
                Save corrective action
              </button>
            </div>
          )}

          {/* Timeline */}
          <div className="border-t border-[#C8C0B0] pt-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#261410]">Timeline</h3>
            <div className="space-y-2">
              {active.timeline.map((t) => (
                <div key={t.id} className="text-[11px] space-y-0.5 border-b border-[#DBD5C8] pb-2">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-[#261410]">{STATUS_LABELS[t.toStatus]}</span>
                    <span className="font-mono text-[10px] text-[#5B423B]">
                      {new Date(t.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="text-[#5B423B]">{t.note}</div>
                  <div className="text-[10px] text-[#745A52]">{t.actorName}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
