import { describe, expect, it } from 'vitest';
import { EXIT_ATTENTION, EXIT_OK, EXIT_USAGE, runCheckCli } from '@/lib/checker/cli';
import { createCertChecker } from '@/lib/checker/service';
import { checkDomain } from '@/lib/checker/tls-check';
import { EXAMPLE_DOMAINS } from '@/lib/domains/parse';
import type { CertResult, HealthStatus } from '@/types/cert';

const NOW = new Date('2025-06-01T00:00:00Z');
const now = () => NOW;

function result(host: string, status: HealthStatus): CertResult {
  return {
    domain: host,
    host,
    port: 443,
    status,
    daysRemaining: status === 'HEALTHY' ? 60 : 3,
    expiredDays: status === 'ROTTEN' ? 5 : null,
    notAfter: status === 'ERROR' ? null : '2025-07-31T00:00:00.000Z',
    notBefore: null,
    issuer: 'Prueba',
    commonName: host,
    san: [host],
    issues: [],
    error: status === 'ERROR' ? 'timeout' : null,
    errorMessage: status === 'ERROR' ? 'Tiempo de espera agotado (timeout)' : null,
    checkedAt: NOW.toISOString(),
    cached: false,
  };
}

/** Checker simulado: el estado sale del prefijo del dominio ("dry-x.com" es DRY, etc.). */
function fakeChecker(seen: string[] = []) {
  const byPrefix: Record<string, HealthStatus> = { dry: 'DRY', rotten: 'ROTTEN', error: 'ERROR', wilting: 'WILTING' };
  return createCertChecker({
    now,
    check: async (host) => {
      seen.push(host);
      return result(host, byPrefix[host.split('-')[0]] ?? 'HEALTHY');
    },
  });
}

async function run(args: string[], checker = fakeChecker()) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCheckCli(args, checker, { out: (t) => out.push(t), err: (t) => err.push(t) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('Requirement 11: comando de terminal', () => {
  it('Req 11.1: muestra una tabla con dominio, vencimiento, días restantes y estado', async () => {
    const { code, out } = await run(['github.com', 'https://wilting-x.com/ruta']);
    const lines = out.split('\n');
    expect(lines[0]).toMatch(/^Dominio\s+Vence\s+Días restantes\s+Estado$/);
    expect(out).toMatch(/github\.com\s+2025-07-31\s+60 días\s+Sana/);
    expect(out).toMatch(/wilting-x\.com\s+2025-07-31\s+3 días\s+Marchita/);
    expect(code).toBe(EXIT_OK);
  });

  it('Req 11.2: sin dominios revisa la Lista de ejemplo', async () => {
    const seen: string[] = [];
    await run([], fakeChecker(seen));
    expect(seen).toEqual([...EXAMPLE_DOMAINS]);
  });

  it('Req 11.3: con --json imprime JSON', async () => {
    const { out } = await run(['--json', 'github.com']);
    const parsed = JSON.parse(out) as { results: CertResult[] };
    expect(parsed.results).toHaveLength(1);
    expect(parsed.results[0]).toMatchObject({ domain: 'github.com', status: 'HEALTHY' });
  });

  it.each(['dry-x.com', 'rotten-x.com', 'error-x.com'])(
    'Req 11.4: termina con código distinto de 0 si hay un dominio %s',
    async (domain) => {
      const { code } = await run(['github.com', domain]);
      expect(code).toBe(EXIT_ATTENTION);
    },
  );

  it('Req 11.4: termina con 0 si todos están sanos o marchitos', async () => {
    expect((await run(['github.com', 'wilting-x.com'])).code).toBe(EXIT_OK);
  });

  it('Req 11.5: usa el mismo bloqueo de IP que la API', async () => {
    const checker = createCertChecker({
      now,
      check: (host, port) => checkDomain(host, port, { now, resolve: async () => ['127.0.0.1'] }),
    });
    const { code, out } = await run(['interno.example.com'], checker);
    expect(out).toContain('Dirección no permitida');
    expect(code).toBe(EXIT_ATTENTION);
  });

  it('Req 11.5: aplica la misma validación que la API', async () => {
    const invalid = await run(['no_es_dominio']);
    expect(invalid.code).toBe(EXIT_USAGE);
    expect(invalid.err).toContain('Dominio no válido');

    const tooMany = await run(Array.from({ length: 51 }, (_, i) => `d${i}.com`));
    expect(tooMany.code).toBe(EXIT_USAGE);
  });

  it('rechaza opciones desconocidas', async () => {
    const { code, err } = await run(['--csv']);
    expect(code).toBe(EXIT_USAGE);
    expect(err).toContain('Opción desconocida');
  });
});
