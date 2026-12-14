'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { RadarClient, type ConnectionInfo } from '@/lib/client/radar-client';
import { pushRow, shouldAnnounce, type FeedRow } from '@/lib/client/radar-feed';
import { RADAR_THRESHOLD_DEFAULT } from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import type { Counters, Finding } from '@/types/radar';

interface RadarState {
  connection: ConnectionInfo;
  rows: FeedRow[];
  counters: Counters | null;
  /** Malezas imitadoras recibidas desde que se abrió la vista (Requirement 4.6). */
  weeds: number;
  /** El último Hallazgo que se anuncia al lector de pantalla (Requirement 11.4). */
  announced: Finding | null;
  lastLiveEventAt: string | null;
  /** Se oculta el aviso de "hallazgos que no se recuperan" (Requirement 1.9). */
  dismissRecovered: () => void;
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
  const [counters, setCounters] = useState<Counters | null>(null);
  const [weeds, setWeeds] = useState(0);
  const [announced, setAnnounced] = useState<Finding | null>(null);
  const [lastLiveEventAt, setLastLiveEventAt] = useState<string | null>(null);

  useEffect(() => {
    let lastAnnouncedAt: number | null = null;
    const client = new RadarClient({
      // Hasta la tarea 17 ("Flores protegidas") se envía siempre la Lista de vigilancia inicial.
      // Mi lista se envía desde la tarea 13 y el modo guardado desde la 19.
      body: () => ({ watchlist: [...INITIAL_WATCHLIST], myDomains: [], threshold: RADAR_THRESHOLD_DEFAULT, savedMode: null, search: null }),
      onConnection: setConnection,
      onMessage: (message) => {
        switch (message.event) {
          case 'sample':
            setRows((current) => pushRow(current, { event: message.data, finding: null }));
            break;
          case 'finding': {
            const finding = message.data;
            setRows((current) => pushRow(current, { event: finding.event, finding }));
            if (finding.kind === 'suspicious') setWeeds((n) => n + 1);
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
    client.start();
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
      client.stop();
    };
  }, []);

  const value: RadarState = {
    connection,
    rows,
    counters,
    weeds,
    announced,
    lastLiveEventAt,
    dismissRecovered: () => setConnection((c) => ({ ...c, recoveredFromLoss: false })),
  };
  return <RadarContext.Provider value={value}>{children}</RadarContext.Provider>;
}

export function useRadar(): RadarState {
  const ctx = useContext(RadarContext);
  if (!ctx) throw new Error('useRadar debe usarse dentro de RadarProvider');
  return ctx;
}
