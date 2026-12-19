import { domainToUnicode } from 'node:url';
import { parse } from 'tldts';
import { RADAR_MAX_DOMAINS_PER_EVENT } from '@/lib/config/radar-limits';
import type { Reason } from '@/types/radar';
import { toSkeleton } from './confusables';
import { maskExceptions } from './exceptions';

/**
 * Trabajo común por Evento (cert-radar, Requirements 7.1, 7.6 y 7.9; "Detección, paso 1" del diseño).
 * Se hace una sola vez por Evento, sin importar cuántas sesiones haya.
 */

export interface PreparedLabel {
  text: string;
  /** Palabras separadas por guiones. */
  words: string[];
  /** La etiqueta con las palabras de excepción tapadas (Requirement 7.11); la usan las señales (a), (b) y (c). */
  masked: string;
  maskedWords: string[];
  /** Etiqueta punycode (`xn--`). */
  idn: boolean;
  /** Forma canónica de sustitución de la etiqueta tapada, para la señal (b). */
  canonical: string;
  /** Con `idn`: el nombre traducido con los confundibles reemplazados, para la señal (d). */
  skeleton: string | null;
}

export interface PreparedDomain {
  domain: string;
  /** Dominio registrado según la Public Suffix List, con la sección privada. */
  registered: string | null;
  /** Las etiquetas sin el sufijo público: los subdominios y la etiqueta registrada, en orden. */
  labels: PreparedLabel[];
  /**
   * Resultados de las señales (e) y (f), que no dependen de la marca: se calculan la primera vez que se
   * piden y se reutilizan con todas las marcas y todos los grupos. `undefined` = todavía no se calculó.
   */
  deception?: Reason | null;
  structure?: Reason | null;
}

/** Forma canónica: rn→m, vv→w, 0→o, 1 e i→l, 5→s. */
export function canonical(text: string): string {
  return text.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/[1i]/g, 'l').replace(/5/g, 's');
}

const VALID_HOST = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

function prepareLabel(text: string): PreparedLabel {
  const idn = text.startsWith('xn--');
  let skeleton: string | null = null;
  if (idn) {
    const decoded = domainToUnicode(text);
    skeleton = decoded && !decoded.startsWith('xn--') ? toSkeleton(decoded) : null;
  }
  const masked = idn ? text : maskExceptions(text);
  return { text, words: text.split('-'), masked, maskedWords: masked.split('-'), idn, canonical: canonical(masked), skeleton };
}

/** El nombre sin espacios, en minúsculas, sin "*." al inicio ni punto al final: lo que se analiza de un nombre del certificado. */
export function normalizeHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
}

function prepareNormalized(domain: string, labelCache?: Map<string, PreparedLabel>): PreparedDomain | null {
  // Un certificado real no trae nombres con otros caracteres (por ejemplo, HTML): no se analizan.
  if (!VALID_HOST.test(domain)) return null;
  const result = parse(domain, { allowPrivateDomains: true });
  const all = domain.split('.');
  const suffixLabels = result.publicSuffix ? result.publicSuffix.split('.').length : 1;
  const count = Math.max(0, all.length - suffixLabels);
  if (count === 0) return null;
  const labels: PreparedLabel[] = [];
  for (let i = 0; i < count; i++) {
    // Las etiquetas repetidas (www, mail, la marca de un sitio con muchos subdominios) se preparan una sola vez por Evento.
    let label = labelCache?.get(all[i]);
    if (!label) {
      label = prepareLabel(all[i]);
      labelCache?.set(all[i], label);
    }
    labels.push(label);
  }
  return { domain, registered: result.domain, labels };
}

export function prepareDomain(raw: string): PreparedDomain | null {
  return prepareNormalized(normalizeHost(raw));
}

/** CN y SAN de un Evento, sin `*.` ni repetidos, como máximo 1.000. */
export function prepareEvent(domains: readonly string[]): PreparedDomain[] {
  const seen = new Set<string>();
  const labelCache = new Map<string, PreparedLabel>();
  const prepared: PreparedDomain[] = [];
  for (const raw of domains) {
    if (prepared.length >= RADAR_MAX_DOMAINS_PER_EVENT) break;
    // Primero se quitan comodines y repetidos (`*.a.com` y `a.com` son el mismo nombre), y solo después se prepara.
    const domain = normalizeHost(raw);
    if (seen.has(domain)) continue;
    const p = prepareNormalized(domain, labelCache);
    if (!p) continue;
    seen.add(domain);
    prepared.push(p);
  }
  return prepared;
}
