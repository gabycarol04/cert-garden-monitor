import { RADAR_MAX_BRANDS, RADAR_MAX_OFFICIALS_PER_BRAND } from '@/lib/config/radar-limits';
import { parseTarget, splitDomainInput } from '@/lib/domains/parse';
import type { BrandResult } from '@/lib/radar-shared/watchlist';
import type { WatchlistEntry } from '@/types/radar';

/**
 * Lógica del panel "Flores protegidas" (cert-radar, Requirements 6.2 a 6.10), sin React.
 * Las funciones que necesitan la Public Suffix List (`tldts`) llegan como parámetro, porque el panel
 * las carga con `import()` solo cuando se abre.
 */
export interface Normalizers {
  normalizeBrand: (raw: string) => BrandResult;
  normalizeOfficial: (raw: string) => string | null;
}

export type FlowerError =
  | { code: 'chars' }
  | { code: 'length' }
  | { code: 'duplicate'; brand: string }
  | { code: 'limit' }
  | { code: 'official'; domain: string }
  | { code: 'officials_limit' };

export type OfficialsResult = { ok: true; officials: string[] } | { ok: false; error: FlowerError };

/** Lee el campo "Dominios oficiales": cada uno se valida y se guarda como Dominio registrado (6.8). */
export function parseOfficials(text: string, n: Normalizers): OfficialsResult {
  const officials: string[] = [];
  for (const raw of splitDomainInput(text)) {
    const official = n.normalizeOfficial(raw);
    if (!official) return { ok: false, error: { code: 'official', domain: raw } };
    if (!officials.includes(official)) officials.push(official);
  }
  if (officials.length > RADAR_MAX_OFFICIALS_PER_BRAND) return { ok: false, error: { code: 'officials_limit' } };
  return { ok: true, officials };
}

export type AddResult = { ok: true; list: WatchlistEntry[]; brand: string } | { ok: false; error: FlowerError };

/** Agrega una marca al final (6.2 a 6.5 y 6.8). No la duplica y no pasa de 50. */
export function addFlower(list: readonly WatchlistEntry[], rawBrand: string, officialsText: string, n: Normalizers): AddResult {
  if (list.length >= RADAR_MAX_BRANDS) return { ok: false, error: { code: 'limit' } };
  const brand = n.normalizeBrand(rawBrand);
  if (!brand.ok) return { ok: false, error: { code: brand.error === 'brand_chars' ? 'chars' : 'length' } };
  if (list.some((e) => e.brand === brand.brand)) return { ok: false, error: { code: 'duplicate', brand: brand.brand } };
  const officials = parseOfficials(officialsText, n);
  if (!officials.ok) return officials;
  return { ok: true, list: [...list, { brand: brand.brand, officials: officials.officials }], brand: brand.brand };
}

/** Reemplaza los Dominios oficiales de una marca, también de las iniciales (6.9). */
export function editOfficials(list: readonly WatchlistEntry[], brand: string, officialsText: string, n: Normalizers): { ok: true; list: WatchlistEntry[] } | { ok: false; error: FlowerError } {
  const officials = parseOfficials(officialsText, n);
  if (!officials.ok) return officials;
  return { ok: true, list: list.map((e) => (e.brand === brand ? { ...e, officials: officials.officials } : e)) };
}

export const removeFlower = (list: readonly WatchlistEntry[], brand: string): WatchlistEntry[] => list.filter((e) => e.brand !== brand);

/**
 * Los dominios de Mi lista cuyo nombre contiene la marca, como Dominios registrados que todavía no
 * son oficiales de esa marca (6.10). Solo se sugieren: se marcan si el usuario confirma.
 */
export function suggestOfficials(entry: WatchlistEntry, myDomains: readonly string[], n: Normalizers): string[] {
  const result: string[] = [];
  for (const stored of myDomains) {
    const host = parseTarget(stored)?.host;
    if (!host || !host.includes(entry.brand)) continue;
    const official = n.normalizeOfficial(host);
    if (official && !entry.officials.includes(official) && !result.includes(official)) result.push(official);
  }
  return result;
}

/** Marca las sugerencias como oficiales, sin pasar de 20 por marca (6.8 y 6.10). */
export function acceptSuggestions(list: readonly WatchlistEntry[], brand: string, suggested: readonly string[]): WatchlistEntry[] {
  return list.map((e) =>
    e.brand === brand ? { ...e, officials: [...new Set([...e.officials, ...suggested])].slice(0, RADAR_MAX_OFFICIALS_PER_BRAND) } : e,
  );
}
