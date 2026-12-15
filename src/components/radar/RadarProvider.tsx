'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { RadarClient, type ConnectionInfo, type DetailResult } from '@/lib/client/radar-client';
import { addEmission, radarMyDomains } from '@/lib/client/radar-emissions';
import { pushMatch, pushRow, shouldAnnounce, type FeedRow } from '@/lib/client/radar-feed';
import { RADAR_FINDINGS_IN_BROWSER } from '@/lib/config/radar-limits';
import { domainsStore } from '@/lib/storage/local-store';
import { emissionsStore, thresholdStore, watchlistStore } from '@/lib/storage/radar-store';
import type { Counters, Finding } from '@/types/radar';

export type EmissionFinding = Extract<Finding, { kind: 'emission' }>;

/** La notificación de brotes: el último que llegó y cuántos llegaron mientras estaba visible (Requirement 8.2). */
export interface SproutToast {
  latest: EmissionFinding;
  count: number;
}

interface RadarState {
  connection: ConnectionInfo;
  rows: FeedRow[];
  /** Los últimos 500 Hallazgos recibidos desde que se abrió la vista, para exportar (Requirement 14.1). */
  findings: Finding[];
  counters: Counters | null;
  /** Malezas imitadoras recibidas desde que se abrió la vista (Requirement 4.6). */
  weeds: number;
  /** Brotes en tu terreno recibidos desde que se abrió la vista (Requirement 4.6). */
  sprouts: number;
  toast: SproutToast | null;
  dismissToast: () => void;
  /** El último Hallazgo que se anuncia al lector de pantalla (Requirement 11.4). */
  announced: Finding | null;
  lastLiveEventAt: string | null;
  /** Se oculta el aviso de "hallazgos que no se recuperan" (Requirement 1.9). */
  dismissRecovered: () => void;
  /** La búsqueda que se envió al servidor, en minúsculas, o null (Requirement 5.1). */
  search: string | null;
  /** Envía o borra la búsqueda. Solo recibe textos ya validados de 3 a 100 caracteres, o null. */
  setSearch: (q: string | null) => void;
  /** Pide el detalle de un Evento (Requirement 9.1). */
  fetchDetail: (eventId: string) => Promise<DetailResult>;
}

const RadarContext = createContext<RadarState | null>(null);

const INITIAL: ConnectionInfo = { state: 'connecting', mode: null, liveAvailable: false, recoveredFromLoss: false, failure: null };

/**
 * Conexión del Radar de esta pestaña (cert-radar, Requirements 1.8 y 1.9). Solo se monta en
 * `/radar`: al salir de la vista o cerrar la pestaña, la conexión se cierra (Requirements 1.3 y 10.9).
 */
export function RadarProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<ConnectionInfo>(INITIAL);
  const [rows, setRows] = useState<FeedRow[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [counters, setCounters] = useState<Counters | null>(null);
  const [weeds, setWeeds] = useState(0);
  const [sprouts, setSprouts] = useState(0);
  const [toast, setToast] = useState<SproutToast | null>(null);
  const [announced, setAnnounced] = useState<Finding | null>(null);
  const [lastLiveEventAt, setLastLiveEventAt] = useState<string | null>(null);
  const [search, setSearchState] = useState<string | null>(null);
  const clientRef = useRef<RadarClient | null>(null);
  // La búsqueda también la lee el cliente al reconectar, fuera del ciclo de React.
  const searchRef = useRef<string | null>(null);

  useEffect(() => {
    let lastAnnouncedAt: number | null = null;
    const client = new RadarClient({
      // Las flores protegidas y el umbral guardados (Requirements 6.6 y 7.3); el modo guardado llega en la tarea 19.
      // Mi lista vacía hace que el servidor use la Lista de ejemplo (Requirement 8.1).
      // Al reconectar, la sesión nueva lleva la búsqueda del momento (Requirement 1.9).
      body: () => ({
        watchlist: watchlistStore.get(),
        myDomains: radarMyDomains(domainsStore.get()),
        threshold: thresholdStore.get(),
        savedMode: null,
        search: searchRef.current,
      }),
      onConnection: setConnection,
      onMessage: (message) => {
        switch (message.event) {
          case 'sample':
            setRows((current) => pushRow(current, { event: message.data, finding: null }));
            break;
          case 'match': {
            const q = searchRef.current;
            if (q !== null) setRows((current) => pushMatch(current, message.data, q));
            break;
          }
          case 'finding': {
            const finding = message.data;
            setRows((current) => pushRow(current, { event: finding.event, finding }));
            setFindings((current) => pushRow(current, finding, RADAR_FINDINGS_IN_BROWSER));
            if (finding.kind === 'suspicious') setWeeds((n) => n + 1);
            if (finding.kind === 'emission') {
              setSprouts((n) => n + 1);
              // Se guarda en el navegador para revisarla después de cerrar la app (Requirement 8.4).
              emissionsStore.set(addEmission(emissionsStore.get(), finding));
              // Una sola notificación: si ya hay una visible, se agrupa (Requirement 8.2).
              setToast((current) => ({ latest: finding, count: (current?.count ?? 0) + 1 }));
            }
            const now = Date.now();
            if (shouldAnnounce(lastAnnouncedAt, now)) {
              lastAnnouncedAt = now;
              setAnnounced(finding);
            }
            break;
          }
          case 'counters':
            setCounters(message.data);
            break;
          case 'ready':
          case 'status':
            setLastLiveEventAt(message.data.lastLiveEventAt);
            break;
        }
      },
    });
    clientRef.current = client;
    client.start();
    // Si Mi lista cambia, también desde otra pestaña, se reenvía al servidor (Requirement 10.9).
    let sentDomains = JSON.stringify(radarMyDomains(domainsStore.get()));
    const unsubscribeDomains = domainsStore.subscribe(() => {
      const next = radarMyDomains(domainsStore.get());
      const key = JSON.stringify(next);
      if (key === sentDomains) return;
      sentDomains = key;
      client.update({ myDomains: next });
    });
    // Si cambian las flores protegidas o el umbral, también desde otra pestaña, se reenvían (6.7 y 7.3).
    let sentWatchlist = JSON.stringify(watchlistStore.get());
    const unsubscribeWatchlist = watchlistStore.subscribe(() => {
      const key = JSON.stringify(watchlistStore.get());
      if (key === sentWatchlist) return;
      sentWatchlist = key;
      client.update({ watchlist: watchlistStore.get() });
    });
    let sentThreshold = thresholdStore.get();
    const unsubscribeThreshold = thresholdStore.subscribe(() => {
      if (thresholdStore.get() === sentThreshold) return;
      sentThreshold = thresholdStore.get();
      client.update({ threshold: sentThreshold });
    });
    // pagehide: cerrar la pestaña o salir del sitio. pageshow "persisted": volver con el botón Atrás.
    const onHide = () => client.stop();
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) client.start();
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      unsubscribeDomains();
      unsubscribeWatchlist();
      unsubscribeThreshold();
      client.stop();
      clientRef.current = null;
    };
  }, []);

  // Estables entre renders: RadarView las usa como dependencia de su espera de 300 ms.
  const setSearch = useCallback((q: string | null) => {
    const next = q === null ? null : q.toLowerCase();
    if (next === searchRef.current) return;
    searchRef.current = next;
    setSearchState(next);
    clientRef.current?.setSearch(next);
  }, []);
  const fetchDetail = useCallback(
    (eventId: string): Promise<DetailResult> => clientRef.current?.fetchDetail(eventId) ?? Promise.resolve({ status: 'error' }),
    [],
  );

  const value: RadarState = {
    connection,
    rows,
    findings,
    counters,
    weeds,
    sprouts,
    toast,
    dismissToast: () => setToast(null),
    announced,
    lastLiveEventAt,
    dismissRecovered: () => setConnection((c) => ({ ...c, recoveredFromLoss: false })),
    search,
    setSearch,
    fetchDetail,
  };
  return <RadarContext.Provider value={value}>{children}</RadarContext.Provider>;
}

export function useRadar(): RadarState {
  const ctx = useContext(RadarContext);
  if (!ctx) throw new Error('useRadar debe usarse dentro de RadarProvider');
  return ctx;
}
