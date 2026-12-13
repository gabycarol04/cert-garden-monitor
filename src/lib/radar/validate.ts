import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import {
  RADAR_MAX_BRANDS,
  RADAR_MAX_OFFICIALS_PER_BRAND,
  RADAR_SEARCH_MAX,
  RADAR_SEARCH_MIN,
  RADAR_THRESHOLD_MAX,
  RADAR_THRESHOLD_MIN,
  RADAR_THRESHOLD_STEP,
} from '@/lib/config/radar-limits';
import type { CreateSessionBody, InvalidBody, RadarMode, WatchlistEntry } from '@/types/radar';

/**
 * Validación del cuerpo de `POST /api/radar/session` (cert-radar, Requirement 10.10).
 *
 * En esta etapa se revisan la forma y los límites de cantidad. La normalización de las marcas y los
 * Dominios oficiales (Requirements 6.3 y 6.8) llega en la tarea 7, y la de Mi lista en la tarea 13,
 * con los mismos validadores que la interfaz. Hasta entonces el servidor no guarda las listas.
 */

/** Largos máximos de texto antes de normalizar, para no aceptar textos enormes. */
const MAX_RAW_BRAND = 64;
const MAX_RAW_DOMAIN = 260;

const isString = (v: unknown): v is string => typeof v === 'string';

function parseWatchlist(value: unknown): WatchlistEntry[] | null {
  if (!Array.isArray(value) || value.length > RADAR_MAX_BRANDS) return null;
  const result: WatchlistEntry[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
    const { brand, officials } = item as Record<string, unknown>;
    if (!isString(brand) || brand.length === 0 || brand.length > MAX_RAW_BRAND) return null;
    if (!Array.isArray(officials) || officials.length > RADAR_MAX_OFFICIALS_PER_BRAND) return null;
    if (!officials.every((d) => isString(d) && d.length > 0 && d.length <= MAX_RAW_DOMAIN)) return null;
    result.push({ brand, officials: officials as string[] });
  }
  return result;
}

function parseDomains(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > LIST_DOMAIN_LIMIT) return null;
  return value.every((d) => isString(d) && d.length > 0 && d.length <= MAX_RAW_DOMAIN) ? (value as string[]) : null;
}

export function isValidThreshold(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= RADAR_THRESHOLD_MIN &&
    value <= RADAR_THRESHOLD_MAX &&
    (value - RADAR_THRESHOLD_MIN) % RADAR_THRESHOLD_STEP === 0
  );
}

/** Búsqueda: null, o un texto de 3 a 100 caracteres (Requirement 10.10). */
export function isValidSearch(value: unknown): value is string | null {
  if (value === null) return true;
  if (!isString(value)) return false;
  const length = [...value].length;
  return length >= RADAR_SEARCH_MIN && length <= RADAR_SEARCH_MAX;
}

export type ParseResult = { ok: true; body: CreateSessionBody } | { ok: false; error: InvalidBody['error'] };

export function parseCreateSessionBody(raw: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'invalid_body' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: 'invalid_body' };
  const v = value as Record<string, unknown>;

  const watchlist = parseWatchlist(v.watchlist);
  if (!watchlist) return { ok: false, error: 'invalid_watchlist' };
  const myDomains = parseDomains(v.myDomains);
  if (!myDomains) return { ok: false, error: 'invalid_domains' };
  if (!isValidThreshold(v.threshold)) return { ok: false, error: 'invalid_threshold' };
  const savedMode = v.savedMode ?? null;
  if (savedMode !== null && savedMode !== 'live' && savedMode !== 'demo') return { ok: false, error: 'invalid_body' };
  const search = v.search ?? null;
  if (!isValidSearch(search)) return { ok: false, error: 'invalid_search' };

  return { ok: true, body: { watchlist, myDomains, threshold: v.threshold, savedMode: savedMode as RadarMode | null, search } };
}
