import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { recommendOfficers } from '../../features/inspection/workflow';
import { useAppStore } from '../../stores/useAppStore';
import type { InspectionPriority, InspectionType } from '../../types';

export const CreateInspectionModal: React.FC = () => {
  const segmentId = useAppStore((s) => s.inspectModalSegmentId);
  const corridor = useAppStore((s) => s.corridor);
  const officers = useAppStore((s) => s.officers);
  const inspections = useAppStore((s) => s.inspections);
  const close = useAppStore((s) => s.openCreateInspectionModal);
  const createInspection = useAppStore((s) => s.createInspection);

  const segment = useMemo(
    () => corridor?.segments.find((s) => s.id === segmentId) ?? null,
    [corridor, segmentId]
  );

  const recommendations = useMemo(
    () => (segment ? recommendOfficers(officers, inspections, segment) : []),
    [officers, inspections, segment]
  );

  const defaultDue = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const [officerId, setOfficerId] = useState<string>('');
  const [priority, setPriority] = useState<InspectionPriority>('HIGH');
  const [type, setType] = useState<InspectionType>('PEDESTRIAN_SAFETY_AUDIT');
  const [dueDate, setDueDate] = useState(defaultDue);
  const [instructions, setInstructions] = useState(
    'Inspect pedestrian exposure, bus bay sightlines, and road edge safety from the safe shoulder. Do not stand on live traffic lanes.'
  );
  const [photoRequired, setPhotoRequired] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!segmentId || !segment) return null;

  const chosenOfficerId = officerId || recommendations[0]?.officer.id || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!dueDate) {
      setError('Please select a target deadline date.');
      return;
    }
    if (!instructions.trim()) {
      setError('Provide clear safety instructions for the field officer.');
      return;
    }
    setSubmitting(true);
    const res = await createInspection({
      segmentId: segment.id,
      assignedOfficerId: chosenOfficerId || null,
      priority,
      type,
      dueDate,
      instructions,
      photoRequired,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Failed to create inspection.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] text-[#261410] shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#C8C0B0] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">Create inspection request</h2>
            <p className="mt-0.5 text-xs text-[#5B423B]">
              <span className="font-mono text-[#261410]">{segment.id}</span> · {segment.locality} ·{' '}
              {segment.jurisdiction}
            </p>
          </div>
          <button
            type="button"
            onClick={() => close(null)}
            aria-label="Close modal"
            className="rounded p-1.5 text-[#5B423B] hover:bg-[#FFE4EA] hover:text-[#261410] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded border border-[#E43D12]/50 bg-[#E43D12]/10 px-3 py-2 text-xs text-[#F2A0A0]">
              {error}
            </div>
          )}

          {/* Recommended Field Officer Selector */}
          <div>
            <label className="block text-xs font-medium text-[#261410] mb-1.5">
              Assign field officer (sample accounts · distances based on demonstration base locations)
            </label>
            <div className="space-y-1.5">
              {recommendations.map((rec, idx) => {
                const active = chosenOfficerId === rec.officer.id;
                return (
                  <button
                    key={rec.officer.id}
                    type="button"
                    onClick={() => setOfficerId(rec.officer.id)}
                    className={`w-full rounded border p-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#E43D12] bg-[#FFA2B6]/10'
                        : 'border-[#C8C0B0] bg-[#F5F3EC] hover:border-[#334860]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#261410]">
                        {rec.officer.name}{' '}
                        <span className="font-mono font-normal text-[#5B423B]">
                          ({rec.officer.employeeId})
                        </span>
                      </span>
                      <span className="text-[11px] font-medium text-[#C2310C]">
                        {idx === 0 ? 'Recommended' : `${rec.officer.availability}`}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5B423B]">
                      {rec.reasons.join(' · ')}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="insp-priority" className="block text-xs font-medium text-[#261410] mb-1">
                Priority
              </label>
              <select
                id="insp-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as InspectionPriority)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-2 text-xs text-[#261410]"
              >
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="insp-type" className="block text-xs font-medium text-[#261410] mb-1">
                Inspection type
              </label>
              <select
                id="insp-type"
                value={type}
                onChange={(e) => setType(e.target.value as InspectionType)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-2 text-xs text-[#261410]"
              >
                <option value="PEDESTRIAN_SAFETY_AUDIT">Pedestrian Safety Audit</option>
                <option value="JUNCTION_CONFLICT_ASSESSMENT">Junction Conflict Assessment</option>
                <option value="SPEED_MANAGEMENT_REVIEW">Speed Management Review</option>
                <option value="GENERAL_CORRIDOR_INSPECTION">General Corridor Inspection</option>
                <option value="POST_REMEDIATION_VERIFICATION">Post-Remediation Verification</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label htmlFor="insp-due" className="block text-xs font-medium text-[#261410] mb-1">
                Deadline
              </label>
              <input
                id="insp-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-2 text-xs text-[#261410]"
              />
            </div>
            <label className="mt-4 flex items-center gap-2 text-xs text-[#261410] cursor-pointer">
              <input
                type="checkbox"
                checked={photoRequired}
                onChange={(e) => setPhotoRequired(e.target.checked)}
                className="accent-[#E43D12]"
              />
              Request photographic evidence (safe shoulder capture)
            </label>
          </div>

          <div>
            <label htmlFor="insp-notes" className="block text-xs font-medium text-[#261410] mb-1">
              Officer instructions
            </label>
            <textarea
              id="insp-notes"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2 text-xs text-[#261410] leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#C8C0B0]">
            <button
              type="button"
              onClick={() => close(null)}
              className="rounded border border-[#C8C0B0] bg-[#FFE4EA] px-4 py-2 text-xs font-medium text-[#261410] hover:bg-[#1a2938] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-[#E43D12] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating…' : 'Create & assign inspection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
