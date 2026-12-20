import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crtShUrl } from '@/components/radar/EventDetail';
import { reasonText } from '@/lib/client/radar-reasons';
import { RADAR_SERVER_EVENTS } from '@/lib/config/radar-limits';
import { en } from '@/lib/i18n/en';
import { es } from '@/lib/i18n/es';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { handleCreateSession, handleEventDetail, handleSearch } from '@/lib/radar/api';
import { toDisplayDomain } from '@/lib/radar/detect/display';
import { RadarHub } from '@/lib/radar/hub';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import type { EventDetailResponse, RadarEvent } from '@/types/radar';

const ORIGIN = 'http://localhost:3000';

class FakeSource implements CtSource {
  readonly kind = 'demo' as const;
  handlers: SourceHandlers | null = null;
  start(h: SourceHandlers) {
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
  emit(domains: string[], extra: Partial<RadarEvent> = {}): string {
    const id = nextEventId();
    this.handlers?.onEvent({ id, receivedAt: new Date().toISOString(), domains, domainsOmitted: 0, issuer: 'R10', notBefore: '2026-12-01T00:00:00.000Z', notAfter: '2027-03-01T00:00:00.000Z', logName: 'Xenon', ...extra });
    return id;
  }
}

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

async function create() {
  const body = { watchlist: [...INITIAL_WATCHLIST], myDomains: [], threshold: 70, savedMode: null, search: null };
  const res = await handleCreateSession(new Request(`${ORIGIN}/api/radar/session`, { method: 'POST', body: JSON.stringify(body) }), hub);
  const { sessionId } = (await res.json()) as { sessionId: string };
  const secret = /^cgm_radar=([^;]+)/.exec(res.headers.get('set-cookie')!)![1];
  hub.attach(sessionId, () => {});
  return { sessionId, cookie: `cgm_radar=${secret}` };
}
const detail = (id: string, eventId: string, cookie?: string) =>
  handleEventDetail(new Request(`${ORIGIN}/api/radar/session/${id}/event/${eventId}`, { headers: cookie ? { cookie } : {} }), id, eventId, hub);
const search = (id: string, value: unknown, cookie?: string) =>
  handleSearch(new Request(`${ORIGIN}/api/radar/session/${id}/search`, { method: 'PUT', headers: cookie ? { cookie } : {}, body: JSON.stringify(value) }), id, hub);

describe('cert-radar Requirement 9: GET /api/radar/session/[id]/event/[eventId]', () => {
  it('Req 9.1: con la cookie, devuelve el Evento completo: dominios, emisor, fechas y log', async () => {
    const { sessionId, cookie } = await create();
    const id = source.emit(['flores.example', 'www.flores.example']);
    const res = await detail(sessionId, id, cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as EventDetailResponse;
    expect(body.finding).toBeNull();
    expect(body.event).toMatchObject({ id, domains: ['flores.example', 'www.flores.example'], domainsTotal: 2, issuer: 'R10', logName: 'Xenon', notBefore: '2026-12-01T00:00:00.000Z' });
  });

  it('Req 9.6: un Evento normal que salió de los últimos 1.000 responde 410', async () => {
    const { sessionId, cookie } = await create();
    const old = source.emit(['flores.example']);
    for (let i = 0; i < RADAR_SERVER_EVENTS; i++) source.emit([`n${i}.example`]);
    expect((await detail(sessionId, old, cookie)).status).toBe(410);
  });

  it('Req 9.2 y 9.7: un Hallazgo de la sesión sale de su copia, con el Hallazgo y hasta 100 dominios, aunque ya no esté entre los 1.000', async () => {
    const { sessionId, cookie } = await create();
    const domains = Array.from({ length: 1000 }, (_, i) => `n${i}.example`);
    domains[537] = 'instagram-verify-cuenta.test';
    const id = source.emit(domains);
    for (let i = 0; i < RADAR_SERVER_EVENTS; i++) source.emit([`x${i}.example`]);
    const res = await detail(sessionId, id, cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as EventDetailResponse;
    expect(body.event.domains).toHaveLength(100);
    expect(body.event.domainsTotal).toBe(1000);
    expect(body.finding).toMatchObject({ kind: 'suspicious', brand: 'instagram', domain: 'instagram-verify-cuenta.test' });
  });

  it('Req 9.1 y 10.9: sin la cookie de la sesión responde 404', async () => {
    const { sessionId } = await create();
    const id = source.emit(['flores.example']);
    expect((await detail(sessionId, id)).status).toBe(404);
    expect((await detail(sessionId, id, 'cgm_radar=otro')).status).toBe(404);
  });
});

describe('cert-radar Requirements 5.1 y 10.10: PUT /api/radar/session/[id]/search', () => {
  it.each([
    ['2 caracteres', 'ab'],
    ['101 caracteres', 'a'.repeat(101)],
    ['un número', 42],
  ])('Req 10.10: con %s responde 400 y no cambia la búsqueda', async (_name, q) => {
    const { sessionId, cookie } = await create();
    const res = await search(sessionId, { q }, cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_search' });
    expect(hub.getSession(sessionId)!.search).toBeNull();
  });

  it('Req 5.1 y 5.10: guarda la búsqueda en minúsculas y null la borra', async () => {
    const { sessionId, cookie } = await create();
    expect((await search(sessionId, { q: 'PayPa1.' }, cookie)).status).toBe(204);
    expect(hub.getSession(sessionId)!.search).toBe('paypa1.');
    expect((await search(sessionId, { q: null }, cookie)).status).toBe(204);
    expect(hub.getSession(sessionId)!.search).toBeNull();
  });

  it('Req 10.9: sin la cookie responde 404; con otros campos, 400', async () => {
    const { sessionId, cookie } = await create();
    expect((await search(sessionId, { q: 'flores' })).status).toBe(404);
    expect((await search(sessionId, { q: 'flores', otro: 1 }, cookie)).status).toBe(400);
  });

  it('Req 1.9: al crear la sesión con una búsqueda, la sesión nueva la usa', async () => {
    const body = { watchlist: [], myDomains: [], threshold: 70, savedMode: null, search: 'Flores' };
    const res = await handleCreateSession(new Request(`${ORIGIN}/api/radar/session`, { method: 'POST', body: JSON.stringify(body) }), hub);
    const { sessionId } = (await res.json()) as { sessionId: string };
    expect(hub.getSession(sessionId)!.search).toBe('flores');
  });
});

describe('cert-radar Requirement 4.12: nombre que se muestra de una maleza con punycode', () => {
  it('Req 4.12: traduce las etiquetas xn-- y deja las demás igual', () => {
    // "pаypal": la segunda letra es una "а" cirílica.
    expect(toDisplayDomain('xn--pypal-4ve.example')).toBe('p\u0430ypal.example');
    expect(toDisplayDomain('login.xn--pypal-4ve.example')).toBe('login.p\u0430ypal.example');
  });

  it('Req 4.12: un dominio sin punycode queda igual', () => {
    expect(toDisplayDomain('paypa1-login.example')).toBe('paypa1-login.example');
  });

  it('Req 4.12: un punycode inválido se muestra tal cual', () => {
    expect(toDisplayDomain('xn--zz.example')).toBe('xn--zz.example');
  });

  it('Req 4.12: el servidor envía displayDomain en cada maleza', async () => {
    const { sessionId, cookie } = await create();
    const id = source.emit(['xn--pypal-4ve.example']);
    const body = (await (await detail(sessionId, id, cookie)).json()) as EventDetailResponse;
    expect(body.finding).toMatchObject({ kind: 'suspicious', domain: 'xn--pypal-4ve.example', displayDomain: 'p\u0430ypal.example' });
  });
});

describe('cert-radar Requirements 7.5, 9.3 y 13.1: motivos y enlace del detalle', () => {
  it('Req 7.5 y 13.1: los motivos se explican en lenguaje sencillo, en español y en inglés', () => {
    expect(reasonText({ code: 'substitution', from: '1', to: 'l' }, es.radar.reasons)).toBe('Usa el número 1 en lugar de la letra l');
    expect(reasonText({ code: 'substitution', from: 'rn', to: 'm' }, en.radar.reasons)).toBe('Uses the letters rn instead of the letter m');
    expect(reasonText({ code: 'deception', word: 'login' }, es.radar.reasons)).toBe('Combina la marca con la palabra login');
    expect(reasonText({ code: 'contained', brand: 'paypal', partial: true }, es.radar.reasons)).toBe('Contiene la marca paypal dentro de otra palabra');
    expect(reasonText({ code: 'structure', kind: 'many_hyphens' }, en.radar.reasons)).toBe('Has many hyphens in one part of the name');
  });

  it('Req 9.3: el enlace va a crt.sh, sin "*." y con el dominio codificado', () => {
    expect(crtShUrl('*.paypa1.example')).toBe('https://crt.sh/?q=paypa1.example');
    expect(crtShUrl('a&b=c.example')).toBe('https://crt.sh/?q=a%26b%3Dc.example');
  });
});
