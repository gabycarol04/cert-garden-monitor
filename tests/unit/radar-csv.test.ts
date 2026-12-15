import { describe, expect, it } from 'vitest';
import { buildRadarCsv } from '@/lib/client/radar-csv';
import type { StoredEmission } from '@/lib/client/radar-emissions';
import { en } from '@/lib/i18n/en';
import { es } from '@/lib/i18n/es';
import type { Finding } from '@/types/radar';

const summary = (id: string, receivedAt: string, primaryDomain: string, issuer = "Let's Encrypt R10") => ({ id, receivedAt, primaryDomain, extraCount: 0, issuer });

const weed: Finding = {
  kind: 'suspicious',
  event: summary('w1', '2026-12-13T12:00:05.000Z', 'paypa1-cuenta.example'),
  domain: 'paypa1-cuenta.example',
  displayDomain: 'paypa1-cuenta.example',
  brand: 'paypal',
  score: 100,
  reasons: [
    { code: 'substitution', from: '1', to: 'l' },
    { code: 'deception', word: 'cuenta' },
  ],
};
const sprout: Finding = { kind: 'emission', event: summary('s1', '2026-12-13T12:00:03.000Z', 'api.github.com'), matched: 'api.github.com', watched: 'github.com' };
const stored = (id: string, matched: string, receivedAt: string, issuer = 'R10'): StoredEmission => ({
  id,
  receivedAt,
  primaryDomain: matched,
  extraCount: 0,
  issuer,
  matched,
  watched: 'github.com',
  reviewed: false,
  expected: false,
});

/** Las filas del CSV sin el BOM, separadas en celdas. */
const parse = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"')));

describe('cert-radar Requirement 14: exportar hallazgos (CSV)', () => {
  it('Req 14.1 y 15.9: columnas con los términos técnicos, en español', () => {
    const rows = parse(buildRadarCsv([weed], [], es));
    expect(rows[0]).toEqual(['Tipo', 'Dominio', 'Marca imitada', 'Puntaje', 'Motivos', 'Emisor', 'Hora (UTC)']);
    expect(rows[1]).toEqual([
      'Dominio sospechoso',
      'paypa1-cuenta[.]example',
      'paypal',
      '100',
      'Usa el número 1 en lugar de la letra l; Combina la marca con la palabra cuenta',
      "Let's Encrypt R10",
      '2026-12-13 12:00:05',
    ]);
  });

  it('Req 14.1 y 13.1: en inglés, los encabezados, el tipo y los motivos cambian de idioma', () => {
    const rows = parse(buildRadarCsv([weed, sprout], [], en));
    expect(rows[0][0]).toBe('Type');
    expect(rows[1][0]).toBe('Suspicious domain');
    expect(rows[1][4]).toContain('Uses the number 1 instead of the letter l');
    expect(rows[2][0]).toBe('Unexpected issuance');
  });

  it('Req 14.3: las malezas van neutralizadas y los brotes con el dominio original', () => {
    const csv = buildRadarCsv([weed, sprout], [], es);
    expect(csv).toContain('"paypa1-cuenta[.]example"');
    expect(csv).not.toContain('"paypa1-cuenta.example"');
    expect(csv).toContain('"api.github.com"');
  });

  it('Req 14.1: junta los Hallazgos de la vista y los brotes guardados, sin repetir, del más nuevo al más viejo', () => {
    const rows = parse(buildRadarCsv([weed, sprout], [stored('s1', 'api.github.com', '2026-12-13T12:00:03.000Z'), stored('old', 'gist.github.com', '2026-12-12T08:00:00.000Z')], es));
    expect(rows.slice(1).map((r) => r[1])).toEqual(['paypa1-cuenta[.]example', 'api.github.com', 'gist.github.com']);
  });

  it('Req 14.2: lleva el BOM UTF-8 y conserva tildes y eñes', () => {
    const csv = buildRadarCsv([], [stored('e', 'peñalolén.example', '2026-12-13T12:00:00.000Z', 'Autoridad Señorial')], es);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Emisión inesperada');
    expect(csv).toContain('Autoridad Señorial');
  });

  it('Req 14.2: escapa los valores que empiezan con =, +, - o @', () => {
    const csv = buildRadarCsv([], [stored('a', 'x.example', '2026-12-13T12:00:00.000Z', '=HYPERLINK("http://malo")'), stored('b', 'y.example', '2026-12-13T12:00:01.000Z', '@SUM(1)'), stored('c', 'z.example', '2026-12-13T12:00:02.000Z', '-1+2'), stored('d', 'w.example', '2026-12-13T12:00:03.000Z', '+cmd')], es);
    expect(csv).toContain(`"'=HYPERLINK(""http://malo"")"`);
    expect(csv).toContain(`"'@SUM(1)"`);
    expect(csv).toContain(`"'-1+2"`);
    expect(csv).toContain(`"'+cmd"`);
  });
});
