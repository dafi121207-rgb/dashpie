import { useState, type ReactNode } from 'react';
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
  Pin,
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
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const sidebarExpanded = sidebarPinned || sidebarHovered;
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

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = route === item.id;
    return (
      <button
        key={item.id}
        type="button"
        className={`rail-item ${active ? 'is-active' : ''}`}
        onClick={() => onNavigate(item.id)}
        aria-current={active ? 'page' : undefined}
        title={item.label}
      >
        <span className="rail-item-icon"><Icon size={19} aria-hidden="true" /></span>
        <span className="rail-item-label">{item.label}</span>
        {active && <span className="nav-active-dot" aria-hidden="true" />}
      </button>
    );
  };

  const renderUtility = (label: string, Icon: typeof Search, onClick: () => void) => (
    <button type="button" className="rail-item" onClick={onClick} title={label} aria-label={label}>
      <span className="rail-item-icon"><Icon size={19} aria-hidden="true" /></span>
      <span className="rail-item-label">{label}</span>
    </button>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>

      <header className="topbar">
        <div className="topbar-left">
          <button type="button" className="brand-btn" onClick={() => onNavigate('dashboard')} aria-label="Dashpie home">
            <DashpieLogo size={28} />
            <span className="brand-wordmark">DASHPIE</span>
          </button>
        </div>

        <div className="topbar-right">
          <button type="button" className="search-trigger" onClick={onOpenSearch} aria-label="Open global search">
            <Search size={16} aria-hidden="true" />
            <span className="search-trigger-label">Search</span>
            <kbd className="search-kbd">Ctrl K</kbd>
          </button>

          <button type="button" className={`sync-pill sync-${syncStatus}`} onClick={onOpenSync} aria-label={`Sync status: ${syncLabel}`}>
            <SyncIcon size={15} aria-hidden="true" />
            <span className="sync-pill-text">{syncLabel}</span>
          </button>

          <button type="button" className="icon-btn mobile-only-action" onClick={onOpenBackup} aria-label="Backup and restore" title="Backup and restore">
            <DatabaseBackup size={18} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn mobile-only-action" onClick={onOpenOAuthGrants} aria-label="Authorized applications" title="Authorized applications">
            <ShieldCheck size={18} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn mobile-only-action" onClick={onOpenTaskProposals} aria-label="MCP task proposals" title="MCP task proposals">
            <ClipboardCheck size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className={"shell-body" + (sidebarExpanded ? " has-expanded-sidebar" : "")}>
        <aside
  className={"utility-rail" + (sidebarPinned ? " is-pinned" : "")}
  aria-label="Workspace navigation"
  onMouseEnter={() => setSidebarHovered(true)}
  onMouseLeave={() => setSidebarHovered(false)}
  onFocusCapture={() => setSidebarHovered(true)}
  onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSidebarHovered(false); }}
>
          <div className="rail-layout">
            <div className="rail-brand">
              <span className="rail-brand-mark"><DashpieLogo size={27} /></span>
              <span className="rail-brand-label">WORKSPACE</span>
            </div>

            <nav className="rail-group rail-primary" aria-label="Primary navigation">
              {NAV_ITEMS.map(renderNavItem)}
            </nav>

            <div className="rail-divider" />

            <div className="rail-group" aria-label="Workspace utilities">
              {renderUtility('Search', Search, onOpenSearch)}
              {renderUtility('Sync & Storage', Wifi, onOpenSync)}
              {renderUtility('Backup & Restore', DatabaseBackup, onOpenBackup)}
              {renderUtility('Security', ShieldCheck, onOpenOAuthGrants)}
              {renderUtility('MCP task proposals', ClipboardCheck, onOpenTaskProposals)}
            </div>

            <div className="rail-spacer" />

            <div className="rail-divider" />
            <div className="rail-group">
              <button type="button" className="rail-item rail-badge-wrap" onClick={onOpenTrash} aria-label={`Trash (${trashCount} items)`} title={`Trash (${trashCount})`}>
                <span className="rail-item-icon"><Trash2 size={19} aria-hidden="true" />{trashCount > 0 && <span className="rail-count">{trashCount > 9 ? '9+' : trashCount}</span>}</span>
                <span className="rail-item-label">Trash</span>
              </button>
              {isDesktop && renderUtility('Desktop settings', Monitor, onOpenDesktopSettings)}
              <button
                type="button"
                className="rail-item rail-pin"
                onClick={() => setSidebarPinned((pinned) => !pinned)}
                aria-label={sidebarPinned ? 'Unpin expanded sidebar' : 'Pin expanded sidebar'}
                title={sidebarPinned ? 'Collapse sidebar' : 'Keep sidebar expanded'}
                aria-pressed={sidebarPinned}
              >
                <span className="rail-item-icon"><Pin size={18} aria-hidden="true" /></span>
                <span className="rail-item-label">{sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar'}</span>
              </button>
            </div>
          </div>
        </aside>

        <main className="main-content" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button key={item.id} type="button" className={`bottom-nav-item ${active ? 'is-active' : ''}`} onClick={() => onNavigate(item.id)} aria-current={active ? 'page' : undefined}>
              <Icon size={20} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
