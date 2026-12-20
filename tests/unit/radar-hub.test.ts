import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_SAMPLE_PER_S, RADAR_SERVER_EVENTS } from '@/lib/config/radar-limits';
import { RadarHub, summarize } from '@/lib/radar/hub';
import { createRadarLogger, formatRadarLog, type RadarLogEvent, type RadarLogFields } from '@/lib/radar/log';
import type { RadarOutgoing } from '@/lib/radar/session';
import { nextEventId, type CtSource, type SourceHandlers, type SourceKind } from '@/lib/radar/source/ct-source';
import { DemoSource } from '@/lib/radar/source/demo-source';
import type { Counters, RadarEvent, SourceStatus, StatusMessage } from '@/types/radar';

const START = Date.UTC(2026, 11, 10, 12, 0, 0);
const SECRET_DOMAIN = 'mi-dominio-privado.example';

/** Fuente que la prueba controla: emite cuando se le pide. */
class FakeSource implements CtSource {
  readonly kind: SourceKind = 'demo';
  handlers: SourceHandlers | null = null;
  starts = 0;
  stops = 0;
  start(handlers: SourceHandlers) {
    this.handlers = handlers;
    this.starts += 1;
  }
  stop() {
    this.handlers = null;
    this.stops += 1;
  }
  emit(count: number, domain = SECRET_DOMAIN) {
    for (let i = 0; i < count; i++) {
      this.handlers?.onEvent({
        id: nextEventId(),
        receivedAt: new Date(Date.now()).toISOString(),
        domains: [`*.${domain}`, `www.${domain}`],
        domainsOmitted: 0,
        issuer: "Let's Encrypt R10",
        notBefore: null,
        notAfter: null,
        logName: null,
      });
    }
  }
}

function setup() {
  const source = new FakeSource();
  const logs: string[] = [];
  const hub = new RadarHub({
    now: () => Date.now(),
    createSource: () => source,
    log: createRadarLogger((l) => logs.push(l)),
    liveAvailable: false,
  });
  return { hub, source, logs };
}

function collect(hub: RadarHub, sessionId: string) {
  const messages: RadarOutgoing[] = [];
  hub.attach(sessionId, (m) => messages.push(m));
  const of = (event: string) => messages.filter((m) => m.kind === 'event' && m.event === event);
  return {
    messages,
    samples: () => of('sample').length,
    lastCounters: () => (of('counters').at(-1) as { data: Counters } | undefined)?.data,
  };
}

/** Avanza el reloj mandando una señal de vida cada 10 s, como el ping del navegador (Requirement 10.14). */
function advanceAlive(sessions: { lastSeenAt: number }[], ms: number) {
  for (let t = 0; t < ms; t += 10_000) {
    vi.advanceTimersByTime(Math.min(10_000, ms - t));
    for (const s of sessions) s.lastSeenAt = Date.now();
  }
}
beforeEach(() => {
  vi.useFakeTimers({ now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('cert-radar Requirement 1.3 y 10.7: una sola fuente, según haya sesiones', () => {
  it('Req 10.7: la fuente arranca con la primera sesión y no se repite con la segunda', () => {
    const { hub, source } = setup();
    const a = hub.openSession('demo');
    hub.openSession('demo');
    expect(source.starts).toBe(1);
    expect(hub.stats().runningSources).toEqual(['demo']);
    hub.closeSession(a.id);
    expect(source.stops).toBe(0);
  });

  it('Req 1.3: cuando se cierra la última sesión, la fuente se detiene', () => {
    const { hub, source } = setup();
    const a = hub.openSession('demo');
    const b = hub.openSession('demo');
    hub.closeSession(a.id);
    hub.closeSession(b.id);
    expect(source.stops).toBe(1);
    expect(hub.stats()).toEqual({ sessions: 0, storedEvents: 0, runningSources: [] });
  });

  it('Req 2.6: sin Fuente CT configurada, pedir "En vivo" abre una sesión en Modo demo', () => {
    const { hub } = setup();
    const session = hub.openSession('live');
    expect(session.mode).toBe('demo');
    const { messages } = collect(hub, session.id);
    expect(messages[0]).toEqual({ kind: 'event', event: 'ready', data: { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null } });
  });
});

describe('cert-radar Requirements 4.2 y 11.6: muestra de Eventos normales', () => {
  it('Req 4.2 y 11.6: con 500 Eventos por segundo, cada navegador recibe como máximo 10 por segundo', () => {
    const { hub, source } = setup();
    const a = collect(hub, hub.openSession('demo').id);
    const b = collect(hub, hub.openSession('demo').id);
    for (let second = 0; second < 3; second++) {
      // 500 por segundo, en tandas de 25 cada 50 ms, como el Modo demo.
      for (let t = 0; t < 20; t++) {
        source.emit(25);
        vi.advanceTimersByTime(50);
      }
      expect(a.samples()).toBe((second + 1) * RADAR_SAMPLE_PER_S);
      expect(b.samples()).toBe((second + 1) * RADAR_SAMPLE_PER_S);
    }
  });

  it('Req 4.2: la muestra lleva el resumen del Evento, con el dominio principal sin "*."', () => {
    const { hub, source } = setup();
    const { messages } = collect(hub, hub.openSession('demo').id);
    source.emit(1);
    const sample = messages.find((m) => m.kind === 'event' && m.event === 'sample');
    expect(sample).toMatchObject({ data: { primaryDomain: SECRET_DOMAIN, extraCount: 1, issuer: "Let's Encrypt R10" } });
  });

  it('una sesión sin stream conectado no recibe muestra ni gasta cupo', () => {
    const { hub, source } = setup();
    const session = hub.openSession('demo');
    source.emit(50);
    const { samples } = collect(hub, session.id);
    source.emit(5);
    expect(samples()).toBe(5);
  });
});

describe('cert-radar Requirement 4.6: contadores globales', () => {
  it('Req 4.6 y 11.6: los contadores llegan una vez por segundo y cuentan todos los Eventos, no solo la muestra', () => {
    const { hub, source } = setup();
    const a = collect(hub, hub.openSession('demo').id);
    source.emit(500);
    vi.advanceTimersByTime(1000);
    expect(a.messages.filter((m) => m.kind === 'event' && m.event === 'counters')).toHaveLength(1);
    expect(a.lastCounters()).toEqual({ eventsLast60s: 500, totalSinceOpen: 500, discarded: 0, capacityDroppedSinceOpen: 0, matchesLastMinute: null });
    expect(a.samples()).toBe(RADAR_SAMPLE_PER_S);
  });

  it('Req 4.6: "últimos 60 segundos" deja de contar los Eventos viejos, y el total los conserva', () => {
    const { hub, source } = setup();
    const session = hub.openSession('demo');
    const a = collect(hub, session.id);
    source.emit(100);
    advanceAlive([session], 30_000);
    source.emit(40);
    advanceAlive([session], 31_000);
    expect(a.lastCounters()).toMatchObject({ eventsLast60s: 40, totalSinceOpen: 140 });
  });

  it('Req 4.6: el total cuenta desde que se abrió cada sesión; los últimos 60 s son iguales para todos', () => {
    const { hub, source } = setup();
    const a = collect(hub, hub.openSession('demo').id);
    source.emit(300);
    const b = collect(hub, hub.openSession('demo').id);
    source.emit(200);
    vi.advanceTimersByTime(1000);
    expect(a.lastCounters()).toMatchObject({ eventsLast60s: 500, totalSinceOpen: 500 });
    expect(b.lastCounters()).toMatchObject({ eventsLast60s: 500, totalSinceOpen: 200 });
  });

  it('Req 1.7: los mensajes inválidos se cuentan como descartados', () => {
    const { hub, source } = setup();
    const a = collect(hub, hub.openSession('demo').id);
    source.handlers!.onDiscard();
    source.handlers!.onDiscard();
    vi.advanceTimersByTime(1000);
    expect(a.lastCounters()).toMatchObject({ discarded: 2, totalSinceOpen: 0 });
  });

  it('latido cada 15 segundos', () => {
    const { hub } = setup();
    const a = collect(hub, hub.openSession('demo').id);
    vi.advanceTimersByTime(45_000);
    expect(a.messages.filter((m) => m.kind === 'heartbeat')).toHaveLength(3);
  });
});

describe('cert-radar Requirements 10.6 y 10.9: memoria y privacidad', () => {
  it('Req 10.6: el servidor guarda como máximo los últimos 1.000 Eventos', () => {
    const { hub, source } = setup();
    hub.openSession('demo');
    source.emit(RADAR_SERVER_EVENTS - 1);
    expect(hub.stats().storedEvents).toBe(RADAR_SERVER_EVENTS - 1);
    source.emit(500);
    expect(hub.stats().storedEvents).toBe(RADAR_SERVER_EVENTS);
  });

  it('Req 10.6: un Evento que salió de los últimos 1.000 ya no se encuentra; uno reciente sí', () => {
    const { hub, source } = setup();
    const { messages } = collect(hub, hub.openSession('demo').id);
    source.emit(1);
    const oldId = (messages.find((m) => m.kind === 'event' && m.event === 'sample') as { data: { id: string } }).data.id;
    expect(hub.getEvent(oldId)).toBeDefined();
    source.emit(RADAR_SERVER_EVENTS);
    expect(hub.getEvent(oldId)).toBeUndefined();
  });

  it('Req 10.9 y 12.8: al cerrar la sesión no queda nada de ella, y deja de recibir mensajes', () => {
    const { hub, source } = setup();
    const session = hub.openSession('demo');
    const a = collect(hub, session.id);
    hub.closeSession(session.id);
    const before = a.messages.length;
    source.emit(10);
    vi.advanceTimersByTime(30_000);
    expect(a.messages).toHaveLength(before);
    expect(hub.stats().sessions).toBe(0);
    expect(hub.countersFor(session.id)).toBeNull();
    expect(hub.attach(session.id, () => {})).toBe(false);
  });

  it('Req 10.9 y 12.8: los logs solo tienen eventos fijos y cifras, nunca dominios ni identificadores', () => {
    const { hub, source, logs } = setup();
    const a = hub.openSession('demo');
    const b = hub.openSession('demo');
    collect(hub, a.id);
    source.emit(50);
    hub.closeSession(a.id);
    hub.closeSession(b.id);
    expect(logs.length).toBeGreaterThan(0);
    for (const l of logs) {
      expect(l).toMatch(/^radar_[a-z_]+( [a-z_]+=-?\d+(\.\d+)?)*$/);
      expect(l).not.toContain(SECRET_DOMAIN);
      expect(l).not.toContain(a.id);
    }
  });

  it('Req 10.9: el logger descarta texto aunque se fuerce el tipo', () => {
    const fields = { sessions: 2, domain: SECRET_DOMAIN, total: 'paypal' } as unknown as RadarLogFields;
    expect(formatRadarLog('radar_session_opened', fields)).toBe('radar_session_opened sessions=2');
    expect(formatRadarLog(SECRET_DOMAIN as RadarLogEvent, {})).toBeNull();
  });
});

describe('cert-radar: RadarHub con el Modo demo real', () => {
  it('Req 2.1 y 4.2: el Modo demo a 20 por segundo llega a la sesión como muestra de 10 por segundo', () => {
    const lines = Array.from({ length: 30 }, (_, i) => JSON.stringify({ domains: [`n${i}.example`], issuer: 'x', notBefore: null, notAfter: null, log: 'y' }));
    const hub = new RadarHub({
      now: () => Date.now(),
      createSource: () => new DemoSource({ lines, rate: 20, now: () => Date.now() }),
      log: () => {},
      liveAvailable: false,
    });
    const session = hub.openSession('demo');
    const a = collect(hub, session.id);
    // Hasta justo antes del segundo 3: 59 Eventos, 10 de muestra por cada uno de los 3 segundos.
    vi.advanceTimersByTime(2999);
    expect(a.samples()).toBe(30);
    expect(hub.countersFor(session.id)).toMatchObject({ eventsLast60s: 59, totalSinceOpen: 59 });
    hub.shutdown();
  });

  it('summarize cuenta los dominios omitidos como adicionales', () => {
    const event = { id: 'x', receivedAt: '', domains: ['a.example', 'b.example'], domainsOmitted: 50, issuer: 'i', notBefore: null, notAfter: null, logName: null } satisfies RadarEvent;
    expect(summarize(event).extraCount).toBe(51);
  });
});

describe('cert-radar Requirements 7.10, 4.2 y 12.9: malezas imitadoras por sesión', () => {
  const paypalOnly = { watchlist: [{ brand: 'paypal', officials: ['paypal.com'] }], threshold: 70, myDomains: [] };
  const amazonOnly = { watchlist: [{ brand: 'amazon', officials: ['amazon.com'] }], threshold: 70, myDomains: [] };
  const ofKind = (messages: RadarOutgoing[], event: string) => messages.filter((m) => m.kind === 'event' && m.event === event);

  function twoSessions(a = paypalOnly, b = amazonOnly) {
    const { hub, source } = setup();
    const sa = hub.openSession('demo', 's', a);
    const sb = hub.openSession('demo', 's', b);
    return { hub, source, a: collect(hub, sa.id), b: collect(hub, sb.id), sa, sb };
  }

  it('Req 7.10 y 12.9: dos sesiones con listas distintas reciben solo sus propios Hallazgos', () => {
    const { source, a, b } = twoSessions();
    source.emit(1, 'paypa1-login.example');
    source.emit(1, 'amaz0n-cuenta.example');
    const fa = ofKind(a.messages, 'finding').map((m) => (m as { data: { brand: string } }).data.brand);
    const fb = ofKind(b.messages, 'finding').map((m) => (m as { data: { brand: string } }).data.brand);
    expect(fa).toEqual(['paypal']);
    expect(fb).toEqual(['amazon']);
    // Lo que para una sesión es una maleza, para la otra es una semilla normal de la muestra.
    expect(a.samples()).toBe(1);
    expect(b.samples()).toBe(1);
  });

  it('Req 4.2: los Hallazgos siempre llegan y no ocupan el cupo de 10 por segundo de la muestra', () => {
    const { source, a } = twoSessions();
    source.emit(10, 'flores.example');
    source.emit(25, 'paypa1-login.example');
    source.emit(5, 'flores.example');
    expect(ofKind(a.messages, 'finding')).toHaveLength(25);
    expect(a.samples()).toBe(10);
  });

  it('Req 7.5: el Hallazgo lleva el dominio, la marca, el puntaje, los motivos y el resumen del Evento', () => {
    const { source, a } = twoSessions();
    source.emit(1, 'paypal-login.example');
    expect(ofKind(a.messages, 'finding')[0]).toMatchObject({
      data: {
        kind: 'suspicious',
        domain: 'paypal-login.example',
        brand: 'paypal',
        score: 75,
        reasons: [{ code: 'contained', brand: 'paypal', partial: false }, { code: 'deception', word: 'login' }],
        event: { primaryDomain: 'paypal-login.example', extraCount: 1 },
      },
    });
  });

  it('Req 7.3: dos sesiones con la misma lista comparten el grupo, y cada una aplica su propio umbral', () => {
    const { hub, source, a, b } = twoSessions(paypalOnly, { ...paypalOnly, threshold: 80 });
    expect(hub.groupCount).toBe(1);
    source.emit(1, 'paypal-login.example'); // 75
    expect(ofKind(a.messages, 'finding')).toHaveLength(1);
    expect(ofKind(b.messages, 'finding')).toHaveLength(0);
    expect(b.samples()).toBe(1);
  });

  it('Req 6.11: una sesión con la Lista de vigilancia vacía no recibe malezas', () => {
    const { source, a } = twoSessions({ watchlist: [], threshold: 70, myDomains: [] });
    source.emit(1, 'paypa1-login.example');
    expect(ofKind(a.messages, 'finding')).toHaveLength(0);
    expect(a.samples()).toBe(1);
  });

  it('Req 10.6: cada sesión guarda como máximo 500 Hallazgos, cada uno con hasta 100 dominios', () => {
    const { hub, source, sa } = twoSessions();
    source.emit(520, 'paypa1-login.example');
    expect(sa.findingsCount).toBe(500);
    const big = Array.from({ length: 300 }, (_, i) => `n${i}.example`);
    big[7] = 'paypal-login.example';
    source.handlers!.onEvent({ id: 'grande', receivedAt: new Date().toISOString(), domains: big, domainsOmitted: 700, issuer: 'x', notBefore: null, notAfter: null, logName: null });
    expect(sa.getFinding('grande')).toMatchObject({ domainsTotal: 1000 });
    expect(sa.getFinding('grande')!.domains).toHaveLength(100);
    expect(hub.getSession(sa.id)).toBe(sa);
  });

  it('Req 10.9: al cerrarse la última sesión de un grupo, el grupo se borra', () => {
    const { hub, sa, sb } = twoSessions();
    expect(hub.groupCount).toBe(2);
    hub.closeSession(sa.id);
    expect(hub.groupCount).toBe(1);
    hub.closeSession(sb.id);
    expect(hub.groupCount).toBe(0);
  });
});

describe('cert-radar Requirements 5.7, 12.8 y 12.13: búsqueda literal y privacidad (parte 3)', () => {
  const matchesOf = (messages: RadarOutgoing[]) =>
    messages.filter((m) => m.kind === 'event' && m.event === 'match').map((m) => (m as { data: { primaryDomain: string } }).data.primaryDomain);

  it.each([
    ['.*', ['raro.*.example'], ['cualquiera.example']],
    ['(a+)+$', ['x(a+)+$.example'], ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.example']],
    ['[', ['a[b.example'], ['ab.example']],
    ['\\', ['a\\b.example'], ['ab.example']],
    ['paypa1.', ['paypa1.example'], ['paypa1-login.example', 'paypal.example']],
  ])('Req 5.7 y 12.13: "%s" se busca como texto literal', (q, yes, no) => {
    const { hub, source } = setup();
    const session = hub.openSession('demo');
    session.setSearch(q);
    const c = collect(hub, session.id);
    for (const d of [...yes, ...no]) source.handlers!.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: [d], domainsOmitted: 0, issuer: 'x', notBefore: null, notAfter: null, logName: null });
    expect(matchesOf(c.messages)).toEqual(yes);
    hub.shutdown();
  });

  it('Req 12.13: "(a+)+$" responde sin demora contra un dominio largo de letras a', () => {
    const { hub, source } = setup();
    const session = hub.openSession('demo');
    session.setSearch('(a+)+$');
    collect(hub, session.id);
    const long = `${'a'.repeat(63)}.${'a'.repeat(63)}.${'a'.repeat(63)}.${'a'.repeat(57)}.example`;
    const started = performance.now();
    source.handlers!.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: Array.from({ length: 1000 }, () => long), domainsOmitted: 0, issuer: 'x', notBefore: null, notAfter: null, logName: null });
    expect(performance.now() - started).toBeLessThan(50);
    hub.shutdown();
  });

  it('Req 10.9 y 12.8: el texto de búsqueda no llega a los logs y desaparece al cerrar la sesión', () => {
    const { hub, source, logs } = setup();
    const session = hub.openSession('demo');
    session.setSearch('busqueda-secreta');
    collect(hub, session.id);
    source.emit(3, 'busqueda-secreta.example');
    vi.advanceTimersByTime(2000);
    hub.closeSession(session.id);
    expect(hub.getSession(session.id)).toBeUndefined();
    expect(logs.join('\n')).not.toContain('busqueda-secreta');
    hub.shutdown();
  });
});

describe('cert-radar Requirements 1.3, 1.5, 2.4, 2.7 y 2.8: modo por sesión y fuente en vivo (parte 4)', () => {
  /** La Fuente CT en vivo falsa: igual que `FakeSource`, pero de tipo `certstream`, y que avisa su estado. */
  class LiveFake extends FakeSource {
    override readonly kind: SourceKind = 'certstream';
    status(s: SourceStatus) {
      this.handlers?.onStatus(s);
    }
  }

  function setupLive(liveAvailable = true) {
    const demo = new FakeSource();
    const live = new LiveFake();
    const hub = new RadarHub({ now: () => Date.now(), createSource: (kind) => (kind === 'demo' ? demo : live), log: () => {}, liveAvailable });
    return { hub, demo, live };
  }
  const statusesOf = (c: ReturnType<typeof collect>) =>
    c.messages.flatMap((m) => (m.kind === 'event' && m.event === 'status' ? [m.data as StatusMessage] : []));
  const open = (hub: RadarHub, mode: 'live' | 'demo') => {
    const session = hub.openSession(mode, 's');
    return { session, c: collect(hub, session.id) };
  };

  it('Req 2.8 y 10.7: sesiones en modos distintos reciben solo los Eventos de su fuente, y cada fuente arranca una sola vez', () => {
    const { hub, demo, live } = setupLive();
    const a = open(hub, 'live');
    const b = open(hub, 'demo');
    const c = open(hub, 'live');
    demo.emit(3, 'invernadero.example');
    live.emit(2, 'en-vivo.example');
    expect([a.c.samples(), b.c.samples(), c.c.samples()]).toEqual([2, 3, 2]);
    expect([live.starts, demo.starts]).toEqual([1, 1]);
    hub.shutdown();
  });

  it('Req 1.5: "ready" y "status" llevan el estado de la fuente y la hora del último Evento real, también para las sesiones en Modo demo', () => {
    const { hub, live } = setupLive();
    const a = open(hub, 'live');
    const b = open(hub, 'demo');
    expect(a.c.messages[0]).toMatchObject({ event: 'ready', data: { mode: 'live', liveAvailable: true, sourceStatus: null, lastLiveEventAt: null } });
    live.status({ state: 'live' });
    live.emit(1, 'en-vivo.example');
    const eventAt = new Date(Date.now()).toISOString();
    vi.advanceTimersByTime(5000);
    live.status({ state: 'reconnecting', attempt: 1 });
    for (const c of [a.c, b.c]) {
      expect(statusesOf(c).at(-1)).toEqual({ mode: c === a.c ? 'live' : 'demo', sourceStatus: { state: 'reconnecting', attempt: 1 }, lastLiveEventAt: eventAt, degraded: 0 });
    }
    // Una sesión nueva, abierta después, también recibe el estado y la hora.
    const late = open(hub, 'demo');
    expect(late.c.messages[0]).toMatchObject({ event: 'ready', data: { sourceStatus: { state: 'reconnecting', attempt: 1 }, lastLiveEventAt: eventAt } });
    hub.shutdown();
  });

  it('Req 1.3: sin sesiones en vivo, la Fuente CT se cierra a los 30 segundos y no antes; el Modo demo no la mantiene abierta', () => {
    const { hub, demo, live } = setupLive();
    const a = open(hub, 'live');
    open(hub, 'demo');
    hub.closeSession(a.session.id);
    vi.advanceTimersByTime(29_999);
    expect(live.stops).toBe(0);
    vi.advanceTimersByTime(1);
    expect(live.stops).toBe(1);
    expect(demo.stops).toBe(0);
    expect(hub.stats().runningSources).toEqual(['demo']);
    hub.shutdown();
  });

  it('Req 1.3: si alguien abre el Radar en vivo antes de los 30 segundos, la fuente no se cierra ni se vuelve a abrir', () => {
    const { hub, live } = setupLive();
    const a = open(hub, 'live');
    hub.closeSession(a.session.id);
    vi.advanceTimersByTime(20_000);
    const b = open(hub, 'live');
    vi.advanceTimersByTime(60_000);
    expect(live.starts).toBe(1);
    expect(live.stops).toBe(0);
    hub.closeSession(b.session.id);
    vi.advanceTimersByTime(30_000);
    expect(live.stops).toBe(1);
    // Con la fuente cerrada, una sesión nueva la arranca de nuevo.
    open(hub, 'live');
    expect(live.starts).toBe(2);
    hub.shutdown();
  });

  it('Req 1.3: al cerrar la fuente se descarta su estado, pero la hora del último Evento real se conserva', () => {
    const { hub, live } = setupLive();
    const a = open(hub, 'live');
    live.status({ state: 'live' });
    live.emit(1, 'en-vivo.example');
    const eventAt = new Date(Date.now()).toISOString();
    hub.closeSession(a.session.id);
    vi.advanceTimersByTime(30_000);
    const b = open(hub, 'demo');
    expect(b.c.messages[0]).toMatchObject({ event: 'ready', data: { sourceStatus: null, lastLiveEventAt: eventAt } });
    hub.shutdown();
  });

  it('Req 2.8: cambiar el modo afecta solo a esa sesión, conserva los contadores y le avisa su modo nuevo', () => {
    const { hub, demo, live } = setupLive();
    const a = open(hub, 'live');
    const b = open(hub, 'live');
    live.status({ state: 'live' });
    live.emit(5, 'en-vivo.example');
    expect(hub.updateMode(a.session.id, 'demo')).toBe(true);
    expect(a.session.mode).toBe('demo');
    expect(b.session.mode).toBe('live');
    expect(statusesOf(a.c).at(-1)).toMatchObject({ mode: 'demo' });
    demo.emit(2, 'invernadero.example');
    live.emit(1, 'en-vivo.example');
    // A cuenta lo de antes (5) y lo nuevo del invernadero (2); B sigue con la fuente en vivo (6).
    expect(hub.countersFor(a.session.id)!.totalSinceOpen).toBe(7);
    expect(hub.countersFor(b.session.id)!.totalSinceOpen).toBe(6);
    expect(a.c.samples()).toBe(5 + 2);
    hub.shutdown();
  });

  it('Req 2.6: sin Fuente CT, pedir "en vivo" no cambia nada', () => {
    const { hub } = setupLive(false);
    const a = open(hub, 'live');
    expect(a.session.mode).toBe('demo');
    expect(hub.updateMode(a.session.id, 'live')).toBe(false);
    expect(a.session.mode).toBe('demo');
    expect(hub.updateMode('no-existe', 'demo')).toBe(false);
    hub.shutdown();
  });

  it('Req 2.8 y 1.3: pasar al Modo demo con la fuente en vivo funcionando no la deja abierta: se cierra a los 30 segundos', () => {
    const { hub, live } = setupLive();
    const a = open(hub, 'live');
    live.status({ state: 'live' });
    hub.updateMode(a.session.id, 'demo');
    vi.advanceTimersByTime(30_000);
    expect(live.stops).toBe(1);
    // Puede volver cuando quiera: la fuente se arranca otra vez.
    expect(hub.updateMode(a.session.id, 'live')).toBe(true);
    expect(live.starts).toBe(2);
    hub.shutdown();
  });

  it('Req 2.4 y 2.7: si pasa al Modo demo porque la fuente no responde, sigue pendiente de ella y, cuando vuelve, recibe el aviso sin cambiar de modo', () => {
    const { hub, demo, live } = setupLive();
    const a = open(hub, 'live');
    live.status({ state: 'unavailable', since: new Date(Date.now()).toISOString() });
    expect(statusesOf(a.c).at(-1)).toMatchObject({ mode: 'live', sourceStatus: { state: 'unavailable' } });
    hub.updateMode(a.session.id, 'demo');
    // Mucho después, la fuente sigue abierta porque la sesión está pendiente de ella.
    advanceAlive([a.session], 120_000);
    expect(live.stops).toBe(0);
    // No recibe Eventos de la fuente en vivo, solo los del invernadero.
    live.emit(4, 'en-vivo.example');
    demo.emit(1, 'invernadero.example');
    expect(a.c.samples()).toBe(1);
    // La fuente vuelve: la sesión se entera y se queda en Modo demo.
    live.status({ state: 'live' });
    expect(statusesOf(a.c).at(-1)).toMatchObject({ mode: 'demo', sourceStatus: { state: 'live' } });
    expect(a.session.mode).toBe('demo');
    // Ya avisada, deja de vigilarla, y la fuente se cierra a los 30 segundos.
    vi.advanceTimersByTime(30_000);
    expect(live.stops).toBe(1);
    hub.shutdown();
  });

  it('Req 10.9: al cerrar una sesión pendiente de la fuente, la fuente se cierra a los 30 segundos', () => {
    const { hub, live } = setupLive();
    const a = open(hub, 'live');
    live.status({ state: 'reconnecting', attempt: 1 });
    hub.updateMode(a.session.id, 'demo');
    hub.closeSession(a.session.id);
    vi.advanceTimersByTime(30_000);
    expect(live.stops).toBe(1);
    expect(hub.stats().runningSources).toEqual([]);
  });
});