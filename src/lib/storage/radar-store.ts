import { parseStoredEmissions, type StoredEmission } from '@/lib/client/radar-emissions';
import { RADAR_MAX_BRANDS, RADAR_MAX_OFFICIALS_PER_BRAND, RADAR_THRESHOLD_DEFAULT } from '@/lib/config/radar-limits';
import { parseTarget } from '@/lib/domains/parse';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { isValidThreshold } from '@/lib/radar-shared/threshold';
import type { RadarMode, WatchlistEntry } from '@/types/radar';
import { createLocalStore } from './local-store';

/**
 * Claves `cgm.radar.*` en localStorage (cert-radar, sección "Estado y almacenamiento" del diseño).
 */

/** Si el usuario ya cerró la explicación de la primera visita (Requirement 3.4). */
export const introDismissedStore = createLocalStore<boolean>('cgm.radar.introDismissed', false, (raw) => JSON.parse(raw) === true);

const NO_EMISSIONS: StoredEmission[] = [];

/** Las últimas 50 Emisiones inesperadas, con "revisada" y "Esperada" (Requirements 8.4 a 8.6). */
export const emissionsStore = createLocalStore<StoredEmission[]>('cgm.radar.emissions', NO_EMISSIONS, parseStoredEmissions);

const BRAND_RE = /^[a-z0-9-]{3,30}$/;

/**
 * Lee `cgm.radar.watchlist` (Requirements 6.1 y 6.6). Si no existe o no es una lista, se usa la
 * Lista de vigilancia inicial. Las entradas dañadas o repetidas se descartan; una lista vacía es
 * válida, porque el usuario puede quitar todas las marcas (6.11). No carga `tldts`: los Dominios
 * oficiales ya se guardaron normalizados, y el servidor los vuelve a validar (10.10).
 */
export function parseStoredWatchlist(raw: string): WatchlistEntry[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) return [...INITIAL_WATCHLIST];
  const result: WatchlistEntry[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { brand, officials } = item as Record<string, unknown>;
    if (typeof brand !== 'string' || !BRAND_RE.test(brand) || seen.has(brand) || !Array.isArray(officials)) continue;
    const valid = [...new Set(officials.filter((d): d is string => typeof d === 'string' && parseTarget(d)?.host === d))];
    if (valid.length > RADAR_MAX_OFFICIALS_PER_BRAND) continue;
    seen.add(brand);
    result.push({ brand, officials: valid });
    if (result.length >= RADAR_MAX_BRANDS) break;
  }
  return result;
}

/** La Lista de vigilancia, con los Dominios oficiales de cada marca (Requirements 6.1 a 6.9). */
export const watchlistStore = createLocalStore<WatchlistEntry[]>('cgm.radar.watchlist', [...INITIAL_WATCHLIST], parseStoredWatchlist);

/** El Umbral de sospecha guardado; si no es de 50 a 95, de 5 en 5, vale 70 (Requirement 7.3). */
export const parseStoredThreshold = (raw: string): number => {
  const value: unknown = JSON.parse(raw);
  return isValidThreshold(value) ? value : RADAR_THRESHOLD_DEFAULT;
};
export const thresholdStore = createLocalStore<number>('cgm.radar.threshold', RADAR_THRESHOLD_DEFAULT, parseStoredThreshold);

/**
 * El último modo elegido, "En vivo" o "Invernadero" (Requirement 2.9). Si no existe o no es válido, vale null:
 * "sin elegir". Se lee solo al abrir una conexión, así que cambiarlo en una pestaña no cambia las demás (2.8).
 */
export const parseStoredMode = (raw: string): RadarMode | null => {
  const value: unknown = JSON.parse(raw);
  return value === 'live' || value === 'demo' ? value : null;
};
export const radarModeStore = createLocalStore<RadarMode | null>('cgm.radar.mode', null, parseStoredMode);

/** Filtro "Solo hallazgos", que se conserva al recargar (Requirement 5.6). */
export const onlyFindingsStore = createLocalStore<boolean>('cgm.radar.onlyFindings', false, (raw) => JSON.parse(raw) === true);
