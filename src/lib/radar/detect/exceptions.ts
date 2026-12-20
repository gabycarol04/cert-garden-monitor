/**
 * Palabras reales que contienen una marca, o se le parecen, pero no la imitan (cert-radar,
 * Requirement 7.11; sección "Lista de excepciones" del diseño).
 *
 * Si la marca aparece dentro de una de estas palabras, esa coincidencia no suma para las señales
 * (a), (b) y (c). Las demás partes del dominio se siguen analizando: `apple-pineapple.example`
 * sigue marcando por la palabra `apple`.
 *
 * Para ampliarla, agrega la palabra en minúsculas, sin tildes, a la lista correspondiente, y una
 * prueba en tests/unit/radar-signals.test.ts. Cada palabra nueva necesita la aprobación de la
 * dueña del proyecto, porque cambia lo que el Radar detecta (Requirement 12.16).
 */
export const CONTAINED_EXCEPTIONS: Readonly<Record<string, readonly string[]>> = {
  apple: ['pineapple', 'crabapple', 'applebees', 'applejack', 'snapple', 'scrapple'],
  amazon: ['amazonas', 'amazonia', 'amazonite'],
  google: ['googol', 'googly'],
};

/** Todas las palabras de excepción, de la más larga a la más corta, para tapar primero las largas. */
export const EXCEPTION_WORDS: readonly string[] = [...new Set(Object.values(CONTAINED_EXCEPTIONS).flat())].sort((a, b) => b.length - a.length);

/**
 * Tapa las palabras de excepción de una etiqueta con `*`, del mismo largo, para que la marca que
 * contienen no se encuentre. `applebees-gift` → `*********-gift`.
 */
export function maskExceptions(text: string): string {
  let masked = text;
  for (const word of EXCEPTION_WORDS) {
    if (masked.includes(word)) masked = masked.replaceAll(word, '*'.repeat(word.length));
  }
  return masked;
}
