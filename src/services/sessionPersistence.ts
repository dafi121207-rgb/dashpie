export interface AsyncKeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface SyncKeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SessionPersistenceOptions {
  native: boolean;
  secure: AsyncKeyValueStore;
  legacy: SyncKeyValueStore;
  secureKey: string;
  legacyKey: string;
}

/**
 * Browser/PWA sessions remain in localStorage. Android native sessions are stored
 * through the injected secure store; a legacy WebView localStorage session is
 * migrated only after a successful write and read-back verification.
 */
export function createSessionPersistence(options: SessionPersistenceOptions) {
  const { native, secure, legacy, secureKey, legacyKey } = options;

  return {
    async read(): Promise<string | null> {
      if (!native) return legacy.getItem(legacyKey);

      const secureValue = await secure.getItem(secureKey);
      if (secureValue !== null) return secureValue;

      const legacyValue = legacy.getItem(legacyKey);
      if (legacyValue === null) return null;

      await secure.setItem(secureKey, legacyValue);
      const verifiedValue = await secure.getItem(secureKey);
      if (verifiedValue !== legacyValue) {
        throw new Error('Sesi lama belum berhasil dipindahkan ke penyimpanan aman Android. Data sesi lama tetap dipertahankan.');
      }

      legacy.removeItem(legacyKey);
      return verifiedValue;
    },

    async write(value: string): Promise<void> {
      if (!native) {
        legacy.setItem(legacyKey, value);
        return;
      }

      await secure.setItem(secureKey, value);
      const verifiedValue = await secure.getItem(secureKey);
      if (verifiedValue !== value) {
        throw new Error('Penyimpanan sesi aman Android gagal diverifikasi. Login tidak disimpan.');
      }
      legacy.removeItem(legacyKey);
    },

    async remove(): Promise<void> {
      if (native) await secure.removeItem(secureKey);
      legacy.removeItem(legacyKey);
    },
  };
}
