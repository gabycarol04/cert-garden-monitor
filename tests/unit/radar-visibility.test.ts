import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarClient, type ConnectionInfo, type EventSourceLike, type VisibilityTarget } from '@/lib/client/radar-client';
import { visibilityAction } from '@/lib/client/radar-visibility';
import { RADAR_HIDDEN_CLOSE_MS, RADAR_RETURN_NOTICE_MS } from '@/lib/config/radar-limits';
import type { CreateSessionBody } from '@/types/radar';

/**
 * Pestañas ocultas (cert-radar, tarea 21; Requirements 10.19 y 10.20): la función pura que decide, y el
 * cliente con un documento, un `EventSource` y un `fetch` falsos, y relojes simulados.
 */

const START = Date.UTC(2026, 11, 13, 12, 0, 0);
const MIN = 60_000;

describe('cert-radar Requirements 10.19 y 10.20: visibilityAction (función pura)', () => {
  it('Req 10.19: el tiempo de cierre es de 5 minutos', () => {
    expect(RADAR_HIDDEN_CLOSE_MS).toBe(5 * MIN);
    expect(RADAR_RETURN_NOTICE_MS).toBe(5000);
  });

  it('Req 10.19: oculta 4 min 59 s, no hace nada', () => {
    expect(visibilityAction('hidden', START, START + 5 * MIN - 1000, false)).toBe('none');
  });

  it('Req 10.19: oculta 5 minutos, cierra la conexión', () => {
    expect(visibilityAction('hidden', START, START + 5 * MIN, false)).toBe('close');
    expect(visibilityAction('hidden', START, START + 20 * MIN, false)).toBe('close');
  });

  it('Req 10.19: si ya se cerró, no la cierra otra vez', () => {
    expect(visibilityAction('hidden', START, START + 6 * MIN, true)).toBe('none');
  });

  it('Req 10.19: una pestaña que nunca se ocultó no se cierra', () => {
    expect(visibilityAction('hidden', null, START + 60 * MIN, false)).toBe('none');
    expect(visibilityAction('visible', null, START + 60 * MIN, false)).toBe('none');
  });

  it('Req 10.20: al volver a verse después de cerrarse, reconecta', () => {
    expect(visibilityAction('visible', START, START + 7 * MIN, true)).toBe('reconnect');
  });

  it('Req 10.20: al volver a verse sin haberse cerrado y con menos de 5 minutos oculta, no hace nada', () => {
    expect(visibilityAction('visible', START, START + 4 * MIN, false)).toBe('none');
  });

  it('Req 10.20: al volver a verse sin haberse cerrado, pero habiendo estado oculta 5 minutos (el navegador cortó el stream), reconecta', () => {
    expect(visibilityAction('visible', START, START + 5 * MIN, false)).toBe('reconnect');
  });

  it('el tiempo de cierre es un parámetro, para poder probarlo', () => {
    expect(visibilityAction('hidden', START, START + 1000, false, 1000)).toBe('close');
  });
});

// --- El cliente ---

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

class FakeDocument implements VisibilityTarget {
  visibilityState: string = 'visible';
  private listeners = new Set<() => void>();
  addEventListener(_type: 'visibilitychange', listener: () => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'visibilitychange', listener: () => void) {
    this.listeners.delete(listener);
  }
  get listenerCount() {
    return this.listeners.size;
  }
  set(state: 'visible' | 'hidden') {
    this.visibilityState = state;
    for (const l of [...this.listeners]) l();
  }
}

const READY = { mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null };
const COUNTERS = { eventsLast60s: 0, totalSinceOpen: 0, discarded: 0, capacityDroppedSinceOpen: 0, matchesLastMinute: null };

let doc: FakeDocument;
let sessionCount: number;
let postStatus: 201 | 429 | 'network';
let fetchMock: ReturnType<typeof vi.fn>;
let states: ConnectionInfo[];

function setup() {
  states = [];
  const client = new RadarClient({
    body: () => BODY,
    onMessage: () => {},
    onConnection: (i) => states.push(i),
    fetch: fetchMock as unknown as typeof fetch,
    createEventSource: (url) => new FakeEventSource(url),
    now: () => Date.now(),
    document: doc,
  });
  return { client, last: () => states.at(-1)! };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const lastSource = () => FakeEventSource.all.at(-1)!;
const creations = () => fetchMock.mock.calls.filter(([url, init]) => init?.method === 'POST' && /^\/api\/radar\/session(\/[^/]+\/replace)?$/.test(String(url)));
const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');

/** Avanza el reloj; en cada segundo llega un mensaje `counters`, como en el servidor. */
async function advanceWithCounters(ms: number) {
  for (let s = 0; s < ms / 1000; s++) {
    await vi.advanceTimersByTimeAsync(1000);
    lastSource().emit('counters', COUNTERS);
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  FakeEventSource.all = [];
  doc = new FakeDocument();
  sessionCount = 0;
  postStatus = 201;
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if ((url === '/api/radar/session' || /^\/api\/radar\/session\/[^/]+\/replace$/.test(url)) && init?.method === 'POST') {
      if (postStatus === 'network') throw new TypeError('Failed to fetch');
      if (postStatus === 429) return Response.json({ reason: 'max_sessions' }, { status: 429 });
      sessionCount += 1;
      return Response.json({ sessionId: `s${sessionCount}`, mode: 'demo', liveAvailable: false }, { status: 201 });
    }
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('cert-radar Requirement 10.19: cierre de una pestaña oculta', () => {
  it('Req 10.19: oculta 4 min 59 s, la conexión sigue abierta', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(5 * MIN - 1000);
    expect(last().state).toBe('open');
    expect(lastSource().closed).toBe(false);
    expect(deletes()).toHaveLength(0);
    client.stop();
  });

  it('Req 10.19: oculta 5 minutos, al llegar los contadores cierra el stream y avisa al servidor con DELETE y keepalive', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    const source = lastSource();
    source.emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(5 * MIN);
    expect(source.closed).toBe(true);
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0]).toEqual(['/api/radar/session/s1', expect.objectContaining({ method: 'DELETE', keepalive: true })]);
    expect(last().state).toBe('reconnecting');
    // No reintenta sola mientras sigue oculta.
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(creations()).toHaveLength(1);
    client.stop();
  });

  it('Req 10.19: si no llegan contadores, el temporizador de respaldo también la cierra', async () => {
    const { client } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await vi.advanceTimersByTimeAsync(5 * MIN + 20_000);
    expect(lastSource().closed).toBe(true);
    expect(deletes()).toHaveLength(1);
    client.stop();
  });

  it('Req 10.19: una pestaña que se vuelve a ver antes de los 5 minutos empieza a contar de cero la próxima vez', async () => {
    const { client } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(4 * MIN);
    doc.set('visible');
    await advanceWithCounters(10_000);
    doc.set('hidden');
    await advanceWithCounters(4 * MIN);
    expect(lastSource().closed).toBe(false);
    expect(deletes()).toHaveLength(0);
    client.stop();
  });

  it('Req 10.19: si dejó de reintentar por estar oculta, no abre conexiones que se cerrarían enseguida', async () => {
    postStatus = 'network';
    const { client } = setup();
    client.start();
    await flush();
    doc.set('hidden');
    await vi.advanceTimersByTimeAsync(5 * MIN + 1000);
    const before = creations().length;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(creations().length).toBe(before);
    client.stop();
  });
});

describe('cert-radar Requirement 10.20: volver a verse', () => {
  it('Req 10.20: al volver a verse tras cerrarse, crea una sesión nueva sin esperar y muestra el aviso de vuelta en lugar del 1.9', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(5 * MIN);
    doc.set('visible');
    await flush();
    // Ya no hay nada que reemplazar: es un POST normal, enseguida.
    expect(creations()).toHaveLength(2);
    expect(creations()[1][0]).toBe('/api/radar/session');
    expect(lastSource().url).toBe('/api/radar/session/s2/stream');
    expect(last().state).toBe('reconnecting');
    lastSource().emit('ready', READY);
    expect(last()).toMatchObject({ state: 'open', returnedFromHidden: true, recoveredFromLoss: false });
    client.stop();
  });

  it('Req 10.20: el aviso de vuelta se quita con dismissNotices, y no reaparece con otro cambio de estado', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(5 * MIN);
    doc.set('visible');
    await flush();
    lastSource().emit('ready', READY);
    expect(last().returnedFromHidden).toBe(true);
    client.dismissNotices();
    expect(last().returnedFromHidden).toBe(false);
    lastSource().emit('status', { mode: 'demo', sourceStatus: null, lastLiveEventAt: null, degraded: 0 });
    lastSource().emit('ready', READY);
    expect(last().returnedFromHidden).toBe(false);
    client.stop();
  });

  it('Req 10.20: si vuelve a verse sin haberse cerrado y con menos de 5 minutos oculta, no hace nada', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(2 * MIN);
    doc.set('visible');
    await flush();
    expect(creations()).toHaveLength(1);
    expect(last()).toMatchObject({ state: 'open', returnedFromHidden: false });
    client.stop();
  });

  it('Req 10.20: si el navegador cortó el stream mientras estaba oculta, al volver a verse reconecta sin la espera creciente, reemplazando la sesión anterior', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    const first = lastSource();
    first.emit('ready', READY);
    doc.set('hidden');
    // El navegador corta el stream. El cliente reintenta con replace, pero la nueva conexión tampoco recibe mensajes.
    first.fail();
    await vi.advanceTimersByTimeAsync(1000);
    expect(lastSource().url).toBe('/api/radar/session/s2/stream');
    // La pestaña queda congelada: pasan 6 minutos sin que corra ningún temporizador ni llegue ningún mensaje.
    vi.setSystemTime(Date.now() + 6 * MIN);
    const before = creations().length;
    doc.set('visible');
    await flush();
    // Una sola creación, enseguida, que reemplaza la última sesión.
    expect(creations().length).toBe(before + 1);
    expect(creations().at(-1)![0]).toBe('/api/radar/session/s2/replace');
    expect(lastSource().url).toBe('/api/radar/session/s3/stream');
    lastSource().emit('ready', READY);
    expect(last()).toMatchObject({ state: 'open', returnedFromHidden: true, recoveredFromLoss: false });
    client.stop();
  });
  it('Req 10.20: si responde 429 al volver, muestra el aviso que corresponde, sin el de vuelta, y no reintenta sola', async () => {
    const { client, last } = setup();
    client.start();
    await flush();
    lastSource().emit('ready', READY);
    doc.set('hidden');
    await advanceWithCounters(5 * MIN);
    postStatus = 429;
    doc.set('visible');
    await flush();
    expect(last()).toMatchObject({ state: 'rejected', reject: { reason: 'max_sessions' }, returnedFromHidden: false });
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(creations()).toHaveLength(2);
    // "Reintentar" hace un POST nuevo, y esta vez entra.
    postStatus = 201;
    client.retry();
    await flush();
    expect(creations()).toHaveLength(3);
    lastSource().emit('ready', READY);
    expect(last().state).toBe('open');
    client.stop();
  });

  it('el cliente deja de escuchar el documento al cerrarse', async () => {
    const { client } = setup();
    client.start();
    expect(doc.listenerCount).toBe(1);
    client.stop();
    expect(doc.listenerCount).toBe(0);
  });
});
