import { getDomain, getPublicSuffix } from 'tldts';
import {
  RADAR_BRAND_MAX_LENGTH,
  RADAR_BRAND_MIN_LENGTH,
  RADAR_MAX_BRANDS,
  RADAR_MAX_OFFICIALS_PER_BRAND,
} from '@/lib/config/radar-limits';
import { parseTarget } from '@/lib/domains/parse';
import type { WatchlistEntry } from '@/types/radar';

/**
 * Normalización y validación de la Lista de vigilancia (cert-radar, Requirements 6.3 a 6.5 y 6.8).
 * La usan la interfaz y el servidor (Requirement 10.10), así que no depende de Next.js ni del navegador.
 */

export type BrandResult = { ok: true; brand: string } | { ok: false; error: 'brand_chars' | 'brand_length' };

/** Minúsculas, sin espacios ni tildes y la "ñ" como "n"; solo a–z, números y guiones, de 3 a 30 (Requirement 6.3). */
export function normalizeBrand(raw: string): BrandResult {
  const brand = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '');
  if (!/^[a-z0-9-]*$/.test(brand)) return { ok: false, error: 'brand_chars' };
  if (brand.length < RADAR_BRAND_MIN_LENGTH || brand.length > RADAR_BRAND_MAX_LENGTH) return { ok: false, error: 'brand_length' };
  return { ok: true, brand };
}

/**
 * Un Dominio oficial: se valida con las reglas de dominio del MVP (Requirements 4.3 a 4.5) y se
 * guarda su Dominio registrado, según la Public Suffix List (`www.bancoejemplo.example` → `bancoejemplo.example`).
 */
export function normalizeOfficial(raw: string): string | null {
  const target = parseTarget(raw);
  if (!target) return null;
  const options = { allowPrivateDomains: true };
  const registered = getDomain(target.host, options);
  if (registered) return registered;
  // Algunos dominios oficiales son a la vez un sufijo de la sección privada (por ejemplo
  // `googleapis.com`): no tienen Dominio registrado propio, así que se guardan tal cual.
  return target.host.includes('.') && getPublicSuffix(target.host, options) === target.host ? target.host : null;
}

export type WatchlistResult = { ok: true; watchlist: WatchlistEntry[] } | { ok: false };

/** Valida una Lista de vigilancia completa. No acepta marcas repetidas ni más de 50 (Requirements 6.4 y 6.5). */
export function validateWatchlist(entries: readonly WatchlistEntry[]): WatchlistResult {
  if (entries.length > RADAR_MAX_BRANDS) return { ok: false };
  const seen = new Set<string>();
  const watchlist: WatchlistEntry[] = [];
  for (const entry of entries) {
    const brand = normalizeBrand(entry.brand);
    if (!brand.ok || seen.has(brand.brand)) return { ok: false };
    seen.add(brand.brand);
    const officials: string[] = [];
    for (const raw of entry.officials) {
      const official = normalizeOfficial(raw);
      if (!official) return { ok: false };
      if (!officials.includes(official)) officials.push(official);
    }
    if (officials.length > RADAR_MAX_OFFICIALS_PER_BRAND) return { ok: false };
    watchlist.push({ brand: brand.brand, officials });
  }
  return { ok: true, watchlist };
}
