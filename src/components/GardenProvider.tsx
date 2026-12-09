'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ApiError, requestCheck } from '@/lib/client/api-client';
import { EXAMPLE_DOMAINS } from '@/lib/domains/parse';
import { planAdd, type AddPlan } from '@/lib/domains/plan-add';
import { domainsStore } from '@/lib/storage/local-store';
import type { CertResult } from '@/types/cert';

/** Revisión automática cada 6 horas (Requirement 8.2). */
export const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type { AddPlan };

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
  addFromText: (text: string) => AddPlan;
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
    const done = (domains: readonly string[]) =>
      setPending((prev) => {
        const next = new Set(prev);
        domains.forEach((d) => next.delete(d));
        return next;
      });
    setPending((prev) => new Set([...prev, ...list]));
    try {
      // Requirement 4.16: si hay más dominios que el Límite por petición llegan en tandas;
      // cada tanda actualiza sus tarjetas, y "Última revisión" cambia una sola vez al final.
      const { results: fresh, error } = await requestCheck(list, (batch) => {
        setResults((prev) => {
          const next = { ...prev };
          for (const r of batch) next[r.domain] = r;
          return next;
        });
        done(batch.map((r) => r.domain));
      });
      if (fresh.length > 0) setLastCheckedAt(new Date());
      setApiError(error ? { status: error.status } : null);
    } catch (err) {
      setApiError({ status: err instanceof ApiError ? err.status : null });
    } finally {
      done(list);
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

  /** Calcula contra Mi lista actual, guarda lo que cabe y lo revisa de inmediato (Requirement 4.1 y 16.13). */
  const addFromText = useCallback(
    (text: string): AddPlan => {
      const current = domainsStore.get();
      const plan = planAdd(text, current);
      if (plan.toAdd.length > 0) {
        domainsStore.set([...current, ...plan.toAdd]);
        void runCheck(plan.toAdd);
      }
      return plan;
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
