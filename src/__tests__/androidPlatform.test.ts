import { describe, expect, it } from 'vitest';
import { getAndroidBackAction, parseAndroidWidgetRoute } from '../platform/android';

const baseState = {
  searchOpen: false,
  backupOpen: false,
  trashOpen: false,
  syncOpen: false,
  conflictOpen: false,
  devicesOpen: false,
  libraryOpen: false,
  desktopSettingsOpen: false,
  selectedNoteId: null,
  route: 'dashboard',
};

describe('Android back-button navigation policy', () => {
  it('closes search before any underlying screen', () => {
    expect(getAndroidBackAction({ ...baseState, searchOpen: true, route: 'tasks' })).toBe('close-search');
  });

  it('closes one active dialog at a time using stable priority', () => {
    expect(getAndroidBackAction({ ...baseState, conflictOpen: true, devicesOpen: true })).toBe('close-conflict');
    expect(getAndroidBackAction({ ...baseState, devicesOpen: true, backupOpen: true })).toBe('close-devices');
  });

  it('clears an opened note before leaving Notes', () => {
    expect(getAndroidBackAction({ ...baseState, selectedNoteId: 'note-1', route: 'notes' })).toBe('clear-selected-note');
  });

  it('returns to Dashboard from secondary routes', () => {
    expect(getAndroidBackAction({ ...baseState, route: 'projects' })).toBe('go-dashboard');
  });

  it('minimizes instead of exiting at the root screen', () => {
    expect(getAndroidBackAction(baseState)).toBe('minimize');
  });
});


describe('Android Home Screen Widget deep links', () => {
  it('routes task and deadline actions to their matching app views', () => {
    expect(parseAndroidWidgetRoute('com.dashpie.workspace://widget/tasks')).toBe('tasks');
    expect(parseAndroidWidgetRoute('com.dashpie.workspace://widget/deadlines')).toBe('deadlines');
    expect(parseAndroidWidgetRoute('com.dashpie.workspace://widget/dashboard')).toBe('dashboard');
    expect(parseAndroidWidgetRoute('com.dashpie.workspace://widget/projects')).toBe('projects');
  });

  it('rejects unknown routes and unrelated URL schemes', () => {
    expect(parseAndroidWidgetRoute('com.dashpie.workspace://widget/settings')).toBeNull();
    expect(parseAndroidWidgetRoute('https://example.com/widget/tasks')).toBeNull();
    expect(parseAndroidWidgetRoute('not a url')).toBeNull();
  });
});
