'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ApiError, requestCheck } from '@/lib/client/api-client';
import { EXAMPLE_DOMAINS, MAX_DOMAINS, parseTarget, splitDomainInput, targetKey } from '@/lib/domains/parse';
import { domainsStore } from '@/lib/storage/local-store';
import type { CertResult } from '@/types/cert';

/** Revisión automática cada 6 horas (Requirement 8.2). */
export const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface AddReport {
  added: string[];
  invalid: string[];
  duplicates: string[];
  overLimit: string[];
}

interface GardenState {
  /** Mi lista, tal como está guardada. */
  myDomains: readonly string[];
  /** True cuando Mi lista está vacía y se muestra la Lista de ejemplo (Requirement 4.10). */
  isExample: boolean;
  /** Dominios que muestran las vistas. */
  domains: readonly string[];
  results: Readonly<Record<string, CertResult>>;
  pending: ReadonlySet<string>;
  lastCheckedAt: Date | null;
  /** Fallo de la última consulta: null si salió bien; status null si no hubo respuesta. */
  apiError: { status: number | null } | null;
  addFromText: (text: string) => AddReport;
  remove: (domain: string) => void;
  checkNow: () => void;
}

const GardenContext = createContext<GardenState | null>(null);

function shownDomains(list: readonly string[]): readonly string[] {
  return list.length === 0 ? EXAMPLE_DOMAINS : list;
}

export function GardenProvider({ children }: { children: ReactNode }) {
  const myDomains = useSyncExternalStore(domainsStore.subscribe, domainsStore.get, domainsStore.getServer);
  const [results, setResults] = useState<Record<string, CertResult>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [apiError, setApiError] = useState<{ status: number | null } | null>(null);

  const isExample = myDomains.length === 0;
  const domains = shownDomains(myDomains);

  const runCheck = useCallback(async (list: readonly string[]) => {
    if (list.length === 0) return;
    setPending((prev) => new Set([...prev, ...list]));
    try {
      const fresh = await requestCheck([...list]);
      setResults((prev) => {
        const next = { ...prev };
        for (const r of fresh) next[r.domain] = r;
        return next;
      });
      setLastCheckedAt(new Date());
      setApiError(null);
    } catch (err) {
      setApiError({ status: err instanceof ApiError ? err.status : null });
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        list.forEach((d) => next.delete(d));
        return next;
      });
    }
  }, []);

  // Requirement 8.1 y 8.2: revisar al abrir la aplicación y luego cada 6 horas.
  useEffect(() => {
    const checkAll = () => void runCheck(shownDomains(domainsStore.get()));
    const first = window.setTimeout(checkAll, 0);
    const id = window.setInterval(checkAll, REFRESH_INTERVAL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [runCheck]);

  const addFromText = useCallback(
    (text: string): AddReport => {
      const current = domainsStore.get();
      const report: AddReport = { added: [], invalid: [], duplicates: [], overLimit: [] };
      for (const token of splitDomainInput(text)) {
        const target = parseTarget(token);
        if (!target) {
          report.invalid.push(token);
          continue;
        }
        const key = targetKey(target);
        if (current.includes(key) || report.added.includes(key)) report.duplicates.push(key);
        else if (current.length + report.added.length >= MAX_DOMAINS) report.overLimit.push(key);
        else report.added.push(key);
      }
      if (report.added.length > 0) {
        domainsStore.set([...current, ...report.added]);
        void runCheck(report.added); // Requirement 4.1: revisar de inmediato
      }
      return report;
    },
    [runCheck],
  );

  const remove = useCallback(
    (domain: string) => {
      const next = domainsStore.get().filter((d) => d !== domain);
      domainsStore.set(next);
      setResults((prev) => {
        const copy = { ...prev };
        delete copy[domain];
        return copy;
      });
      // Si Mi lista queda vacía vuelve a mostrarse la Lista de ejemplo.
      if (next.length === 0) void runCheck(EXAMPLE_DOMAINS);
    },
    [runCheck],
  );

  const checkNow = useCallback(() => void runCheck(shownDomains(domainsStore.get())), [runCheck]);

  const value = useMemo<GardenState>(
    () => ({ myDomains, isExample, domains, results, pending, lastCheckedAt, apiError, addFromText, remove, checkNow }),
    [myDomains, isExample, domains, results, pending, lastCheckedAt, apiError, addFromText, remove, checkNow],
  );

  return <GardenContext.Provider value={value}>{children}</GardenContext.Provider>;
}

export function useGarden(): GardenState {
  const ctx = useContext(GardenContext);
  if (!ctx) throw new Error('useGarden debe usarse dentro de GardenProvider');
  return ctx;
}
