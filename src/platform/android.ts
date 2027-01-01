import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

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
