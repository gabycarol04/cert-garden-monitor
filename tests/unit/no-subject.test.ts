import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildResult } from '@/lib/checker/tls-check';

// Certificado real de no-subject.badssl.com (público), guardado para no depender de la red.
const RAW = readFileSync(new URL('../fixtures/no-subject.der', import.meta.url));
const NOW = new Date('2026-12-09T00:00:00Z');

describe('Requirement 5.10: certificado sin nombre de titular', () => {
  it('Req 5.10: se lee igual, sin CN, con emisor y SAN', () => {
    const r = buildResult('no-subject.badssl.com', 443, RAW, null, NOW);
    expect(r.status).not.toBe('ERROR');
    expect(r.error).toBeNull();
    expect(r.commonName).toBeNull();
    expect(r.issuer).toBeTruthy();
    expect(r.san.length).toBeGreaterThan(0);
    expect(r.notAfter).not.toBeNull();
  });
});
