import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_BODY_MAX_BYTES } from '@/lib/config/radar-limits';
import { handleCreateSession, handleDeleteSession, handlePing, handleStream } from '@/lib/radar/api';
import { RadarHub } from '@/lib/radar/hub';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';

const START = Date.UTC(2026, 11, 10, 12, 0, 0);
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
  emit(domain: string) {
    this.handlers?.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: [domain], domainsOmitted: 0, issuer: 'x', notBefore: null, notAfter: null, logName: null });
  }
}

const VALID = { watchlist: [{ brand: 'paypal', officials: ['paypal.com'] }], myDomains: ['github.com'], threshold: 70, savedMode: null, search: null };

let source: FakeSource;
let hub: RadarHub;
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  source = new FakeSource();
  hub = new RadarHub({ now: () => Date.now(), createSource: () => source, log: () => {}, liveAvailable: false });
});
afterEach(() => {
  hub.shutdown();
  vi.useRealTimers();
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/radar/session`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

async function create() {
  const res = await handleCreateSession(post(VALID), hub);
  const body = (await res.json()) as { sessionId: string; mode: string; liveAvailable: boolean };
  const setCookie = res.headers.get('set-cookie')!;
  const secret = /^cgm_radar=([^;]+)/.exec(setCookie)![1];
  return { res, body, setCookie, secret, cookie: `cgm_radar=${secret}` };
}

const withCookie = (path: string, method: string, cookie?: string) =>
  new Request(`${ORIGIN}${path}`, { method, headers: cookie ? { cookie } : {} });

async function readSome(res: Response, until: (text: string) => boolean) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  while (!until(text)) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  return { text, reader };
}

describe('cert-radar: crear una sesión (POST /api/radar/session)', () => {
  it('Req 10.9: responde 201 con el identificador público, el modo y la cookie con el secreto', async () => {
    const { res, body, setCookie, secret } = await create();
    expect(res.status).toBe(201);
    expect(body).toEqual({ sessionId: expect.stringMatching(/^[0-9a-f-]{36}$/), mode: 'demo', liveAvailable: false });
    expect(setCookie.split('; ')).toEqual(expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=Strict', `Path=/api/radar/session/${body.sessionId}`]));
    expect(secret).not.toBe(body.sessionId);
  });

  it('Req 10.9: el secreto nunca aparece en el cuerpo de la respuesta ni en ninguna URL', async () => {
    const { res, secret, body } = await create();
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(res.headers.get('location')).toBeNull();
    expect(`/api/radar/session/${body.sessionId}/stream`).not.toContain(secret);
  });

  it('Req 2.6 y 2.9: sin Fuente CT configurada, la sesión es en Modo demo aunque se haya guardado "En vivo"', async () => {
    const res = await handleCreateSession(post({ ...VALID, savedMode: 'live' }), hub);
    expect(await res.json()).toMatchObject({ mode: 'demo', liveAvailable: false });
  });

  it.each([
    ['no es JSON', 'esto no es JSON', 'invalid_body'],
    ['una lista en vez de un objeto', [], 'invalid_body'],
    ['sin Lista de vigilancia', { ...VALID, watchlist: undefined }, 'invalid_watchlist'],
    ['51 marcas', { ...VALID, watchlist: Array.from({ length: 51 }, (_, i) => ({ brand: `m${i}`, officials: [] })) }, 'invalid_watchlist'],
    ['21 Dominios oficiales', { ...VALID, watchlist: [{ brand: 'paypal', officials: Array.from({ length: 21 }, (_, i) => `d${i}.com`) }] }, 'invalid_watchlist'],
    ['51 dominios en Mi lista', { ...VALID, myDomains: Array.from({ length: 51 }, (_, i) => `d${i}.com`) }, 'invalid_domains'],
    ['Mi lista con un número', { ...VALID, myDomains: [1] }, 'invalid_domains'],
    ['una marca con caracteres no permitidos', { ...VALID, watchlist: [{ brand: 'banco_general', officials: [] }] }, 'invalid_watchlist'],
    ['una marca repetida', { ...VALID, watchlist: [{ brand: 'paypal', officials: [] }, { brand: 'PayPal', officials: [] }] }, 'invalid_watchlist'],
    ['un Dominio oficial que no es un dominio', { ...VALID, watchlist: [{ brand: 'paypal', officials: ['no es un dominio'] }] }, 'invalid_watchlist'],
    ['umbral 72', { ...VALID, threshold: 72 }, 'invalid_threshold'],
    ['umbral 100', { ...VALID, threshold: 100 }, 'invalid_threshold'],
    ['umbral como texto', { ...VALID, threshold: '70' }, 'invalid_threshold'],
    ['modo desconocido', { ...VALID, savedMode: 'otro' }, 'invalid_body'],
    ['búsqueda de 2 caracteres', { ...VALID, search: 'ab' }, 'invalid_search'],
    ['búsqueda de 101 caracteres', { ...VALID, search: 'a'.repeat(101) }, 'invalid_search'],
  ])('Req 10.10: rechaza %s con 400 y no abre ninguna sesión', async (_label, body, error) => {
    const res = await handleCreateSession(post(body), hub);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(hub.stats().sessions).toBe(0);
  });

  it('acepta los valores límite: umbral 50 y 95, búsqueda de 3 y de 100 caracteres', async () => {
    for (const extra of [{ threshold: 50 }, { threshold: 95 }, { search: 'abc' }, { search: 'a'.repeat(100) }]) {
      expect((await handleCreateSession(post({ ...VALID, ...extra }), hub)).status).toBe(201);
    }
  });

  it('responde 413 si el cuerpo pasa de 384 KB, aunque no declare su tamaño', async () => {
    const big = JSON.stringify({ ...VALID, padding: 'x'.repeat(RADAR_BODY_MAX_BYTES) });
    expect((await handleCreateSession(post(big), hub)).status).toBe(413);
    expect((await handleCreateSession(post('{}', { 'content-length': String(RADAR_BODY_MAX_BYTES + 1) }), hub)).status).toBe(413);
    expect(hub.stats().sessions).toBe(0);
  });

  it('una sesión sin stream conectado se descarta a los 10 segundos', async () => {
    await create();
    vi.advanceTimersByTime(9_999);
    expect(hub.stats().sessions).toBe(1);
    vi.advanceTimersByTime(1);
    expect(hub.stats().sessions).toBe(0);
  });
});

describe('cert-radar: solo la pestaña con la cookie usa su sesión', () => {
  it('Req 10.9: sin cookie, o con la cookie de otra sesión, ping, stream y DELETE responden 404', async () => {
    const a = await create();
    const b = await create();
    const base = `/api/radar/session/${a.body.sessionId}`;
    for (const cookie of [undefined, b.cookie, 'cgm_radar=inventado']) {
      expect(handlePing(withCookie(`${base}/ping`, 'POST', cookie), a.body.sessionId, hub).status).toBe(404);
      expect(handleStream(withCookie(`${base}/stream`, 'GET', cookie), a.body.sessionId, hub).status).toBe(404);
      expect(handleDeleteSession(withCookie(base, 'DELETE', cookie), a.body.sessionId, hub).status).toBe(404);
    }
    expect(hub.stats().sessions).toBe(2);
  });

  it('una sesión que no existe responde 404, igual que un secreto equivocado', async () => {
    const a = await create();
    expect(handlePing(withCookie('/api/radar/session/x/ping', 'POST', a.cookie), 'no-existe', hub).status).toBe(404);
  });

  it('Req 10.14: el ping con la cookie correcta responde 204 y renueva la cookie', async () => {
    const a = await create();
    const res = handlePing(withCookie(`/api/radar/session/${a.body.sessionId}/ping`, 'POST', a.cookie), a.body.sessionId, hub);
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBe(a.setCookie);
  });

  it('Req 10.9: DELETE cierra la sesión, borra la cookie y deja de responder', async () => {
    const a = await create();
    const path = `/api/radar/session/${a.body.sessionId}`;
    const res = handleDeleteSession(withCookie(path, 'DELETE', a.cookie), a.body.sessionId, hub);
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/^cgm_radar=;.*Max-Age=0/);
    expect(hub.stats().sessions).toBe(0);
    expect(handlePing(withCookie(`${path}/ping`, 'POST', a.cookie), a.body.sessionId, hub).status).toBe(404);
  });
});

describe('cert-radar: stream SSE (GET /api/radar/session/[id]/stream)', () => {
  it('Req 1.8: responde text/event-stream sin compresión ni caché, y empieza con "ready"', async () => {
    const a = await create();
    const res = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-cache, no-transform');
    expect(res.headers.get('x-accel-buffering')).toBe('no');
    const { text, reader } = await readSome(res, (t) => t.includes('event: ready'));
    expect(text.startsWith(':')).toBe(true);
    expect(text).toContain('event: ready\ndata: {"mode":"demo","liveAvailable":false,"sourceStatus":null,"lastLiveEventAt":null}\n\n');
    await reader.cancel();
  });

  it('Req 4.2 y 11.6: manda la muestra, los contadores cada segundo y el latido cada 15 segundos', async () => {
    const a = await create();
    const res = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    source.emit('semilla.example');
    vi.advanceTimersByTime(15_000);
    // A los 15 s coinciden los contadores y el latido; se lee hasta tener los dos, en cualquier orden.
    const { text, reader } = await readSome(res, (t) => t.includes(': hb') && (t.match(/event: counters\n/g) ?? []).length >= 15);
    expect(text).toContain('event: sample\ndata: {');
    expect(text).toContain('"primaryDomain":"semilla.example"');
    expect(text.match(/event: counters\n/g)).toHaveLength(15);
    expect(text).toContain(': hb\n\n');
    await reader.cancel();
  });

  it('Req 10.9: cuando el navegador cierra el stream, la sesión se descarta en el acto', async () => {
    const a = await create();
    const res = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    const { reader } = await readSome(res, (t) => t.includes('event: ready'));
    await reader.cancel();
    expect(hub.stats().sessions).toBe(0);
  });

  it('Req 10.9: si se aborta la petición del stream, la sesión se descarta', async () => {
    const a = await create();
    const controller = new AbortController();
    const req = new Request(`${ORIGIN}/api/radar/session/${a.body.sessionId}/stream`, { headers: { cookie: a.cookie }, signal: controller.signal });
    handleStream(req, a.body.sessionId, hub);
    controller.abort();
    expect(hub.stats().sessions).toBe(0);
  });

  it('un DELETE con el stream abierto cierra también el stream', async () => {
    const a = await create();
    const res = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    const { reader } = await readSome(res, (t) => t.includes('event: ready'));
    handleDeleteSession(withCookie(`/api/radar/session/${a.body.sessionId}`, 'DELETE', a.cookie), a.body.sessionId, hub);
    let done = false;
    while (!done) done = (await reader.read()).done;
    expect(done).toBe(true);
  });

  it('un segundo stream para la misma sesión responde 409', async () => {
    const a = await create();
    const first = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    const second = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
  });

  it('una sesión con su stream conectado no se descarta a los 10 segundos', async () => {
    const a = await create();
    handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    vi.advanceTimersByTime(30_000);
    expect(hub.stats().sessions).toBe(1);
  });
});

describe('cert-radar Requirement 7.10: malezas por el stream', () => {
  it('Req 7.10: con la lista enviada, una imitación llega como "finding"', async () => {
    const a = await create();
    const res = handleStream(withCookie(`/api/radar/session/${a.body.sessionId}/stream`, 'GET', a.cookie), a.body.sessionId, hub);
    source.emit('paypa1-login.example');
    const { text, reader } = await readSome(res, (t) => t.includes('event: finding'));
    expect(text).toContain('"kind":"suspicious"');
    expect(text).toContain('"brand":"paypal"');
    await reader.cancel();
  });
});