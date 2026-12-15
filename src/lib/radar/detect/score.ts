import type { Reason, WatchlistEntry } from '@/types/radar';
import { canonical, type PreparedDomain } from './prepare';
import { containedSignal, deceptionSignal, idnSignal, structureSignal, substitutionSignal, typoSignal, type Brand } from './signals';
import { SCORE_MAX, WEIGHTS } from './weights';

/**
 * Puntaje de sospecha (cert-radar, Requirements 7.1, 7.3, 7.4 y 7.8; "Detección, paso 3" del diseño).
 */

export interface CompiledBrand extends Brand {
  officials: ReadonlySet<string>;
}

/** Prepara una Lista de vigilancia ya validada para calcular puntajes. Se hace una vez por grupo. */
export function compileWatchlist(watchlist: readonly WatchlistEntry[]): CompiledBrand[] {
  return watchlist.map((e) => ({ brand: e.brand, canonical: canonical(e.brand), officials: new Set(e.officials) }));
}

export interface DomainScore {
  score: number;
  reasons: Reason[];
}

const ZERO: DomainScore = { score: 0, reasons: [] };

/** Puntaje de un dominio contra una marca. Un Dominio oficial de la marca da 0 (Requirement 7.4). */
export function scoreDomain(d: PreparedDomain, b: CompiledBrand): DomainScore {
  if (d.registered && b.officials.has(d.registered)) return ZERO;
  const deception = deceptionSignal(d);
  const core: Reason[] = [];
  let score = 0;
  const contained = containedSignal(d, b);
  if (contained && contained.code === 'contained') {
    // El peso reducido de la marca pegada solo vale si no hay ninguna palabra de engaño (Requirement 7.2a).
    const partial = contained.partial && !deception;
    core.push(partial ? contained : { ...contained, partial: false });
    score += partial ? WEIGHTS.containedPartial : WEIGHTS.containedFull;
  }
  const substitution = substitutionSignal(d, b);
  const typo = typoSignal(d, b);
  if (substitution && typo) {
    // El mismo cambio de letra cuenta una sola vez, con la señal de mayor peso (Requirement 7.2b y 7.2c).
    if (WEIGHTS.substitution >= WEIGHTS.typo) {
      core.push(substitution);
      score += WEIGHTS.substitution;
    } else {
      core.push(typo);
      score += WEIGHTS.typo;
    }
  } else if (substitution) {
    core.push(substitution);
    score += WEIGHTS.substitution;
  } else if (typo) {
    core.push(typo);
    score += WEIGHTS.typo;
  }
  const idn = idnSignal(d, b);
  if (idn) {
    core.push(idn);
    score += WEIGHTS.idn;
  }
  // (e) y (f) solo suman si se cumple alguna de (a) a (d) para esta marca (Requirement 7.1).
  if (core.length === 0) return ZERO;
  const reasons = [...core];
  if (deception) {
    reasons.push(deception);
    score += WEIGHTS.deception;
  }
  const structure = structureSignal(d);
  if (structure) {
    reasons.push(structure);
    score += WEIGHTS.structure;
  }
  return { score: Math.min(SCORE_MAX, score), reasons };
}

export interface Suspicion {
  domain: string;
  brand: string;
  score: number;
  reasons: Reason[];
}

/**
 * El puntaje más alto de un Evento, entre todos sus dominios y todas las marcas. Si hay empate, gana
 * la marca que aparece primero en la lista y, con la misma marca, el primer dominio (Requirement 7.8).
 */
export function bestSuspicion(prepared: readonly PreparedDomain[], brands: readonly CompiledBrand[]): Suspicion | null {
  let best: Suspicion | null = null;
  for (const b of brands) {
    for (const d of prepared) {
      const { score, reasons } = scoreDomain(d, b);
      if (score > 0 && (!best || score > best.score)) best = { domain: d.domain, brand: b.brand, score, reasons };
      if (best?.score === SCORE_MAX) return best;
    }
  }
  return best;
}

/** Igual o mayor al umbral es sospechoso (Requirement 7.3). */
export function isSuspicious(score: number, threshold: number): boolean {
  return score >= threshold;
}
