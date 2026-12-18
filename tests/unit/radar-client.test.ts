import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarClient, retryDelayMs, type ConnectionInfo, type EventSourceLike, type RadarMessage } from '@/lib/client/radar-client';
import { formatClock, pushRow } from '@/lib/client/radar-feed';
import type { CreateSessionBody, EventSummary } from '@/types/radar';

const START = Date.UTC(2026, 11, 10, 12, 0, 0);
const BODY: CreateSessionBody = { watchlist: [], myDomains: [], threshold: 70, savedMode: null, search: null };

class FakeEventSource implements EventSourceLike {
  static all: FakeEventSource[] = [];
  listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  onerror: ((e: Event) => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, listener: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: unknown) {
    for (const l of this.listeners.get(type) ?? []) l({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
  fail() {
    this.onerror?.(new Event('error'));
  }
}

const counters = { eventsLast60s: 0, totalSinceOpen: 0, discarded: 0, capacityDroppedSinceOpen: 0, matchesLastMinute: null };
let sessionCount = 0;
let fetchMock: ReturnType<typeof vi.fn>;
let postStatus: number | 'network';

function setup(body: () => CreateSessionBody = () => BODY) {
  const messages: RadarMessage[] = [];
  const states: ConnectionInfo[] = [];
  const client = new RadarClient({
    body,
    onMessage: (m) => messages.push(m),
    onConnection: (i) => states.push(i),
    fetch: fetchMock as unknown as typeof fetch,
    createEventSource: (url) => new FakeEventSource(url),
    now: () => Date.now(),
  });
  return { client, messages, states, last: () => states.at(-1)! };
}
const calls = (method: string, suffix = '') =>
  fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === method && String(url).endsWith(suffix));
/** Las peticiones que crean una sesión: la primera (POST) y las reconexiones (eplace, Requirement 10.15). */
const creations = () =>
  fetchMock.mock.calls.filter(([url, init]) => init?.method === 'POST' && /^\/api\/radar\/session(\/[^/]+\/replace)?$/.test(String(url)));
const lastSource = () => FakeEventSource.all.at(-1)!;
/** Deja correr las promesas pendientes (fetch y json simulados). */
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  FakeEventSource.all = [];
  sessionCount = 0;
  postStatus = 201;
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if ((url === '/api/radar/session' || /^\/api\/radar\/session\/[^/]+\/replace$/.test(url)) && init?.method === 'POST') {
      if (postStatus === 'network') throw new TypeError('Failed to fetch');
      if (postStatus === 429) return Response.json({ reason: 'max_sessions' }, { status: 429 });
      if (postStatus !== 201) return Response.json({ error: 'invalid_watchlist' }, { status: postStatus });
      sessionCount += 1;
      return Response.json({ sessionId: `s${sessionCount}`, mode: 'demo', liveAvailable: false }, { status: 201 });
    }
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('cert-radar Requirement 1.9: conexión del navegador', () => {
  it('Req 1.8: crea la sesión con las listas y abre el stream de esa sesión', async () => {
    const { client, last } = setup();
    client.start();
    expect(last().state).toBe('connecting');
    await flush();
    const [, init] = creations()[0];
    expect(JSON.parse(String(init!.body))).toEqual(BODY);
    expect(lastSource().url).toBe('/api/radar/session/s1/stream');
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    expect(last()).toMatchObject({ state: 'open', mode: 'demo', recoveredFromLoss: false });
    client.stop();
  });

  it('Req 1.9: si se corta, reintenta con 1, 2, 4, 8, 16 y luego 30 segundos, y muestra "Reconectando"', async () => {
    postStatus = 'network';
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last().state).toBe('reconnecting');
    const expected = [1, 2, 4, 8, 16, 30, 30];
    for (const [i, seconds] of expected.entries()) {
      expect(creations()).toHaveLength(i + 1);
      await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
      expect(creations()).toHaveLength(i + 1);
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(expected.map((_, i) => retryDelayMs(i) / 1000)).toEqual(expected);
    client.stop();
  });

  it('Req 1.9 y 10.15: al reconectar pide una sesión nueva con replace, vuelve a enviar las listas del momento y avisa que se perdieron hallazgos', async () => {
    let search: string | null = null;
    const { client, last } = setup(() => ({ ...BODY, search }));
    client.start();
    await flush();
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    search = 'paypal';
    const first = lastSource();
    first.fail();
    expect(first.closed).toBe(true);
    expect(last().state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(lastSource().url).toBe('/api/radar/session/s2/stream');
    expect(creations()[1][0]).toBe('/api/radar/session/s1/replace');
    expect(JSON.parse(String(creations()[1][1]!.body)).search).toBe('paypal');
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    expect(last()).toMatchObject({ state: 'open', recoveredFromLoss: true });
    client.stop();
  });

  it('Req 1.9: después de reconectar, la espera vuelve a empezar en 1 segundo', async () => {
    const { client } = setup();
    client.start();
    await flush();
    lastSource().fail();
    await vi.advanceTimersByTimeAsync(1000);
    lastSource().fail();
    await vi.advanceTimersByTimeAsync(2000);
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    lastSource().fail();
    await vi.advanceTimersByTimeAsync(1000);
    expect(creations()).toHaveLength(4);
    client.stop();
  });

  it('Req 10.10: si el servidor rechaza las listas (400), no reintenta', async () => {
    postStatus = 400;
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last()).toMatchObject({ state: 'failed', failure: 'invalid_watchlist' });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(creations()).toHaveLength(1);
    client.stop();
  });

  it('pasa los mensajes del stream a la interfaz', async () => {
    const { client, messages } = setup();
    client.start();
    await flush();
    lastSource().emit('sample', { id: 'e1', receivedAt: new Date().toISOString(), primaryDomain: 'a.example', extraCount: 0, issuer: 'x' });
    expect(messages).toEqual([{ event: 'sample', data: expect.objectContaining({ primaryDomain: 'a.example' }) }]);
    client.stop();
  });
});

describe('cert-radar Requirement 10.14: ping y cierre', () => {
  it('Req 10.14: el ping sale cada 20 segundos, disparado por los mensajes de contadores', async () => {
    const { client } = setup();
    client.start();
    await flush();
    const source = lastSource();
    for (let s = 1; s <= 45; s++) {
      vi.setSystemTime(START + s * 1000);
      source.emit('counters', counters);
    }
    expect(calls('POST', '/ping').map(([url]) => url)).toEqual(['/api/radar/session/s1/ping', '/api/radar/session/s1/ping']);
    client.stop();
  });

  it('Req 10.14: si no llegan mensajes, el temporizador de respaldo manda el ping', async () => {
    const { client } = setup();
    client.start();
    await flush();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(calls('POST', '/ping')).toHaveLength(2);
    client.stop();
  });

  it('Req 10.14: si el ping responde 404, la sesión ya no existe y se reconecta', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 404 }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(last().state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(lastSource().url).toBe('/api/radar/session/s2/stream');
    client.stop();
  });

  it('Req 10.9: al salir manda DELETE con keepalive, cierra el stream y deja de reintentar', async () => {
    const { client } = setup();
    client.start();
    await flush();
    const source = lastSource();
    client.stop();
    expect(source.closed).toBe(true);
    const [url, init] = calls('DELETE')[0];
    expect(url).toBe('/api/radar/session/s1');
    expect(init).toMatchObject({ method: 'DELETE', keepalive: true });
    source.fail();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(creations()).toHaveLength(1);
    expect(calls('POST', '/ping')).toHaveLength(0);
  });

  it('Req 10.9: si sale mientras se crea la sesión, la cierra apenas llega', async () => {
    const { client } = setup();
    client.start();
    client.stop();
    await flush();
    expect(FakeEventSource.all).toHaveLength(0);
    expect(calls('DELETE').map(([url]) => url)).toEqual(['/api/radar/session/s1']);
  });
});

describe('cert-radar Requirements 4.1 y 4.3: filas del flujo', () => {
  const row = (i: number): EventSummary => ({ id: `e${i}`, receivedAt: new Date(START).toISOString(), primaryDomain: `n${i}.example`, extraCount: 0, issuer: 'x' });

  it('Req 4.3: las filas nuevas van arriba y nunca hay más de 200', () => {
    let rows: EventSummary[] = [];
    for (let i = 0; i < 250; i++) rows = pushRow(rows, row(i));
    expect(rows).toHaveLength(200);
    expect(rows[0].id).toBe('e249');
    expect(rows.at(-1)!.id).toBe('e50');
  });

  it('Req 4.1: la hora se muestra en HH:MM:SS, en 24 horas', () => {
    expect(formatClock('2026-12-10T15:04:05.000Z', 'es')).toMatch(/^\d{2}:\d{2}:05$/);
    expect(formatClock('2026-12-10T15:04:05.000Z', 'en')).toMatch(/^\d{2}:\d{2}:05$/);
  });
});

describe('cert-radar Requirements 10.11, 10.12, 10.13, 10.15 y 10.16: límites, desde el navegador', () => {
  /** Que el próximo POST de creación responda 429 con ese cuerpo. */
  const rejectNext = (body: unknown, headers: Record<string, string> = {}) => {
    const original = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    let used = false;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!used && init?.method === 'POST' && /^\/api\/radar\/session(\/[^/]+\/replace)?$/.test(url)) {
        used = true;
        return Response.json(body, { status: 429, headers });
      }
      return original(url, init);
    });
  };

  it('Req 10.11: un 429 deja el estado "rechazada" con su motivo, y no reintenta sola aunque pase mucho tiempo', async () => {
    rejectNext({ reason: 'max_sessions' });
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last()).toMatchObject({ state: 'rejected', failure: 'rejected', reject: { reason: 'max_sessions' } });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(creations()).toHaveLength(1);
    expect(FakeEventSource.all).toHaveLength(0);
    client.stop();
  });

  it('Req 10.11 y 10.16: "Reintentar" hace un POST nuevo, y al entrar se abre el stream', async () => {
    rejectNext({ reason: 'max_sessions' });
    const { client, last } = setup();
    client.start();
    await flush();
    client.retry();
    await flush();
    expect(creations()).toHaveLength(2);
    expect(last().state).toBe('connecting');
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    expect(last()).toMatchObject({ state: 'open', reject: null });
    client.stop();
  });

  it('Req 10.16: "Reintentar" no hace nada si la conexión no fue rechazada', async () => {
    const { client } = setup();
    client.start();
    await flush();
    client.retry();
    await flush();
    expect(creations()).toHaveLength(1);
    client.stop();
  });

  it('Req 10.16: el 429 por cupo trae los segundos que faltan', async () => {
    rejectNext({ reason: 'rate_limited', retryAfterS: 17 }, { 'Retry-After': '17' });
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last().reject).toEqual({ reason: 'rate_limited', retryAfterS: 17, initialAvailable: false });
    client.stop();
  });

  it('Req 10.12: el 429 de "max_groups" trae si se puede ofrecer la lista inicial', async () => {
    rejectNext({ reason: 'max_groups', initialAvailable: true });
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last().reject).toMatchObject({ reason: 'max_groups', initialAvailable: true });
    client.stop();
  });

  it('Req 10.11: un 429 con un cuerpo ilegible se trata como radar lleno', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('no es json', { status: 429 }));
    const { client, last } = setup();
    client.start();
    await flush();
    expect(last().reject).toMatchObject({ reason: 'max_sessions' });
    client.stop();
  });

  it('Req 10.15: la primera conexión es un POST normal; solo la reconexión usa replace, con la sesión que se perdió', async () => {
    const { client } = setup();
    client.start();
    await flush();
    expect(creations()[0][0]).toBe('/api/radar/session');
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    lastSource().fail();
    await vi.advanceTimersByTimeAsync(1000);
    expect(creations()[1][0]).toBe('/api/radar/session/s1/replace');
    // Si esa reconexión no llega al servidor, el siguiente intento sigue reemplazando la misma sesión.
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    lastSource().fail();
    postStatus = 'network';
    // Esperas de 1 y 2 segundos.
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(creations().slice(2).map(([url]) => url)).toEqual(['/api/radar/session/s2/replace', '/api/radar/session/s2/replace']);
    client.stop();
  });

  it('Req 10.13: un PUT de la lista que responde 429 se devuelve como "rechazado", con el motivo', async () => {
    const { client } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    fetchMock.mockImplementationOnce(async () => Response.json({ reason: 'max_groups', initialAvailable: false }, { status: 429 }));
    const result = await client.update({ watchlist: [{ brand: 'uno', officials: [] }] });
    expect(result).toEqual({ status: 'rejected', body: { reason: 'max_groups', retryAfterS: undefined, initialAvailable: false } });
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 204 }));
    expect(await client.update({ threshold: 80 })).toEqual({ status: 'ok' });
    client.stop();
  });

  it('Req 10.13: un PUT que responde 404 (la sesión ya no existe) se trata como un corte', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null });
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 404 }));
    expect(await client.update({ threshold: 80 })).toEqual({ status: 'gone' });
    expect(last().state).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(creations()[1][0]).toBe('/api/radar/session/s1/replace');
    client.stop();
  });
});