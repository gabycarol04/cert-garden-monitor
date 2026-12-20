import type { Reason, WatchlistEntry } from '@/types/radar';
import { canonical, type PreparedDomain } from './prepare';
import { containedSignal, deceptionSignal, idnSignal, structureSignal, substitutionSignal, typoSignal, type Brand } from './signals';
import { SCORE_MAX, TYPO_MIN_BRAND, WEIGHTS } from './weights';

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

/** Qué señales (a) a (d) pueden cumplirse para un par dominio-marca; las que no, ni se calculan. */
const CONTAINED = 1;
const SUBSTITUTION = 2;
const TYPO = 4;
const IDN = 8;
const ALL_SIGNALS = CONTAINED | SUBSTITUTION | TYPO | IDN;

/**
 * El puntaje más alto que un par puede sacar según las señales que pueden cumplirse: la suma de lo máximo de
 * cada una (la sustitución y el error tipográfico cuentan una sola vez, con la de mayor peso), más las señales
 * (e) y (f), con el tope de 100. Un par que no supera el mejor puntaje que ya hay no puede ganar, porque el
 * empate lo gana el primero (Requirement 7.8): no hace falta puntuarlo.
 */
const MAX_BY_SIGNALS: readonly number[] = Array.from({ length: ALL_SIGNALS + 1 }, (_, possible) => {
  const contained = possible & CONTAINED ? Math.max(WEIGHTS.containedFull, WEIGHTS.containedPartial) : 0;
  const letters = Math.max(possible & SUBSTITUTION ? WEIGHTS.substitution : 0, possible & TYPO ? WEIGHTS.typo : 0);
  const idn = possible & IDN ? WEIGHTS.idn : 0;
  return Math.min(SCORE_MAX, contained + letters + idn + WEIGHTS.deception + WEIGHTS.structure);
});

/**
 * Puntaje de un dominio contra una marca, sin mirar los Dominios oficiales: depende solo del dominio y de
 * la marca, así que se puede calcular una sola vez por Evento y usar en todos los grupos (Requirement 7.6).
 * `possible` dice qué señales (a) a (d) pueden cumplirse; las demás no se calculan, porque no se cumplirían.
 */
function scoreCore(d: PreparedDomain, b: CompiledBrand, possible: number): DomainScore {
  const core: Reason[] = [];
  let score = 0;
  const contained = possible & CONTAINED ? containedSignal(d, b) : null;
  if (contained && contained.code === 'contained') {
    // El peso reducido de la marca pegada solo vale si no hay ninguna palabra de engaño (Requirement 7.2a).
    const partial = contained.partial && !deceptionSignal(d);
    core.push(partial ? contained : { ...contained, partial: false });
    score += partial ? WEIGHTS.containedPartial : WEIGHTS.containedFull;
  }
  const substitution = possible & SUBSTITUTION ? substitutionSignal(d, b) : null;
  const typo = possible & TYPO ? typoSignal(d, b) : null;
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
  const idn = possible & IDN ? idnSignal(d, b) : null;
  if (idn) {
    core.push(idn);
    score += WEIGHTS.idn;
  }
  // (e) y (f) solo suman si se cumple alguna de (a) a (d) para esta marca (Requirement 7.1).
  if (core.length === 0) return ZERO;
  const reasons = [...core];
  const deception = deceptionSignal(d);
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

/** Puntaje de un dominio contra una marca. Un Dominio oficial de la marca da 0 (Requirement 7.4). */
export function scoreDomain(d: PreparedDomain, b: CompiledBrand): DomainScore {
  if (d.registered && b.officials.has(d.registered)) return ZERO;
  return scoreCore(d, b, ALL_SIGNALS);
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
 * Usa `EventScorer`; esta versión no cede el control, y sirve para un Evento chico o para las pruebas.
 */
export function bestSuspicion(prepared: readonly PreparedDomain[], brands: readonly CompiledBrand[]): Suspicion | null {
  const steps = new EventScorer(prepared).best(brands);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** Igual o mayor al umbral es sospechoso (Requirement 7.3). */
export function isSuspicious(score: number, threshold: number): boolean {
  return score >= threshold;
}

/** Los dominios de un Evento que podrían puntuar contra una marca, con qué señales, y lo ya calculado. */
interface BrandCandidates {
  /** Posición del dominio en el Evento, de menor a mayor. */
  ids: Int32Array;
  /** Señales que pueden cumplirse en cada uno (las mismas posiciones que `ids`). */
  possible: Uint8Array;
  /** Puntaje de cada uno, sin Dominios oficiales; se calcula la primera vez que algún grupo lo pide. */
  cores: (DomainScore | undefined)[];
}

/**
 * Puntaje de un Evento contra muchas marcas, sin repetir trabajo (cert-radar, tarea 23; Requirement 7.6).
 *
 * El resultado es exactamente el de recorrer cada marca y cada dominio con `scoreDomain`. Lo que cambia es que:
 * 1. Antes de puntuar, se descartan los pares dominio-marca que no pueden puntuar. (a) y (b) necesitan que la
 *    marca, o su forma canónica, esté escrita dentro de alguna etiqueta: se busca en un solo texto con todas las
 *    etiquetas del Evento. (c) necesita una etiqueta o palabra de largo parecido (±1) cuya primera o última
 *    letra sea la de la marca, porque a distancia de edición 1 una de las dos puntas siempre coincide: se busca
 *    en un índice por largo y letra, antes de calcular ninguna distancia. (d) solo existe en etiquetas `xn--`.
 * 2. Cada par que pasa se puntúa una sola vez por Evento, sin los Dominios oficiales, y se reutiliza en todos
 *    los grupos. Por grupo solo se aplican los Dominios oficiales de cada marca y, fuera de aquí, el umbral.
 */
export class EventScorer {
  private built = false;
  private maskedAll = '';
  private canonicalAll = '';
  /** Dónde empieza cada etiqueta dentro de los textos de arriba, y a qué dominio pertenece. */
  private starts: number[] = [];
  private startDomain: number[] = [];
  private idnDomains: number[] = [];
  private readonly byFirst = new Map<number, number[]>();
  private readonly byLast = new Map<number, number[]>();
  private readonly candidatesByBrand = new Map<string, BrandCandidates>();

  constructor(readonly prepared: readonly PreparedDomain[]) {}

  private build(): void {
    this.built = true;
    const masked: string[] = [];
    const canonicalParts: string[] = [];
    let offset = 0;
    this.prepared.forEach((d, i) => {
      let hasIdn = false;
      for (const label of d.labels) {
        if (label.skeleton) hasIdn = true;
        if (label.idn) continue;
        masked.push(label.masked);
        canonicalParts.push(label.canonical);
        this.starts.push(offset);
        this.startDomain.push(i);
        offset += label.masked.length + 1;
        this.index(label.masked, i);
        for (const word of label.maskedWords) this.index(word, i);
      }
      if (hasIdn) this.idnDomains.push(i);
    });
    // El espacio no puede estar en una etiqueta: ninguna marca aparece "a caballo" entre dos etiquetas.
    this.maskedAll = masked.join(' ');
    // La forma canónica puede tener otro largo que la etiqueta (rn→m), así que lleva su propio mapa de posiciones.
    this.canonicalAll = canonicalParts.join(' ');
    this.canonicalStarts = [];
    let canonicalOffset = 0;
    for (const part of canonicalParts) {
      this.canonicalStarts.push(canonicalOffset);
      canonicalOffset += part.length + 1;
    }
  }

  private canonicalStarts: number[] = [];
  private flags: Uint8Array | null = null;

  private index(unit: string, domainIndex: number): void {
    if (unit.length === 0) return;
    const first = unit.length * 65536 + unit.charCodeAt(0);
    const last = unit.length * 65536 + unit.charCodeAt(unit.length - 1);
    const a = this.byFirst.get(first);
    if (a) a.push(domainIndex);
    else this.byFirst.set(first, [domainIndex]);
    const b = this.byLast.get(last);
    if (b) b.push(domainIndex);
    else this.byLast.set(last, [domainIndex]);
  }

  /** La etiqueta (su posición en `starts`) que contiene esa posición del texto: búsqueda binaria. */
  private static labelAt(starts: readonly number[], position: number): number {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= position) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private candidates(brand: CompiledBrand): BrandCandidates {
    const cached = this.candidatesByBrand.get(brand.brand);
    if (cached) return cached;
    if (!this.built) this.build();
    // lags se reutiliza entre marcas: al terminar se vuelve a dejar en cero solo lo que se tocó.
    const flags = (this.flags ??= new Uint8Array(this.prepared.length));
    const touched: number[] = [];
    const add = (domain: number, signal: number) => {
      if (flags[domain] === 0) touched.push(domain);
      flags[domain] |= signal;
    };
    for (const i of this.idnDomains) add(i, IDN);
    // (a): la marca escrita dentro de una etiqueta.
    for (let at = this.maskedAll.indexOf(brand.brand); at >= 0; at = this.maskedAll.indexOf(brand.brand, at + 1)) {
      add(this.startDomain[EventScorer.labelAt(this.starts, at)], CONTAINED);
    }
    // (b): la forma canónica de la marca dentro de la forma canónica de una etiqueta.
    for (let at = this.canonicalAll.indexOf(brand.canonical); at >= 0; at = this.canonicalAll.indexOf(brand.canonical, at + 1)) {
      add(this.startDomain[EventScorer.labelAt(this.canonicalStarts, at)], SUBSTITUTION);
    }
    // (c): solo marcas de 5 o más caracteres, y solo unidades de largo parecido que compartan una punta.
    const length = brand.brand.length;
    if (length >= TYPO_MIN_BRAND) {
      const first = brand.brand.charCodeAt(0);
      const last = brand.brand.charCodeAt(length - 1);
      for (let l = length - 1; l <= length + 1; l++) {
        for (const i of this.byFirst.get(l * 65536 + first) ?? []) add(i, TYPO);
        for (const i of this.byLast.get(l * 65536 + last) ?? []) add(i, TYPO);
      }
    }
    const ids = Int32Array.from(touched).sort();
    const possible = new Uint8Array(ids.length);
    for (let k = 0; k < ids.length; k++) {
      possible[k] = flags[ids[k]];
      flags[ids[k]] = 0;
    }
    const result: BrandCandidates = { ids, possible, cores: new Array<DomainScore | undefined>(ids.length) };
    this.candidatesByBrand.set(brand.brand, result);
    return result;
  }

  /**
   * El puntaje más alto del Evento entre todas las marcas, con el desempate de siempre (Requirement 7.8): gana
   * la marca que aparece primero en la lista y, con la misma marca, el primer dominio. Cede el control (`yield`)
   * cuando `shouldYield` lo pide, para que un Evento grande no bloquee al servidor.
   */
  *best(brands: readonly CompiledBrand[], shouldYield: () => boolean = () => false): Generator<void, Suspicion | null> {
    let best: Suspicion | null = null;
    let sinceCheck = 0;
    for (const b of brands) {
      const candidates = this.candidates(b);
      for (let k = 0; k < candidates.ids.length; k++) {
        const d = this.prepared[candidates.ids[k]];
        // Los Dominios oficiales sí cambian de un grupo a otro: se aplican aquí, no en lo que se reutiliza.
        if (d.registered && b.officials.has(d.registered)) continue;
        // Si ni con todas sus señales podría superar el mejor puntaje, no puede ganar (el empate lo gana el primero).
        if (best && MAX_BY_SIGNALS[candidates.possible[k]] <= best.score && candidates.cores[k] === undefined) continue;
        const core = (candidates.cores[k] ??= scoreCore(d, b, candidates.possible[k]));
        if (core.score > 0 && (!best || core.score > best.score)) best = { domain: d.domain, brand: b.brand, score: core.score, reasons: core.reasons };
        if (best?.score === SCORE_MAX) return best;
        if (++sinceCheck >= 16) {
          sinceCheck = 0;
          if (shouldYield()) yield;
        }
      }
      if (shouldYield()) yield;
    }
    return best;
  }
}
