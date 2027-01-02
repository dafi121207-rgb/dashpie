import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { OAuthConsentPage } from './components/OAuthConsentPage';
import { OAuthGrantsModal } from './components/OAuthGrantsModal';
import { TaskProposalsModal } from './components/TaskProposalsModal';
import { AppShell } from './components/AppShell';
import { BackupModal } from './components/BackupModal';
import { DashboardView } from './components/DashboardView';
import { ConflictResolutionModal } from './components/ConflictResolutionModal';
import { DeviceManagementModal } from './components/DeviceManagementModal';
import { DesktopSettingsModal } from './components/DesktopSettingsModal';
import { DeadlinesView } from './components/DeadlinesView';
import { NotesView } from './components/NotesView';
import { ProjectsView } from './components/ProjectsView';
import { SearchModal } from './components/SearchModal';
import { ErrorBanner, LoadingSkeleton } from './components/States';
import { SyncStatusModal } from './components/SyncStatusModal';
import { TasksView } from './components/TasksView';
import { TrashModal } from './components/TrashModal';
import { WidgetLibraryModal } from './components/WidgetLibraryModal';
import type { SearchResult } from './domain/search';
import type {
  NoteInput,
  ProjectInput,
  Task,
  TaskInput,
  ViewRoute,
  WidgetSpan,
  WidgetType,
  WorkspaceSnapshot,
  SyncConflictResolution,
} from './domain/types';
import { deriveSyncStatus } from './services/syncAdapter';
import { dashpieAuth } from './services/supabaseAuth';
import { decideTaskProposal, listTaskProposals } from './services/taskProposals';
import { syncAdapter, syncConflictService, workspaceService } from './services/workspaceService';
import { isDesktopReminderEnabled, isDesktopShell, listenForDesktopQuickSearch, sendDesktopNotification } from './platform/desktop';
import { getAndroidBackAction, listenForAndroidAppResume, listenForAndroidBackButton, minimizeAndroidApp, initializeAndroidShell, getAndroidWidgetLaunchRoute, listenForAndroidWidgetRoute, updateAndroidHomeScreenWidget } from './platform/android';

function WorkspaceApp() {
  useEffect(() => { void initializeAndroidShell(); }, []);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<ViewRoute>('dashboard');
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const syncInFlight = useRef(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [desktopSettingsOpen, setDesktopSettingsOpen] = useState(false);
  const [oauthGrantsOpen, setOAuthGrantsOpen] = useState(false);
  const [taskProposalsOpen, setTaskProposalsOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await workspaceService.getSnapshot();
      setSnapshot(next);
      setActiveDashboardId((prev) => {
        if (prev && next.dashboards.some((d) => d.id === prev)) return prev;
        return next.dashboards.find((d) => d.isDefault)?.id ?? next.dashboards[0]?.id ?? null;
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load local workspace database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (snapshot) void updateAndroidHomeScreenWidget(snapshot);
  }, [snapshot]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    void getAndroidWidgetLaunchRoute().then((nextRoute) => {
      if (active && nextRoute) setRoute(nextRoute);
    });
    void listenForAndroidWidgetRoute((nextRoute) => setRoute(nextRoute)).then((stop) => {
      if (!active) stop?.();
      else unlisten = stop;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  const handleSyncNow = useCallback(async (): Promise<void> => {
    if (syncInFlight.current || !navigator.onLine || !syncAdapter.isConfigured()) return;
    syncInFlight.current = true;
    setSyncing(true);
    try {
      await syncAdapter.syncNow();
      await refresh();
    } finally {
      syncInFlight.current = false;
      setSyncing(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (!online || !syncAdapter.isConfigured()) return;
    void handleSyncNow();
    const interval = window.setInterval(() => void handleSyncNow(), 60_000);
    return () => window.clearInterval(interval);
  }, [online, handleSyncNow]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let active = true;
    void listenForAndroidAppResume(() => {
      void refresh();
      void handleSyncNow();
    }).then((stop) => {
      if (!active) stop?.();
      else unlisten = stop;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [refresh, handleSyncNow]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void listenForDesktopQuickSearch(() => setSearchOpen(true)).then((stop) => {
      unlisten = stop;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let active = true;
    void listenForAndroidBackButton(() => {
      const action = getAndroidBackAction({
        searchOpen, backupOpen, trashOpen, syncOpen, conflictOpen,
        devicesOpen, taskProposalsOpen, libraryOpen, desktopSettingsOpen, selectedNoteId, route,
      });

      switch (action) {
        case 'close-search': setSearchOpen(false); break;
        case 'close-conflict': setConflictOpen(false); break;
        case 'close-devices': setDevicesOpen(false); break;
        case 'close-task-proposals': setTaskProposalsOpen(false); break;
        case 'close-library': setLibraryOpen(false); break;
        case 'close-trash': setTrashOpen(false); break;
        case 'close-sync': setSyncOpen(false); break;
        case 'close-backup': setBackupOpen(false); break;
        case 'close-desktop-settings': setDesktopSettingsOpen(false); break;
        case 'clear-selected-note': setSelectedNoteId(null); break;
        case 'go-dashboard': setRoute('dashboard'); break;
        case 'minimize': void minimizeAndroidApp(); break;
      }
    }).then((stop) => {
      if (!active) stop?.();
      else unlisten = stop;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [
    searchOpen, backupOpen, trashOpen, syncOpen, conflictOpen,
    devicesOpen, taskProposalsOpen, libraryOpen, desktopSettingsOpen, selectedNoteId, route,
  ]);

  useEffect(() => {
    if (!snapshot || !isDesktopShell() || !isDesktopReminderEnabled()) return;

    let cancelled = false;
    const notifyUpcomingTasks = async () => {
      const today = new Date();
      const todayKey = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowKey = [tomorrow.getFullYear(), String(tomorrow.getMonth() + 1).padStart(2, '0'), String(tomorrow.getDate()).padStart(2, '0')].join('-');

      const candidates = snapshot.tasks
        .filter((task) => task.status !== 'Done' && Boolean(task.dueDate) && task.dueDate <= tomorrowKey)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 3);

      let sentKeys: string[] = [];
      try {
        sentKeys = JSON.parse(localStorage.getItem('dashpie.desktop.deadline-notified.v1') ?? '[]') as string[];
        if (!Array.isArray(sentKeys)) sentKeys = [];
      } catch {
        sentKeys = [];
      }

      for (const task of candidates) {
        if (cancelled) return;
        const key = `${task.id}:${task.dueDate}`;
        if (sentKeys.includes(key)) continue;
        const when = task.dueDate < todayKey ? 'overdue' : task.dueDate === todayKey ? 'due today' : 'due tomorrow';
        const sent = await sendDesktopNotification('Dashpie task reminder', `${task.title} is ${when} (${task.dueDate}).`);
        if (sent) {
          sentKeys.push(key);
          try {
            localStorage.setItem('dashpie.desktop.deadline-notified.v1', JSON.stringify(sentKeys.slice(-200)));
          } catch {
            // A notification is best-effort; local task data remains unaffected.
          }
        }
      }
    };

    void notifyUpcomingTasks();
    const timer = window.setInterval(() => void notifyUpcomingTasks(), 30 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [snapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setBackupOpen(false);
        setTrashOpen(false);
        setSyncOpen(false);
        setConflictOpen(false);
        setDevicesOpen(false);
        setLibraryOpen(false);
        setDesktopSettingsOpen(false);
        setOAuthGrantsOpen(false);
        setTaskProposalsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleTask = async (task: Task) => {
    await workspaceService.updateTask(task.id, { status: task.status === 'Done' ? 'Todo' : 'Done' });
    await refresh();
  };

  const handleSearchSelect = (result: SearchResult) => {
    if (result.kind === 'project') {
      setRoute('projects');
    } else if (result.kind === 'task') {
      setRoute('tasks');
    } else {
      setSelectedNoteId(result.id);
      setRoute('notes');
    }
  };

  const loadMutations = useCallback(() => workspaceService.listMutations(40), []);
  const loadConflicts = useCallback(() => syncConflictService.listUnresolved(), []);
  const loadDevices = useCallback(() => syncAdapter.listDevices(), []);
  const loadOAuthGrants = useCallback(() => dashpieAuth.listOAuthGrants(), []);
  const loadMcpClientAccess = useCallback(() => dashpieAuth.listMcpClientAccess(), []);
  const setMcpClientAccess = useCallback((clientId: string, enabled: boolean) => dashpieAuth.setMcpClientAccess(clientId, enabled), []);
  const revokeOAuthGrant = useCallback((clientId: string) => dashpieAuth.revokeOAuthGrant(clientId), []);
  const loadTaskProposals = useCallback(() => listTaskProposals(), []);
  const decideProposal = useCallback((id: string, decision: 'approve' | 'reject', deviceId: string, operation: import('./services/taskProposals').TaskProposal['operation']) => decideTaskProposal(id, decision, deviceId, operation), []);
  const handleRevokeDevice = useCallback(async (deviceId: string) => {
    await syncAdapter.revokeDevice(deviceId);
    await refresh();
  }, [refresh]);
  const handleRecoverCurrentDevice = useCallback(async () => {
    await syncAdapter.recoverCurrentDevice();
    if (navigator.onLine) await syncAdapter.syncNow();
    await refresh();
  }, [refresh]);
  const handleResolveConflict = useCallback(async (id: string, resolution: SyncConflictResolution, merged?: Record<string, unknown>) => {
    await syncConflictService.resolve(id, resolution, merged);
    await refresh();
    if (navigator.onLine) await handleSyncNow();
  }, [refresh, handleSyncNow]);

  const activeDashboard =
    snapshot?.dashboards.find((d) => d.id === activeDashboardId) ?? snapshot?.dashboards[0] ?? null;

  const syncInfo = snapshot
    ? deriveSyncStatus(snapshot, online, syncing)
    : { status: online ? ('local-only' as const) : ('offline' as const), label: online ? 'Local only' : 'Offline', detail: '' };

  const trashCount = snapshot
    ? snapshot.trashedProjects.length + snapshot.trashedTasks.length + snapshot.trashedNotes.length
    : 0;

  return (
    <AppShell
      route={route}
      onNavigate={setRoute}
      syncStatus={syncInfo.status}
      syncLabel={syncInfo.label}
      trashCount={trashCount}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenBackup={() => setBackupOpen(true)}
      onOpenTrash={() => setTrashOpen(true)}
      onOpenSync={() => setSyncOpen(true)}
      isDesktop={isDesktopShell()}
      onOpenDesktopSettings={() => setDesktopSettingsOpen(true)}
      onOpenOAuthGrants={() => setOAuthGrantsOpen(true)}
      onOpenTaskProposals={() => setTaskProposalsOpen(true)}
    >
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}

      {loading || !snapshot || !activeDashboard ? (
        loading ? <LoadingSkeleton /> : null
      ) : (
        <>
          {route === 'dashboard' && (
            <DashboardView
              dashboards={snapshot.dashboards}
              activeDashboard={activeDashboard}
              widgets={snapshot.widgets}
              projects={snapshot.projects}
              tasks={snapshot.tasks}
              notes={snapshot.notes}
              onSelectDashboard={setActiveDashboardId}
              onOpenLibrary={() => setLibraryOpen(true)}
              onNavigate={setRoute}
              onReorderWidgets={async (ids) => {
                await workspaceService.reorderWidgets(activeDashboard.id, ids);
                await refresh();
              }}
              onResizeWidget={async (id, span: WidgetSpan) => {
                await workspaceService.updateWidget(id, { colSpan: span });
                await refresh();
              }}
              onRemoveWidget={async (id) => {
                await workspaceService.removeWidget(id);
                await refresh();
              }}
              onToggleTask={handleToggleTask}
              onQuickAddTask={async (title) => {
                await workspaceService.createTask({ title });
                await refresh();
              }}
              onQuickAddNote={async (title, body) => {
                await workspaceService.createNote({ title, body });
                await refresh();
              }}
            />
          )}

          {route === 'projects' && (
            <ProjectsView
              projects={snapshot.projects}
              tasks={snapshot.tasks}
              onCreate={async (input: ProjectInput) => {
                await workspaceService.createProject(input);
                await refresh();
              }}
              onUpdate={async (id, patch) => {
                await workspaceService.updateProject(id, patch);
                await refresh();
              }}
              onDelete={async (id) => {
                await workspaceService.softDeleteProject(id);
                await refresh();
              }}
            />
          )}

          {route === 'tasks' && (
            <TasksView
              tasks={snapshot.tasks}
              projects={snapshot.projects}
              onCreate={async (input: TaskInput) => {
                await workspaceService.createTask(input);
                await refresh();
              }}
              onUpdate={async (id, patch) => {
                await workspaceService.updateTask(id, patch);
                await refresh();
              }}
              onDelete={async (id) => {
                await workspaceService.softDeleteTask(id);
                await refresh();
              }}
            />
          )}

          {route === 'notes' && (
            <NotesView
              notes={snapshot.notes}
              projects={snapshot.projects}
              selectedNoteId={selectedNoteId}
              onSelectNoteId={setSelectedNoteId}
              onCreate={async (input: NoteInput) => {
                const created = await workspaceService.createNote(input);
                await refresh();
                return created;
              }}
              onUpdate={async (id, patch) => {
                await workspaceService.updateNote(id, patch);
                await refresh();
              }}
              onDelete={async (id) => {
                await workspaceService.softDeleteNote(id);
                await refresh();
              }}
            />
          )}

          {route === 'deadlines' && (
            <DeadlinesView
              projects={snapshot.projects}
              tasks={snapshot.tasks}
              onNavigate={setRoute}
              onToggleTask={handleToggleTask}
            />
          )}

          <WidgetLibraryModal
            open={libraryOpen}
            onClose={() => setLibraryOpen(false)}
            dashboards={snapshot.dashboards}
            activeDashboard={activeDashboard}
            dashboardWidgets={snapshot.widgets.filter((w) => w.dashboardId === activeDashboard.id)}
            onSelectDashboard={(id) => setActiveDashboardId(id)}
            onCreateDashboard={async (name) => {
              const created = await workspaceService.createDashboard(name);
              setActiveDashboardId(created.id);
              await refresh();
            }}
            onRenameDashboard={async (id, name) => {
              await workspaceService.renameDashboard(id, name);
              await refresh();
            }}
            onDeleteDashboard={async (id) => {
              await workspaceService.deleteDashboard(id);
              await refresh();
            }}
            onAddWidget={async (type: WidgetType) => {
              await workspaceService.addWidget(activeDashboard.id, type);
              await refresh();
            }}
          />

          <SearchModal
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            projects={snapshot.projects}
            tasks={snapshot.tasks}
            notes={snapshot.notes}
            onSelect={handleSearchSelect}
          />

          <BackupModal
            open={backupOpen}
            onClose={() => setBackupOpen(false)}
            onExport={() => workspaceService.exportBackup()}
            onParse={(raw) => workspaceService.parseBackup(raw)}
            onImport={async (backup, mode) => {
              await workspaceService.importBackup(backup, mode);
              await refresh();
            }}
          />

          <TrashModal
            open={trashOpen}
            onClose={() => setTrashOpen(false)}
            projects={snapshot.trashedProjects}
            tasks={snapshot.trashedTasks}
            notes={snapshot.trashedNotes}
            onRestoreProject={async (id) => {
              await workspaceService.restoreProject(id);
              await refresh();
            }}
            onRestoreTask={async (id) => {
              await workspaceService.restoreTask(id);
              await refresh();
            }}
            onRestoreNote={async (id) => {
              await workspaceService.restoreNote(id);
              await refresh();
            }}
            onDeleteProjectForever={async (id) => {
              await workspaceService.permanentlyDeleteProject(id);
              await refresh();
            }}
            onDeleteTaskForever={async (id) => {
              await workspaceService.permanentlyDeleteTask(id);
              await refresh();
            }}
            onDeleteNoteForever={async (id) => {
              await workspaceService.permanentlyDeleteNote(id);
              await refresh();
            }}
          />

          <SyncStatusModal
            open={syncOpen}
            onClose={() => setSyncOpen(false)}
            snapshot={snapshot}
            syncLabel={syncInfo.label}
            syncDetail={syncInfo.detail}
            onLoadMutations={loadMutations}
            onSyncNow={handleSyncNow}
            syncing={syncing}
            conflictCount={snapshot.conflictMutationsCount}
            onOpenConflicts={() => { setSyncOpen(false); setConflictOpen(true); }}
            onOpenDevices={() => { setSyncOpen(false); setDevicesOpen(true); }}
          />
          <ConflictResolutionModal
            open={conflictOpen}
            onClose={() => setConflictOpen(false)}
            onLoadConflicts={loadConflicts}
            onResolve={handleResolveConflict}
          />
          <DeviceManagementModal
            open={devicesOpen}
            onClose={() => setDevicesOpen(false)}
            currentDeviceId={snapshot.syncState.deviceId}
            onLoadDevices={loadDevices}
            onRevoke={handleRevokeDevice}
            onRecoverCurrentDevice={handleRecoverCurrentDevice}
          />
          <OAuthGrantsModal
            open={oauthGrantsOpen}
            onClose={() => setOAuthGrantsOpen(false)}
            onLoad={loadOAuthGrants}
            onLoadAccess={loadMcpClientAccess}
            onSetAccess={setMcpClientAccess}
            onRevoke={revokeOAuthGrant}
          />
          <TaskProposalsModal
            deviceId={snapshot.syncState.deviceId}
            open={taskProposalsOpen}
            onClose={() => setTaskProposalsOpen(false)}
            onLoad={loadTaskProposals}
            onDecide={decideProposal}
          />
          {isDesktopShell() && (
            <DesktopSettingsModal
              open={desktopSettingsOpen}
              onClose={() => setDesktopSettingsOpen(false)}
            />
          )}
        </>
      )}
    </AppShell>
  );
}


export default function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname.endsWith('/oauth/consent')) {
    return <AuthGate><OAuthConsentPage /></AuthGate>;
  }
  return <AuthGate><WorkspaceApp /></AuthGate>;
}
