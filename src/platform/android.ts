import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { formatShortDate } from '../domain/dates';
import type { ViewRoute, WorkspaceSnapshot } from '../domain/types';

interface DashpieWidgetPluginApi {
  updateWidgetData(options: { data: { openTasks: number; activeProjects: number; nextTaskTitle: string; nextTaskDueDate: string } }): Promise<void>;
}

const DashpieWidget = registerPlugin<DashpieWidgetPluginApi>('DashpieWidget');

function parseAndroidWidgetRoute(url: string): ViewRoute | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'com.dashpie.workspace:' || parsed.hostname !== 'widget') return null;
    const route = parsed.pathname.replace(/^\\/+|\\/+$/g, '');
    return route === 'tasks' || route === 'deadlines' || route === 'dashboard' ? route : null;
  } catch {
    return null;
  }
}

export async function getAndroidWidgetLaunchRoute(): Promise<ViewRoute | null> {
  if (!isAndroidNativeShell()) return null;
  try {
    const launch = await App.getLaunchUrl();
    return launch?.url ? parseAndroidWidgetRoute(launch.url) : null;
  } catch {
    return null;
  }
}

export async function listenForAndroidWidgetRoute(callback: (route: ViewRoute) => void): Promise<(() => void) | null> {
  if (!isAndroidNativeShell()) return null;
  try {
    const listener = await App.addListener('appUrlOpen', ({ url }) => {
      const route = parseAndroidWidgetRoute(url);
      if (route) callback(route);
    });
    return () => { void listener.remove(); };
  } catch {
    return null;
  }
}

export async function updateAndroidHomeScreenWidget(snapshot: WorkspaceSnapshot): Promise<void> {
  if (!isAndroidNativeShell()) return;
  const upcoming = snapshot.tasks
    .filter((task) => task.status !== 'Done' && Boolean(task.dueDate))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  try {
    await DashpieWidget.updateWidgetData({
      data: {
        openTasks: snapshot.tasks.filter((task) => task.status !== 'Done').length,
        activeProjects: snapshot.projects.filter((project) => !project.archived && project.status === 'Active').length,
        nextTaskTitle: upcoming?.title ?? 'No upcoming deadlines',
        nextTaskDueDate: upcoming?.dueDate ? formatShortDate(upcoming.dueDate) : '',
      },
    });
  } catch {
    // Widget refresh is best-effort and must never block normal workspace use.
  }
}
import { registerPlugin } from '@capacitor/core';
import type { WorkspaceSnapshot } from '../domain/types';

interface DashpieWidgetPluginApi {
  updateWidgetData(options: {
    data: {
      openTasks: number;
      activeProjects: number;
      nextTaskTitle: string;
      nextTaskDueDate: string;
    };
  }): Promise<void>;
}

const DashpieWidget = registerPlugin<DashpieWidgetPluginApi>('DashpieWidget');

export async function updateAndroidHomeScreenWidget(snapshot: WorkspaceSnapshot): Promise<void> {
  if (!isAndroidNativeShell()) return;
  const upcoming = snapshot.tasks
    .filter((task) => task.status !== 'Done' && Boolean(task.dueDate))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  try {
    await DashpieWidget.updateWidgetData({
      data: {
        openTasks: snapshot.tasks.filter((task) => task.status !== 'Done').length,
        activeProjects: snapshot.projects.filter((project) => !project.archived && project.status === 'Active').length,
        nextTaskTitle: upcoming?.title ?? 'No upcoming deadlines',
        nextTaskDueDate: upcoming?.dueDate ?? '',
      },
    });
  } catch {
    // A missing/older native widget implementation must not block the workspace.
  }
}

export interface AndroidBackState {
  searchOpen: boolean;
  backupOpen: boolean;
  trashOpen: boolean;
  syncOpen: boolean;
  conflictOpen: boolean;
  devicesOpen: boolean;
  taskProposalsOpen: boolean;
  libraryOpen: boolean;
  desktopSettingsOpen: boolean;
  selectedNoteId: string | null;
  route: string;
}

export type AndroidBackAction =
  | 'close-search' | 'close-conflict' | 'close-devices' | 'close-task-proposals' | 'close-library'
  | 'close-trash' | 'close-sync' | 'close-backup' | 'close-desktop-settings'
  | 'clear-selected-note' | 'go-dashboard' | 'minimize';

export function getAndroidBackAction(state: AndroidBackState): AndroidBackAction {
  if (state.searchOpen) return 'close-search';
  if (state.conflictOpen) return 'close-conflict';
  if (state.devicesOpen) return 'close-devices';
  if (state.taskProposalsOpen) return 'close-task-proposals';
  if (state.libraryOpen) return 'close-library';
  if (state.trashOpen) return 'close-trash';
  if (state.syncOpen) return 'close-sync';
  if (state.backupOpen) return 'close-backup';
  if (state.desktopSettingsOpen) return 'close-desktop-settings';
  if (state.selectedNoteId) return 'clear-selected-note';
  if (state.route !== 'dashboard') return 'go-dashboard';
  return 'minimize';
}

export function isAndroidNativeShell(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function initializeAndroidShell(): Promise<void> {
  if (!isAndroidNativeShell()) return;
  document.documentElement.classList.add('capacitor-android');
  try {
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.show();
  } catch {
    // Native UI polish must not prevent the local workspace from opening.
  }
}

export async function listenForAndroidBackButton(callback: () => void): Promise<(() => void) | null> {
  if (!isAndroidNativeShell()) return null;
  try {
    const listener = await App.addListener('backButton', callback);
    return () => { void listener.remove(); };
  } catch {
    return null;
  }
}

export async function listenForAndroidAppResume(callback: () => void): Promise<(() => void) | null> {
  if (!isAndroidNativeShell()) return null;
  try {
    const listener = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) callback();
    });
    return () => { void listener.remove(); };
  } catch {
    return null;
  }
}

export async function minimizeAndroidApp(): Promise<void> {
  if (!isAndroidNativeShell()) return;
  try {
    await App.minimizeApp();
  } catch {
    // Keep the app open if the native activity cannot be minimized.
  }
}
