import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptSuggestions, addFlower, editOfficials, removeFlower, suggestOfficials } from '@/lib/client/radar-flowers';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { normalizeBrand, normalizeOfficial } from '@/lib/radar-shared/watchlist';
import { handleCreateSession, handleUpdateSession } from '@/lib/radar/api';
import { RadarHub } from '@/lib/radar/hub';
import type { RadarOutgoing } from '@/lib/radar/session';
import { nextEventId, type CtSource, type SourceHandlers } from '@/lib/radar/source/ct-source';
import { parseStoredThreshold, parseStoredWatchlist } from '@/lib/storage/radar-store';
import type { WatchlistEntry } from '@/types/radar';

const n = { normalizeBrand, normalizeOfficial };

describe('cert-radar Requirements 6.6 y 7.3: lectura de lo guardado, con datos dañados', () => {
  it('Req 6.6: una lista guardada se lee con sus Dominios oficiales', () => {
    const saved: WatchlistEntry[] = [{ brand: 'bancoejemplo', officials: ['bancoejemplo.example'] }];
    expect(parseStoredWatchlist(JSON.stringify(saved))).toEqual(saved);
  });

  it('Req 6.1: si lo guardado no es una lista, se usa la Lista de vigilancia inicial', () => {
    expect(parseStoredWatchlist('{"brand":"x"}')).toEqual([...INITIAL_WATCHLIST]);
    expect(parseStoredWatchlist('null')).toEqual([...INITIAL_WATCHLIST]);
  });

  it('Req 6.11: una lista vacía guardada sigue vacía', () => {
    expect(parseStoredWatchlist('[]')).toEqual([]);
  });

  it('Req 6.3 a 6.5: se descartan las marcas inválidas, repetidas o con dominios dañados, y nunca pasa de 50', () => {
    const raw = JSON.stringify([
      { brand: 'paypal', officials: ['paypal.com', 42, 'no válido'] },
      { brand: 'Con Espacios', officials: [] },
      { brand: 'paypal', officials: [] },
      { brand: 'ok', officials: [] },
      'texto',
      { brand: 'banco', officials: 'banco.com' },
    ]);
    expect(parseStoredWatchlist(raw)).toEqual([{ brand: 'paypal', officials: ['paypal.com'] }]);
    const many = Array.from({ length: 60 }, (_, i) => ({ brand: `marca${i}`, officials: [] }));
    expect(parseStoredWatchlist(JSON.stringify(many))).toHaveLength(50);
  });

  it.each([
    ['70', 70],
    ['55', 55],
    ['95', 95],
    ['49', 70],
    ['100', 70],
    ['72', 70],
    ['"80"', 70],
    ['null', 70],
  ])('Req 7.3: el umbral guardado %s se lee como %i', (raw, expected) => {
    expect(parseStoredThreshold(raw)).toBe(expected);
  });
});

describe('cert-radar Requirements 6.2 a 6.10: panel "Flores protegidas"', () => {
  it('Req 6.2, 6.3 y 6.8: agrega una marca normalizada, con sus Dominios oficiales como Dominio registrado', () => {
    const r = addFlower([], '  Banco Peñalolén ', 'www.bancopenalolen.cl, https://app.bancopenalolen.cl/login', n);
    expect(r).toEqual({ ok: true, brand: 'bancopenalolen', list: [{ brand: 'bancopenalolen', officials: ['bancopenalolen.cl'] }] });
  });

  it('Req 6.8: sin Dominios oficiales, ninguno se trata como oficial', () => {
    expect(addFlower([], 'banco', '', n)).toMatchObject({ ok: true, list: [{ brand: 'banco', officials: [] }] });
  });

  it('Req 6.3: rechaza caracteres no permitidos y largos fuera de 3 a 30', () => {
    expect(addFlower([], 'banco!', '', n)).toEqual({ ok: false, error: { code: 'chars' } });
    expect(addFlower([], 'ab', '', n)).toEqual({ ok: false, error: { code: 'length' } });
  });

  it('Req 6.4: avisa si la marca ya está y no la duplica', () => {
    expect(addFlower(INITIAL_WATCHLIST, 'PayPal', '', n)).toEqual({ ok: false, error: { code: 'duplicate', brand: 'paypal' } });
  });

  it('Req 6.5: con 50 marcas no se puede agregar otra', () => {
    const fifty = Array.from({ length: 50 }, (_, i) => ({ brand: `marca${i}`, officials: [] }));
    expect(addFlower(fifty, 'otra', '', n)).toEqual({ ok: false, error: { code: 'limit' } });
  });

  it('Req 6.8: rechaza un Dominio oficial inválido y más de 20', () => {
    expect(addFlower([], 'banco', 'banco.com, no es dominio', n)).toEqual({ ok: false, error: { code: 'official', domain: 'no' } });
    const many = Array.from({ length: 21 }, (_, i) => `d${i}.example`).join('\n');
    expect(addFlower([], 'banco', many, n)).toEqual({ ok: false, error: { code: 'officials_limit' } });
  });

  it('Req 6.9: se editan los Dominios oficiales, también de una marca inicial; quitar una marca la saca de la lista', () => {
    const edited = editOfficials(INITIAL_WATCHLIST, 'netflix', 'netflix.com\nnflxvideo.net', n);
    expect(edited.ok && edited.list.find((e) => e.brand === 'netflix')!.officials).toEqual(['netflix.com', 'nflxvideo.net']);
    expect(removeFlower(INITIAL_WATCHLIST, 'apple').map((e) => e.brand)).not.toContain('apple');
  });

  it('Req 6.10: sugiere los dominios de Mi lista que contienen la marca, sin marcarlos solos', () => {
    const entry = { brand: 'banco', officials: [] };
    const myDomains = ['www.banco-central.example', 'otro.example', 'app.banco-central.example:8443', 'mibanco.example'];
    const suggested = suggestOfficials(entry, myDomains, n);
    expect(suggested).toEqual(['banco-central.example', 'mibanco.example']);
    const list = [entry];
    expect(list[0].officials).toEqual([]);
    expect(acceptSuggestions(list, 'banco', suggested)[0].officials).toEqual(['banco-central.example', 'mibanco.example']);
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
  emit(domain: string) {
    this.handlers?.onEvent({ id: nextEventId(), receivedAt: new Date().toISOString(), domains: [domain], domainsOmitted: 0, issuer: 'R10', notBefore: null, notAfter: null, logName: null });
  }
}

describe('cert-radar Requirements 6.7, 7.3 y 10.10: PUT de la Lista de vigilancia y del umbral', () => {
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
    const body = { watchlist: [{ brand: 'paypal', officials: ['paypal.com'] }], myDomains: ['mi-sitio.example'], threshold: 70, savedMode: null, search: null };
    const res = await handleCreateSession(new Request('http://localhost/api/radar/session', { method: 'POST', body: JSON.stringify(body) }), hub);
    const { sessionId } = (await res.json()) as { sessionId: string };
    const cookie = `cgm_radar=${/^cgm_radar=([^;]+)/.exec(res.headers.get('set-cookie')!)![1]}`;
    const messages: RadarOutgoing[] = [];
    hub.attach(sessionId, (m) => messages.push(m));
    const brands = () => messages.flatMap((m) => (m.kind === 'event' && m.event === 'finding' && m.data.kind === 'suspicious' ? [m.data.brand] : []));
    const put = (value: unknown) => handleUpdateSession(new Request(`http://localhost/api/radar/session/${sessionId}`, { method: 'PUT', headers: { cookie }, body: JSON.stringify(value) }), sessionId, hub);
    return { sessionId, brands, put };
  }

  it('Req 6.7: la lista nueva se aplica a los Eventos que llegan desde ese momento', async () => {
    const s = await create();
    source.emit('paypa1-login.example');
    expect((await s.put({ watchlist: [{ brand: 'BancoEjemplo', officials: ['www.bancoejemplo.example'] }] })).status).toBe(204);
    expect(hub.getSession(s.sessionId)!.config.watchlist).toEqual([{ brand: 'bancoejemplo', officials: ['bancoejemplo.example'] }]);
    source.emit('paypa1-login.example');
    source.emit('bancoejemp1o-login.example');
    source.emit('bancoejemplo.example');
    expect(s.brands()).toEqual(['paypal', 'bancoejemplo']);
  });

  it('Req 6.11: con la lista vacía no se buscan imitaciones', async () => {
    const s = await create();
    expect((await s.put({ watchlist: [] })).status).toBe(204);
    source.emit('paypa1-login.example');
    expect(s.brands()).toEqual([]);
  });

  it('Req 7.3: el umbral nuevo se aplica desde ese momento', async () => {
    const s = await create();
    expect((await s.put({ threshold: 80 })).status).toBe(204);
    source.emit('paypal-login.example'); // 75
    expect(s.brands()).toEqual([]);
    expect((await s.put({ threshold: 75 })).status).toBe(204);
    source.emit('paypal-login.example');
    expect(s.brands()).toEqual(['paypal']);
  });

  it('Req 10.10: una lista o un umbral inválidos dan 400 y la sesión no cambia', async () => {
    const s = await create();
    expect((await s.put({ watchlist: [{ brand: 'con espacios!', officials: [] }] })).status).toBe(400);
    expect((await s.put({ threshold: 72 })).status).toBe(400);
    expect((await s.put({ watchlist: [{ brand: 'banco', officials: [] }], myDomains: ['no válido'] })).status).toBe(400);
    const session = hub.getSession(s.sessionId)!;
    expect(session.config.watchlist).toEqual([{ brand: 'paypal', officials: ['paypal.com'] }]);
    expect(session.config.threshold).toBe(70);
  });
});
