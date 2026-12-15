import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { RADAR_SAVED_EMISSIONS } from '@/lib/config/radar-limits';
import { parseTarget, targetKey } from '@/lib/domains/parse';
import type { Finding } from '@/types/radar';

/**
 * Brotes en tu terreno guardados en el navegador (cert-radar, Requirements 8.4 a 8.6).
 * Lógica pura: el almacenamiento está en `lib/storage/radar-store.ts`.
 */

/** Una Emisión inesperada guardada en `cgm.radar.emissions`. */
export interface StoredEmission {
  /** Identificador del Evento, para no guardarlo dos veces. */
  id: string;
  receivedAt: string;
  primaryDomain: string;
  extraCount: number;
  issuer: string;
  /** Dominio del Evento que coincidió. */
  matched: string;
  /** Dominio de Mi lista (o de la Lista de ejemplo) al que corresponde. */
  watched: string;
  /** Revisada: se abrió su detalle, se marcó como "Esperada" o se marcaron todas (Requirement 8.6). */
  reviewed: boolean;
  /** Marcada como "Esperada": deja de resaltarse y se conserva en el historial (Requirement 8.5). */
  expected: boolean;
}

type EmissionFinding = Extract<Finding, { kind: 'emission' }>;

/** Agrega una emisión arriba; conserva las últimas 50 y descarta la más antigua (Requirement 8.4). */
export function addEmission(list: readonly StoredEmission[], finding: EmissionFinding, max = RADAR_SAVED_EMISSIONS): StoredEmission[] {
  if (list.some((e) => e.id === finding.event.id)) return [...list];
  const { id, receivedAt, primaryDomain, extraCount, issuer } = finding.event;
  const next = [{ id, receivedAt, primaryDomain, extraCount, issuer, matched: finding.matched, watched: finding.watched, reviewed: false, expected: false }, ...list];
  if (next.length > max) next.length = max;
  return next;
}

/** Marca una emisión como "Esperada"; también cuenta como revisada (Requirements 8.5 y 8.6). */
export const markExpected = (list: readonly StoredEmission[], id: string): StoredEmission[] =>
  list.map((e) => (e.id === id ? { ...e, expected: true, reviewed: true } : e));

/** Marca una emisión como revisada, por ejemplo al abrir su detalle (Requirement 8.6). */
export const markReviewed = (list: readonly StoredEmission[], id: string): StoredEmission[] =>
  list.map((e) => (e.id === id ? { ...e, reviewed: true } : e));

/** "Marcar todas como revisadas" (Requirement 8.6). */
export const markAllReviewed = (list: readonly StoredEmission[]): StoredEmission[] => list.map((e) => (e.reviewed ? e : { ...e, reviewed: true }));

/** Cuántas emisiones quedan sin revisar, para el indicador del menú (Requirement 8.6). */
export const unreviewedCount = (list: readonly StoredEmission[]): number => list.filter((e) => !e.reviewed).length;

const isString = (v: unknown): v is string => typeof v === 'string';

/** Lee `cgm.radar.emissions`. Ignora las entradas con otro formato y nunca pasa de 50. */
export function parseStoredEmissions(raw: string): StoredEmission[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) return [];
  const result: StoredEmission[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const e = item as Record<string, unknown>;
    if (![e.id, e.receivedAt, e.primaryDomain, e.issuer, e.matched, e.watched].every(isString)) continue;
    if (typeof e.extraCount !== 'number' || typeof e.reviewed !== 'boolean' || typeof e.expected !== 'boolean') continue;
    if (seen.has(e.id as string)) continue;
    seen.add(e.id as string);
    result.push(e as unknown as StoredEmission);
    if (result.length >= RADAR_SAVED_EMISSIONS) break;
  }
  return result;
}

/**
 * Mi lista tal como se envía al Radar: solo los dominios válidos, sin repetir y como máximo
 * `LIST_DOMAIN_LIMIT`, para que una lista guardada dañada no impida abrir el Radar. El servidor
 * vuelve a validarla (Requirement 10.10).
 */
export function radarMyDomains(stored: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const domain of stored) {
    const target = parseTarget(domain);
    if (target) keys.add(targetKey(target));
    if (keys.size >= LIST_DOMAIN_LIMIT) break;
  }
  return [...keys];
}
