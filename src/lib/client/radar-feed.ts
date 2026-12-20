import { RADAR_ANNOUNCE_EVERY_MS, RADAR_FEED_ROWS } from '@/lib/config/radar-limits';
import type { EventSummary, Finding } from '@/types/radar';

/** Una fila del flujo: un Evento normal de la muestra, o un Hallazgo con su Evento. */
export interface FeedRow {
  event: EventSummary;
  finding: Finding | null;
  /** El texto de búsqueda con que coincidió, si llegó como coincidencia (Requirement 5.1). */
  match?: string;
}

/**
 * Marca una fila como coincidencia de la búsqueda `q`. Si el Evento ya está en el flujo (por
 * ejemplo, un Hallazgo que también coincide), se marca esa fila en lugar de repetirla.
 */
export function pushMatch(rows: readonly FeedRow[], event: EventSummary, q: string, max = RADAR_FEED_ROWS): FeedRow[] {
  const i = rows.findIndex((r) => r.event.id === event.id);
  if (i < 0) return pushRow(rows, { event, finding: null, match: q }, max);
  const next = [...rows];
  next[i] = { ...next[i], match: q };
  return next;
}

/** Agrega una fila arriba del flujo y elimina las más antiguas por encima de 200 (cert-radar, Requirement 4.3). */
export function pushRow<T>(rows: readonly T[], row: T, max = RADAR_FEED_ROWS): T[] {
  const next = [row, ...rows];
  if (next.length > max) next.length = max;
  return next;
}

/** Un formateador por idioma: crear uno cuesta mucho más que usarlo, y cada fila del flujo lo necesita. */
const clockFormats = new Map<string, Intl.DateTimeFormat>();

/** Hora local del navegador en HH:MM:SS, sin AM/PM (Requirement 4.1). */
export function formatClock(iso: string, locale: string): string {
  let format = clockFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    clockFormats.set(locale, format);
  }
  return format.format(new Date(iso));
}

/**
 * Decide si un Hallazgo nuevo se anuncia al lector de pantalla: como máximo uno cada 10 segundos
 * (Requirement 11.4). Devuelve la hora del último anuncio.
 */
export function shouldAnnounce(lastAnnouncedAt: number | null, now: number, everyMs = RADAR_ANNOUNCE_EVERY_MS): boolean {
  return lastAnnouncedAt === null || now - lastAnnouncedAt >= everyMs;
}
