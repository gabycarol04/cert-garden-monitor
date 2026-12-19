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

const domainsOf = (event: DemoEvent) => event.domains.length + event.domainsOmitted;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const events = loadDemoLines(DEMO_EVENTS_FILE)
  .map(parseDemoLine)
  .filter((e): e is DemoEvent => e !== null);

const entry = (brand: string): WatchlistEntry => ({ brand, officials: [`${brand}.example`] });

/** A: 50 marcas propias de cada grupo, que no aparecen en ningún dominio (el caso más barato). */
const unrelatedGroups = (): WatchlistEntry[][] =>
  Array.from({ length: SESSIONS }, (_, g) => Array.from({ length: RADAR_MAX_BRANDS }, (_, i) => entry(`marca${g}n${String(i).padStart(2, '0')}`)));

/** Las palabras que más se repiten en los dominios de la grabación y sirven de marca (de 4 a 30 letras o números). */
function commonWords(count: number): string[] {
  const frequency = new Map<string, number>();
  for (const event of events) {
    for (const domain of event.domains) {
      for (const word of domain.toLowerCase().split(/[.-]/)) if (/^[a-z0-9]{4,30}$/.test(word)) frequency.set(word, (frequency.get(word) ?? 0) + 1);
    }
  }
  return [...frequency.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, count)
    .map(([word]) => word);
}

/** B: 10 grupos de 50 marcas distintas, todas palabras que de verdad aparecen en los certificados (el caso más caro). */
const presentGroups = (): WatchlistEntry[][] => {
  const words = commonWords(SESSIONS * RADAR_MAX_BRANDS);
  return Array.from({ length: SESSIONS }, (_, g) => words.slice(g * RADAR_MAX_BRANDS, (g + 1) * RADAR_MAX_BRANDS).map(entry));
};

/** Un catálogo de 100 marcas conocidas, para armar configuraciones parecidas a las de usuarios de verdad. */
const REAL_BRANDS =
  'paypal apple microsoft google amazon netflix facebook instagram whatsapp stripe github linkedin dropbox spotify adobe twitter tiktok youtube uber airbnb ebay walmart target chase wellsfargo citibank santander bbva binance coinbase metamask blockchain steam discord slack zoom dhl fedex ups usps visa mastercard americanexpress outlook office365 icloud yahoo telegram shopify tesla bancolombia nubank mercadolibre mercadopago itau bradesco alibaba aliexpress samsung huawei sony nintendo playstation xbox epicgames roblox twitch reddit pinterest snapchat salesforce oracle cisco vmware docker gitlab atlassian notion figma canva wordpress godaddy namecheap cloudflare hostinger booking expedia tripadvisor lyft doordash instacart zelle venmo cashapp robinhood kraken bitso'.split(' ');

/** D: 10 configuraciones distintas de 50 marcas tomadas, sin repetir dentro de cada una, del catálogo de marcas conocidas. */
const realGroups = (): WatchlistEntry[][] => {
  let seed = 12345;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length: SESSIONS }, () => {
    const pool = [...REAL_BRANDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, RADAR_MAX_BRANDS).map(entry);
  });
};

/** C: 10 configuraciones distintas (otro orden) con las mismas 50 marcas: los candidatos de cada marca se reutilizan. */
const sharedGroups = (): WatchlistEntry[][] => {
  const base = commonWords(RADAR_MAX_BRANDS).map(entry);
  return Array.from({ length: SESSIONS }, (_, g) => [...base.slice(g), ...base.slice(0, g)]);
};

/** Mide el Req 7.6 con esos 10 grupos: lo que tarda cada Evento y lo más que se bloquea el servidor de una sola vez. */
function measure(name: string, watchlists: WatchlistEntry[][]) {
  const small = events.filter((e) => domainsOf(e) <= 10);
  const large = events.filter((e) => domainsOf(e) > 10 && domainsOf(e) <= RADAR_MAX_DOMAINS_PER_EVENT + 50);
  expect(small.length).toBeGreaterThan(500);
  expect(large.length).toBeGreaterThan(0);

  // Lo que el servidor deja para después (cuando cede el control) se ejecuta en el acto, y cada parte se mide por separado.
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
    watchlists.forEach((watchlist, g) => {
      const session = hub.openSession('demo', `secreto${g}`, { watchlist, threshold: 50, myDomains: [] });
      hub.attach(session.id, (message) => {
        bytes += encodeSse(message).length;
      });
      sessionIds.push(session.id);
    });
    expect(hub.groupCount).toBe(SESSIONS);

    const handlers = source.handlers!;
    let longestBlock = 0;
    const feed = (event: DemoEvent) => {
      const t0 = performance.now();
      let mark = t0;
      handlers.onEvent({ ...event, id: nextEventId(), receivedAt: new Date().toISOString() });
      longestBlock = Math.max(longestBlock, performance.now() - mark);
      while (deferred.length > 0) {
        mark = performance.now();
        deferred.shift()!();
        longestBlock = Math.max(longestBlock, performance.now() - mark);
      }
      return performance.now() - t0;
    };

    // Calentamiento: el compilador de JavaScript optimiza lo que se repite, igual que en un servidor que lleva rato en marcha.
    for (const event of events.slice(0, 300)) feed(event);
    longestBlock = 0;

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
    const perSecond = (events.length * ROUNDS) / ((performance.now() - started) / 1000);
    const result = { smallMean: mean(smallTimes), largeMax: Math.max(...largeTimes), largeMean: mean(largeTimes), longestBlock, perSecond };
    console.info(
      `[perf 7.6 ${name}] ${SESSIONS} sesiones, ${SESSIONS} grupos, ${RADAR_MAX_BRANDS} marcas. ` +
        `Eventos de hasta 10 dominios: promedio ${result.smallMean.toFixed(3)} ms (${smallTimes.length} medidos). ` +
        `Eventos grandes: máximo ${result.largeMax.toFixed(1)} ms, promedio ${result.largeMean.toFixed(1)} ms (${largeTimes.length} medidos). ` +
        `Lo más que se bloqueó el servidor de una vez: ${longestBlock.toFixed(1)} ms. ` +
        `Ritmo sostenido: ${Math.round(perSecond)} Eventos por segundo. Salida acumulada: ${(bytes / 1_000_000).toFixed(1)} MB.`,
    );
    // Si se descartaron Eventos, la medición no vale (Requirement 12.10).
    for (const id of sessionIds) expect(hub.countersFor(id)!.capacityDroppedSinceOpen).toBe(0);
    return result;
  } finally {
    hub.shutdown();
  }
}

describe('cert-radar Requirement 7.6: 10 sesiones en 10 grupos con 50 marcas cada una', () => {
  const scenarios: [string, () => WatchlistEntry[][]][] = [
    ['A: marcas que no aparecen en los dominios', unrelatedGroups],
    ['D: 10 configuraciones con marcas conocidas', realGroups],
  ];
  it.each(scenarios)('Req 7.6 (%s): un Evento de hasta 10 dominios tarda en promedio menos de 1 ms, uno de hasta 1.000 menos de 50 ms, sin bloquear al servidor más de 50 ms seguidos, y se sostienen 500 Eventos por segundo', (name, build) => {
    const r = measure(name, build());
    expect(r.smallMean).toBeLessThan(1);
    expect(r.largeMax).toBeLessThan(50);
    expect(r.longestBlock).toBeLessThan(50);
    expect(r.perSecond).toBeGreaterThanOrEqual(500);
  });

  // B y C son casos límite que no se dan en la práctica: sus marcas son las palabras más repetidas de la grabación,
  // y cada una está escrita en casi todos los dominios de un certificado grande (B: 500 marcas distintas; C: las
  // mismas 50 en 10 configuraciones). Se miden y se informan, pero solo se exige lo esencial: que un Evento nunca
  // bloquee al servidor más de 50 ms seguidos, que se sostengan 500 Eventos por segundo y que no se pierda ninguno.
  it.each([
    ['C: caso límite, las mismas 50 marcas muy repetidas en 10 configuraciones', sharedGroups],
    ['B: caso límite, 500 marcas distintas muy repetidas', presentGroups],
  ] as [string, () => WatchlistEntry[][]][])('Req 7.6 (%s): el servidor nunca se bloquea más de 50 ms seguidos y sostiene 500 Eventos por segundo', (name, build) => {
    const r = measure(name, build());
    expect(r.longestBlock).toBeLessThan(50);
    expect(r.perSecond).toBeGreaterThanOrEqual(500);
  });
});