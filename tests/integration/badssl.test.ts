import { describe, expect, it } from 'vitest';
import { checkDomain } from '@/lib/checker/tls-check';

// Requirement 5.4 y 10.2: conexión real a badssl.com (requiere internet).
const now = () => new Date();

describe('Requirement 10.2: integración con badssl.com', () => {
  it('Req 7.4: expired.badssl.com se lee y queda ROTTEN', async () => {
    const r = await checkDomain('expired.badssl.com', 443, { now });
    expect(r.status).toBe('ROTTEN');
    expect(r.issues).toContain('expired');
    expect(r.notAfter).not.toBeNull();
    expect(r.issuer).toBeTruthy();
    expect(r.expiredDays).toBeGreaterThan(0);
  });

  it('Req 5.4: self-signed.badssl.com se lee y se marca como autofirmado', async () => {
    const r = await checkDomain('self-signed.badssl.com', 443, { now });
    expect(r.status).not.toBe('ERROR');
    expect(r.issues).toContain('self_signed');
    expect(r.notAfter).not.toBeNull();
  });

  it('Req 5.4: wrong.host.badssl.com se lee y se marca como dominio que no coincide', async () => {
    const r = await checkDomain('wrong.host.badssl.com', 443, { now });
    expect(r.status).not.toBe('ERROR');
    expect(r.issues).toContain('hostname_mismatch');
    expect(r.san.length).toBeGreaterThan(0);
  });

  it('Req 5.3: un certificado válido trae todos los campos', async () => {
    const r = await checkDomain('github.com', 443, { now });
    expect(r.status).not.toBe('ERROR');
    expect(r.issues).toEqual([]);
    expect(r).toMatchObject({ commonName: expect.any(String), issuer: expect.any(String) });
    expect(r.san).toContain('github.com');
  });
});
