/** Validación y normalización de dominios (Requirement 4.2 a 4.5). Compartida por la API y la interfaz. */

export const MAX_DOMAINS = 50;

/**
 * Lista de ejemplo (Requirement 4.10 y 14.5). "no-existe.invalid" usa el dominio reservado .invalid,
 * que nunca resuelve por DNS, para mostrar el estado Error.
 */
export const EXAMPLE_DOMAINS: readonly string[] = [
  'github.com',
  'wikipedia.org',
  'expired.badssl.com',
  'self-signed.badssl.com',
  'no-existe.invalid',
];

export interface Target {
  host: string;
  port: number;
}

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/** Extrae host y puerto de un texto o una URL. Devuelve null si no es un dominio válido. */
export function parseTarget(text: string): Target | null {
  let s = text.trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  s = s.split(/[/?#]/, 1)[0] ?? '';
  if (s.includes('@')) s = s.slice(s.lastIndexOf('@') + 1);

  let port = 443;
  const m = /^(.*):(\d{1,5})$/.exec(s);
  if (m) {
    s = m[1];
    port = Number(m[2]);
    if (port < 1 || port > 65535) return null;
  }
  s = s.replace(/\.$/, '');
  if (!HOST_RE.test(s)) return null;
  return { host: s, port };
}

/** Clave única de un dominio: "host" con el puerto 443, "host:puerto" con otro. */
export function targetKey(t: Target): string {
  return t.port === 443 ? t.host : `${t.host}:${t.port}`;
}

/** Separa texto pegado por saltos de línea, comas, punto y coma o espacios. */
export function splitDomainInput(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean);
}
