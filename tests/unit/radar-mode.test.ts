import { afterEach, describe, expect, it } from 'vitest';
import { initialMode } from '@/lib/radar-shared/initial-mode';
import { handleCreateSession, handleUpdateSession } from '@/lib/radar/api';
import { RadarHub } from '@/lib/radar/hub';
import type { CtSource, SourceKind } from '@/lib/radar/source/ct-source';
import { parseStoredMode } from '@/lib/storage/radar-store';

describe('cert-radar Requirement 2.9: modo con que arranca el Radar', () => {
  it('Req 2.9: con Fuente CT y sin modo guardado, empieza en "En vivo"', () => {
    expect(initialMode(true, null)).toBe('live');
  });

  it('Req 2.9: con Fuente CT, usa el modo guardado', () => {
    expect(initialMode(true, 'demo')).toBe('demo');
    expect(initialMode(true, 'live')).toBe('live');
  });

  it('Req 2.6 y 2.9: sin Fuente CT empieza en Invernadero, aunque se hubiera elegido "En vivo"', () => {
    expect(initialMode(false, 'live')).toBe('demo');
    expect(initialMode(false, 'demo')).toBe('demo');
    expect(initialMode(false, null)).toBe('demo');
  });
});

/** Una fuente que no hace nada: estas pruebas solo miran el modo de cada sesión. */
class IdleSource implements CtSource {
  constructor(readonly kind: SourceKind) {}
  start() {}
  stop() {}
}

describe('cert-radar Requirements 2.8 y 2.9: elegir el modo desde el navegador', () => {
  const hubs: RadarHub[] = [];
  const makeHub = (liveAvailable: boolean) => {
    const hub = new RadarHub({ now: () => Date.now(), createSource: (kind) => new IdleSource(kind), log: () => {}, liveAvailable });
    hubs.push(hub);
    return hub;
  };
  afterEach(() => {
    for (const hub of hubs.splice(0)) hub.shutdown();
  });

  const create = async (hub: RadarHub, savedMode: unknown) => {
    const body = { watchlist: [], myDomains: [], threshold: 70, savedMode, search: null };
    const res = await handleCreateSession(new Request('http://localhost/api/radar/session', { method: 'POST', body: JSON.stringify(body) }), hub);
    const json = (await res.json()) as { sessionId: string; mode: string; liveAvailable: boolean };
    const cookie = `cgm_radar=${/^cgm_radar=([^;]+)/.exec(res.headers.get('set-cookie')!)![1]}`;
    return { ...json, cookie };
  };
  const put = (hub: RadarHub, id: string, value: unknown, cookie?: string) =>
    handleUpdateSession(new Request(`http://localhost/api/radar/session/${id}`, { method: 'PUT', headers: cookie ? { cookie } : {}, body: JSON.stringify(value) }), id, hub);

  it('Req 2.9: con Fuente CT, el servidor abre la sesión en el modo guardado, o en "En vivo" si nunca se eligió', async () => {
    const hub = makeHub(true);
    expect(await create(hub, null)).toMatchObject({ mode: 'live', liveAvailable: true });
    expect(await create(hub, 'demo')).toMatchObject({ mode: 'demo', liveAvailable: true });
    expect(await create(hub, 'live')).toMatchObject({ mode: 'live' });
  });

  it('Req 2.6 y 2.9: sin Fuente CT, la sesión es de Modo demo aunque lo guardado sea "En vivo"', async () => {
    const hub = makeHub(false);
    expect(await create(hub, 'live')).toMatchObject({ mode: 'demo', liveAvailable: false });
  });

  it('Req 2.8: "PUT { mode }" cambia el modo de esa sesión y de ninguna otra', async () => {
    const hub = makeHub(true);
    const a = await create(hub, null);
    const b = await create(hub, null);
    expect((await put(hub, a.sessionId, { mode: 'demo' }, a.cookie)).status).toBe(204);
    expect(hub.getSession(a.sessionId)!.mode).toBe('demo');
    expect(hub.getSession(b.sessionId)!.mode).toBe('live');
    expect((await put(hub, a.sessionId, { mode: 'live' }, a.cookie)).status).toBe(204);
    expect(hub.getSession(a.sessionId)!.mode).toBe('live');
  });

  it('Req 2.6: sin Fuente CT, pedir "en vivo" da 400 y la sesión sigue en Modo demo', async () => {
    const hub = makeHub(false);
    const a = await create(hub, null);
    const res = await put(hub, a.sessionId, { mode: 'live' }, a.cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_body' });
    expect(hub.getSession(a.sessionId)!.mode).toBe('demo');
  });

  it('Req 10.10: un modo desconocido da 400; sin la cookie de la sesión, 404; y si otro campo no es válido, el modo no cambia', async () => {
    const hub = makeHub(true);
    const a = await create(hub, null);
    expect((await put(hub, a.sessionId, { mode: 'otro' }, a.cookie)).status).toBe(400);
    expect((await put(hub, a.sessionId, { mode: 'demo' })).status).toBe(404);
    expect((await put(hub, a.sessionId, { mode: 'demo', threshold: 72 }, a.cookie)).status).toBe(400);
    expect(hub.getSession(a.sessionId)!.mode).toBe('live');
  });

  it('Req 2.9: el modo guardado en el navegador se lee como "En vivo", "Invernadero" o sin elegir', () => {
    expect(parseStoredMode('"live"')).toBe('live');
    expect(parseStoredMode('"demo"')).toBe('demo');
    expect(parseStoredMode('"otro"')).toBeNull();
    expect(parseStoredMode('5')).toBeNull();
    expect(parseStoredMode('null')).toBeNull();
  });
});