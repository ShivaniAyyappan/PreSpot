import React, { useState } from 'react';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/Feedback';
import { PWAInstallButton } from '../../components/ui/PWAInstall';
import { exportDemoCaseData } from '../../services/storage/db';
import { useAppStore } from '../../stores/useAppStore';
import type { QualityPreset } from '../../types';

export const SettingsPage: React.FC = () => {
  const analysisMode = useAppStore((s) => s.analysisMode);
  const qualityPreset = useAppStore((s) => s.qualityPreset);
  const photos = useAppStore((s) => s.photos);
  const inspections = useAppStore((s) => s.inspections);

  const setAnalysisMode = useAppStore((s) => s.setAnalysisMode);
  const setQualityPreset = useAppStore((s) => s.setQualityPreset);
  const resetAllDemoData = useAppStore((s) => s.resetAllDemoData);
  const clearAllPhotos = useAppStore((s) => s.clearAllPhotos);
  const showToast = useAppStore((s) => s.showToast);

  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmPhotos, setConfirmPhotos] = useState(false);

  const handleExport = async () => {
    const json = await exportDemoCaseData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prespot-demo-cases-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Exported local demonstration records.');
  };

  return (
    <div className="h-full overflow-y-auto bg-[#EBE9E1] p-5 lg:p-6 space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-[#261410]">Settings & demo controls</h1>
        <p className="mt-1 text-xs text-[#5B423B]">
          All operational records persist locally inside this browser origin via IndexedDB. No
          external database or cloud synchronization is implied.
        </p>
      </div>

      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#261410]">Analysis mode</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setAnalysisMode('CORE')}
            className={`rounded border p-3 text-left transition-colors cursor-pointer ${
              analysisMode === 'CORE'
                ? 'border-[#E43D12] bg-[#FFA2B6]/10'
                : 'border-[#C8C0B0] bg-[#F5F3EC]'
            }`}
          >
            <div className="text-xs font-semibold text-[#261410]">Core Analysis</div>
            <div className="mt-0.5 text-[11px] text-[#5B423B]">
              Purely geographical inputs. Eligible for independent blackspot validation.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setAnalysisMode('ENHANCED_DEMO')}
            className={`rounded border p-3 text-left transition-colors cursor-pointer ${
              analysisMode === 'ENHANCED_DEMO'
                ? 'border-[#8F6504] bg-[#EFB11D]/10'
                : 'border-[#C8C0B0] bg-[#F5F3EC]'
            }`}
          >
            <div className="text-xs font-semibold text-[#261410]">Enhanced Demo</div>
            <div className="mt-0.5 text-[11px] text-[#5B423B]">
              Adds simulated speeds & braking telemetry. Never modifies frozen core predictions.
            </div>
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#261410]">3D graphics profile (Intel Iris Xe tuning)</h2>
        <div className="flex flex-wrap gap-2">
          {([
            ['low', 'Low GPU (fastest)'],
            ['balanced', 'Balanced (Iris Xe default)'],
            ['high', 'High (shadows & dense props)'],
          ] as Array<[QualityPreset, string]>).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setQualityPreset(val)}
              className={`rounded border px-3 py-2 text-xs font-medium cursor-pointer ${
                qualityPreset === val
                  ? 'border-[#E43D12] bg-[#FFA2B6]/15 text-[#C2310C]'
                  : 'border-[#C8C0B0] bg-[#F5F3EC] text-[#5B423B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#261410]">Local IndexedDB storage</h2>
          <PWAInstallButton compact />
        </div>
        <div className="text-xs text-[#5B423B]">
          {inspections.length} inspection record(s) · {photos.length} stored evidence photograph(s)
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded border border-[#C8C0B0] bg-[#FFE4EA] px-3.5 py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export demo case data
          </button>
          <button
            type="button"
            onClick={() => setConfirmPhotos(true)}
            className="inline-flex items-center gap-2 rounded border border-[#C8C0B0] bg-[#FFE4EA] px-3.5 py-2 text-xs font-medium text-[#8F6504] hover:border-[#8F6504] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear uploaded photos
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-2 rounded border border-[#E43D12]/40 bg-[#E43D12]/10 px-3.5 py-2 text-xs font-medium text-[#F2A0A0] hover:bg-[#E43D12]/20 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset demo data
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset demonstration database?"
        description="All locally created inspections, submitted reports, uploaded photographs, and frozen validation snapshots will be deleted and replaced with the initial sample records."
        confirmLabel="Reset data"
        destructive
        onConfirm={async () => {
          setConfirmReset(false);
          await resetAllDemoData();
        }}
        onCancel={() => setConfirmReset(false)}
      />
      <ConfirmDialog
        open={confirmPhotos}
        title="Clear all uploaded photographs?"
        description="This removes every locally stored photograph in IndexedDB while preserving inspection records and text reports."
        confirmLabel="Clear photos"
        destructive
        onConfirm={async () => {
          setConfirmPhotos(false);
          await clearAllPhotos();
        }}
        onCancel={() => setConfirmPhotos(false)}
      />
    </div>
  );
};
