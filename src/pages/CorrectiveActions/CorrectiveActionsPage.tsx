import React, { useState } from 'react';
import { Box, Camera, Map as MapIcon } from 'lucide-react';
import { compressImageToDataUrl } from '../../services/evidence/photoService';
import { useAppStore } from '../../stores/useAppStore';
import type { CorrectiveAction } from '../../types';

export const CorrectiveActionsPage: React.FC = () => {
  const actions = useAppStore((s) => s.correctiveActions);
  const photos = useAppStore((s) => s.photos);
  const session = useAppStore((s) => s.session);
  const updateCorrectiveAction = useAppStore((s) => s.updateCorrectiveAction);
  const addPhotoEvidence = useAppStore((s) => s.addPhotoEvidence);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const setAdminView = useAppStore((s) => s.setAdminView);
  const showToast = useAppStore((s) => s.showToast);

  const [closureNote, setClosureNote] = useState<Record<string, string>>({});

  const handleAfterUpload = async (action: CorrectiveAction, file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      const photoId = `PH-${Date.now()}`;
      await addPhotoEvidence({
        id: photoId,
        inspectionId: action.inspectionId,
        segmentId: action.segmentId,
        dataUrl: compressed.dataUrl,
        fileName: file.name,
        captureMethod: 'FILE_UPLOAD',
        mimeType: compressed.mimeType,
        sizeBytes: compressed.sizeBytes,
        caption: `After-action photo (${action.id})`,
        uploadedAt: new Date().toISOString(),
        officerId: session.activeOfficerId,
        officerName: session.userName,
        locationStatus: 'NOT_VERIFIED',
        coordinates: null,
        stage: 'AFTER_ACTION',
      });
      await updateCorrectiveAction(
        action.id,
        { afterPhotoIds: [...action.afterPhotoIds, photoId] },
        `Attached after-action evidence photo (${file.name}).`
      );
    } catch {
      showToast('error', 'Failed to process image file.');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#261410]">Corrective actions</h1>
        <p className="mt-1 text-xs text-[#5B423B]">
          Track field interventions from initiation to verification. Risk scores are never lowered
          automatically upon closing an action — reassessment requires updated geographical inputs.
        </p>
      </div>

      {actions.length === 0 ? (
        <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-8 text-center text-xs text-[#5B423B]">
          No corrective actions logged yet. Approve an inspection report to create one.
        </div>
      ) : (
        <div className="space-y-4">
          {actions.map((action) => {
            const before = photos.filter((p) => action.beforePhotoIds.includes(p.id));
            const after = photos.filter((p) => action.afterPhotoIds.includes(p.id));

            return (
              <div
                key={action.id}
                className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[#261410]">
                        {action.id}
                      </span>
                      <span className="text-[#C8C0B0]">·</span>
                      <span className="font-mono text-xs text-[#C2310C]">{action.segmentId}</span>
                      <span className="text-[#C8C0B0]">·</span>
                      <span className="text-xs text-[#5B423B]">{action.locality}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#261410]">{action.description}</p>
                    <p className="mt-0.5 text-[11px] text-[#5B423B]">
                      Responsible: {action.responsibleDepartment} · Target: {action.targetDate}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        selectSegment(action.segmentId, true);
                        setAdminView('overview');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-[11px] text-[#261410] hover:border-[#E43D12] cursor-pointer"
                    >
                      <MapIcon className="w-3 h-3 text-[#C2310C]" />
                      2D Map
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        selectSegment(action.segmentId, false);
                        setAdminView('explorer3d');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-[11px] text-[#261410] hover:border-[#E43D12] cursor-pointer"
                    >
                      <Box className="w-3 h-3 text-[#C2310C]" />
                      3D View
                    </button>
                    <select
                      aria-label={`Status for ${action.id}`}
                      value={action.status}
                      onChange={(e) =>
                        updateCorrectiveAction(
                          action.id,
                          { status: e.target.value as CorrectiveAction['status'] },
                          `Status changed to ${e.target.value.replace(/_/g, ' ')}.`
                        )
                      }
                      className="rounded border border-[#C8C0B0] bg-[#F5F3EC] px-2.5 py-1.5 text-xs text-[#261410]"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="IN_PROGRESS">In progress</option>
                      <option value="COMPLETED_AWAITING_VERIFICATION">Awaiting verification</option>
                      <option value="VERIFIED">Verified</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>

                {/* Risk score separation honesty block */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 text-xs">
                  <div>
                    <div className="text-[10px] text-[#5B423B]">Historical risk score</div>
                    <div className="font-mono font-semibold text-[#261410] tabular-nums">
                      {action.historicalRiskScore?.toFixed(1) ?? 'N/A'} / 100
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5B423B]">Current available score</div>
                    <div className="font-mono font-semibold text-[#261410] tabular-nums">
                      {action.currentRiskScore?.toFixed(1) ?? 'N/A'} / 100
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5B423B]">Reassessment status</div>
                    <div className="text-[#8F6504] font-medium">
                      {action.reassessmentStatus.replace(/_/g, ' ')}
                    </div>
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex justify-between text-[11px] text-[#5B423B] mb-1">
                    <span>Implementation progress</span>
                    <span className="font-mono text-[#261410] tabular-nums">
                      {action.progressPercent}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={action.progressPercent}
                    onChange={(e) =>
                      updateCorrectiveAction(action.id, { progressPercent: Number(e.target.value) })
                    }
                    className="w-full accent-[#E43D12]"
                  />
                </div>

                {/* Before / After evidence side-by-side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 space-y-2">
                    <div className="text-[11px] font-medium text-[#261410]">
                      Before evidence ({before.length})
                    </div>
                    {before.length === 0 ? (
                      <div className="text-[11px] text-[#745A52]">No before-action photos attached.</div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {before.map((p) => (
                          <img
                            key={p.id}
                            src={p.dataUrl}
                            alt={p.caption}
                            className="h-24 w-full rounded object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#261410]">
                        After evidence ({after.length})
                      </span>
                      <label className="inline-flex items-center gap-1 text-[11px] text-[#C2310C] hover:underline cursor-pointer">
                        <Camera className="w-3 h-3" /> Add photo
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => handleAfterUpload(action, e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                    {after.length === 0 ? (
                      <div className="text-[11px] text-[#745A52]">Upload after-remediation photos when work finishes.</div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {after.map((p) => (
                          <img
                            key={p.id}
                            src={p.dataUrl}
                            alt={p.caption}
                            className="h-24 w-full rounded object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Closure justification */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Document verification decision or closure justification…"
                    value={closureNote[action.id] ?? action.closureJustification ?? ''}
                    onChange={(e) =>
                      setClosureNote((prev) => ({ ...prev, [action.id]: e.target.value }))
                    }
                    className="flex-1 rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-1.5 text-xs text-[#261410]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateCorrectiveAction(
                        action.id,
                        {
                          status: 'CLOSED',
                          progressPercent: 100,
                          closureJustification:
                            closureNote[action.id] || 'Documented closure after review.',
                        },
                        `Closed with justification: ${closureNote[action.id] || 'Reviewed'}.`
                      )
                    }
                    className="rounded border border-[#C8C0B0] bg-[#FFE4EA] px-3.5 py-1.5 text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer whitespace-nowrap"
                  >
                    Close with justification
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
