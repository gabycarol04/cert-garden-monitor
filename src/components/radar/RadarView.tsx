'use client';
import { ConnectionStatus } from './ConnectionStatus';
import { EventFeed } from './EventFeed';
import { RadarCounters } from './RadarCounters';
import { DemoNotice, IntroNotice, RecoveredNotice, ResponsibleNotice } from './RadarNotices';
import { RadarProvider, useRadar } from './RadarProvider';
import { SeedStrip } from './SeedStrip';

/**
 * Vista Radar (cert-radar, Requirement 3.2). De arriba hacia abajo: franja, aviso de uso
 * responsable, aviso del Modo demo, explicación de la primera visita, estado, contadores y flujo.
 * Los filtros se agregan en las tareas 14 y 15, entre los contadores y el flujo.
 */
export function RadarView() {
  return (
    <RadarProvider>
      <RadarLayout />
    </RadarProvider>
  );
}

function RadarLayout() {
  const { counters } = useRadar();
  return (
    <div className="flex flex-col gap-4">
      <SeedStrip eventsLast60s={counters?.eventsLast60s ?? 0} />
      <ResponsibleNotice />
      <DemoNotice />
      <IntroNotice />
      <ConnectionStatus />
      <RecoveredNotice />
      <RadarCounters />
      <EventFeed />
    </div>
  );
}
