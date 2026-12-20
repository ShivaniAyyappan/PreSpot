import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  Home,
  LogOut,
  MapPin,
  Navigation,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { PreSpotLogo } from '../../components/ui/PreSpotLogo';
import { PWAInstallButton } from '../../components/ui/PWAInstall';
import { STATUS_LABELS, isInspectionOpen } from '../../features/inspection/workflow';
import { compressImageToDataUrl, formatBytes } from '../../services/evidence/photoService';
import {
  buildExternalNavigationUrl,
  createSimulatedDemoVerification,
  verifyLocationWithBrowserGPS,
} from '../../services/location/gpsService';
import { useAppStore } from '../../stores/useAppStore';
import type { Inspection, OfficerView } from '../../types';

const INFRA_OPTIONS = [
  'Street lighting',
  'Divided carriageway median',
  'Service road',
  'Marked zebra crossing',
  'Pedestrian guardrail',
  'Speed calming / rumble strips',
  'Unmarked bus lay-by',
  'Advance warning signage',
];

export const FieldOfficerApp: React.FC = () => {
  const session = useAppStore((s) => s.session);
  const officers = useAppStore((s) => s.officers);
  const inspections = useAppStore((s) => s.inspections);
  const photos = useAppStore((s) => s.photos);
  const reports = useAppStore((s) => s.reports);
  const corridor = useAppStore((s) => s.corridor);
  const officerView = useAppStore((s) => s.officerView);

  const setOfficerView = useAppStore((s) => s.setOfficerView);
  const switchRole = useAppStore((s) => s.switchRole);
  const logout = useAppStore((s) => s.logout);
  const transitionInspection = useAppStore((s) => s.transitionInspection);
  const updateInspectionLocation = useAppStore((s) => s.updateInspectionLocation);
  const addPhotoEvidence = useAppStore((s) => s.addPhotoEvidence);
  const removePhotoEvidence = useAppStore((s) => s.removePhotoEvidence);
  const submitInspectionReport = useAppStore((s) => s.submitInspectionReport);
  const showToast = useAppStore((s) => s.showToast);

  const activeOfficer =
    officers.find((o) => o.id === session.activeOfficerId) ?? officers[0] ?? null;

  const [selectedInspId, setSelectedInspId] = useState<string | null>(null);
  const [verifyingGps, setVerifyingGps] = useState(false);
  const [gpsExceptionReason, setGpsExceptionReason] = useState('');

  // Report form state
  const [observedIssue, setObservedIssue] = useState('');
  const [detailedObservations, setDetailedObservations] = useState('');
  const [existingInfra, setExistingInfra] = useState<string[]>(['Street lighting']);
  const [severity, setSeverity] = useState<'CRITICAL' | 'HIGH' | 'MODERATE' | 'MINOR'>('HIGH');
  const [recommendedMeasure, setRecommendedMeasure] = useState('');
  const [additionalRemarks, setAdditionalRemarks] = useState('');
  const [photoException, setPhotoException] = useState('');
  const [declaration, setDeclaration] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const myInspections = useMemo(
    () =>
      inspections.filter(
        (i) => i.assignedOfficerId === activeOfficer?.id || !i.assignedOfficerId
      ),
    [inspections, activeOfficer]
  );

  const openList = myInspections.filter((i) => isInspectionOpen(i.status));
  const urgentCount = openList.filter((i) => i.priority === 'CRITICAL' || i.priority === 'HIGH').length;
  const pendingReportsCount = openList.filter(
    (i) => i.status === 'ASSIGNED' || i.status === 'ACKNOWLEDGED' || i.status === 'IN_PROGRESS' || i.status === 'CHANGES_REQUESTED' || i.status === 'REINSPECTION_REQUIRED'
  ).length;
  const completedList = myInspections.filter((i) => !isInspectionOpen(i.status));
  const overdueCount = openList.filter((i) => i.dueDate < new Date().toISOString().slice(0, 10)).length;

  const selectedInsp: Inspection | null =
    myInspections.find((i) => i.id === selectedInspId) ?? null;
  const selectedSegment = useMemo(
    () =>
      selectedInsp && corridor
        ? corridor.segments.find((s) => s.id === selectedInsp.segmentId) ?? null
        : null,
    [selectedInsp, corridor]
  );
  const inspPhotos = selectedInsp
    ? photos.filter((p) => p.inspectionId === selectedInsp.id && p.stage === 'INSPECTION')
    : [];

  const handlePhotoSelect = async (
    fileList: FileList | null,
    method: 'CAMERA_CAPTURE' | 'FILE_UPLOAD'
  ) => {
    if (!fileList || !selectedInsp || !activeOfficer) return;
    for (const file of Array.from(fileList)) {
      try {
        const compressed = await compressImageToDataUrl(file);
        await addPhotoEvidence({
          id: `PH-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          inspectionId: selectedInsp.id,
          segmentId: selectedInsp.segmentId,
          dataUrl: compressed.dataUrl,
          fileName: file.name,
          captureMethod: method,
          mimeType: compressed.mimeType,
          sizeBytes: compressed.sizeBytes,
          caption: `${method === 'CAMERA_CAPTURE' ? 'Field capture' : 'Uploaded image'} — ${selectedInsp.segmentId}`,
          uploadedAt: new Date().toISOString(),
          officerId: activeOfficer.id,
          officerName: activeOfficer.name,
          locationStatus: selectedInsp.locationVerification?.status ?? 'NOT_VERIFIED',
          coordinates:
            selectedInsp.locationVerification?.latitude &&
            selectedInsp.locationVerification?.longitude
              ? [
                  selectedInsp.locationVerification.longitude,
                  selectedInsp.locationVerification.latitude,
                ]
              : null,
          stage: 'INSPECTION',
        });
      } catch {
        showToast('error', `Could not process ${file.name}.`);
      }
    }
  };

  const handleSubmitReport = async () => {
    if (!selectedInsp || !activeOfficer) return;
    if (!observedIssue.trim() || !detailedObservations.trim()) {
      showToast('error', 'Describe the observed safety issue and details before submitting.');
      return;
    }
    if (selectedInsp.photoRequired && inspPhotos.length === 0 && !photoException.trim()) {
      showToast('error', 'Attach a photograph or record a safe photo exception.');
      return;
    }
    if (!declaration) {
      showToast('error', 'Accept the field observation declaration to submit.');
      return;
    }

    const loc = selectedInsp.locationVerification ?? {
      status: gpsExceptionReason ? 'EXCEPTION_LOGGED' : 'NOT_VERIFIED',
      latitude: null,
      longitude: null,
      accuracyM: null,
      distanceToSegmentM: null,
      toleranceM: 250,
      permissionState: 'unknown',
      verifiedAt: new Date().toISOString(),
      exceptionReason: gpsExceptionReason || 'Submitted without GPS fix.',
    };

    const res = await submitInspectionReport({
      inspectionId: selectedInsp.id,
      segmentId: selectedInsp.segmentId,
      officerId: activeOfficer.id,
      officerName: activeOfficer.name,
      observedIssue: observedIssue.trim(),
      detailedObservations: detailedObservations.trim(),
      existingInfrastructure: existingInfra,
      severityAssessment: severity,
      recommendedMeasure: recommendedMeasure.trim() || 'Targeted engineering safety review.',
      additionalRemarks: additionalRemarks.trim(),
      photoIds: inspPhotos.map((p) => p.id),
      photoExceptionReason: photoException.trim() || undefined,
      locationVerification: loc,
      declarationAccepted: true,
    });

    if (res.ok) {
      setObservedIssue('');
      setDetailedObservations('');
      setRecommendedMeasure('');
      setAdditionalRemarks('');
      setPhotoException('');
      setDeclaration(false);
      setPreviewMode(false);
      setSelectedInspId(null);
      setOfficerView('history');
    }
  };

  const toggleInfra = (label: string) =>
    setExistingInfra((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );

  return (
    <div className="flex min-h-screen flex-col bg-[#EBE9E1] text-[#261410]">
      {/* Compact Top App Bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#C8C0B0] bg-[#F5F3EC] px-4">
        <PreSpotLogo compact />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold truncate">{activeOfficer?.name ?? 'Field Officer'}</span>
            {corridor?.usedDemoFallback && (
              <span
                title="Loaded from /demo-data/ fallback because /data/ is unavailable"
                className="inline-flex shrink-0 items-center rounded border border-[#8F6504]/40 bg-[#EFB11D]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#8F6504] whitespace-nowrap"
              >
                Demo data
              </span>
            )}
          </div>
          <div className="text-[10px] text-[#5B423B] truncate">
            {activeOfficer?.jurisdiction} · Sample account
          </div>
        </div>
        <button
          type="button"
          onClick={() => switchRole('ADMIN')}
          className="inline-flex items-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFE4EA] px-2.5 py-1.5 text-[11px] font-medium text-[#C2310C] hover:border-[#E43D12] cursor-pointer whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Admin
        </button>
      </header>

      {/* Main Content Container (mobile-first, expands nicely on desktop) */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 pb-24">
        {selectedInsp && selectedSegment ? (
          /* Inspection Detail + GPS + Photo Evidence + Report Form */
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setSelectedInspId(null);
                setPreviewMode(false);
              }}
              className="text-xs text-[#C2310C] hover:underline cursor-pointer"
            >
              ← Back to assignments
            </button>

            <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-medium text-[#C2310C]">
                    {STATUS_LABELS[selectedInsp.status]} · {selectedInsp.priority}
                  </div>
                  <h1 className="font-mono text-lg font-semibold">{selectedInsp.id}</h1>
                  <p className="text-xs text-[#261410]">
                    {selectedInsp.segmentId} · {selectedInsp.locality}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#AD334D] tabular-nums">
                  {selectedInsp.riskScoreSnapshot?.toFixed(1) ?? 'N/A'}
                </span>
              </div>
              <p className="text-xs text-[#5B423B] leading-relaxed">{selectedInsp.instructions}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#5B423B]">
                <span>
                  {selectedSegment.midpoint[1].toFixed(5)}, {selectedSegment.midpoint[0].toFixed(5)}
                </span>
                <span>Due {selectedInsp.dueDate}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                <a
                  href={buildExternalNavigationUrl(selectedSegment)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded border border-[#C8C0B0] bg-[#F5F3EC] text-xs font-medium text-[#C2310C] hover:border-[#E43D12]"
                >
                  <Navigation className="w-4 h-4" /> Navigate (OpenStreetMap)
                </a>
                {selectedInsp.status === 'ASSIGNED' && (
                  <button
                    type="button"
                    onClick={() =>
                      transitionInspection(
                        selectedInsp.id,
                        'ACKNOWLEDGED',
                        'Officer acknowledged assignment from mobile app.'
                      )
                    }
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded bg-[#E43D12] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                  >
                    Acknowledge assignment
                  </button>
                )}
                {(selectedInsp.status === 'ACKNOWLEDGED' ||
                  selectedInsp.status === 'REINSPECTION_REQUIRED' ||
                  selectedInsp.status === 'CHANGES_REQUESTED') && (
                  <button
                    type="button"
                    onClick={() =>
                      transitionInspection(
                        selectedInsp.id,
                        'IN_PROGRESS',
                        'Field inspection started safely from roadside shoulder.'
                      )
                    }
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded bg-[#E43D12] text-xs font-semibold text-[#261410] cursor-pointer"
                  >
                    Start inspection
                  </button>
                )}
              </div>
            </div>

            {/* GPS Verification Section */}
            <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold">1. Location verification</h2>
                <p className="text-[11px] text-[#5B423B]">
                  Observe strictly from a safe service shoulder — never stand on live carriageway
                  lanes. Demo tolerance is 250 m (not an official standard).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={verifyingGps}
                  onClick={async () => {
                    setVerifyingGps(true);
                    const v = await verifyLocationWithBrowserGPS(selectedSegment);
                    await updateInspectionLocation(selectedInsp.id, v);
                    setVerifyingGps(false);
                    showToast(
                      v.status === 'VERIFIED_REAL_GPS' ? 'success' : 'info',
                      v.status === 'VERIFIED_REAL_GPS'
                        ? 'Real GPS location verified within demo tolerance.'
                        : v.exceptionReason ?? 'Could not verify real GPS.'
                    );
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded border border-[#E43D12]/50 bg-[#FFA2B6]/10 px-3 text-xs font-medium text-[#C2310C] cursor-pointer"
                >
                  <MapPin className="w-4 h-4" />
                  {verifyingGps ? 'Checking GPS…' : 'Verify with device GPS'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const sim = createSimulatedDemoVerification(selectedSegment);
                    await updateInspectionLocation(selectedInsp.id, sim);
                    showToast('info', 'Demonstration simulated location recorded (not real GPS).');
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded border border-[#8F6504]/50 bg-[#EFB11D]/10 px-3 text-xs font-medium text-[#8F6504] cursor-pointer"
                >
                  Use Demo Simulated Location
                </button>
              </div>

              {selectedInsp.locationVerification && (
                <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 text-xs space-y-1">
                  <div
                    className={
                      selectedInsp.locationVerification.status === 'VERIFIED_REAL_GPS'
                        ? 'text-[#2B7A63] font-semibold'
                        : 'text-[#8F6504] font-semibold'
                    }
                  >
                    {selectedInsp.locationVerification.status === 'VERIFIED_REAL_GPS'
                      ? 'Verified via real browser GPS'
                      : selectedInsp.locationVerification.status === 'DEMO_SIMULATED'
                        ? 'Simulated demo GPS — NOT genuinely verified'
                        : 'Not verified / Exception required'}
                  </div>
                  {selectedInsp.locationVerification.distanceToSegmentM !== null && (
                    <div className="font-mono text-[#261410] tabular-nums">
                      Distance: {selectedInsp.locationVerification.distanceToSegmentM} m · Accuracy: ±
                      {selectedInsp.locationVerification.accuracyM ?? '?'} m
                    </div>
                  )}
                  {selectedInsp.locationVerification.exceptionReason && (
                    <div className="text-[11px] text-[#5B423B]">
                      {selectedInsp.locationVerification.exceptionReason}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] text-[#5B423B] mb-1">
                  Documented GPS exception (if denied, inaccurate, or unsafe to approach)
                </label>
                <select
                  value={gpsExceptionReason}
                  onChange={(e) => setGpsExceptionReason(e.target.value)}
                  className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2 text-xs text-[#261410]"
                >
                  <option value="">No exception</option>
                  <option value="GPS permission denied on device">GPS permission denied</option>
                  <option value="Inadequate GPS accuracy">Inadequate GPS accuracy</option>
                  <option value="Cannot safely approach live carriageway">Cannot safely approach segment</option>
                  <option value="Network or browser limitation">Network / browser limitation</option>
                </select>
              </div>
            </section>

            {/* Photo Evidence Upload */}
            <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold">2. Photographic evidence</h2>
                <p className="text-[11px] text-[#5B423B]">
                  Avoid capturing identifiable faces or vehicle registration numbers. Photos stay
                  locally in browser IndexedDB and are never uploaded externally.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-h-[44px] items-center justify-center gap-2 rounded bg-[#FFE4EA] border border-[#C8C0B0] text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer">
                  <Camera className="w-4 h-4 text-[#C2310C]" /> Camera
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => handlePhotoSelect(e.target.files, 'CAMERA_CAPTURE')}
                  />
                </label>
                <label className="flex min-h-[44px] items-center justify-center gap-2 rounded bg-[#FFE4EA] border border-[#C8C0B0] text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer">
                  <Upload className="w-4 h-4 text-[#C2310C]" /> Upload file
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => handlePhotoSelect(e.target.files, 'FILE_UPLOAD')}
                  />
                </label>
              </div>
              {inspPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {inspPhotos.map((p) => (
                    <div key={p.id} className="relative rounded border border-[#C8C0B0] bg-[#F5F3EC] overflow-hidden">
                      <img src={p.dataUrl} alt={p.caption} className="h-24 w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removePhotoEvidence(p.id)}
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 rounded bg-black/75 p-1 text-[#F2A0A0] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <div className="px-2 py-1 text-[10px] text-[#5B423B]">
                        {p.captureMethod === 'CAMERA_CAPTURE' ? 'Camera' : 'Uploaded'} ·{' '}
                        {formatBytes(p.sizeBytes)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <input
                type="text"
                placeholder="Safe exception reason (only if no photo could be collected)…"
                value={photoException}
                onChange={(e) => setPhotoException(e.target.value)}
                className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2 text-xs text-[#261410]"
              />
            </section>

            {/* Human Field Observation Report Form */}
            {isInspectionOpen(selectedInsp.status) &&
              selectedInsp.status !== 'SUBMITTED' &&
              selectedInsp.status !== 'UNDER_REVIEW' && (
                <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-3">
                  <h2 className="text-sm font-semibold">3. Inspection report</h2>
                  {!previewMode ? (
                    <>
                      <div>
                        <label className="block text-xs text-[#261410] mb-1">
                          Observed road safety issue
                        </label>
                        <input
                          type="text"
                          value={observedIssue}
                          onChange={(e) => setObservedIssue(e.target.value)}
                          placeholder="e.g., Unmarked school crossing with high approach speeds"
                          className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2.5 text-xs text-[#261410]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#261410] mb-1">
                          Detailed observations
                        </label>
                        <textarea
                          rows={3}
                          value={detailedObservations}
                          onChange={(e) => setDetailedObservations(e.target.value)}
                          placeholder="Record shoulder conditions, sightline constraints, pedestrian crossing flow…"
                          className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2 text-xs text-[#261410]"
                        />
                      </div>
                      <div>
                        <div className="text-xs text-[#261410] mb-1.5">
                          Existing road infrastructure observed
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {INFRA_OPTIONS.map((item) => (
                            <button
                              key={item}
                              type="button"
                              onClick={() => toggleInfra(item)}
                              className={`rounded border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                                existingInfra.includes(item)
                                  ? 'border-[#E43D12] bg-[#FFA2B6]/15 text-[#C2310C]'
                                  : 'border-[#C8C0B0] bg-[#F5F3EC] text-[#5B423B]'
                              }`}
                            >
                              {item}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-[#261410] mb-1">
                            Severity assessment
                          </label>
                          <select
                            value={severity}
                            onChange={(e) => setSeverity(e.target.value as typeof severity)}
                            className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2.5 text-xs text-[#261410]"
                          >
                            <option value="CRITICAL">Critical</option>
                            <option value="HIGH">High</option>
                            <option value="MODERATE">Moderate</option>
                            <option value="MINOR">Minor</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#261410] mb-1">
                            Recommended corrective measure
                          </label>
                          <input
                            type="text"
                            value={recommendedMeasure}
                            onChange={(e) => setRecommendedMeasure(e.target.value)}
                            placeholder="e.g., Pedestrian guardrail + rumble strips"
                            className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2.5 text-xs text-[#261410]"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={additionalRemarks}
                        onChange={(e) => setAdditionalRemarks(e.target.value)}
                        placeholder="Additional remarks (optional)"
                        className="w-full rounded border border-[#C8C0B0] bg-[#F5F3EC] px-3 py-2 text-xs text-[#261410]"
                      />
                      <label className="flex items-start gap-2 text-xs text-[#261410] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={declaration}
                          onChange={(e) => setDeclaration(e.target.checked)}
                          className="mt-0.5 accent-[#E43D12]"
                        />
                        <span>
                          I confirm these observations reflect my field assessment and no
                          unnecessary personal details were uploaded.
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setPreviewMode(true)}
                        className="w-full min-h-[46px] rounded bg-[#E43D12] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                      >
                        Preview & submit report
                      </button>
                    </>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div className="rounded border border-[#C8C0B0] bg-[#F5F3EC] p-3 space-y-1.5">
                        <div className="font-semibold text-[#261410]">{observedIssue || '(Missing title)'}</div>
                        <p className="text-[#261410]">{detailedObservations || '(No observations)'}</p>
                        <div className="text-[#5B423B]">
                          Severity: {severity} · Photos: {inspPhotos.length}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewMode(false)}
                          className="min-h-[44px] rounded border border-[#C8C0B0] bg-[#FFE4EA] text-xs font-medium text-[#261410] cursor-pointer"
                        >
                          Edit report
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitReport}
                          className="min-h-[44px] rounded bg-[#E43D12] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
                        >
                          Confirm & submit
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
          </div>
        ) : officerView === 'home' ? (
          <div className="space-y-5">
            <div>
              <h1 className="text-lg font-semibold">Field officer dashboard</h1>
              <p className="text-xs text-[#5B423B]">
                NH 32 corridor assignments synced locally with Administrator view.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                { label: 'Assigned', value: openList.length, color: '#E43D12' },
                { label: 'Urgent', value: urgentCount, color: '#E43D12' },
                { label: 'Pending reports', value: pendingReportsCount, color: '#EFB11D' },
                { label: 'Completed', value: completedList.length, color: '#2B7A63' },
                { label: 'Overdue', value: overdueCount, color: '#D6536D' },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-3.5">
                  <div className="text-[11px] text-[#5B423B]">{m.label}</div>
                  <div className="mt-1 font-mono text-2xl font-semibold tabular-nums" style={{ color: m.color }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold">Active assignments</h2>
              {openList.length === 0 ? (
                <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-6 text-center text-xs text-[#5B423B]">
                  No open inspections assigned right now.
                </div>
              ) : (
                openList.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => setSelectedInspId(i.id)}
                    className="w-full rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 text-left hover:border-[#E43D12] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold text-[#261410]">
                          {i.id} · {i.segmentId}
                        </div>
                        <div className="mt-0.5 text-xs text-[#261410]">{i.locality}</div>
                      </div>
                      <span className="text-xs font-medium text-[#C2310C] shrink-0">
                        {STATUS_LABELS[i.status]}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-[#5B423B]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Due {i.dueDate}
                      </span>
                      <span>Priority: {i.priority}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : officerView === 'inspections' ? (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">All assigned inspections</h1>
            {myInspections.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => setSelectedInspId(i.id)}
                className="w-full rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 text-left hover:border-[#E43D12] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold">{i.id}</span>
                  <span className="text-xs text-[#C2310C]">{STATUS_LABELS[i.status]}</span>
                </div>
                <div className="mt-0.5 text-xs text-[#261410]">
                  {i.segmentId} · {i.locality}
                </div>
              </button>
            ))}
          </div>
        ) : officerView === 'history' ? (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">Submitted reports & history</h1>
            {reports.filter((r) => r.officerId === activeOfficer?.id).length === 0 ? (
              <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-6 text-center text-xs text-[#5B423B]">
                No reports submitted by this officer yet.
              </div>
            ) : (
              reports
                .filter((r) => r.officerId === activeOfficer?.id)
                .map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-1 text-xs"
                  >
                    <div className="flex justify-between">
                      <span className="font-mono font-semibold text-[#261410]">{r.id}</span>
                      <span className="inline-flex items-center gap-1 text-[#2B7A63]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {r.severityAssessment}
                      </span>
                    </div>
                    <div className="text-[#261410]">{r.observedIssue}</div>
                    <div className="text-[11px] text-[#5B423B]">
                      {r.segmentId} · {r.photoIds.length} photo(s) ·{' '}
                      {new Date(r.submittedAt).toLocaleString()}
                    </div>
                  </div>
                ))
            )}
          </div>
        ) : (
          <div className="space-y-4 max-w-md">
            <h1 className="text-lg font-semibold">Profile & controls</h1>
            <div className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-4 space-y-2 text-xs">
              <div className="text-sm font-semibold text-[#261410]">{activeOfficer?.name}</div>
              <div className="font-mono text-[#5B423B]">{activeOfficer?.employeeId} · Sample account</div>
              <div className="text-[#261410]">{activeOfficer?.jurisdiction}</div>
            </div>
            <div className="space-y-2">
              <div className="text-xs text-[#5B423B]">Switch sample officer identity</div>
              <select
                value={activeOfficer?.id ?? ''}
                onChange={(e) => switchRole('FIELD_OFFICER', e.target.value)}
                className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2.5 text-xs text-[#261410]"
              >
                {officers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.jurisdiction})
                  </option>
                ))}
              </select>
            </div>
            <PWAInstallButton />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => switchRole('ADMIN')}
                className="flex-1 min-h-[44px] rounded bg-[#E43D12] text-xs font-semibold text-[#FFFFFF] cursor-pointer"
              >
                Switch to Admin
              </button>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-[#C8C0B0] bg-[#FFFFFF] px-4 text-xs text-[#261410] cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Exit
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Mobile-First Fixed Bottom Navigation Bar (<= 64px height, 44px+ hitboxes) */}
      <nav
        aria-label="Field officer navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 border-t border-[#C8C0B0] bg-[#F5F3EC]/96 pb-safe"
      >
        {([
          ['home', 'Home', Home],
          ['inspections', 'Inspections', ClipboardList],
          ['history', 'History', History],
          ['profile', 'Profile', User],
        ] as Array<[OfficerView, string, React.FC<{ className?: string }>]>).map(
          ([key, label, Icon]) => {
            const active = officerView === key && !selectedInspId;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelectedInspId(null);
                  setOfficerView(key);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#C2310C]' : 'text-[#5B423B] hover:text-[#261410]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          }
        )}
      </nav>
    </div>
  );
};
