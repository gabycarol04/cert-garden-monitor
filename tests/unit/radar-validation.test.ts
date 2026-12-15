import { readFileSync } from 'node:fs';
import { domainToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RADAR_THRESHOLD_DEFAULT } from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious } from '@/lib/radar/detect/score';
import { HASH_FILE, isEmptySet, sha256, VALIDATION_FILE, type ValidationSet } from '../../scripts/radar-validation';

/**
 * Conjunto de validación v2 (cert-radar, Requirements 12.14 a 12.16). La v1 quedó contaminada el 2026-12-13. Lo completa la dueña del proyecto
 * (tests/fixtures/radar/VALIDACION.md). Mientras esté vacío, la prueba queda en pausa y no falla.
 * Si falla, muestra cada dominio que falló. Ni los pesos ni este conjunto se cambian sin aprobación.
 */
const text = readFileSync(VALIDATION_FILE, 'utf8');
const set = JSON.parse(text) as ValidationSet;
const empty = isEmptySet(set);
if (empty) console.info('Falta completar el conjunto de validación (tests/fixtures/radar/VALIDACION.md).');

describe.skipIf(empty)('cert-radar Requirements 12.14 a 12.16: conjunto de validación (Falta completar el conjunto de validación)', () => {
  const brands = compileWatchlist(INITIAL_WATCHLIST);
  const best = (domain: string) => bestSuspicion(prepareEvent([domain]), brands);
  const show = (d: string) => (d.includes('xn--') ? `${d} (${domainToUnicode(d)})` : d);
  const minDetected = Math.ceil(set.imitations.length * 0.85);
  const maxFalsePositives = Math.floor(set.legitimate.length * 0.05);

  const imitations = set.imitations.map((i) => ({ ...i, result: best(i.domain) }));
  const missed = imitations.filter((i) => !(i.result && isSuspicious(i.result.score, RADAR_THRESHOLD_DEFAULT) && i.result.brand === i.brand));
  const falsePositives = set.legitimate.map((l) => ({ ...l, result: best(l.domain) })).filter((l) => l.result && isSuspicious(l.result.score, RADAR_THRESHOLD_DEFAULT));

  const signalsOf = (r: ReturnType<typeof best>) => (r ? r.reasons.map((x) => x.code).join(' + ') : 'ninguna');
  console.info(
    [
      `Conjunto de validación, umbral ${RADAR_THRESHOLD_DEFAULT}`,
      `  Imitaciones detectadas con la marca correcta: ${imitations.length - missed.length} de ${imitations.length} (meta: al menos ${minDetected})`,
      ...missed.map((m) => `    FALLÓ: ${show(m.domain)} | esperada ${m.brand} (señal ${m.signal}) | puntaje ${m.result?.score ?? 0} | marca ${m.result?.brand ?? '—'} | señales ${signalsOf(m.result)}`),
      `  Legítimos marcados: ${falsePositives.length} de ${set.legitimate.length} (meta: como máximo ${maxFalsePositives})`,
      ...falsePositives.map((f) => `    FALLÓ: ${f.domain} | puntaje ${f.result!.score} | parecido a ${f.result!.brand} | señales ${signalsOf(f.result)}`),
    ].join('\n'),
  );

  it('Req 12.16: la huella del archivo coincide; si cambió, hace falta la aprobación de la dueña del proyecto', () => {
    let saved = '';
    try {
      saved = readFileSync(HASH_FILE, 'utf8').trim();
    } catch {
      // Sin huella todavía: la genera la tarea 12 con npm run radar:validation-hash.
    }
    expect(saved, 'Falta la huella o no coincide: ver tests/fixtures/radar/VALIDACION.md').toBe(sha256(text));
  });

  it('Req 12.15: detecta al menos el 85 % de las imitaciones con la marca correcta', () => {
    expect(imitations.length - missed.length).toBeGreaterThanOrEqual(minDetected);
  });

  it('Req 12.15: marca como máximo el 5 % de los legítimos', () => {
    expect(falsePositives.length).toBeLessThanOrEqual(maxFalsePositives);
  });
});

describe('cert-radar Requirement 12.14: el conjunto de validación existe y tiene el formato esperado', () => {
  it('Req 12.14: el archivo existe con version 1 y las listas de imitaciones y legítimos', () => {
    expect(set.version).toBe(1);
    expect(Array.isArray(set.imitations)).toBe(true);
    expect(Array.isArray(set.legitimate)).toBe(true);
  });
});
