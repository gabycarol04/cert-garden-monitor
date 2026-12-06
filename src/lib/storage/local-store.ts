import { MAX_DOMAINS } from '@/lib/domains/parse';

/**
 * Valor guardado en localStorage que React puede leer con useSyncExternalStore.
 * Solo se usa en el navegador.
 */
export interface LocalStore<T> {
  get(): T;
  getServer(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
}

function createLocalStore<T>(key: string, fallback: T, parse: (raw: string) => T): LocalStore<T> {
  const listeners = new Set<() => void>();
  let lastRaw: string | null = null;
  let lastValue: T = fallback;

  const read = (): T => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return lastValue;
    }
    if (raw === lastRaw) return lastValue;
    lastRaw = raw;
    try {
      lastValue = raw === null ? fallback : parse(raw);
    } catch {
      lastValue = fallback;
    }
    return lastValue;
  };

  const notify = () => listeners.forEach((l) => l());

  return {
    get: read,
    getServer: () => fallback,
    set(value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Almacenamiento lleno o desactivado: se mantiene en memoria.
        lastRaw = JSON.stringify(value);
        lastValue = value;
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      const onStorage = (e: StorageEvent) => e.key === key && listener();
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

const EMPTY: string[] = [];

/** Mi lista (Requirement 4.9). */
export const domainsStore = createLocalStore<string[]>('cgm.domains', EMPTY, (raw) => {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) return EMPTY;
  return value.filter((d): d is string => typeof d === 'string').slice(0, MAX_DOMAINS);
});

/** Menú colapsado o expandido (Requirement 2.5). */
export const sidebarStore = createLocalStore<boolean>('cgm.sidebarCollapsed', false, (raw) => JSON.parse(raw) === true);
