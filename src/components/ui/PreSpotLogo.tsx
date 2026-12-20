import React from 'react';

interface PreSpotLogoProps {
  compact?: boolean;
  className?: string;
}

export const PreSpotLogo: React.FC<PreSpotLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        width={compact ? 26 : 28}
        height={compact ? 26 : 28}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="10" fill="#FFFFFF" stroke="#C8C0B0" strokeWidth="2.5" />
        <path
          d="M17 50L26 14H38L47 50"
          stroke="#261410"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M32 22V28M32 34V40M32 46V50"
          stroke="#D6536D"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="32" cy="14" r="5" fill="#E43D12" />
      </svg>
      {!compact && (
        <span className="text-[14px] font-semibold tracking-tight text-[#261410] whitespace-nowrap">
          PreSpot
        </span>
      )}
    </div>
  );
};
