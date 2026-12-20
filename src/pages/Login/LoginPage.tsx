import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Smartphone } from 'lucide-react';
import { PreSpotLogo } from '../../components/ui/PreSpotLogo';
import { useAppStore } from '../../stores/useAppStore';

export const LoginPage: React.FC = () => {
  const loginAs = useAppStore((s) => s.loginAs);
  const corridor = useAppStore((s) => s.corridor);

  const [email, setEmail] = useState('admin.demo@prespot.local');
  const [password, setPassword] = useState('demo-pass-2026');
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Enter demonstration credentials or use the quick role access buttons below.');
      return;
    }
    setError(null);
    if (email.toLowerCase().includes('officer') || email.toLowerCase().includes('priya')) {
      loginAs('FIELD_OFFICER', 'OFF-002');
    } else {
      loginAs('ADMIN');
    }
  };

  return (
    <div className="topo-surface relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#EBE9E1] px-4 py-10">
      {/* Subtle cartographic alignment grid */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {Array.from({ length: 14 }).map((_, i) => (
          <line
            key={`v-${i}`}
            x1={i * 120}
            y1="0"
            x2={i * 120}
            y2="900"
            stroke="#C8C0B0"
            strokeWidth="1"
          />
        ))}
        {Array.from({ length: 9 }).map((_, i) => (
          <line
            key={`h-${i}`}
            x1="0"
            y1={i * 110}
            x2="1440"
            y2={i * 110}
            stroke="#C8C0B0"
            strokeWidth="1"
          />
        ))}
        {/* Restrained NH 32 corridor alignment schematic */}
        <path
          d="M 1060 -20 C 1010 140, 960 240, 930 350 C 900 460, 860 550, 790 670 C 730 770, 680 840, 620 940"
          fill="none"
          stroke="#C8C0B0"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d="M 1060 -20 C 1010 140, 960 240, 930 350 C 900 460, 860 550, 790 670 C 730 770, 680 840, 620 940"
          fill="none"
          stroke="#E43D12"
          strokeOpacity="0.45"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M 1060 -20 C 1010 140, 960 240, 930 350 C 900 460, 860 550, 790 670 C 730 770, 680 840, 620 940"
          fill="none"
          stroke="#261410"
          strokeOpacity="0.18"
          strokeWidth="1"
          strokeDasharray="10 14"
        />
      </svg>

      <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        {/* Left editorial identity */}
        <div className="lg:col-span-7 space-y-5">
          <PreSpotLogo />
          <h1 className="text-3xl sm:text-[38px] font-semibold tracking-tight text-[#261410] leading-[1.15] [text-wrap:balance]">
            Identify highway risks before they become incidents.
          </h1>
          <p className="max-w-xl text-sm sm:text-[15px] text-[#5B423B] leading-relaxed">
            Infrastructure monitoring and inspection workspace for the{' '}
            <span className="text-[#261410] font-medium">Chengalpattu–Tindivanam NH 32</span>{' '}
            corridor. Evaluates 100-metre road segments from observable geometry independently of
            historical crash logs, with 3D review and field inspection workflows.
          </p>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-1 text-xs text-[#5B423B]">
            <span className="font-mono text-[#261410] tabular-nums">
              {corridor?.metadata.totalSegments ?? '636'} segments
            </span>
            <span aria-hidden="true" className="text-[#C8C0B0]">/</span>
            <span className="font-mono text-[#261410] tabular-nums">
              {corridor?.metadata.totalLengthKm ?? '63.5'} km corridor
            </span>
            <span aria-hidden="true" className="text-[#C8C0B0]">/</span>
            <span>Independent demonstration platform</span>
          </div>
          {corridor?.usedDemoFallback && (
            <div className="text-[11px] text-[#8F6504]">
              Using bundled /demo-data/ fallback corridor dataset.
            </div>
          )}
        </div>

        {/* Right login panel */}
        <div className="lg:col-span-5">
          <div className="rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-6 shadow-[0_12px_32px_rgba(38,20,16,0.12)]">
            <h2 className="text-base font-semibold text-[#261410]">Operations centre sign-in</h2>
            <p className="mt-1 text-xs text-[#5B423B] leading-relaxed">
              Local demonstration access only. Records are stored in this browser (with automatic
              in-memory fallback if storage is restricted).
            </p>

            {/* Primary one-click demo access */}
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => loginAs('ADMIN')}
                className="flex w-full items-center justify-between rounded bg-[#E43D12] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  Continue as Administrator
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => loginAs('FIELD_OFFICER', 'OFF-002')}
                className="flex w-full items-center justify-between rounded border border-[#C8C0B0] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#C2310C]" />
                  Continue as Field Officer
                </span>
                <ArrowRight className="w-4 h-4 text-[#5B423B]" />
              </button>
            </div>

            <div className="my-5 flex items-center gap-3 text-[11px] text-[#5B423B]">
              <div className="h-px flex-1 bg-[#C8C0B0]" />
              <span>or sample credentials</span>
              <div className="h-px flex-1 bg-[#C8C0B0]" />
            </div>

            <form onSubmit={handleSignIn} className="space-y-3">
              {error && (
                <div className="rounded border border-[#E43D12]/40 bg-[#E43D12]/10 px-3 py-2 text-xs text-[#F2A0A0]">
                  {error}
                </div>
              )}
              <div>
                <label htmlFor="login-email" className="block text-[11px] font-medium text-[#5B423B] mb-1">
                  Employee ID or email
                </label>
                <input
                  id="login-email"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] font-mono"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-[11px] font-medium text-[#5B423B] mb-1">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] px-3 py-2 text-xs text-[#261410] font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded border border-[#C8C0B0] bg-[#FFFFFF] py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] transition-colors cursor-pointer"
              >
                Sign in
              </button>
              <p className="text-[10px] text-[#5B423B] leading-snug">
                Example accounts: <span className="font-mono">admin.demo@prespot.local</span> or{' '}
                <span className="font-mono">officer.demo@prespot.local</span>. Not for production use.
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
