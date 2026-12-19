import type { Reason } from '@/types/radar';
import type { PreparedDomain } from './prepare';
import { hasAnomalousStructure } from './structure';
import { CONTAINED_ANYWHERE_MIN, DECEPTION_STEMS, DECEPTION_WORDS, TYPO_MIN_BRAND, WHOLE_WORD_ONLY } from './weights';

/**
 * Las señales de sospecha (cert-radar, Requirement 7.2), cada una como función pura.
 * Reciben el dominio ya preparado y la marca, y devuelven el motivo si se cumplen, o null.
 */

export interface Brand {
  brand: string;
  /** Forma canónica de la marca, para la señal (b). */
  canonical: string;
}

/** La palabra aparece entre puntos o guiones, o al inicio o al final del texto. */
export function containsAsWord(text: string, word: string): boolean {
  return text.split('-').includes(word) || text.startsWith(word) || text.endsWith(word);
}

/** Distancia de edición Damerau-Levenshtein exactamente 1, con salida temprana. */
export function isOneEditAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let first = -1;
    let second = -1;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (first < 0) first = i;
      else if (second < 0) second = i;
      else return false;
    }
    if (second < 0) return true; // una letra cambiada
    return second === first + 1 && a[first] === b[second] && a[second] === b[first]; // dos letras intercambiadas
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.slice(i) === long.slice(i + 1); // una letra de más o de menos
}

/** (a) en una etiqueta o palabra: como palabra, al inicio o al final, o en cualquier posición si la marca es larga. */
function containsBrand(text: string, brand: string): boolean {
  return containsAsWord(text, brand) || (brand.length >= CONTAINED_ANYWHERE_MIN && text.includes(brand));
}

/** (a) Marca contenida. `partial`: solo dentro de una palabra más larga (peso reducido). */
export function containedSignal(d: PreparedDomain, b: Brand): Reason | null {
  let partial = false;
  const anywhere = b.brand.length >= CONTAINED_ANYWHERE_MIN;
  for (const label of d.labels) {
    if (label.idn) continue;
    if (label.maskedWords.includes(b.brand)) return { code: 'contained', brand: b.brand, partial: false };
    // Igual que containsBrand(label.masked, ...), pero con las palabras que la etiqueta ya trae separadas.
    const { masked } = label;
    if (masked.startsWith(b.brand) || masked.endsWith(b.brand) || (anywhere && masked.includes(b.brand))) partial = true;
  }
  return partial ? { code: 'contained', brand: b.brand, partial: true } : null;
}

const SUBSTITUTIONS: readonly [string, string][] = [
  ['0', 'o'],
  ['1', 'l'],
  ['1', 'i'],
  ['5', 's'],
  ['rn', 'm'],
  ['vv', 'w'],
  ['i', 'l'],
  ['l', 'i'],
];

/** (b) Sustitución de caracteres: la forma canónica contiene la marca, y el texto original no. */
export function substitutionSignal(d: PreparedDomain, b: Brand): Reason | null {
  for (const label of d.labels) {
    if (label.idn || label.masked.includes(b.brand) || !label.canonical.includes(b.canonical)) continue;
    const found = SUBSTITUTIONS.find(([from, to]) => label.masked.includes(from) && label.masked.replaceAll(from, to).includes(b.brand));
    const [from, to] = found ?? SUBSTITUTIONS.find(([f]) => label.masked.includes(f)) ?? ['?', '?'];
    return { code: 'substitution', from, to };
  }
  return null;
}

/**
 * (c) Error tipográfico: una etiqueta o palabra a una distancia de 1, en marcas de 5 o más
 * caracteres. No cuenta la palabra que ya cumple (a) para la misma marca (`apples`).
 */
export function typoSignal(d: PreparedDomain, b: Brand): Reason | null {
  if (b.brand.length < TYPO_MIN_BRAND) return null;
  const length = b.brand.length;
  for (const label of d.labels) {
    if (label.idn) continue;
    // Descarte rápido: a distancia 1 el largo difiere en 1 como máximo (isOneEditAway lo vuelve a revisar).
    if (Math.abs(label.masked.length - length) <= 1 && isOneEditAway(label.masked, b.brand) && !containsBrand(label.masked, b.brand)) return { code: 'typo', word: label.masked };
    const words = label.maskedWords;
    for (let i = 0; i < words.length; i++) {
      const unit = words[i];
      if (Math.abs(unit.length - length) <= 1 && isOneEditAway(unit, b.brand) && !containsBrand(unit, b.brand)) return { code: 'typo', word: unit };
    }
  }
  return null;
}

/** (d) Caracteres internacionales: el esqueleto de una etiqueta `xn--`, o una de sus palabras, es la marca o está a 1. */
export function idnSignal(d: PreparedDomain, b: Brand): Reason | null {
  for (const label of d.labels) {
    if (!label.skeleton) continue;
    const units = [label.skeleton, ...label.skeleton.split('-')];
    if (units.some((u) => u === b.brand || isOneEditAway(u, b.brand))) return { code: 'idn', label: label.text, skeleton: label.skeleton };
  }
  return null;
}

/**
 * (e) Palabras de engaño, también pegadas a otras palabras y en otras formas (`paypalreembolso`,
 * `regalos`, `verified`; ver `DECEPTION_STEMS`). `id` solo cuenta como etiqueta completa o palabra
 * separada por guiones.
 */
export function deceptionSignal(d: PreparedDomain): Reason | null {
  // No depende de la marca: se calcula una sola vez por dominio.
  if (d.deception !== undefined) return d.deception;
  let result: Reason | null = null;
  search: for (const label of d.labels) {
    for (const word of DECEPTION_WORDS) {
      const found = WHOLE_WORD_ONLY.has(word) ? label.words.includes(word) : label.text.includes(DECEPTION_STEMS[word] ?? word);
      if (found) {
        result = { code: 'deception', word };
        break search;
      }
    }
  }
  d.deception = result;
  return result;
}

/** (f) Estructura anómala: 4 o más etiquetas antes del Dominio registrado, o 3 o más guiones en una etiqueta. */
export function structureSignal(d: PreparedDomain): Reason | null {
  // No depende de la marca: se calcula una sola vez por dominio.
  if (d.structure !== undefined) return d.structure;
  const texts = d.labels.map((l) => l.text);
  const { manyLabels, manyHyphens } = hasAnomalousStructure(texts.slice(0, -1), texts.slice(-1));
  d.structure = manyLabels ? { code: 'structure', kind: 'many_labels' } : manyHyphens ? { code: 'structure', kind: 'many_hyphens' } : null;
  return d.structure;
}
