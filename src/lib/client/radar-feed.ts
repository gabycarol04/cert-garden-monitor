import { RADAR_FEED_ROWS } from '@/lib/config/radar-limits';
import type { EventSummary } from '@/types/radar';

/** Agrega una fila arriba del flujo y elimina las más antiguas por encima de 200 (cert-radar, Requirement 4.3). */
export function pushRow(rows: readonly EventSummary[], row: EventSummary, max = RADAR_FEED_ROWS): EventSummary[] {
  const next = [row, ...rows];
  if (next.length > max) next.length = max;
  return next;
}

/** Hora local del navegador en HH:MM:SS, sin AM/PM (Requirement 4.1). */
export function formatClock(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}
