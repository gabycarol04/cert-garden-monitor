'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { RadarClient, type ConnectionInfo } from '@/lib/client/radar-client';
import { pushRow } from '@/lib/client/radar-feed';
import { RADAR_THRESHOLD_DEFAULT } from '@/lib/config/radar-limits';
import type { Counters, EventSummary } from '@/types/radar';

interface RadarState {
  connection: ConnectionInfo;
  rows: EventSummary[];
  counters: Counters | null;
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
  const [rows, setRows] = useState<EventSummary[]>([]);
  const [counters, setCounters] = useState<Counters | null>(null);
  const [lastLiveEventAt, setLastLiveEventAt] = useState<string | null>(null);

  useEffect(() => {
    const client = new RadarClient({
      // Las listas se envían desde las tareas 8 y 13; el umbral, desde la 17; el modo, desde la 19.
      body: () => ({ watchlist: [], myDomains: [], threshold: RADAR_THRESHOLD_DEFAULT, savedMode: null, search: null }),
      onConnection: setConnection,
      onMessage: (message) => {
        switch (message.event) {
          case 'sample':
            setRows((current) => pushRow(current, message.data));
            break;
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
