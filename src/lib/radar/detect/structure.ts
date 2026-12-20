import { domainToUnicode } from 'node:url';

/**
 * Señal (f), estructura anómala (cert-radar, Requirement 7.2f): 4 o más etiquetas antes del
 * Dominio registrado, o 3 o más guiones en una misma etiqueta.
 */
export const STRUCTURE_MIN_LABELS = 4;
export const STRUCTURE_MIN_HYPHENS = 3;

/**
 * Guiones de una etiqueta. En una etiqueta punycode (`xn--...`) se cuentan sobre el nombre ya
 * traducido: el `xn--` y el guion que separa la parte codificada no son del nombre.
 */
export function labelHyphens(label: string): number {
  let text = label;
  if (label.toLowerCase().startsWith('xn--')) {
    const decoded = domainToUnicode(label);
    // Si el punycode no es válido, se cuenta sin el prefijo, que es lo más parecido al nombre.
    text = decoded && !decoded.toLowerCase().startsWith('xn--') ? decoded : label.slice(4);
  }
  let count = 0;
  for (const ch of text) if (ch === '-') count += 1;
  return count;
}

/** `labelsBefore`: las etiquetas antes del Dominio registrado (`a.b.c.d` en `a.b.c.d.ejemplo.com`). */
export function hasAnomalousStructure(labelsBefore: readonly string[], registeredLabels: readonly string[] = []): {
  manyLabels: boolean;
  manyHyphens: boolean;
} {
  return {
    manyLabels: labelsBefore.length >= STRUCTURE_MIN_LABELS,
    manyHyphens: [...labelsBefore, ...registeredLabels].some((l) => labelHyphens(l) >= STRUCTURE_MIN_HYPHENS),
  };
}
