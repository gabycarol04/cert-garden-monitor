import { randomBytes, timingSafeEqual } from 'node:crypto';
import { RADAR_COOKIE_MAX_AGE_S } from '@/lib/config/radar-limits';

/**
 * Cookie con el secreto de una sesión del Radar (cert-radar, Requirements 10.9 y 10.15; sección
 * "Cookie de sesión" del diseño). El secreto nunca va en una URL ni en el cuerpo de una respuesta,
 * así que los registros de acceso pueden quedar activos.
 *
 * `Path` limita cada cookie a la ruta de su sesión: el navegador solo la manda a
 * `/api/radar/session/<id>/...`, así que dos pestañas no se pisan aunque la cookie se llame igual.
 */
export const RADAR_COOKIE_NAME = 'cgm_radar';

export const sessionPath = (sessionId: string) => `/api/radar/session/${sessionId}`;

/** 128 bits aleatorios, en base64url. */
export function createSessionSecret(): string {
  return randomBytes(16).toString('base64url');
}

/** Valor de `Set-Cookie` que pone o renueva la cookie (`Max-Age` de 2 minutos, renovado en cada ping). */
export function sessionCookie(sessionId: string, secret: string): string {
  return `${RADAR_COOKIE_NAME}=${secret}; Path=${sessionPath(sessionId)}; Max-Age=${RADAR_COOKIE_MAX_AGE_S}; HttpOnly; Secure; SameSite=Strict`;
}

/** Valor de `Set-Cookie` que borra la cookie. */
export function clearSessionCookie(sessionId: string): string {
  return `${RADAR_COOKIE_NAME}=; Path=${sessionPath(sessionId)}; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

/** Los valores de `cgm_radar` que trae una petición (puede haber más de uno). */
export function readSessionSecrets(cookieHeader: string | null): string[] {
  if (!cookieHeader) return [];
  const values: string[] = [];
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === RADAR_COOKIE_NAME) values.push(part.slice(eq + 1).trim());
  }
  return values;
}

/** Compara dos secretos sin que el tiempo de respuesta revele cuántos caracteres coinciden. */
export function secretsMatch(expected: string, received: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}
