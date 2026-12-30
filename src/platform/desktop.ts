export const DESKTOP_REMINDERS_KEY = 'dashpie.desktop.deadline-reminders.v1';

interface TauriWindowApi {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  isMaximized(): Promise<boolean>;
}

interface AutostartApi {
  enable(): Promise<void>;
  disable(): Promise<void>;
  isEnabled(): Promise<boolean>;
}

interface NotificationApi {
  isPermissionGranted(): Promise<boolean>;
  requestPermission(): Promise<'granted' | 'denied' | 'default' | string>;
  sendNotification(options: { title: string; body: string }): void;
}

interface EventApi {
  listen<T>(event: string, handler: (event: { payload: T }) => void): Promise<() => void>;
}

interface TauriGlobalApi {
  window: { getCurrentWindow(): TauriWindowApi };
  autostart: AutostartApi;
  notification: NotificationApi;
  event: EventApi;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: object;
    __TAURI__?: TauriGlobalApi;
  }
}

export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ && window.__TAURI__);
}

export function isDesktopReminderEnabled(): boolean {
  if (!isDesktopShell()) return false;
  try {
    return window.localStorage.getItem(DESKTOP_REMINDERS_KEY) === 'true';
  } catch {
    return false;
  }
}

export async function setDesktopReminderEnabled(enabled: boolean): Promise<boolean> {
  if (!isDesktopShell()) return false;
  const notification = window.__TAURI__!.notification;
  if (enabled && !(await notification.isPermissionGranted())) {
    const permission = await notification.requestPermission();
    if (permission !== 'granted') return false;
  }
  window.localStorage.setItem(DESKTOP_REMINDERS_KEY, String(enabled));
  return true;
}

export async function sendDesktopNotification(title: string, body: string): Promise<boolean> {
  if (!isDesktopShell()) return false;
  const notification = window.__TAURI__!.notification;
  if (!(await notification.isPermissionGranted())) return false;
  notification.sendNotification({ title, body });
  return true;
}

export async function listenForDesktopQuickSearch(
  callback: () => void,
): Promise<(() => void) | null> {
  if (!isDesktopShell()) return null;
  return window.__TAURI__!.event.listen('dashpie:quick-search', callback);
}

export async function getDesktopAutostartEnabled(): Promise<boolean> {
  if (!isDesktopShell()) return false;
  return window.__TAURI__!.autostart.isEnabled();
}

export async function setDesktopAutostartEnabled(enabled: boolean): Promise<void> {
  if (!isDesktopShell()) throw new Error('Desktop runtime is not available.');
  const api = window.__TAURI__!.autostart;
  if (enabled) await api.enable();
  else await api.disable();
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (!isDesktopShell()) return;
  await window.__TAURI__!.window.getCurrentWindow().minimize();
}

export async function toggleDesktopMaximize(): Promise<void> {
  if (!isDesktopShell()) return;
  await window.__TAURI__!.window.getCurrentWindow().toggleMaximize();
}
