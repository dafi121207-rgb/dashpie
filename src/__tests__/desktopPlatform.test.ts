import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DESKTOP_REMINDERS_KEY,
  isDesktopReminderEnabled,
  isDesktopShell,
  sendDesktopNotification,
  setDesktopReminderEnabled,
} from '../platform/desktop';

describe('Tauri desktop platform adapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps normal browser/PWA runtime separate from native APIs', async () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => null,
        setItem: () => undefined,
      },
    } as unknown as Window);

    expect(isDesktopShell()).toBe(false);
    expect(isDesktopReminderEnabled()).toBe(false);
    expect(await sendDesktopNotification('Test', 'PWA fallback')).toBe(false);
  });

  it('enables deadline reminders only after Windows notification permission is granted', async () => {
    const values = new Map<string, string>();
    const requestPermission = vi.fn(async () => 'granted');
    const mockWindow = {
      __TAURI_INTERNALS__: {},
      __TAURI__: {
        notification: {
          isPermissionGranted: async () => false,
          requestPermission,
          sendNotification: vi.fn(),
        },
        autostart: {
          enable: async () => undefined,
          disable: async () => undefined,
          isEnabled: async () => false,
        },
        window: {
          getCurrentWindow: () => ({
            minimize: async () => undefined,
            toggleMaximize: async () => undefined,
            isMaximized: async () => false,
          }),
        },
        event: { listen: async () => () => undefined },
      },
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    } as unknown as Window;
    vi.stubGlobal('window', mockWindow);

    const enabled = await setDesktopReminderEnabled(true);

    expect(enabled).toBe(true);
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(values.get(DESKTOP_REMINDERS_KEY)).toBe('true');
    expect(isDesktopReminderEnabled()).toBe(true);
  });

  it('does not enable desktop reminders when Windows permission is denied', async () => {
    const values = new Map<string, string>();
    const mockWindow = {
      __TAURI_INTERNALS__: {},
      __TAURI__: {
        notification: {
          isPermissionGranted: async () => false,
          requestPermission: async () => 'denied',
          sendNotification: vi.fn(),
        },
        autostart: { enable: vi.fn(), disable: vi.fn(), isEnabled: async () => false },
        window: { getCurrentWindow: () => ({}) },
        event: { listen: async () => () => undefined },
      },
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    } as unknown as Window;
    vi.stubGlobal('window', mockWindow);

    const enabled = await setDesktopReminderEnabled(true);

    expect(enabled).toBe(false);
    expect(values.has(DESKTOP_REMINDERS_KEY)).toBe(false);
  });
});
