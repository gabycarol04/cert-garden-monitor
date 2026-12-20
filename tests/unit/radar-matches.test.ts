import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_MATCHES_PER_S } from '@/lib/config/radar-limits';
import { RadarHub } from '@/lib/radar/hub';
import type { RadarOutgoing } from '@/lib/radar/session';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import type { Counters } from '@/types/radar';

const START = Date.UTC(2026, 11, 13, 12, 0, 0);

class FakeSource implements CtSource {
  readonly kind = 'demo' as const;
  handlers: SourceHandlers | null = null;
  start(h: SourceHandlers) {
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
  emit(count: number, domain: string) {
    for (let i = 0; i < count; i++) {
      this.handlers?.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: [domain], domainsOmitted: 0, issuer: 'R10', notBefore: null, notAfter: null, logName: null });
    }
  }
}

let hub: RadarHub;
let source: FakeSource;
/** Avanza el reloj mandando una señal de vida cada 10 s, como el ping del navegador (Requirement 10.14). */
function advanceAlive(sessions: { lastSeenAt: number }[], ms: number) {
  for (let t = 0; t < ms; t += 10_000) {
    vi.advanceTimersByTime(Math.min(10_000, ms - t));
    for (const s of sessions) s.lastSeenAt = Date.now();
  }
}
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  source = new FakeSource();
  hub = new RadarHub({ now: () => Date.now(), createSource: () => source, log: () => {}, liveAvailable: false });
});
afterEach(() => {
  hub.shutdown();
  vi.useRealTimers();
});

function open(search: string | null) {
  const session = hub.openSession('demo', 's', { watchlist: [], threshold: 70, myDomains: ['mi-sitio.example'] });
  session.setSearch(search);
  const messages: RadarOutgoing[] = [];
  hub.attach(session.id, (m) => messages.push(m));
  const of = (event: string) => messages.filter((m) => m.kind === 'event' && m.event === event);
  return {
    session,
    matches: () => of('match').length,
    findings: () => of('finding').length,
    samples: () => of('sample').length,
    lastCounters: () => (of('counters').at(-1) as { data: Counters } | undefined)?.data,
  };
}

describe('cert-radar Requirements 5.9 y 12.12: tope de coincidencias y contador del último minuto', () => {
  it('Req 5.9 y 12.12: con más de 20 coincidencias por segundo llegan 20, y el contador da el total del último minuto', () => {
    const s = open('flores');
    source.emit(50, 'flores-del-campo.example');
    expect(RADAR_MATCHES_PER_S).toBe(20);
    expect(s.matches()).toBe(20);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.matchesLastMinute).toBe(50);
    source.emit(30, 'mas-flores.example');
    expect(s.matches()).toBe(40);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.matchesLastMinute).toBe(80);
    // Pasado un minuto, las coincidencias viejas salen del contador.
    advanceAlive([s.session], 60_000);
    expect(s.lastCounters()!.matchesLastMinute).toBe(0);
  });

  it('Req 5.1: con una búsqueda activa no llega la muestra; sin búsqueda, el contador es null y la muestra vuelve', () => {
    const s = open('flores');
    source.emit(5, 'otra-cosa.example');
    expect(s.samples()).toBe(0);
    expect(s.matches()).toBe(0);
    s.session.setSearch(null);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.matchesLastMinute).toBeNull();
    source.emit(3, 'otra-cosa.example');
    expect(s.samples()).toBe(3);
  });

  it('Req 5.10: al cambiar la búsqueda se descarta la anterior: ya no llegan sus coincidencias y el contador empieza de cero', () => {
    const s = open('flores');
    source.emit(10, 'flores.example');
    expect(s.matches()).toBe(10);
    s.session.setSearch('tulipanes');
    source.emit(10, 'flores.example');
    expect(s.matches()).toBe(10);
    source.emit(2, 'tulipanes.example');
    expect(s.matches()).toBe(2 + 10);
    vi.advanceTimersByTime(1000);
    expect(s.lastCounters()!.matchesLastMinute).toBe(2);
  });

  it('Req 5.1: un Hallazgo que coincide llega como Hallazgo y también como coincidencia', () => {
    const s = open('mi-sitio');
    source.emit(1, 'www.mi-sitio.example');
    expect(s.findings()).toBe(1);
    expect(s.matches()).toBe(1);
  });
});
