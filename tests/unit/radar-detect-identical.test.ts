import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareDomain, prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, scoreDomain, type Suspicion } from '@/lib/radar/detect/score';
import { DEMO_EVENTS_FILE } from '@/lib/radar/hub';
import { loadDemoLines, parseDemoLine } from '@/lib/radar/source/demo-source';
import type { Reason, WatchlistEntry } from '@/types/radar';

/**
 * Resultados idénticos (cert-radar, tarea 23): la detección se optimizó sin cambiar ningún resultado. El archivo
 * `tests/fixtures/radar/optimization-golden.json` guarda lo que la detección calculaba ANTES de optimizar, para
 * cada dominio del conjunto de ajuste, de la validación v2 y de la grabación del Modo demo: el puntaje contra cada
 * marca, y el mejor resultado (dominio, marca, puntaje y señales) de cada dominio y de cada Evento, con la Lista
 * inicial (9 marcas) y con una lista de 50 marcas. Si algo de esto cambia, la detección cambió, y los pesos, las
 * reglas y la validación están congelados (Requirement 12.16): este archivo no se regenera sin aprobación.
 */
interface Compact {
  domain: string;
  brand: string;
  score: number;
  reasons: Reason[];
}
interface Golden {
  demoSha256: string;
  demoEvents: number;
  list50: WatchlistEntry[];
  sets: { tuning: string[]; v2: string[] };
  zeroDomains: number;
  domains: Record<string, { per50: [number, number, Reason[]][]; b9: Compact | null; b50: Compact | null }>;
  events: Record<string, { n: number; b9: Compact | null; b50: Compact | null }>;
  eventSizes: number[];
}

const golden = JSON.parse(readFileSync('tests/fixtures/radar/optimization-golden.json', 'utf8')) as Golden;
const c9 = compileWatchlist(INITIAL_WATCHLIST);
const c50 = compileWatchlist(golden.list50);
const events = loadDemoLines(DEMO_EVENTS_FILE)
  .map(parseDemoLine)
  .filter((e) => e !== null);
const compact = (r: Suspicion | null): Compact | null => (r ? { domain: r.domain, brand: r.brand, score: r.score, reasons: r.reasons } : null);
const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('cert-radar tarea 23: la optimización no cambia ningún resultado', () => {
  it('la grabación del Modo demo y los conjuntos son los de la referencia', () => {
    expect(createHash('sha256').update(readFileSync(DEMO_EVENTS_FILE)).digest('hex')).toBe(golden.demoSha256);
    expect(events).toHaveLength(golden.demoEvents);
    expect(golden.sets.tuning.length).toBe(115);
    expect(golden.sets.v2.length).toBe(50);
  });

  it('Req 7.1 a 7.4: cada dominio del conjunto de ajuste, la validación v2 y la grabación saca el mismo puntaje, marca y señales contra cada marca', () => {
    const domains = new Set<string>([...golden.sets.tuning, ...golden.sets.v2]);
    for (const e of events) for (const d of e.domains) domains.add(d);
    let zero = 0;
    const wrong: string[] = [];
    for (const domain of domains) {
      const expected = golden.domains[domain];
      const prepared = prepareDomain(domain);
      const per50: [number, number, Reason[]][] = [];
      if (prepared) {
        c50.forEach((brand, i) => {
          const r = scoreDomain(prepared, brand);
          if (r.score > 0) per50.push([i, r.score, roundTrip(r.reasons)]);
        });
      }
      const b9 = roundTrip(compact(bestSuspicion(prepareEvent([domain]), c9)));
      const b50 = roundTrip(compact(bestSuspicion(prepareEvent([domain]), c50)));
      if (!expected) {
        // Lo que antes no puntuaba nada, sigue sin puntuar.
        if (per50.length > 0 || b9 || b50) wrong.push(`${domain}: antes no puntuaba y ahora sí`);
        zero += 1;
        continue;
      }
      try {
        expect({ per50, b9, b50 }).toEqual(expected);
      } catch {
        wrong.push(domain);
      }
    }
    expect(wrong).toEqual([]);
    expect(zero).toBe(golden.zeroDomains);
    expect(domains.size - zero).toBe(Object.keys(golden.domains).length);
  }, 600_000);

  it('Req 7.8: cada Evento de la grabación da el mismo mejor resultado, con 9 y con 50 marcas, y analiza los mismos dominios', () => {
    const wrong: string[] = [];
    events.forEach((event, i) => {
      const prepared = prepareEvent(event.domains);
      const b9 = roundTrip(compact(bestSuspicion(prepared, c9)));
      const b50 = roundTrip(compact(bestSuspicion(prepared, c50)));
      const expected = golden.events[i] ?? { n: golden.eventSizes[i], b9: null, b50: null };
      if (prepared.length !== golden.eventSizes[i] || !isDeepStrictEqual([b9, b50], [expected.b9, expected.b50])) wrong.push(`Evento ${i}`);
    });
    expect(wrong).toEqual([]);
  }, 600_000);
});
