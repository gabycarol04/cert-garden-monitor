import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addEmission, markAllReviewed, markExpected, markReviewed, parseStoredEmissions, radarMyDomains, unreviewedCount, type StoredEmission } from '@/lib/client/radar-emissions';
import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { RADAR_SAVED_EMISSIONS } from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { generateDemoEvents } from '@/lib/radar/demo/generate';
import { findEmission, watchedHosts } from '@/lib/radar/detect/emission';
import { RadarHub } from '@/lib/radar/hub';
import type { RadarOutgoing } from '@/lib/radar/session';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import type { Finding } from '@/types/radar';

describe('cert-radar Requirement 8.1: Emisiones inesperadas', () => {
  const mine = watchedHosts(['ejemplo.com', 'tienda.ejemplo.org:8443']);

  it('Req 8.1: el dominio exacto y sus subdominios coinciden; otro dominio que termina igual, no', () => {
    expect(findEmission(['ejemplo.com'], mine)).toEqual({ matched: 'ejemplo.com', watched: 'ejemplo.com' });
    expect(findEmission(['a.b.ejemplo.com'], mine)).toEqual({ matched: 'a.b.ejemplo.com', watched: 'ejemplo.com' });
    expect(findEmission(['otroejemplo.com', 'ejemplo.com.example'], mine)).toBeNull();
  });

  it('Req 8.1: la comparación es sin el puerto', () => {
    expect([...mine]).toEqual(['ejemplo.com', 'tienda.ejemplo.org']);
    expect(findEmission(['tienda.ejemplo.org'], mine)).toEqual({ matched: 'tienda.ejemplo.org', watched: 'tienda.ejemplo.org' });
    expect(findEmission(['ejemplo.org'], mine)).toBeNull();
  });

  it('Req 8.1: un comodín *.ejemplo.com cuenta como subdominio de ejemplo.com, sin importar las mayúsculas', () => {
    expect(findEmission(['*.Ejemplo.COM'], mine)).toEqual({ matched: 'ejemplo.com', watched: 'ejemplo.com' });
  });

  it('Req 8.1: con Mi lista vacía se usa la Lista de ejemplo', () => {
    const example = watchedHosts([]);
    expect(example.has('github.com')).toBe(true);
    expect(example.has('wikipedia.org')).toBe(true);
    expect(findEmission(['gist.github.com'], example)).toEqual({ matched: 'gist.github.com', watched: 'github.com' });
    // Con Mi lista, la Lista de ejemplo ya no cuenta.
    expect(findEmission(['github.com'], mine)).toBeNull();
  });

  it('Req 8.1 y 12.4: todas las emisiones grabadas del Modo demo coinciden con la Lista de ejemplo', () => {
    const example = watchedHosts([]);
    const lines = generateDemoEvents().filter((e) => e.kind === 'emission' || e.kind === 'emission-priority');
    expect(lines.length).toBeGreaterThan(0);
    for (const e of lines) {
      const { domains } = JSON.parse(e.line) as { domains: string[] };
      expect(findEmission(domains, example), domains.join(', ')).not.toBeNull();
    }
  });
});

class FakeSource implements CtSource {
  readonly kind = 'demo' as const;
  handlers: SourceHandlers | null = null;
  start(h: SourceHandlers) {
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
  emit(domains: string[]) {
    this.handlers?.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains, domainsOmitted: 0, issuer: "Let's Encrypt R10", notBefore: null, notAfter: null, logName: null });
  }
}

describe('cert-radar Requirements 8.7 y 12.7: regla de prioridad', () => {
  let hub: RadarHub;
  let source: FakeSource;
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 13, 12) });
    source = new FakeSource();
    hub = new RadarHub({ now: () => Date.now(), createSource: () => source, log: () => {}, liveAvailable: false });
  });
  afterEach(() => {
    hub.shutdown();
    vi.useRealTimers();
  });

  function open(myDomains: string[]) {
    const session = hub.openSession('demo', 's', { watchlist: [...INITIAL_WATCHLIST], threshold: 70, myDomains });
    const messages: RadarOutgoing[] = [];
    hub.attach(session.id, (m) => messages.push(m));
    const findings = () => messages.flatMap((m) => (m.kind === 'event' && m.event === 'finding' ? [m.data as Finding] : []));
    const samples = () => messages.filter((m) => m.kind === 'event' && m.event === 'sample').length;
    return { session, findings, samples };
  }

  it('Req 8.7 y 12.7: un certificado de Mi lista que además se parece a una marca da una sola alerta, como brote', () => {
    const s = open(['ejemplo.com']);
    source.emit(['ejemplo.com', 'paypal-verificar.example']);
    source.emit(['paypal-login.ejemplo.com']);
    expect(s.findings().map((f) => f.kind)).toEqual(['emission', 'emission']);
    expect(s.findings()[1]).toMatchObject({ kind: 'emission', matched: 'paypal-login.ejemplo.com', watched: 'ejemplo.com' });
    expect(s.samples()).toBe(0);
  });

  it('Req 8.7 y 12.4: con la Lista de ejemplo, las emisiones con prioridad del Modo demo son brotes y no malezas', () => {
    const s = open([]);
    for (const e of generateDemoEvents().filter((x) => x.kind === 'emission-priority')) source.emit((JSON.parse(e.line) as { domains: string[] }).domains);
    expect(s.findings().length).toBeGreaterThan(0);
    expect(s.findings().every((f) => f.kind === 'emission')).toBe(true);
  });

  it('Req 10.9: al reenviar Mi lista, el servidor usa la nueva', () => {
    const s = open(['ejemplo.com']);
    expect(hub.updateMyDomains(s.session.id, ['otro.example'])).toBe(true);
    source.emit(['ejemplo.com']);
    source.emit(['www.otro.example']);
    expect(s.findings()).toHaveLength(1);
    expect(s.findings()[0]).toMatchObject({ kind: 'emission', watched: 'otro.example' });
  });
});

describe('cert-radar Requirements 8.4 a 8.6: brotes guardados en el navegador', () => {
  const finding = (i: number): Extract<Finding, { kind: 'emission' }> => ({
    kind: 'emission',
    event: { id: `e${i}`, receivedAt: '2026-12-13T12:00:00.000Z', primaryDomain: `s${i}.github.com`, extraCount: 0, issuer: 'R10' },
    matched: `s${i}.github.com`,
    watched: 'github.com',
  });
  const fill = (n: number) => Array.from({ length: n }, (_, i) => i).reduce<StoredEmission[]>((list, i) => addEmission(list, finding(i)), []);

  it('Req 8.4: se guardan las últimas 50; con la número 51 se descarta la más antigua', () => {
    expect(RADAR_SAVED_EMISSIONS).toBe(50);
    const fifty = fill(50);
    expect(fifty).toHaveLength(50);
    expect(fifty.at(-1)!.id).toBe('e0');
    const next = addEmission(fifty, finding(50));
    expect(next).toHaveLength(50);
    expect(next[0].id).toBe('e50');
    expect(next.some((e) => e.id === 'e0')).toBe(false);
    expect(next.at(-1)!.id).toBe('e1');
  });

  it('Req 8.4: el mismo certificado no se guarda dos veces', () => {
    expect(addEmission(fill(1), finding(0))).toHaveLength(1);
  });

  it('Req 8.5 y 8.6: "Esperada" la conserva y la cuenta como revisada; "Marcar todas" deja el indicador en 0', () => {
    const list = fill(3);
    expect(unreviewedCount(list)).toBe(3);
    const expected = markExpected(list, 'e1');
    expect(expected).toHaveLength(3);
    expect(expected.find((e) => e.id === 'e1')).toMatchObject({ expected: true, reviewed: true });
    expect(unreviewedCount(expected)).toBe(2);
    expect(unreviewedCount(markReviewed(expected, 'e0'))).toBe(1);
    expect(unreviewedCount(markAllReviewed(expected))).toBe(0);
  });

  it('Req 8.4: un valor guardado dañado o de otro formato se ignora sin romper la vista', () => {
    expect(parseStoredEmissions('{"no":"es una lista"}')).toEqual([]);
    const valid = fill(1)[0];
    expect(parseStoredEmissions(JSON.stringify([valid, { id: 3 }, 'x', null, valid]))).toEqual([valid]);
    const sixty = Array.from({ length: 60 }, (_, i) => ({ ...valid, id: `x${i}` }));
    expect(parseStoredEmissions(JSON.stringify(sixty))).toHaveLength(50);
  });
});

describe('cert-radar Requirement 10.10: Mi lista que envía el navegador', () => {
  it('Req 10.10: solo dominios válidos, sin repetir, con su puerto y como máximo el límite del MVP', () => {
    expect(radarMyDomains(['Ejemplo.com', 'ejemplo.com', 'no válido', 'tienda.example:8443'])).toEqual(['ejemplo.com', 'tienda.example:8443']);
    const many = Array.from({ length: LIST_DOMAIN_LIMIT + 5 }, (_, i) => `d${i}.example`);
    expect(radarMyDomains(many)).toHaveLength(LIST_DOMAIN_LIMIT);
  });
});
