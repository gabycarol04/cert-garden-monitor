import { describe, expect, it } from 'vitest';
import { handleCheckRequest } from '@/lib/checker/handle-request';
import { createCertChecker } from '@/lib/checker/service';
import { checkDomain, type Resolver } from '@/lib/checker/tls-check';
import type { CertResult } from '@/types/cert';

const NOW = new Date('2025-06-01T00:00:00Z');
const now = () => NOW;
const resolveTo =
  (...ips: string[]): Resolver =>
  async () =>
    ips;

/** API real con un resolutor DNS simulado: no sale a internet. */
function apiWith(resolve: Resolver) {
  const checker = createCertChecker({ now, check: (host, port) => checkDomain(host, port, { now, resolve }) });
  return (body: unknown) => handleCheckRequest(JSON.stringify(body), checker);
}

describe('Requirement 9.1 y 10.4: la API rechaza direcciones internas', () => {
  it.each(['10.0.0.5', '127.0.0.1', '169.254.169.254', '192.168.0.10', '172.16.3.4', '::1', 'fd00::1'])(
    'Req 9.1: un dominio que resuelve a %s devuelve ERROR "Dirección no permitida"',
    async (ip) => {
      const res = await apiWith(resolveTo(ip))({ domains: ['interno.example.com'] });
      expect(res.status).toBe(200);
      if (res.status !== 200) return;
      expect(res.body.results[0]).toMatchObject({
        status: 'ERROR',
        error: 'address_not_allowed',
        errorMessage: 'Dirección no permitida',
      });
    },
  );

  it('Req 9.1: se rechaza si cualquiera de las IP resueltas es interna', async () => {
    const res = await apiWith(resolveTo('8.8.8.8', '10.0.0.1'))({ domains: ['mixto.example.com'] });
    expect(res.status === 200 && res.body.results[0].error).toBe('address_not_allowed');
  });
});

describe('Requirement 9.2: validación de la petición', () => {
  const api = apiWith(resolveTo('10.0.0.1'));

  it('Req 9.2: más de 50 dominios es un error de validación', async () => {
    const domains = Array.from({ length: 51 }, (_, i) => `d${i}.example.com`);
    const res = await api({ domains });
    expect(res.status).toBe(400);
  });

  it('acepta exactamente 50 dominios', async () => {
    const domains = Array.from({ length: 50 }, (_, i) => `d${i}.example.com`);
    expect((await api({ domains })).status).toBe(200);
  });

  it.each([{}, { domains: 'github.com' }, { domains: [] }, { domains: [1] }, { domains: ['no es dominio'] }])(
    'rechaza el cuerpo %j',
    async (body) => {
      expect((await api(body)).status).toBe(400);
    },
  );

  it('rechaza JSON inválido', async () => {
    const checker = createCertChecker({ now });
    expect((await handleCheckRequest('{no-json', checker)).status).toBe(400);
  });
});

describe('Requirement 5: errores del Verificador', () => {
  it('Req 5.6 y 7.5: un dominio que no resuelve por DNS es ERROR dns_error', async () => {
    const resolve: Resolver = async () => {
      throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
    };
    expect(await checkDomain('no-existe.example.com', 443, { now, resolve })).toMatchObject({
      status: 'ERROR',
      error: 'dns_error',
    });
  });

  it('Req 5.5 y 7.5: si no termina en el tiempo máximo es ERROR timeout', async () => {
    const resolve: Resolver = () => new Promise((r) => setTimeout(() => r(['8.8.8.8']), 5_000));
    const result = await checkDomain('lento.example.com', 443, { now, resolve, timeoutMs: 50 });
    expect(result).toMatchObject({ status: 'ERROR', error: 'timeout' });
  });
});

function okResult(host: string, port: number): CertResult {
  return {
    domain: host,
    host,
    port,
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

describe('Requirement 5.7 a 5.9: concurrencia, fallos y caché', () => {
  it('Req 5.9: devuelve el resultado guardado durante 1 hora', async () => {
    let clock = NOW.getTime();
    let calls = 0;
    const checker = createCertChecker({
      now: () => new Date(clock),
      check: async (h, p) => {
        calls++;
        return okResult(h, p);
      },
    });
    const target = [{ host: 'a.example.com', port: 443 }];

    expect((await checker.checkMany(target))[0].cached).toBe(false);
    clock += 59 * 60 * 1000;
    expect((await checker.checkMany(target))[0].cached).toBe(true);
    expect(calls).toBe(1);
    clock += 2 * 60 * 1000;
    await checker.checkMany(target);
    expect(calls).toBe(2);
  });

  it('Req 5.8: no supera el máximo de conexiones simultáneas', async () => {
    let active = 0;
    let peak = 0;
    const checker = createCertChecker({
      now,
      maxConcurrency: 3,
      check: async (h, p) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
        return okResult(h, p);
      },
    });
    const targets = Array.from({ length: 12 }, (_, i) => ({ host: `d${i}.example.com`, port: 443 }));
    const results = await checker.checkMany(targets);
    expect(results).toHaveLength(12);
    expect(peak).toBe(3);
  });

  it('Req 5.7: un fallo no detiene a los demás', async () => {
    const checker = createCertChecker({
      now,
      check: async (h, p) => {
        if (h.startsWith('falla')) throw new Error('boom');
        return okResult(h, p);
      },
    });
    const results = await checker.checkMany([
      { host: 'a.example.com', port: 443 },
      { host: 'falla.example.com', port: 443 },
      { host: 'b.example.com', port: 443 },
    ]);
    expect(results.map((r) => r.status)).toEqual(['HEALTHY', 'ERROR', 'HEALTHY']);
  });
});
