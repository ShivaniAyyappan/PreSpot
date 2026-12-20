import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Box,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FlaskConical,
  LogOut,
  Map as MapIcon,
  Menu,
  Play,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { CreateInspectionModal } from '../inspections/CreateInspectionModal';
import { PreSpotLogo } from '../ui/PreSpotLogo';
import { PWAInstallButton } from '../ui/PWAInstall';
import { ActivityHistoryPage } from '../../pages/History/ActivityHistoryPage';
import { AlertsPage } from '../../pages/Alerts/AlertsPage';
import { CorrectiveActionsPage } from '../../pages/CorrectiveActions/CorrectiveActionsPage';
import { FieldOfficersPage } from '../../pages/FieldOfficers/FieldOfficersPage';
import { HighwayExplorerPage } from '../../pages/HighwayExplorer/HighwayExplorerPage';
import { InspectionsPage } from '../../pages/Inspections/InspectionsPage';
import { MethodologyPage } from '../../pages/Methodology/MethodologyPage';
import { OverviewPage } from '../../pages/Overview/OverviewPage';
import { RiskAnalysisPage } from '../../pages/RiskAnalysis/RiskAnalysisPage';
import { RiskScenarioSimulatorPage } from '../../pages/Simulator/RiskScenarioSimulatorPage';
import { SettingsPage } from '../../pages/Settings/SettingsPage';
import { ValidationLabPage } from '../../pages/Validation/ValidationLabPage';
import { useAppStore } from '../../stores/useAppStore';
import type { AdminView } from '../../types';

const NAV_ITEMS: Array<{ id: AdminView; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: MapIcon },
  { id: 'explorer3d', label: 'Highway Explorer', icon: Box },
  { id: 'scenario', label: 'Risk Simulator', icon: SlidersHorizontal },
  { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
  { id: 'analysis', label: 'Risk Analysis', icon: BarChart3 },
  { id: 'validation', label: 'Validation Lab', icon: FlaskConical },
  { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
  { id: 'officers', label: 'Field Officers', icon: Users },
  { id: 'actions', label: 'Corrective Actions', icon: Wrench },
  { id: 'history', label: 'Activity History', icon: Activity },
  { id: 'methodology', label: 'Methodology', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AdminShell: React.FC = () => {
  const adminView = useAppStore((s) => s.adminView);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const recordingCleanMode = useAppStore((s) => s.recordingCleanMode);
  const corridor = useAppStore((s) => s.corridor);
  const analysisMode = useAppStore((s) => s.analysisMode);
  const notifications = useAppStore((s) => s.notifications);
  const guidedDemoActive = useAppStore((s) => s.guidedDemoActive);

  const setAdminView = useAppStore((s) => s.setAdminView);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const switchRole = useAppStore((s) => s.switchRole);
  const logout = useAppStore((s) => s.logout);
  const setAnalysisMode = useAppStore((s) => s.setAnalysisMode);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const startGuidedDemo = useAppStore((s) => s.startGuidedDemo);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter(
    (n) => !n.read && (n.targetRole === 'ADMIN' || n.targetRole === 'ALL')
  ).length;

  const renderView = () => {
    switch (adminView) {
      case 'overview':
        return <OverviewPage />;
      case 'explorer3d':
        return <HighwayExplorerPage />;
      case 'scenario':
        return <RiskScenarioSimulatorPage />;
      case 'alerts':
        return <AlertsPage />;
      case 'analysis':
        return <RiskAnalysisPage />;
      case 'validation':
        return <ValidationLabPage />;
      case 'inspections':
        return <InspectionsPage />;
      case 'officers':
        return <FieldOfficersPage />;
      case 'actions':
        return <CorrectiveActionsPage />;
      case 'history':
        return <ActivityHistoryPage />;
      case 'methodology':
        return <MethodologyPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="topo-surface flex h-screen w-screen overflow-hidden bg-[#EBE9E1] text-[#261410]">
      {/* Desktop collapsible sidebar */}
      {!recordingCleanMode && (
        <aside
          className={`relative z-10 hidden md:flex shrink-0 flex-col border-r border-[#C8C0B0] bg-[#F5F3EC] transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[62px]' : 'w-[220px]'
          }`}
        >
          <div className="flex h-13 items-center justify-between border-b border-[#C8C0B0] bg-[#FFFFFF] px-3.5">
            <PreSpotLogo compact={sidebarCollapsed} />
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded p-1 text-[#5B423B] hover:bg-[#FFE4EA] hover:text-[#261410] cursor-pointer"
            >
              {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>
          <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = adminView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAdminView(id)}
                  title={sidebarCollapsed ? label : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FFA2B6]/45 text-[#261410] font-semibold ring-1 ring-inset ring-[#D6536D]/60 shadow-[0_1px_2px_rgba(38,20,16,0.06)]'
                      : 'text-[#5B423B] hover:bg-[#FFFFFF] hover:text-[#261410]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </nav>
          <div className="border-t border-[#C8C0B0] p-2 space-y-1">
            <button
              type="button"
              onClick={() => switchRole('FIELD_OFFICER', 'OFF-002')}
              className="flex w-full items-center gap-2.5 rounded-md border border-[#D6536D]/40 bg-[#D6536D]/12 px-2.5 py-2 text-xs font-semibold text-[#AD334D] hover:bg-[#D6536D] hover:text-[#FFFFFF] transition-colors cursor-pointer whitespace-nowrap"
              title="Switch to Field Officer mobile experience"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Field Officer View</span>}
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-xs text-[#5B423B] hover:bg-[#FFFFFF] hover:text-[#261410] cursor-pointer whitespace-nowrap"
              title="Sign out"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Sign out</span>}
            </button>
          </div>
        </aside>
      )}

      {/* Mobile slide-over navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-black/70">
          <aside className="flex h-full w-64 flex-col border-r border-[#C8C0B0] bg-[#F5F3EC] p-3">
            <div className="flex items-center justify-between pb-3 border-b border-[#C8C0B0]">
              <PreSpotLogo />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1 text-[#5B423B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="mt-2 flex-1 overflow-y-auto space-y-0.5">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setAdminView(id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded px-3 py-2.5 text-xs font-medium cursor-pointer ${
                    adminView === id ? 'bg-[#FFE4EA] text-[#C2310C]' : 'text-[#5B423B]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={() => switchRole('FIELD_OFFICER', 'OFF-002')}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded border border-[#C8C0B0] bg-[#FFE4EA] py-2.5 text-xs font-medium text-[#C2310C] cursor-pointer"
            >
              <Smartphone className="w-4 h-4" /> Switch to Field Officer
            </button>
          </aside>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Crisp elevated top bar clearly separated from canvas and sidebar */}
        <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[#C8C0B0] bg-[#FFFFFF] px-4 shadow-[0_1px_4px_rgba(38,20,16,0.06)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="md:hidden rounded p-1.5 text-[#5B423B] hover:text-[#261410] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#261410] whitespace-nowrap">
                NH 32 · Chengalpattu–Tindivanam
              </span>
              {corridor?.usedDemoFallback ? (
                <span
                  title="Loaded from /demo-data/ fallback because /data/ is unavailable"
                  className="inline-flex shrink-0 items-center rounded border border-[#D1960A] bg-[#EFB11D]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#261410] whitespace-nowrap"
                >
                  Demo data
                </span>
              ) : (
                <>
                  <span className="hidden lg:inline text-[#C8C0B0]">·</span>
                  <span className="hidden lg:inline text-[#5B423B] truncate">
                    {corridor?.metadata.classificationLabel ?? 'Verified dataset'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Core / Enhanced Demo mode toggle */}
            <button
              type="button"
              onClick={() =>
                setAnalysisMode(analysisMode === 'CORE' ? 'ENHANCED_DEMO' : 'CORE')
              }
              className={`hidden sm:inline-flex items-center rounded border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                analysisMode === 'CORE'
                  ? 'border-[#C8C0B0] bg-[#E1DDD2] text-[#261410] hover:border-[#D6536D]'
                  : 'border-[#C9900B] bg-[#EFB11D] text-[#261410]'
              }`}
              title="Toggle Core Analysis vs Enhanced Demo telemetry overlays"
            >
              {analysisMode === 'CORE' ? 'Core Analysis' : 'Enhanced Demo'}
            </button>

            <PWAInstallButton compact />

            {!guidedDemoActive && (
              <button
                type="button"
                onClick={startGuidedDemo}
                className="inline-flex items-center gap-1.5 rounded bg-[#E43D12] px-3 py-1.5 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#C7320B] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3 h-3" />
                Guided Demo
              </button>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative flex h-8 w-8 items-center justify-center rounded border border-[#C8C0B0] bg-[#FFFFFF] text-[#261410] hover:border-[#E43D12] cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#E43D12] text-[9px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-md glass-panel p-3 animate-view-enter">
                  <div className="flex items-center justify-between pb-2 border-b border-[#C8C0B0]">
                    <span className="text-xs font-semibold text-[#261410]">Notifications</span>
                    <button
                      type="button"
                      onClick={() => markAllNotificationsRead()}
                      className="text-[11px] text-[#C2310C] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="mt-2 max-h-60 overflow-y-auto divide-y divide-[#DBD5C8]">
                    {notifications.length === 0 ? (
                      <div className="py-4 text-center text-xs text-[#5B423B]">All caught up.</div>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div key={n.id} className="py-2 text-xs">
                          <div className="font-medium text-[#261410]">{n.title}</div>
                          <div className="mt-0.5 text-[11px] text-[#5B423B]">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active View Content */}
        <main key={adminView} className="relative flex-1 min-h-0 overflow-hidden animate-view-enter">
          {renderView()}
        </main>
      </div>

      <CreateInspectionModal />
    </div>
  );
};
