import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RADAR_ENV_DEFAULTS, RADAR_SESSION_TTL_MS, readRadarEnvLimits, readRadarTrustProxy } from '@/lib/config/radar-limits';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { handleCreateSession, handlePing, handleReplaceSession, handleUpdateSession } from '@/lib/radar/api';
import { RadarHub, type RadarHubLimits } from '@/lib/radar/hub';
import { quotaKey, SessionRateLimiter } from '@/lib/radar/rate-limit';
import { readSessionSecrets } from '@/lib/radar/session-cookie';
import type { CtSource, SourceKind } from '@/lib/radar/source/ct-source';
import type { RejectBody, WatchlistEntry } from '@/types/radar';

/**
 * Límites de capacidad (cert-radar, tarea 20, parte 1; Requirements 10.11 a 10.16): máximo de sesiones
 * y de configuraciones, sesiones sin señal, `replace` y cupo de creación por IP. Los relojes son simulados.
 */

const START = Date.UTC(2026, 11, 13, 12, 0, 0);
const ORIGIN = 'http://localhost:3000';

class IdleSource implements CtSource {
  constructor(readonly kind: SourceKind) {}
  start() {}
  stop() {}
}

let hubs: RadarHub[];
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  hubs = [];
});
afterEach(() => {
  for (const hub of hubs) hub.shutdown();
  vi.useRealTimers();
});

const makeHub = (limits: Partial<RadarHubLimits> = {}) => {
  const hub = new RadarHub({ now: () => Date.now(), createSource: (kind) => new IdleSource(kind), log: () => {}, liveAvailable: false, limits });
  hubs.push(hub);
  return hub;
};

const list = (brand: string): WatchlistEntry[] => [{ brand, officials: [`${brand}.example`] }];
const bodyOf = (watchlist: WatchlistEntry[] = list('uno'), threshold = 70) => ({ watchlist, myDomains: [], threshold, savedMode: null, search: null });

const post = (hub: RadarHub, body: unknown = bodyOf(), headers: Record<string, string> = {}) =>
  handleCreateSession(new Request(`${ORIGIN}/api/radar/session`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), hub);
const replace = (hub: RadarHub, oldId: string, cookie: string | null, body: unknown = bodyOf(), headers: Record<string, string> = {}) =>
  handleReplaceSession(
    new Request(`${ORIGIN}/api/radar/session/${oldId}/replace`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body) }),
    oldId,
    hub,
  );
const put = (hub: RadarHub, id: string, cookie: string, value: unknown) =>
  handleUpdateSession(new Request(`${ORIGIN}/api/radar/session/${id}`, { method: 'PUT', headers: { cookie }, body: JSON.stringify(value) }), id, hub);

/** Crea una sesión y devuelve su identificador y su cookie. */
async function open(hub: RadarHub, watchlist: WatchlistEntry[] = list('uno'), headers: Record<string, string> = {}) {
  const res = await post(hub, bodyOf(watchlist), headers);
  expect(res.status).toBe(201);
  const { sessionId } = (await res.json()) as { sessionId: string };
  const secret = /^cgm_radar=([^;]+)/.exec(res.headers.get('set-cookie')!)![1];
  // Con el stream conectado, la sesión no se descarta a los 10 s por no tenerlo.
  hub.attach(sessionId, () => {});
  return { id: sessionId, cookie: `cgm_radar=${secret}` };
}
const reject = async (res: Response) => ({ status: res.status, retryAfter: res.headers.get('retry-after'), body: (await res.json()) as RejectBody });

describe('cert-radar Requirement 10.11: máximo de sesiones', () => {
  it('Req 10.11: el valor por defecto es 10, y se puede cambiar con RADAR_MAX_SESSIONS sin tocar el código', () => {
    expect(RADAR_ENV_DEFAULTS.RADAR_MAX_SESSIONS).toBe(10);
    expect(readRadarEnvLimits({ RADAR_MAX_SESSIONS: '25' }).RADAR_MAX_SESSIONS).toBe(25);
    expect(readRadarEnvLimits({ RADAR_MAX_SESSIONS: 'muchas' }).RADAR_MAX_SESSIONS).toBe(10);
  });

  it('Req 10.11: la sesión que pasa del máximo recibe 429 con "max_sessions" y no se abre', async () => {
    const hub = makeHub({ maxSessions: 3 });
    for (let i = 0; i < 3; i++) await open(hub);
    const res = await post(hub);
    expect(await reject(res)).toEqual({ status: 429, retryAfter: null, body: { reason: 'max_sessions' } });
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(hub.stats().sessions).toBe(3);
  });

  it('Req 10.11: al cerrarse una sesión, queda lugar para otra', async () => {
    const hub = makeHub({ maxSessions: 1 });
    const a = await open(hub);
    expect((await post(hub)).status).toBe(429);
    hub.closeSession(a.id);
    expect((await post(hub)).status).toBe(201);
  });
});

describe('cert-radar Requirements 10.12 y 10.13: máximo de configuraciones', () => {
  it('Req 10.12: el valor por defecto es 10, igual que el de sesiones', () => {
    expect(RADAR_ENV_DEFAULTS.RADAR_MAX_GROUPS).toBe(10);
    expect(readRadarEnvLimits({ RADAR_MAX_GROUPS: '4' }).RADAR_MAX_GROUPS).toBe(4);
  });

  it('Req 10.12: una configuración nueva por encima del máximo recibe 429 con "max_groups"; una que ya existe, se acepta', async () => {
    const hub = makeHub({ maxGroups: 2 });
    await open(hub, list('uno'));
    await open(hub, list('dos'));
    const res = await post(hub, bodyOf(list('tres')));
    expect(await reject(res)).toEqual({ status: 429, retryAfter: null, body: { reason: 'max_groups', initialAvailable: false } });
    expect(hub.stats().sessions).toBe(2);
    // La misma configuración no agrega trabajo.
    expect((await post(hub, bodyOf(list('uno')))).status).toBe(201);
    expect(hub.groupCount).toBe(2);
  });

  it('Req 10.12: las marcas en otro orden, o con otros Dominios oficiales, son otra configuración', async () => {
    const hub = makeHub({ maxGroups: 1 });
    await open(hub, [{ brand: 'uno', officials: [] }, { brand: 'dos', officials: [] }]);
    expect((await post(hub, bodyOf([{ brand: 'dos', officials: [] }, { brand: 'uno', officials: [] }]))).status).toBe(429);
    expect((await post(hub, bodyOf([{ brand: 'uno', officials: ['uno.example'] }, { brand: 'dos', officials: [] }]))).status).toBe(429);
    expect((await post(hub, bodyOf([{ brand: 'uno', officials: [] }, { brand: 'dos', officials: [] }]))).status).toBe(201);
  });

  it('Req 10.12: el umbral no forma una configuración: otro umbral nunca se rechaza por los grupos', async () => {
    const hub = makeHub({ maxGroups: 1 });
    await open(hub, list('uno'));
    expect((await post(hub, bodyOf(list('uno'), 95))).status).toBe(201);
    expect(hub.groupCount).toBe(1);
    const a = await open(hub, list('uno'));
    expect((await put(hub, a.id, a.cookie, { threshold: 50 })).status).toBe(204);
    expect(hub.groupCount).toBe(1);
  });

  it('Req 10.12: una Lista de vigilancia vacía no hace trabajo de detección, así que no cuenta como configuración', async () => {
    const hub = makeHub({ maxGroups: 1 });
    await open(hub, list('uno'));
    expect((await post(hub, bodyOf([]))).status).toBe(201);
    expect(hub.groupCount).toBe(1);
  });

  it('Req 10.12: "initialAvailable" dice si la configuración inicial ya está en uso, para ofrecer "Usar la lista inicial"', async () => {
    const hub = makeHub({ maxGroups: 2 });
    await open(hub, list('uno'));
    await open(hub, [...INITIAL_WATCHLIST]);
    const res = await reject(await post(hub, bodyOf(list('tres'))));
    expect(res.body).toEqual({ reason: 'max_groups', initialAvailable: true });
    // Y la lista inicial, que ya está en uso, sí se acepta.
    expect((await post(hub, bodyOf([...INITIAL_WATCHLIST]))).status).toBe(201);
  });

  it('Req 10.13: con los grupos llenos, un PUT con una lista nueva responde 429 y la sesión conserva la anterior', async () => {
    const hub = makeHub({ maxGroups: 2 });
    const a = await open(hub, list('uno'));
    await open(hub, list('dos'));
    await open(hub, list('uno'));
    const res = await put(hub, a.id, a.cookie, { watchlist: list('tres') });
    expect(await reject(res)).toEqual({ status: 429, retryAfter: null, body: { reason: 'max_groups', initialAvailable: false } });
    expect(hub.getSession(a.id)!.config.watchlist).toEqual(list('uno'));
    expect(hub.groupCount).toBe(2);
  });

  it('Req 10.13: un PUT rechazado no cambia nada más de la sesión', async () => {
    const hub = makeHub({ maxGroups: 1 });
    const a = await open(hub, list('uno'));
    await open(hub, list('uno'));
    const res = await put(hub, a.id, a.cookie, { watchlist: list('tres'), threshold: 90 });
    expect(res.status).toBe(429);
    expect(hub.getSession(a.id)!.config.threshold).toBe(70);
  });

  it('Req 10.13: un PUT con una configuración que ya existe se acepta, aunque los grupos estén llenos', async () => {
    const hub = makeHub({ maxGroups: 2 });
    const a = await open(hub, list('uno'));
    const b = await open(hub, list('dos'));
    await open(hub, list('dos'));
    expect(hub.groupCount).toBe(2);
    // `b` comparte su grupo con otra sesión: una lista nueva sí agregaría una configuración, y se rechaza.
    expect((await put(hub, b.id, b.cookie, { watchlist: list('cuatro') })).status).toBe(429);
    // Pasar a una configuración que ya existe no agrega trabajo.
    expect((await put(hub, a.id, a.cookie, { watchlist: list('dos') })).status).toBe(204);
    expect(hub.groupCount).toBe(1);
  });
  it('Req 10.13: la única sesión de su grupo puede cambiar a una lista nueva aunque los grupos estén llenos', async () => {
    const hub = makeHub({ maxGroups: 2 });
    const a = await open(hub, list('uno'));
    await open(hub, list('dos'));
    expect(hub.groupCount).toBe(2);
    expect((await put(hub, a.id, a.cookie, { watchlist: list('cinco') })).status).toBe(204);
    expect(hub.getSession(a.id)!.config.watchlist).toEqual(list('cinco'));
    expect(hub.groupCount).toBe(2);
  });

  it('Req 10.12: al cerrarse la última sesión de un grupo, ese grupo queda libre', async () => {
    const hub = makeHub({ maxGroups: 1 });
    const a = await open(hub, list('uno'));
    expect((await post(hub, bodyOf(list('dos')))).status).toBe(429);
    hub.closeSession(a.id);
    expect((await post(hub, bodyOf(list('dos')))).status).toBe(201);
  });
});

describe('cert-radar Requirement 10.14: sesiones sin señal', () => {
  const alive = (hub: RadarHub, id: string) => hub.getSession(id) !== undefined;

  it('Req 10.14: una sesión sin ping ni peticiones se conserva a los 59 segundos y se descarta a los 60', async () => {
    const hub = makeHub();
    const a = await open(hub);
    vi.advanceTimersByTime(RADAR_SESSION_TTL_MS - 1000);
    expect(alive(hub, a.id)).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(alive(hub, a.id)).toBe(false);
    expect(hub.stats().sessions).toBe(0);
    expect(hub.groupCount).toBe(0);
  });

  it('Req 10.14: el ping, y cualquier otra petición de la sesión, renuevan el plazo', async () => {
    const hub = makeHub();
    const a = await open(hub);
    const b = await open(hub);
    vi.advanceTimersByTime(50_000);
    const ping = await handlePing(new Request(`${ORIGIN}/api/radar/session/${a.id}/ping`, { method: 'POST', headers: { cookie: a.cookie } }), a.id, hub);
    expect(ping.status).toBe(204);
    expect((await put(hub, b.id, b.cookie, { threshold: 60 })).status).toBe(204);
    vi.advanceTimersByTime(50_000);
    expect(alive(hub, a.id) && alive(hub, b.id)).toBe(true);
    vi.advanceTimersByTime(20_000);
    expect(alive(hub, a.id) || alive(hub, b.id)).toBe(false);
  });

  it('Req 10.14: una petición sin la cookie correcta no cuenta como señal de vida', async () => {
    const hub = makeHub();
    const a = await open(hub);
    vi.advanceTimersByTime(50_000);
    const bad = await handlePing(new Request(`${ORIGIN}/api/radar/session/${a.id}/ping`, { method: 'POST', headers: { cookie: 'cgm_radar=otro' } }), a.id, hub);
    expect(bad.status).toBe(404);
    vi.advanceTimersByTime(10_000);
    expect(alive(hub, a.id)).toBe(false);
  });

  it('Req 10.14 y 10.11: descartar una sesión libera su lugar del máximo', async () => {
    const hub = makeHub({ maxSessions: 1 });
    await open(hub);
    expect((await post(hub)).status).toBe(429);
    vi.advanceTimersByTime(RADAR_SESSION_TTL_MS);
    expect((await post(hub)).status).toBe(201);
  });

  it('Req 10.14: la limpieza corre cada 10 segundos, así que una sesión se descarta como mucho 10 s después de cumplirse el minuto', async () => {
    const hub = makeHub();
    const a = await open(hub); // la limpieza arranca aquí: corre a los 10, 20, 30… segundos
    vi.advanceTimersByTime(5000);
    const b = await open(hub);
    vi.advanceTimersByTime(55_000);
    // A los 60 s: la sesión A cumplió su minuto y se descarta; B lleva 55 s sin señal y todavía no.
    expect(alive(hub, a.id)).toBe(false);
    expect(alive(hub, b.id)).toBe(true);
    vi.advanceTimersByTime(5000);
    // A los 65 s, B cumplió su minuto, pero la limpieza todavía no corrió.
    expect(alive(hub, b.id)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(alive(hub, b.id)).toBe(false);
  });
});
describe('cert-radar Requirement 10.15: replace', () => {
  it('Req 10.15: con el secreto correcto, descarta la sesión anterior antes de abrir la nueva y borra su cookie', async () => {
    const hub = makeHub();
    const a = await open(hub);
    const res = await replace(hub, a.id, a.cookie);
    expect(res.status).toBe(201);
    const { sessionId } = (await res.json()) as { sessionId: string };
    expect(sessionId).not.toBe(a.id);
    expect(hub.getSession(a.id)).toBeUndefined();
    expect(hub.getSession(sessionId)).toBeDefined();
    expect(hub.stats().sessions).toBe(1);
    const cookies = res.headers.get('set-cookie')!;
    expect(cookies).toContain(`Path=/api/radar/session/${sessionId}`);
    expect(cookies).toContain(`Path=/api/radar/session/${a.id}; Max-Age=0`);
  });

  it('Req 10.15: sin el secreto, o con otro, no descarta nada: conocer solo el sessionId público no alcanza', async () => {
    const hub = makeHub();
    const a = await open(hub);
    for (const cookie of [null, 'cgm_radar=otro']) {
      const res = await replace(hub, a.id, cookie);
      expect(res.status).toBe(201);
    }
    expect(hub.getSession(a.id)).toBeDefined();
    expect(hub.stats().sessions).toBe(3);
  });

  it('Req 10.15: si la sesión anterior ya no existe, simplemente crea la nueva', async () => {
    const hub = makeHub();
    const res = await replace(hub, 'ya-no-existe', 'cgm_radar=x');
    expect(res.status).toBe(201);
    expect(hub.stats().sessions).toBe(1);
  });

  it('Req 10.15 y 10.11: una pestaña que reconecta no ocupa dos lugares: con el máximo lleno, replace descarta la suya y entra', async () => {
    const hub = makeHub({ maxSessions: 2 });
    const a = await open(hub);
    await open(hub);
    expect((await post(hub)).status).toBe(429);
    expect((await replace(hub, a.id, a.cookie)).status).toBe(201);
    expect(hub.stats().sessions).toBe(2);
  });

  it('Req 10.15: replace también respeta el máximo cuando la sesión anterior no era de esa pestaña', async () => {
    const hub = makeHub({ maxSessions: 1 });
    await open(hub);
    const res = await replace(hub, 'otra-pestana', null);
    expect(res.status).toBe(429);
  });

  it('Req 10.15: el secreto se lee de la cookie: solo se aceptan los valores de cgm_radar', () => {
    expect(readSessionSecrets('a=1; cgm_radar=abc; b=2')).toEqual(['abc']);
  });
});

describe('cert-radar Requirement 10.16: cupo de creación de sesiones por IP', () => {
  it('Req 10.16: el valor por defecto es 6 por minuto, y se puede cambiar con RADAR_SESSIONS_PER_IP_PER_MIN', () => {
    expect(RADAR_ENV_DEFAULTS.RADAR_SESSIONS_PER_IP_PER_MIN).toBe(6);
    expect(readRadarEnvLimits({ RADAR_SESSIONS_PER_IP_PER_MIN: '1000' }).RADAR_SESSIONS_PER_IP_PER_MIN).toBe(1000);
  });

  it('Req 10.16: el séptimo intento de un minuto recibe 429 con "rate_limited", los segundos que faltan y Retry-After', async () => {
    const hub = makeHub({ maxSessions: 100, maxGroups: 100 });
    for (let i = 0; i < 6; i++) {
      await open(hub);
      vi.advanceTimersByTime(5000);
    }
    // El primero se hizo hace 30 s: faltan 30 s para que salga de la ventana.
    expect(await reject(await post(hub))).toEqual({ status: 429, retryAfter: '30', body: { reason: 'rate_limited', retryAfterS: 30 } });
    vi.advanceTimersByTime(29_000);
    expect((await post(hub)).status).toBe(429);
    vi.advanceTimersByTime(1000);
    expect((await post(hub)).status).toBe(201);
  });

  it('Req 10.16: las peticiones rechazadas no gastan cupo: un 400, un 413 o un 429 por el máximo de sesiones no cuentan', async () => {
    const hub = makeHub({ maxSessions: 1, sessionsPerIpPerMin: 2 });
    const a = await open(hub); // 1 de 2
    expect((await post(hub, { watchlist: 'no' })).status).toBe(400);
    expect((await post(hub, bodyOf([{ brand: 'con espacios!', officials: [] }]))).status).toBe(400);
    expect((await post(hub, bodyOf(), { 'content-length': '999999' })).status).toBe(413);
    expect((await post(hub)).status).toBe(429); // máximo de sesiones
    hub.closeSession(a.id);
    // Sigue quedando 1 de cupo: esta entra...
    const b = await open(hub); // 2 de 2
    hub.closeSession(b.id);
    // ...y ahora sí está lleno, aunque haya lugar para otra sesión.
    expect(await reject(await post(hub))).toMatchObject({ status: 429, body: { reason: 'rate_limited' } });
  });
  it('Req 10.16: sin proxy, todas las peticiones comparten un solo cupo, sin importar X-Forwarded-For', async () => {
    const hub = makeHub({ maxSessions: 100, maxGroups: 100, sessionsPerIpPerMin: 2 });
    await open(hub, list('uno'), { 'x-forwarded-for': '1.1.1.1' });
    await open(hub, list('uno'), { 'x-forwarded-for': '2.2.2.2' });
    expect((await post(hub, bodyOf(), { 'x-forwarded-for': '3.3.3.3' })).status).toBe(429);
  });

  it('Req 10.16: con RADAR_TRUST_PROXY, cada IP tiene su cupo, y se usa la última dirección de X-Forwarded-For', async () => {
    const hub = makeHub({ maxSessions: 100, maxGroups: 100, sessionsPerIpPerMin: 1, trustProxy: true });
    // La primera dirección puede ser inventada por el cliente; la última la agregó el balanceador.
    await open(hub, list('uno'), { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' });
    expect((await post(hub, bodyOf(), { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })).status).toBe(429);
    expect((await post(hub, bodyOf(), { 'x-forwarded-for': '10.0.0.2' })).status).toBe(201);
  });

  it('Req 10.16: replace también cuenta, y también recibe el 429', async () => {
    const hub = makeHub({ maxSessions: 100, sessionsPerIpPerMin: 1 });
    const a = await open(hub);
    expect(await reject(await replace(hub, a.id, a.cookie))).toMatchObject({ status: 429, body: { reason: 'rate_limited' } });
    // Y el 429 no descartó la sesión anterior.
    expect(hub.getSession(a.id)).toBeDefined();
  });
});

describe('cert-radar Requirement 10.16: ventana deslizante y clave de la IP', () => {
  it('Req 10.16: la ventana es deslizante: cada anotación sale del cupo un minuto después de hacerse', () => {
    let now = START;
    const limiter = new SessionRateLimiter(2, () => now);
    limiter.record('a');
    now += 20_000;
    limiter.record('a');
    expect(limiter.check('a')).toEqual({ ok: false, retryAfterS: 40 });
    now += 39_999;
    expect(limiter.check('a')).toEqual({ ok: false, retryAfterS: 1 });
    now += 1;
    expect(limiter.check('a')).toEqual({ ok: true });
    expect(limiter.check('otra')).toEqual({ ok: true });
  });

  it('Req 10.16: consultar el cupo no lo gasta', () => {
    const limiter = new SessionRateLimiter(1, () => START);
    for (let i = 0; i < 10; i++) expect(limiter.check('a')).toEqual({ ok: true });
    limiter.record('a');
    expect(limiter.check('a').ok).toBe(false);
  });

  it('Req 10.16: sweep() quita las claves sin anotaciones recientes', () => {
    let now = START;
    const limiter = new SessionRateLimiter(5, () => now);
    limiter.record('a');
    limiter.record('b');
    expect(limiter.size).toBe(2);
    now += 30_000;
    limiter.record('b');
    now += 31_000;
    limiter.sweep();
    expect(limiter.size).toBe(1);
  });

  it('Req 10.16: quotaKey usa la última dirección con proxy, y una sola clave sin proxy', () => {
    const h = (value?: string) => new Headers(value ? { 'x-forwarded-for': value } : {});
    expect(quotaKey(h('1.1.1.1, 2.2.2.2'), false)).toBe('local');
    expect(quotaKey(h('1.1.1.1, 2.2.2.2'), true)).toBe('2.2.2.2');
    expect(quotaKey(h(' 3.3.3.3 '), true)).toBe('3.3.3.3');
    expect(quotaKey(h(), true)).toBe('unknown');
    expect(quotaKey(h('x'.repeat(100)), true)).toBe('unknown');
  });

  it('Req 10.16: RADAR_TRUST_PROXY solo vale con "true"', () => {
    expect(readRadarTrustProxy({ RADAR_TRUST_PROXY: 'true' })).toBe(true);
    expect(readRadarTrustProxy({ RADAR_TRUST_PROXY: ' TRUE ' })).toBe(true);
    expect(readRadarTrustProxy({ RADAR_TRUST_PROXY: '1' })).toBe(false);
    expect(readRadarTrustProxy({})).toBe(false);
  });
});
