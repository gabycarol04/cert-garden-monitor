'use client';
import { useState, useSyncExternalStore } from 'react';
import type { FeedRow } from '@/lib/client/radar-feed';
import { onlyFindingsStore } from '@/lib/storage/radar-store';
import { ConnectionStatus } from './ConnectionStatus';
import { EmissionToast } from './EmissionToast';
import { EventFeed } from './EventFeed';
import { FindingsAnnouncer } from './FindingsAnnouncer';
import { RadarCounters } from './RadarCounters';
import { RadarFilters } from './RadarFilters';
import { DemoNotice, IntroNotice, RecoveredNotice, ResponsibleNotice } from './RadarNotices';
import { RadarProvider, useRadar } from './RadarProvider';
import { SeedStrip } from './SeedStrip';
import { SproutHistory } from './SproutHistory';

/**
 * Vista Radar (cert-radar, Requirement 3.2). De arriba hacia abajo: franja, aviso de uso
 * responsable, aviso del Modo demo, explicación de la primera visita, estado, contadores, filtros,
 * flujo e historial de brotes. La búsqueda se agrega en la tarea 15, dentro de los filtros.
 */
export function RadarView() {
  return (
    <RadarProvider>
      <RadarLayout />
    </RadarProvider>
  );
}

const NO_ISSUERS: ReadonlySet<string> = new Set();

function RadarLayout() {
  const { counters, rows } = useRadar();
  // "Solo hallazgos" se conserva al recargar; los emisores elegidos no (Requirement 5.6).
  const onlyFindings = useSyncExternalStore(onlyFindingsStore.subscribe, onlyFindingsStore.get, onlyFindingsStore.getServer);
  const [issuers, setIssuers] = useState<ReadonlySet<string>>(NO_ISSUERS);
  const share = (kind: 'suspicious' | 'emission') => (rows.length === 0 ? 0 : rows.filter((r) => r.finding?.kind === kind).length / rows.length);
  const visible = (row: FeedRow) => (!onlyFindings || row.finding !== null) && (issuers.size === 0 || issuers.has(row.event.issuer));
  return (
    <div className="flex flex-col gap-4">
      <SeedStrip eventsLast60s={counters?.eventsLast60s ?? 0} weedShare={share('suspicious')} sproutShare={share('emission')} />
      <ResponsibleNotice />
      <DemoNotice />
      <IntroNotice />
      <ConnectionStatus />
      <RecoveredNotice />
      <RadarCounters />
      <RadarFilters
        value={{ onlyFindings, issuers }}
        onOnlyFindings={(on) => onlyFindingsStore.set(on)}
        onIssuers={setIssuers}
        onClear={() => {
          onlyFindingsStore.set(false);
          setIssuers(NO_ISSUERS);
        }}
      />
      <EventFeed visible={visible} />
      <SproutHistory />
      <FindingsAnnouncer />
      <EmissionToast />
    </div>
  );
}
