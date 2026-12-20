import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import { GUIDED_DEMO_STAGES, useAppStore } from '../../stores/useAppStore';

export const GuidedDemoBar: React.FC = () => {
  const active = useAppStore((s) => s.guidedDemoActive);
  const step = useAppStore((s) => s.guidedDemoStep);
  const cleanMode = useAppStore((s) => s.recordingCleanMode);
  const adminView = useAppStore((s) => s.adminView);
  const goTo = useAppStore((s) => s.goToGuidedStep);
  const stop = useAppStore((s) => s.stopGuidedDemo);
  const setClean = useAppStore((s) => s.setRecordingCleanMode);

  // Keyboard navigation for reliable live presentations
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(step + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(step - 1);
      } else if (e.key === 'Escape') {
        stop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, step, goTo, stop]);

  if (!active) return null;
  const stage = GUIDED_DEMO_STAGES[step] ?? GUIDED_DEMO_STAGES[0];
  const progressPct = ((step + 1) / GUIDED_DEMO_STAGES.length) * 100;
  // Position above the 3D bottom control dock during 3D Explorer steps so nothing overlaps
  const bottomClass = adminView === 'explorer3d' ? 'bottom-[104px]' : 'bottom-4';

  return (
    <div
      role="region"
      aria-label="Guided demo navigation"
      className={`fixed ${bottomClass} left-1/2 z-50 w-[min(760px,94vw)] -translate-x-1/2 rounded-md border border-[#C8C0B0] bg-[#F5F3EC]/96 px-4 py-3 shadow-2xl transition-[bottom] duration-150`}
    >
      <div className="mb-2 h-0.5 w-full overflow-hidden rounded bg-[#C8C0B0]">
        <div
          className="h-full bg-[#E43D12] transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-mono text-[#C2310C] tabular-nums">
            Guided walkthrough · Step {step + 1} / {GUIDED_DEMO_STAGES.length} — {stage.title}
          </div>
          <p className="mt-0.5 text-xs text-[#261410]/90 leading-snug">{stage.caption}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => goTo(0)}
            title="Restart walkthrough"
            aria-label="Restart walkthrough"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B] disabled:opacity-35 hover:text-[#261410] hover:border-[#E43D12] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setClean(!cleanMode)}
            title={cleanMode ? 'Show sidebar navigation' : 'Hide sidebar for clean presentation'}
            aria-label={cleanMode ? 'Show sidebar navigation' : 'Hide sidebar for clean presentation'}
            className="flex h-7 w-7 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B] hover:text-[#261410] hover:border-[#E43D12] cursor-pointer"
          >
            {cleanMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            disabled={step === 0}
            onClick={() => goTo(step - 1)}
            aria-label="Previous demo step"
            title="Previous step (Left Arrow)"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF] text-[#261410] disabled:opacity-35 hover:border-[#E43D12] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={step >= GUIDED_DEMO_STAGES.length - 1}
            onClick={() => goTo(step + 1)}
            aria-label="Next demo step"
            title="Next step (Right Arrow)"
            className="flex h-7 w-7 items-center justify-center rounded bg-[#E43D12] text-[#FFFFFF] disabled:opacity-35 hover:bg-[#C7320B] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={stop}
            aria-label="Close guided walkthrough"
            title="Close (Esc)"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF] text-[#5B423B] hover:text-[#C2310C] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
