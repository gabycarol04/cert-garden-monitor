import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CertResult } from '@/types/cert';

// Requirement 4.15: solo se cambia el valor de configuración; el resto del código no se toca.
vi.mock('@/lib/config/limits', () => ({ LIST_DOMAIN_LIMIT: 50, REQUEST_DOMAIN_LIMIT: 2 }));

const { handleCheckRequest } = await import('@/lib/checker/handle-request');
const { runCheckCli, EXIT_OK, EXIT_USAGE } = await import('@/lib/checker/cli');
const { createCertChecker } = await import('@/lib/checker/service');
const { requestCheck } = await import('@/lib/client/api-client');

const NOW = new Date('2025-06-01T00:00:00Z');

function ok(host: string): CertResult {
  return {
    domain: host,
    host,
    port: 443,
    status: 'HEALTHY',
    daysRemaining: 60,
    expiredDays: null,
    notAfter: null,
    notBefore: null,
    issuer: 'Prueba',
    commonName: host,
    san: [host],
    issues: [],
    error: null,
    errorMessage: null,
    checkedAt: NOW.toISOString(),
    cached: false,
  };
}

const checker = createCertChecker({ now: () => NOW, check: async (h) => ok(h) });
const silent = { out: () => {}, err: () => {} };

/** fetch simulado que responde como la API; falla con 500 si alguna petición incluye `falla.com`. */
function stubFetch() {
  const calls: string[][] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const { domains } = JSON.parse(String(init?.body)) as { domains: string[] };
      calls.push(domains);
      if (domains.includes('falla.com')) return { ok: false, status: 500, json: async () => ({}) } as Response;
      return { ok: true, status: 200, json: async () => ({ results: domains.map(ok) }) } as Response;
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Requirement 4.15 y 9.2: cambiar el Límite por petición', () => {
  it('Req 9.2: con el límite en 2, la API acepta 2 dominios y rechaza 3', async () => {
    expect((await handleCheckRequest(JSON.stringify({ domains: ['a.com', 'b.com'] }), checker)).status).toBe(200);
    expect((await handleCheckRequest(JSON.stringify({ domains: ['a.com', 'b.com', 'c.com'] }), checker)).status).toBe(
      400,
    );
  });

  it('Req 11.5: el comando de terminal usa el mismo límite', async () => {
    expect(await runCheckCli(['a.com', 'b.com'], checker, silent)).toBe(EXIT_OK);
    expect(await runCheckCli(['a.com', 'b.com', 'c.com'], checker, silent)).toBe(EXIT_USAGE);
  });
});

describe('Requirement 4.16: revisión en tandas', () => {
  it('Req 4.16: 5 dominios se envían en 3 tandas y los resultados llegan en orden', async () => {
    const calls = stubFetch();
    const seen: string[][] = [];
    const { results, error } = await requestCheck(['a.com', 'b.com', 'c.com', 'd.com', 'e.com'], (batch) =>
      seen.push(batch.map((r) => r.domain)),
    );
    expect(calls).toEqual([['a.com', 'b.com'], ['c.com', 'd.com'], ['e.com']]);
    expect(seen).toEqual(calls);
    expect(results.map((r) => r.domain)).toEqual(['a.com', 'b.com', 'c.com', 'd.com', 'e.com']);
    expect(error).toBeNull();
  });

  it('Req 4.16: con 2 dominios o menos hay una sola tanda', async () => {
    const calls = stubFetch();
    await requestCheck(['a.com', 'b.com']);
    expect(calls).toHaveLength(1);
  });

  it('Req 4.16: una tanda que falla no borra las demás', async () => {
    stubFetch();
    const { results, error } = await requestCheck(['a.com', 'b.com', 'falla.com', 'c.com', 'd.com']);
    expect(results.map((r) => r.domain)).toEqual(['a.com', 'b.com', 'd.com']);
    expect(error?.status).toBe(500);
  });
});
