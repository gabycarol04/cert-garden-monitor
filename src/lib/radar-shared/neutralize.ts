/**
 * Dominio neutralizado (cert-radar, glosario y Requirements 4.9, 9.5 y 14.3): el último punto se
 * reemplaza por `[.]`, para que no se pueda abrir por accidente. `paypa1-login.com` → `paypa1-login[.]com`.
 */
export const NEUTRAL_DOT = '[.]';

export function neutralize(domain: string): string {
  const i = domain.lastIndexOf('.');
  return i < 0 ? domain : `${domain.slice(0, i)}${NEUTRAL_DOT}${domain.slice(i + 1)}`;
}
