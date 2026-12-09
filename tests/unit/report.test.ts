import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from '@/lib/client/report';
import { en } from '@/lib/i18n/en';
import { es } from '@/lib/i18n/es';
import type { CertResult } from '@/types/cert';

function result(domain: string, extra: Partial<CertResult>): CertResult {
  return {
    domain,
    host: domain,
    port: 443,
    status: 'HEALTHY',
    daysRemaining: 60,
    expiredDays: null,
    notAfter: '2025-08-01T00:00:00.000Z',
    notBefore: '2025-05-01T00:00:00.000Z',
    issuer: 'Let’s Encrypt',
    commonName: domain,
    san: [domain],
    issues: [],
    error: null,
    errorMessage: null,
    checkedAt: '2025-06-01T12:34:56.000Z',
    cached: false,
    ...extra,
  };
}

const parse = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split('\r\n');

describe('Requirement 16: reporte CSV', () => {
  it('Req 16.4: tiene BOM UTF-8, encabezado y una fila por dominio con las columnas pedidas', () => {
    const csv = buildCsv(
      [
        { domain: 'sana.com', result: result('sana.com', {}) },
        { domain: 'pendiente.com' },
        {
          domain: 'vencida.com',
          result: result('vencida.com', { status: 'ROTTEN', expiredDays: 12, issues: ['expired', 'self_signed'] }),
        },
      ],
      es,
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = parse(csv);
    expect(lines[0]).toBe(
      '"Dominio","Estado","Días restantes","Válido desde","Válido hasta","Emisor","Problemas","Última revisión"',
    );
    // Ordenado de más urgente a más sano; sin revisar al final.
    expect(lines[1]).toBe(
      '"vencida.com","Podrida","Vencido hace 12 días","2025-05-01","2025-08-01","Let’s Encrypt","Vencido; Autofirmado","2025-06-01 12:34 UTC"',
    );
    expect(lines[2]).toMatch(/^"sana\.com","Sana","60 días"/);
    expect(lines[3]).toBe('"pendiente.com","Sin revisar todavía","","","","","",""');
  });

  it('Req 13.4: el reporte usa el idioma elegido', () => {
    const lines = parse(buildCsv([{ domain: 'a.com', result: result('a.com', {}) }], en));
    expect(lines[0]).toMatch(/^"Domain","Status","Days left"/);
    expect(lines[1]).toMatch(/"Healthy","60 days"/);
  });

  it.each(['=HYPERLINK("http://x")', '+1', '-2+3', '@SUM(A1)', '\tx'])(
    'Req 16.7: escapa %j para que no se ejecute como fórmula',
    (value) => {
      expect(csvCell(value).startsWith(`"'`)).toBe(true);
    },
  );

  it('Req 16.7: escapa comillas y no toca valores normales', () => {
    expect(csvCell('Emisor "raro", S.A.')).toBe('"Emisor ""raro"", S.A."');
    expect(csvCell('github.com')).toBe('"github.com"');
  });

  it('Req 16.7: un emisor malicioso dentro del reporte queda escapado', () => {
    const csv = buildCsv([{ domain: 'x.com', result: result('x.com', { issuer: '=cmd|calc' }) }], es);
    expect(csv).toContain(`"'=cmd|calc"`);
  });
});
