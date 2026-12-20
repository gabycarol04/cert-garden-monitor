'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { FeedRow } from '@/lib/client/radar-feed';
import { RADAR_SEARCH_DEBOUNCE_MS } from '@/lib/config/radar-limits';
import { onlyFindingsStore } from '@/lib/storage/radar-store';
import { ConnectionStatus } from './ConnectionStatus';
import { EmissionToast } from './EmissionToast';
import { EventFeed } from './EventFeed';
import { FindingsAnnouncer } from './FindingsAnnouncer';
import { RadarCounters } from './RadarCounters';
import { RadarFilters, searchToSend } from './RadarFilters';
import { DegradedNotice, DemoNotice, IntroNotice, RadarHelpButton, ListFullNotice, RecoveredNotice, RejectedNotice, ResponsibleNotice, ReturnedNotice, SourceOffer } from './RadarNotices';
import { ProtectedFlowersPanel } from './ProtectedFlowersPanel';
import { RadarProvider, useRadar } from './RadarProvider';
import { SeedStrip } from './SeedStrip';
import { SproutHistory } from './SproutHistory';

/**
 * Vista Radar (cert-radar, Requirement 3.2). De arriba hacia abajo: franja, aviso de uso
 * responsable, aviso del Modo demo, explicación de la primera visita, estado, contadores, flores
 * protegidas, filtros,
 * flujo e historial de brotes.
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
  const { counters, rows, search, setSearch } = useRadar();
  // "Solo hallazgos" se conserva al recargar; los emisores elegidos no (Requirement 5.6).
  const onlyFindings = useSyncExternalStore(onlyFindingsStore.subscribe, onlyFindingsStore.get, onlyFindingsStore.getServer);
  const [issuers, setIssuers] = useState<ReadonlySet<string>>(NO_ISSUERS);
  // La búsqueda no se guarda en ningún lado: se pierde al recargar (Requirement 5.6).
  const [text, setText] = useState('');
  // Se envía cuando el usuario deja de escribir 300 ms; con menos de 3 caracteres, se borra (5.1 y 5.8).
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchToSend(text)), RADAR_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, setSearch]);
  const share = (kind: 'suspicious' | 'emission') => (rows.length === 0 ? 0 : rows.filter((r) => r.finding?.kind === kind).length / rows.length);
  // Estable mientras no cambien los filtros: así la lista del flujo no se arma de nuevo con cada mensaje.
  const visible = useCallback(
    (row: FeedRow) => (search === null || row.match === search) && (!onlyFindings || row.finding !== null) && (issuers.size === 0 || issuers.has(row.event.issuer)),
    [search, onlyFindings, issuers],
  );
  return (
    <div className="flex flex-col gap-4">
      <SeedStrip eventsLast60s={counters?.eventsLast60s ?? 0} weedShare={share('suspicious')} sproutShare={share('emission')} />
      <ResponsibleNotice />
      <DemoNotice />
      <RadarHelpButton />
      <IntroNotice />
      <ConnectionStatus />
      <RejectedNotice />
      <SourceOffer />
      <RecoveredNotice />
      <ReturnedNotice />
      <ListFullNotice />
      <DegradedNotice />
      <RadarCounters />
      <ProtectedFlowersPanel />
      <RadarFilters
        value={{ text, onlyFindings, issuers }}
        onText={setText}
        onOnlyFindings={(on) => onlyFindingsStore.set(on)}
        onIssuers={setIssuers}
        onClear={() => {
          onlyFindingsStore.set(false);
          setIssuers(NO_ISSUERS);
          setText('');
          setSearch(null);
        }}
      />
      <EventFeed visible={visible} />
      <SproutHistory />
      <FindingsAnnouncer />
      <EmissionToast />
    </div>
  );
}
