import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, description, confirmLabel, destructive = false, onConfirm, onCancel }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-[#C8C0B0] bg-[#FFFFFF] p-6 text-[#261410] shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 shrink-0 ${destructive ? 'text-[#C2310C]' : 'text-[#C2310C]'}`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[#261410]">{title}</h3>
            <p className="mt-1.5 text-sm text-[#5B423B] leading-relaxed">{description}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-[#C8C0B0] bg-[#FFE4EA] px-4 py-2 text-xs font-medium text-[#261410] hover:bg-[#1b2b3b] transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              destructive
                ? 'bg-[#E43D12] text-white hover:bg-[#e53838]'
                : 'bg-[#E43D12] text-[#FFFFFF] hover:bg-[#C7320B]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ToastHost: React.FC = () => {
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);

  if (!toast) return null;

  const icon =
    toast.kind === 'success' ? (
      <CheckCircle2 className="w-4 h-4 text-[#2B7A63] shrink-0" />
    ) : toast.kind === 'error' ? (
      <AlertTriangle className="w-4 h-4 text-[#C2310C] shrink-0" />
    ) : (
      <Info className="w-4 h-4 text-[#C2310C] shrink-0" />
    );

  return (
    <div
      role="status"
      className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded border border-[#C8C0B0] bg-[#FFE4EA] px-4 py-2.5 text-xs font-medium text-[#261410] shadow-2xl"
    >
      {icon}
      <span className="leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={clearToast}
        aria-label="Dismiss notification"
        className="ml-1 text-[#5B423B] hover:text-[#261410] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
