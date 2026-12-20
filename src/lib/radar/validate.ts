import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { parseTarget, targetKey } from '@/lib/domains/parse';
import {
  RADAR_MAX_BRANDS,
  RADAR_MAX_OFFICIALS_PER_BRAND,
  RADAR_SEARCH_MAX,
  RADAR_SEARCH_MIN,
} from '@/lib/config/radar-limits';
import { isValidThreshold } from '@/lib/radar-shared/threshold';
import type { CreateSessionBody, InvalidBody, RadarMode, UpdateSessionBody, WatchlistEntry } from '@/types/radar';

/**
 * Validación del cuerpo de `POST /api/radar/session` (cert-radar, Requirement 10.10).
 *
 * Aquí se revisan la forma y los límites de cantidad. Después, `api.ts` normaliza las marcas y los
 * Dominios oficiales con `radar-shared/watchlist.ts` (Requirements 6.3 y 6.8). Mi lista se valida
 * aquí con las reglas del MVP (`parseTarget` y `LIST_DOMAIN_LIMIT`).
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

/**
 * Mi lista con las reglas del MVP (Requirement 10.10): como máximo `LIST_DOMAIN_LIMIT` dominios, y
 * cada uno válido según `parseTarget`. Devuelve las claves normalizadas (`host` o `host:puerto`).
 */
function parseDomains(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > LIST_DOMAIN_LIMIT) return null;
  const result: string[] = [];
  for (const d of value) {
    if (!isString(d) || d.length === 0 || d.length > MAX_RAW_DOMAIN) return null;
    const target = parseTarget(d);
    if (!target) return null;
    result.push(targetKey(target));
  }
  return [...new Set(result)];
}

export type SearchParseResult = { ok: true; q: string | null } | { ok: false; error: InvalidBody['error'] };

/** Cuerpo de `PUT /api/radar/session/[id]/search`: solo `{ q }`, con null o de 3 a 100 caracteres (Requirement 10.10). */
export function parseSearchBody(raw: string): SearchParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'invalid_body' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: 'invalid_body' };
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== 'q') return { ok: false, error: 'invalid_body' };
  const { q } = value as { q: unknown };
  return isValidSearch(q) ? { ok: true, q } : { ok: false, error: 'invalid_search' };
}

export type UpdateParseResult = { ok: true; body: UpdateSessionBody } | { ok: false; error: InvalidBody['error'] };

const UPDATE_KEYS = new Set(['watchlist', 'myDomains', 'threshold', 'mode']);

/**
 * Cuerpo de `PUT /api/radar/session/[id]` (Requirement 10.9): solo los campos que cambian, entre
 * `watchlist`, `myDomains`, `threshold` y `mode` (Requirements 2.8 y 10.9). Cualquier otro campo, o un cuerpo sin campos, se rechaza. La Lista de vigilancia se normaliza
 * después en `api.ts`, igual que al crear la sesión.
 */
export function parseUpdateSessionBody(raw: string): UpdateParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'invalid_body' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: 'invalid_body' };
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.some((k) => !UPDATE_KEYS.has(k))) return { ok: false, error: 'invalid_body' };
  const v = value as Record<string, unknown>;
  const body: UpdateSessionBody = {};
  if ('watchlist' in v) {
    const watchlist = parseWatchlist(v.watchlist);
    if (!watchlist) return { ok: false, error: 'invalid_watchlist' };
    body.watchlist = watchlist;
  }
  if ('myDomains' in v) {
    const myDomains = parseDomains(v.myDomains);
    if (!myDomains) return { ok: false, error: 'invalid_domains' };
    body.myDomains = myDomains;
  }
  if ('threshold' in v) {
    if (!isValidThreshold(v.threshold)) return { ok: false, error: 'invalid_threshold' };
    body.threshold = v.threshold;
  }
  if ('mode' in v) {
    if (v.mode !== 'live' && v.mode !== 'demo') return { ok: false, error: 'invalid_body' };
    body.mode = v.mode;
  }
  return { ok: true, body };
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
