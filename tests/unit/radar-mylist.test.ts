import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { handleCreateSession, handleUpdateSession } from '@/lib/radar/api';
import { RadarHub } from '@/lib/radar/hub';
import type { CtSource } from '@/lib/radar/source/ct-source';

const ORIGIN = 'http://localhost:3000';

class IdleSource implements CtSource {
  readonly kind = 'demo' as const;
  start() {}
  stop() {}
}

let hub: RadarHub;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 13, 12) });
  hub = new RadarHub({ now: () => Date.now(), createSource: () => new IdleSource(), log: () => {}, liveAvailable: false });
});
afterEach(() => {
  hub.shutdown();
  vi.useRealTimers();
});

const body = (myDomains: unknown) => ({ watchlist: [{ brand: 'paypal', officials: ['paypal.com'] }], myDomains, threshold: 70, savedMode: null, search: null });
const post = (value: unknown) =>
  handleCreateSession(new Request(`${ORIGIN}/api/radar/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }), hub);
const put = (id: string, value: unknown, cookie?: string) =>
  handleUpdateSession(
    new Request(`${ORIGIN}/api/radar/session/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(value) }),
    id,
    hub,
  );

async function create(myDomains: string[] = ['ejemplo.com']) {
  const res = await post(body(myDomains));
  const { sessionId } = (await res.json()) as { sessionId: string };
  const secret = /^cgm_radar=([^;]+)/.exec(res.headers.get('set-cookie')!)![1];
  return { sessionId, cookie: `cgm_radar=${secret}` };
}

describe('cert-radar Requirement 10.10: Mi lista se valida con las reglas del MVP', () => {
  it.each([
    ['un dominio inválido', ['no es un dominio']],
    ['un valor que no es texto', [42]],
    ['más dominios que el límite de Mi lista', Array.from({ length: LIST_DOMAIN_LIMIT + 1 }, (_, i) => `d${i}.example`)],
    ['algo que no es una lista', 'ejemplo.com'],
  ])('Req 10.10: con %s responde 400 y no abre la sesión', async (_name, myDomains) => {
    const res = await post(body(myDomains));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_domains' });
    expect(hub.stats().sessions).toBe(0);
  });

  it('Req 10.10: guarda Mi lista normalizada, con su puerto', async () => {
    const { sessionId } = await create(['HTTPS://Ejemplo.com/ruta', 'tienda.example:8443']);
    expect(hub.getSession(sessionId)!.config.myDomains).toEqual(['ejemplo.com', 'tienda.example:8443']);
  });
});

describe('cert-radar Requirement 10.9: PUT /api/radar/session/[id] reenvía Mi lista', () => {
  it('Req 10.9: con la cookie, reemplaza Mi lista de la sesión', async () => {
    const { sessionId, cookie } = await create();
    const res = await put(sessionId, { myDomains: ['otro.example'] }, cookie);
    expect(res.status).toBe(204);
    expect(hub.getSession(sessionId)!.config.myDomains).toEqual(['otro.example']);
    expect([...hub.getSession(sessionId)!.watched]).toEqual(['otro.example']);
  });

  it('Req 10.9: Mi lista vacía vuelve a usar la Lista de ejemplo', async () => {
    const { sessionId, cookie } = await create();
    expect((await put(sessionId, { myDomains: [] }, cookie)).status).toBe(204);
    expect(hub.getSession(sessionId)!.watched.has('github.com')).toBe(true);
  });

  it('Req 10.10: una lista inválida responde 400 y la sesión sigue con la anterior', async () => {
    const { sessionId, cookie } = await create();
    const res = await put(sessionId, { myDomains: ['no válido'] }, cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_domains' });
    expect(hub.getSession(sessionId)!.config.myDomains).toEqual(['ejemplo.com']);
  });

  it('Req 10.10: un campo que no se puede cambiar por esta ruta, o un cuerpo vacío, responde 400', async () => {
    const { sessionId, cookie } = await create();
    expect((await put(sessionId, { myDomains: [], mode: 'live' }, cookie)).status).toBe(400);
    expect((await put(sessionId, {}, cookie)).status).toBe(400);
  });

  it('Req 10.9: sin la cookie de la sesión responde 404 y no cambia nada', async () => {
    const { sessionId } = await create();
    expect((await put(sessionId, { myDomains: ['otro.example'] })).status).toBe(404);
    expect((await put(sessionId, { myDomains: ['otro.example'] }, 'cgm_radar=otro')).status).toBe(404);
    expect(hub.getSession(sessionId)!.config.myDomains).toEqual(['ejemplo.com']);
  });
});
