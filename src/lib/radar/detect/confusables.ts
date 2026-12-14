/**
 * Caracteres que se confunden con letras latinas (cert-radar, Requirement 7.2d). Es una tabla fija
 * con los casos comunes, no la tabla completa de Unicode (TR39): los caracteres que no están aquí no
 * se detectan con la señal (d). Es una limitación conocida del diseño ("Riesgos", punto 4).
 */
export const CONFUSABLES: Readonly<Record<string, string>> = {
  // Cirílico
  а: 'a', в: 'b', е: 'e', ё: 'e', һ: 'h', і: 'i', ї: 'i', ј: 'j', к: 'k', ӏ: 'l', м: 'm', н: 'h', о: 'o', р: 'p',
  ԛ: 'q', г: 'r', ѕ: 's', т: 't', и: 'u', у: 'y', ү: 'y', х: 'x', ԝ: 'w', ԁ: 'd', ь: 'b', с: 'c', ɡ: 'g',
  // Griego
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', γ: 'y', ω: 'w',
  // Latín extendido y símbolos parecidos
  ı: 'i', ɩ: 'i', ℓ: 'l', ɑ: 'a', ɒ: 'a', ɛ: 'e', ɵ: 'o', ƅ: 'b', ԍ: 'g', ʀ: 'r', ꮃ: 'w', ꭰ: 'd', ǀ: 'l',
};

/** Reemplaza cada carácter confundible por la letra latina que imita. */
export function toSkeleton(text: string): string {
  let result = '';
  for (const ch of text) result += CONFUSABLES[ch] ?? ch;
  return result;
}
