'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { RadarClient, type ConnectionInfo, type DetailResult } from '@/lib/client/radar-client';
import { addEmission, radarMyDomains } from '@/lib/client/radar-emissions';
import { pushMatch, pushRow, shouldAnnounce, type FeedRow } from '@/lib/client/radar-feed';
import { RADAR_FINDINGS_IN_BROWSER } from '@/lib/config/radar-limits';
import { domainsStore } from '@/lib/storage/local-store';
import { emissionsStore, radarModeStore, thresholdStore, watchlistStore } from '@/lib/storage/radar-store';
import type { Counters, Finding, RadarMode, SourceStatus } from '@/types/radar';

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
  /** El estado de la Fuente CT en vivo que informa el servidor, o null si todavía no informó (Requirements 1.5 y 2.4). */
  sourceStatus: SourceStatus | null;
  /** Cambia el modo de esta pestaña y lo recuerda en `cgm.radar.mode` (Requirements 2.8 y 2.9). */
  setMode: (mode: RadarMode) => void;
  /** Acepta el ofrecimiento de pasar al Modo demo porque la fuente no responde (Requirement 2.4). */
  acceptDemoOffer: () => void;
  /** Si el usuario pasó al Modo demo por ese ofrecimiento: así se le puede ofrecer volver (Requirement 2.7). */
  awaitingLive: boolean;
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
  const [sourceStatus, setSourceStatus] = useState<SourceStatus | null>(null);
  const [awaitingLive, setAwaitingLive] = useState(false);
  const [search, setSearchState] = useState<string | null>(null);
  const clientRef = useRef<RadarClient | null>(null);
  // La búsqueda también la lee el cliente al reconectar, fuera del ciclo de React.
  const searchRef = useRef<string | null>(null);
  // El modo de esta pestaña. Al abrirla se lee lo guardado una sola vez; después, al reconectar, se
  // manda el de esta pestaña, no lo que otra pestaña haya guardado mientras tanto (Requirement 2.8).
  const modeRef = useRef<RadarMode | null>(null);
  // El modo con que se dibujó el flujo: si cambia, las filas del modo anterior se quitan.
  const shownModeRef = useRef<RadarMode | null>(null);

  useEffect(() => {
    let lastAnnouncedAt: number | null = null;
    const client = new RadarClient({
      // Las flores protegidas, el umbral y el modo guardados (Requirements 2.9, 6.6 y 7.3).
      // Mi lista vacía hace que el servidor use la Lista de ejemplo (Requirement 8.1).
      // Al reconectar, la sesión nueva lleva la búsqueda y el modo del momento (Requirements 1.9 y 2.8).
      body: () => ({
        watchlist: watchlistStore.get(),
        myDomains: radarMyDomains(domainsStore.get()),
        threshold: thresholdStore.get(),
        savedMode: modeRef.current ?? radarModeStore.get(),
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
          case 'status': {
            const { mode } = message.data;
            // Al cambiar de modo, el flujo del modo anterior se quita: no se mezclan certificados reales con grabados.
            if (shownModeRef.current !== null && shownModeRef.current !== mode) setRows([]);
            shownModeRef.current = mode;
            modeRef.current = mode;
            setLastLiveEventAt(message.data.lastLiveEventAt);
            setSourceStatus(message.data.sourceStatus);
            break;
          }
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
  const setMode = useCallback((mode: RadarMode) => {
    // Se recuerda para la próxima vez que se abra el Radar (Requirement 2.9); las pestañas abiertas no se enteran (2.8).
    radarModeStore.set(mode);
    modeRef.current = mode;
    if (mode === 'live') setAwaitingLive(false);
    clientRef.current?.update({ mode });
  }, []);
  const acceptDemoOffer = useCallback(() => {
    setAwaitingLive(true);
    setMode('demo');
  }, [setMode]);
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
    sourceStatus,
    setMode,
    acceptDemoOffer,
    awaitingLive,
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
