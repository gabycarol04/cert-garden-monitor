import { readFileSync } from 'node:fs';
import path from 'node:path';
import { domainToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RADAR_THRESHOLD_DEFAULT } from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious } from '@/lib/radar/detect/score';

/**
 * Conjunto de ajuste congelado (cert-radar, Requirements 12.2 y 12.15). Si no se cumplen las metas, la
 * prueba falla y muestra los dominios. Los pesos no se cambian sin aprobación (Requirement 12.16).
 */
interface Dataset {
  version: number;
  frozenAt: string;
  imitations: { domain: string; brand: string; signal: 'a' | 'b' | 'c' | 'd' }[];
  legitimate: { domain: string; kind: 'hard' | 'general'; invented?: boolean }[];
}

const FILE = path.resolve(import.meta.dirname, '..', 'fixtures', 'radar', 'dataset-tuning.json');
const dataset = JSON.parse(readFileSync(FILE, 'utf8')) as Dataset;
const brands = compileWatchlist(INITIAL_WATCHLIST);
const best = (domain: string) => bestSuspicion(prepareEvent([domain]), brands);
const flagged = (domain: string) => {
  const r = best(domain);
  return r !== null && isSuspicious(r.score, RADAR_THRESHOLD_DEFAULT);
};

/** Metas en proporción al tamaño (Requirement 12.15). */
const goals = (imitations: number, legitimate: number) => ({
  minDetected: Math.ceil(imitations * 0.85),
  maxFalsePositives: Math.floor(legitimate * 0.05),
});

const officials = INITIAL_WATCHLIST.flatMap((e) => e.officials.flatMap((d) => [d, `www.${d}`]));

const results = dataset.imitations.map((i) => ({ ...i, result: best(i.domain) }));
const missed = results.filter((r) => !(r.result && isSuspicious(r.result.score, RADAR_THRESHOLD_DEFAULT) && r.result.brand === r.brand));
const falsePositives = dataset.legitimate.filter((l) => flagged(l.domain));
const officialHits = officials.filter(flagged);
const target = goals(dataset.imitations.length, dataset.legitimate.length);

// La tabla se imprime siempre, aunque la prueba pase, para poder revisar los números.
const show = (d: string) => (d.includes('xn--') ? `${d} (${domainToUnicode(d)})` : d);
console.info(
  [
    `Conjunto de ajuste (${dataset.frozenAt}), umbral ${RADAR_THRESHOLD_DEFAULT}`,
    `  Imitaciones detectadas con la marca correcta: ${results.length - missed.length} de ${results.length} (meta: al menos ${target.minDetected})`,
    ...missed.map((m) => `    no detectada: ${show(m.domain)} [señal ${m.signal}] → ${m.result ? `${m.result.score}, ${m.result.brand}` : '0'}`),
    `  Legítimos marcados: ${falsePositives.length} de ${dataset.legitimate.length} (meta: como máximo ${target.maxFalsePositives})`,
    ...falsePositives.map((f) => `    falso positivo: ${f.domain} → ${best(f.domain)!.score}, ${best(f.domain)!.brand}`),
    `  Dominios oficiales y subdominios marcados: ${officialHits.length} de ${officials.length} (meta: 0)`,
  ].join('\n'),
);

describe('cert-radar Requirement 12.2: composición del conjunto de ajuste', () => {
  it('Req 12.2: al menos 50 imitaciones, con al menos 5 por cada señal de la (a) a la (d)', () => {
    expect(dataset.imitations.length).toBeGreaterThanOrEqual(50);
    for (const signal of ['a', 'b', 'c', 'd'] as const) {
      expect(dataset.imitations.filter((i) => i.signal === signal).length).toBeGreaterThanOrEqual(5);
    }
  });

  it('Req 12.2: las imitaciones son inventadas, en .example o .test', () => {
    for (const i of dataset.imitations) expect(i.domain).toMatch(/\.(example|test)$/);
  });

  it('Req 12.2: al menos 50 legítimos generales, con al menos 10 difíciles y los 10 inventados del requisito', () => {
    expect(dataset.legitimate.length).toBeGreaterThanOrEqual(50);
    expect(dataset.legitimate.filter((l) => l.kind === 'hard').length).toBeGreaterThanOrEqual(10);
    expect(dataset.legitimate.filter((l) => l.invented).map((l) => l.domain)).toEqual([
      'pineapple-deals.com',
      'snapple-promo.com',
      'applebees-gift.com',
      'grapple-id.com',
      'amazonas-regalo.com',
      'pineapple-premio.com',
      'dapple-refund.com',
      'amazonia-reembolso.org',
      'applebees-gifts.com',
      'snapple-prime.com',
    ]);
  });

  it('Req 12.2: ningún dominio se repite', () => {
    const all = [...dataset.imitations.map((i) => i.domain), ...dataset.legitimate.map((l) => l.domain)];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('cert-radar Requirements 12.2 y 12.15: metas de detección del conjunto de ajuste', () => {
  it('Req 12.2 y 12.15: detecta al menos el 85 % de las imitaciones con la marca correcta', () => {
    expect(results.length - missed.length).toBeGreaterThanOrEqual(target.minDetected);
  });

  it('Req 12.2 y 12.15: marca como máximo el 5 % de los legítimos', () => {
    expect(falsePositives.length).toBeLessThanOrEqual(target.maxFalsePositives);
  });

  it('Req 12.2 y 12.15: no marca ningún Dominio oficial ni sus subdominios', () => {
    expect(officialHits).toEqual([]);
  });

  it('Req 12.15: las metas se calculan en proporción al tamaño, redondeando a favor de la exigencia', () => {
    expect(goals(60, 55)).toEqual({ minDetected: 51, maxFalsePositives: 2 });
    expect(goals(20, 20)).toEqual({ minDetected: 17, maxFalsePositives: 1 });
    expect(goals(25, 25)).toEqual({ minDetected: 22, maxFalsePositives: 1 });
  });
});
