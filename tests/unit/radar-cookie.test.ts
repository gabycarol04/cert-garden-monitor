import { describe, expect, it } from 'vitest';
import {
  clearSessionCookie,
  createSessionSecret,
  readSessionSecrets,
  secretsMatch,
  sessionCookie,
} from '@/lib/radar/session-cookie';

const ID = '3f0c9a52-1d7e-4b8a-9c21-5e6f7a8b9c0d';

describe('cert-radar Requirement 10.9: cookie de sesión', () => {
  it('Req 10.9: la cookie es HttpOnly, Secure, SameSite=Strict y vale solo para la ruta de su sesión', () => {
    const cookie = sessionCookie(ID, 'secreto');
    expect(cookie).toMatch(/^cgm_radar=secreto;/);
    for (const attr of ['HttpOnly', 'Secure', 'SameSite=Strict', `Path=/api/radar/session/${ID}`, 'Max-Age=120']) {
      expect(cookie.split('; ')).toContain(attr);
    }
  });

  it('Req 10.9: borrar la cookie usa la misma ruta y Max-Age=0', () => {
    const cookie = clearSessionCookie(ID);
    expect(cookie).toMatch(/^cgm_radar=;/);
    expect(cookie.split('; ')).toEqual(expect.arrayContaining(['Max-Age=0', `Path=/api/radar/session/${ID}`, 'HttpOnly', 'Secure', 'SameSite=Strict']));
  });

  it('Req 10.9: el secreto tiene 128 bits, en base64url, y es distinto cada vez', () => {
    const secrets = new Set(Array.from({ length: 100 }, createSessionSecret));
    expect(secrets.size).toBe(100);
    for (const s of secrets) {
      expect(s).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(Buffer.from(s, 'base64url')).toHaveLength(16);
    }
  });

  it('lee todos los valores de cgm_radar de la cabecera Cookie, y nada más', () => {
    expect(readSessionSecrets(null)).toEqual([]);
    expect(readSessionSecrets('cgm.theme=dark; cgm_radar=abc; otra=1; cgm_radar=def')).toEqual(['abc', 'def']);
    expect(readSessionSecrets('cgm_radarx=abc; xcgm_radar=def')).toEqual([]);
  });

  it('compara secretos completos', () => {
    expect(secretsMatch('abc', 'abc')).toBe(true);
    expect(secretsMatch('abc', 'abd')).toBe(false);
    expect(secretsMatch('abc', 'ab')).toBe(false);
    expect(secretsMatch('abc', '')).toBe(false);
  });
});
