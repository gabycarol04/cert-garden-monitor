import { describe, expect, it } from 'vitest';
import { RADAR_MAX_BRANDS, RADAR_MAX_DOMAINS_PER_EVENT } from '@/lib/config/radar-limits';
import { encodeSse } from '@/lib/radar/api';
import { DEMO_EVENTS_FILE, RadarHub } from '@/lib/radar/hub';
import { loadDemoLines, parseDemoLine, type DemoEvent } from '@/lib/radar/source/demo-source';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import type { WatchlistEntry } from '@/types/radar';

/**
 * Rendimiento del servidor (cert-radar, tarea 23; Requirement 7.6): 10 Conexiones del Radar en 10 grupos
 * distintos, cada una con 50 marcas, procesando los Eventos del archivo del Modo demo. Mide el trabajo
 * completo del servidor por Evento: preparar, puntuar por grupo, aplicar cada umbral, guardar y armar el
 * mensaje de cada sesión. Se ejecuta con `npm run test:perf`, nunca con `npm test`.
 */
const SESSIONS = 10;
const ROUNDS = 5;

class ManualSource implements CtSource {
  readonly kind = 'demo' as const;
  handlers: SourceHandlers | null = null;
  start(h: SourceHandlers) {
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
}

/** 50 marcas propias de un grupo: distintas de las de los otros 9 grupos (Requirement 10.12). */
const watchlistOf = (group: number): WatchlistEntry[] =>
  Array.from({ length: RADAR_MAX_BRANDS }, (_, i) => ({ brand: `marca${group}n${String(i).padStart(2, '0')}`, officials: [`marca${group}n${String(i).padStart(2, '0')}.example`] }));

const domainsOf = (event: DemoEvent) => event.domains.length + event.domainsOmitted;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe('cert-radar Requirement 7.6: 10 sesiones en 10 grupos con 50 marcas cada una', () => {
  it('Req 7.6: cada Evento de hasta 10 dominios, en promedio, tarda menos de 1 ms; cada uno de hasta 1.000, menos de 50 ms; y se sostienen 500 Eventos por segundo', () => {
    const events = loadDemoLines(DEMO_EVENTS_FILE)
      .map(parseDemoLine)
      .filter((e): e is DemoEvent => e !== null);
    const small = events.filter((e) => domainsOf(e) <= 10);
    const large = events.filter((e) => domainsOf(e) > 10 && domainsOf(e) <= RADAR_MAX_DOMAINS_PER_EVENT + 50);
    expect(small.length).toBeGreaterThan(500);
    expect(large.length).toBeGreaterThan(0);

    // Lo que el servidor deja para después (si analizó demasiado seguido) se ejecuta en el acto: se mide todo el trabajo.
    const deferred: (() => void)[] = [];
    const source = new ManualSource();
    const hub = new RadarHub({
      now: () => Date.now(),
      createSource: () => source,
      log: () => {},
      liveAvailable: false,
      limits: { maxSessions: SESSIONS, maxGroups: SESSIONS },
      schedule: (run) => deferred.push(run),
    });
    let bytes = 0;
    const sessionIds: string[] = [];
    try {
      for (let g = 0; g < SESSIONS; g++) {
        const session = hub.openSession('demo', `secreto${g}`, { watchlist: watchlistOf(g), threshold: 50, myDomains: [] });
        hub.attach(session.id, (message) => {
          bytes += encodeSse(message).length;
        });
        sessionIds.push(session.id);
      }
      expect(hub.groupCount).toBe(SESSIONS);

      const handlers = source.handlers!;
      const feed = (event: DemoEvent) => {
        const t0 = performance.now();
        handlers.onEvent({ ...event, id: nextEventId(), receivedAt: new Date().toISOString() });
        while (deferred.length > 0) deferred.shift()!();
        return performance.now() - t0;
      };

      // Calentamiento: el compilador de JavaScript optimiza lo que se repite, igual que en un servidor que lleva rato en marcha.
      for (const event of events.slice(0, 300)) feed(event);

      const smallTimes: number[] = [];
      const largeTimes: number[] = [];
      const started = performance.now();
      for (let round = 0; round < ROUNDS; round++) {
        for (const event of events) {
          const ms = feed(event);
          if (domainsOf(event) <= 10) smallTimes.push(ms);
          else if (domainsOf(event) <= RADAR_MAX_DOMAINS_PER_EVENT + 50) largeTimes.push(ms);
        }
      }
      const elapsedS = (performance.now() - started) / 1000;
      const perSecond = (events.length * ROUNDS) / elapsedS;

      const smallMean = mean(smallTimes);
      const largeMax = Math.max(...largeTimes);
      console.info(
        `[perf 7.6] ${SESSIONS} sesiones, ${SESSIONS} grupos, ${RADAR_MAX_BRANDS} marcas. ` +
          `Eventos de hasta 10 dominios: promedio ${smallMean.toFixed(3)} ms (${smallTimes.length} medidos). ` +
          `Eventos grandes: máximo ${largeMax.toFixed(1)} ms, promedio ${mean(largeTimes).toFixed(1)} ms (${largeTimes.length} medidos). ` +
          `Ritmo sostenido: ${Math.round(perSecond)} Eventos por segundo. Salida acumulada: ${(bytes / 1_000_000).toFixed(1)} MB.`,
      );

      expect(smallMean).toBeLessThan(1);
      expect(largeMax).toBeLessThan(50);
      expect(perSecond).toBeGreaterThanOrEqual(500);
      // Si se descartaron Eventos, la medición no vale (Requirement 12.10).
      for (const id of sessionIds) expect(hub.countersFor(id)!.capacityDroppedSinceOpen).toBe(0);
    } finally {
      hub.shutdown();
    }
  });
});
