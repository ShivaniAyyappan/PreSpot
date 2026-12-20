import React, { useEffect } from 'react';
import { AdminShell } from './components/layout/AdminShell';
import { GuidedDemoBar } from './components/layout/GuidedDemoBar';
import { ToastHost } from './components/ui/Feedback';
import { OfflineIndicator } from './components/ui/PWAInstall';
import { PreSpotLogo } from './components/ui/PreSpotLogo';
import { FieldOfficerApp } from './pages/FieldDashboard/FieldOfficerApp';
import { LoginPage } from './pages/Login/LoginPage';
import { useAppStore } from './stores/useAppStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering issue occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[PreSpot] Recovered UI error:', error);
  }

  private handleReloadView = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleResetDemo = () => {
    try {
      localStorage.removeItem('prespot_demo_session_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#EBE9E1] p-6 text-center text-[#261410]">
          <div className="max-w-md rounded-md border border-[#C8C0B0] bg-[#FFFFFF] p-6 space-y-4">
            <div className="flex justify-center">
              <PreSpotLogo />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold">Workspace recovered from an error</h1>
              <p className="text-xs text-[#5B423B] leading-relaxed">{this.state.message}</p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleReloadView}
                className="rounded bg-[#E43D12] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer"
              >
                Resume view
              </button>
              <button
                type="button"
                onClick={this.handleResetDemo}
                className="rounded border border-[#C8C0B0] bg-[#E1DDD2] px-4 py-2 text-xs font-medium text-[#261410] hover:border-[#E43D12] cursor-pointer"
              >
                Reload platform
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const initialize = useAppStore((s) => s.initialize);
  const isLoading = useAppStore((s) => s.isLoading);
  const loadError = useAppStore((s) => s.loadError);
  const session = useAppStore((s) => s.session);

  useEffect(() => {
    initialize();
  }, [initialize]);

  if (isLoading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#EBE9E1] text-[#261410] gap-3">
        <PreSpotLogo />
        <p className="text-xs text-[#5B423B]">
          Loading NH 32 corridor segments and calculating geographical priority scores…
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#EBE9E1] p-6 text-center text-[#261410]">
        <div className="max-w-md rounded-md border border-[#E43D12]/40 bg-[#FFFFFF] p-6 space-y-3">
          <h1 className="text-base font-semibold">Corridor dataset could not be loaded</h1>
          <p className="text-xs text-[#5B423B]">{loadError}</p>
          <button
            type="button"
            onClick={() => initialize()}
            className="rounded bg-[#E43D12] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#C7320B] cursor-pointer"
          >
            Retry loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <AppErrorBoundary>
      {!session.isAuthenticated ? (
        <LoginPage />
      ) : session.role === 'ADMIN' ? (
        <AdminShell />
      ) : (
        <FieldOfficerApp />
      )}
      <GuidedDemoBar />
      <ToastHost />
      <OfflineIndicator />
    </AppErrorBoundary>
  );
}
