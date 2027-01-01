import type { ReactNode } from 'react';
import {
  LayoutGrid,
  FolderKanban,
  CheckSquare,
  FileText,
  CalendarClock,
  Search,
  DatabaseBackup,
  Trash2,
  Wifi,
  WifiOff,
  AlertTriangle,
  HardDrive,
  RefreshCw,
  Monitor,
  ShieldCheck,
  ClipboardCheck,
} from 'lucide-react';
import type { SyncStatus, ViewRoute } from '../domain/types';
import { DashpieLogo } from './Icons';

interface NavItem {
  id: ViewRoute;
  label: string;
  shortLabel: string;
  icon: typeof LayoutGrid;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutGrid },
  { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
  { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'notes', label: 'Notes', shortLabel: 'Notes', icon: FileText },
  { id: 'deadlines', label: 'Deadlines', shortLabel: 'Dates', icon: CalendarClock },
];

export function AppShell({
  route,
  onNavigate,
  syncStatus,
  syncLabel,
  trashCount,
  onOpenSearch,
  onOpenBackup,
  onOpenTrash,
  onOpenSync,
  isDesktop,
  onOpenDesktopSettings,
  onOpenOAuthGrants,
  onOpenTaskProposals,
  children,
}: {
  route: ViewRoute;
  onNavigate: (next: ViewRoute) => void;
  syncStatus: SyncStatus;
  syncLabel: string;
  trashCount: number;
  onOpenSearch: () => void;
  onOpenBackup: () => void;
  onOpenTrash: () => void;
  onOpenSync: () => void;
  isDesktop: boolean;
  onOpenDesktopSettings: () => void;
  onOpenOAuthGrants: () => void;
  onOpenTaskProposals: () => void;
  children: ReactNode;
}) {
  const SyncIcon =
    syncStatus === 'offline'
      ? WifiOff
      : syncStatus === 'conflict' || syncStatus === 'error'
        ? AlertTriangle
        : syncStatus === 'syncing'
          ? RefreshCw
          : syncStatus === 'local-only'
            ? HardDrive
            : Wifi;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      {/* Desktop Top Navigation Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="brand-btn"
            onClick={() => onNavigate('dashboard')}
            aria-label="Dashpie home"
          >
            <DashpieLogo size={28} />
            <span className="brand-wordmark">DASHPIE</span>
          </button>

          <nav className="topbar-nav" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-pill ${active ? 'is-active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                  {active && <span className="nav-active-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="topbar-right">
          <button
            type="button"
            className="search-trigger"
            onClick={onOpenSearch}
            aria-label="Open global search"
          >
            <Search size={16} aria-hidden="true" />
            <span className="search-trigger-label">Search</span>
            <kbd className="search-kbd">Ctrl K</kbd>
          </button>

          <button
            type="button"
            className={`sync-pill sync-${syncStatus}`}
            onClick={onOpenSync}
            aria-label={`Sync status: ${syncLabel}`}
          >
            <SyncIcon size={15} aria-hidden="true" />
            <span className="sync-pill-text">{syncLabel}</span>
          </button>
          {isDesktop && (
            <button
              type="button"
              className="icon-btn desktop-settings-trigger"
              onClick={onOpenDesktopSettings}
              aria-label="Desktop settings"
              title="Desktop settings"
            >
              <Monitor size={18} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            className="icon-btn mobile-only-action"
            onClick={onOpenBackup}
            aria-label="Backup and restore"
            title="Backup and restore"
          >
            <DatabaseBackup size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn mobile-only-action"
            onClick={onOpenOAuthGrants}
            aria-label="Authorized applications"
            title="Authorized applications"
          >
            <ShieldCheck size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn mobile-only-action"
            onClick={onOpenTaskProposals}
            aria-label="MCP task proposals"
            title="MCP task proposals"
          >
            <ClipboardCheck size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="shell-body">
        {/* Desktop Narrow Left Utility Rail */}
        <aside className="utility-rail" aria-label="Workspace utilities">
          <div className="rail-group">
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSearch}
              aria-label="Global search"
              title="Search (Ctrl+K)"
            >
              <Search size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenBackup}
              aria-label="Backup and restore"
              title="Backup & Restore"
            >
              <DatabaseBackup size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenOAuthGrants}
              aria-label="Authorized applications"
              title="Authorized applications"
            >
              <ShieldCheck size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenTaskProposals}
              aria-label="MCP task proposals"
              title="MCP task proposals"
            >
              <ClipboardCheck size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn rail-badge-wrap"
              onClick={onOpenTrash}
              aria-label={`Trash (${trashCount} items)`}
              title={`Trash (${trashCount})`}
            >
              <Trash2 size={18} aria-hidden="true" />
              {trashCount > 0 && <span className="rail-count">{trashCount > 9 ? '9+' : trashCount}</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Surface */}
        <main className="main-content" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-item ${active ? 'is-active' : ''}`}
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
