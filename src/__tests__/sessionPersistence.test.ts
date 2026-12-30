import { describe, expect, it } from 'vitest';
import { createSessionPersistence, type AsyncKeyValueStore, type SyncKeyValueStore } from '../services/sessionPersistence';

function createMemoryStore(): {
  secure: AsyncKeyValueStore;
  legacy: SyncKeyValueStore;
  secureValues: Map<string, string>;
  legacyValues: Map<string, string>;
} {
  const secureValues = new Map<string, string>();
  const legacyValues = new Map<string, string>();
  const secure: AsyncKeyValueStore = {
    async getItem(key) { return secureValues.get(key) ?? null; },
    async setItem(key, value) { secureValues.set(key, value); },
    async removeItem(key) { secureValues.delete(key); },
  };
  const legacy: SyncKeyValueStore = {
    getItem(key) { return legacyValues.get(key) ?? null; },
    setItem(key, value) { legacyValues.set(key, value); },
    removeItem(key) { legacyValues.delete(key); },
  };
  return { secure, legacy, secureValues, legacyValues };
}

describe('session persistence boundary', () => {
  it('keeps browser/PWA sessions in localStorage without touching secure storage', async () => {
    const memory = createMemoryStore();
    const persistence = createSessionPersistence({
      native: false,
      ...memory,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await persistence.write('web-session');
    expect(memory.legacyValues.get('dashpie.auth.session.v1')).toBe('web-session');
    expect(memory.secureValues.size).toBe(0);
    await expect(persistence.read()).resolves.toBe('web-session');
    await persistence.remove();
    expect(memory.legacyValues.size).toBe(0);
  });

  it('migrates a legacy Android WebView session only after secure read-back succeeds', async () => {
    const memory = createMemoryStore();
    memory.legacyValues.set('dashpie.auth.session.v1', 'legacy-native-session');
    const persistence = createSessionPersistence({
      native: true,
      ...memory,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await expect(persistence.read()).resolves.toBe('legacy-native-session');
    expect(memory.secureValues.get('owner-session')).toBe('legacy-native-session');
    expect(memory.legacyValues.has('dashpie.auth.session.v1')).toBe(false);
  });

  it('retains the legacy Android session when secure migration fails', async () => {
    const memory = createMemoryStore();
    memory.legacyValues.set('dashpie.auth.session.v1', 'legacy-native-session');
    const failingSecure: AsyncKeyValueStore = {
      ...memory.secure,
      async setItem() { throw new Error('keystore unavailable'); },
    };
    const persistence = createSessionPersistence({
      native: true,
      secure: failingSecure,
      legacy: memory.legacy,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await expect(persistence.read()).rejects.toThrow('keystore unavailable');
    expect(memory.legacyValues.get('dashpie.auth.session.v1')).toBe('legacy-native-session');
  });

  it('does not fall back to plaintext localStorage when native secure storage fails', async () => {
    const memory = createMemoryStore();
    const failingSecure: AsyncKeyValueStore = {
      ...memory.secure,
      async setItem() { throw new Error('secure storage unavailable'); },
    };
    const persistence = createSessionPersistence({
      native: true,
      secure: failingSecure,
      legacy: memory.legacy,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await expect(persistence.write('new-session')).rejects.toThrow('secure storage unavailable');
    expect(memory.legacyValues.has('dashpie.auth.session.v1')).toBe(false);
  });

  it('uses the secure Android store for new sessions and removes legacy plaintext', async () => {
    const memory = createMemoryStore();
    memory.legacyValues.set('dashpie.auth.session.v1', 'old-session');
    const persistence = createSessionPersistence({
      native: true,
      ...memory,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await persistence.write('new-session');
    expect(memory.secureValues.get('owner-session')).toBe('new-session');
    expect(memory.legacyValues.has('dashpie.auth.session.v1')).toBe(false);
    await expect(persistence.read()).resolves.toBe('new-session');
  });

  it('removes native secure and legacy session records on sign-out', async () => {
    const memory = createMemoryStore();
    memory.secureValues.set('owner-session', 'native-session');
    memory.legacyValues.set('dashpie.auth.session.v1', 'legacy-session');
    const persistence = createSessionPersistence({
      native: true,
      ...memory,
      secureKey: 'owner-session',
      legacyKey: 'dashpie.auth.session.v1',
    });

    await persistence.remove();
    expect(memory.secureValues.size).toBe(0);
    expect(memory.legacyValues.size).toBe(0);
  });
});
