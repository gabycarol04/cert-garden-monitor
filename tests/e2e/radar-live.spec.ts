import { expect, test, type Page, type Route } from '@playwright/test';

// cert-radar, tarea 19.2: modo por sesión, estado de la Fuente CT en vivo y ofrecimientos.
//
// El servidor de pruebas corre siempre en Modo demo y sin Fuente CT (Req 2.5), así que aquí se simula
// un servidor con Fuente CT: las peticiones (`POST`, `PUT`, ping, `DELETE`) se responden con
// `page.route` y el stream SSE se reemplaza por un `EventSource` falso que la prueba controla y que
// nunca se cierra solo. Así el estado de la pantalla es estable y se puede probar cada mensaje.

type Mode = 'live' | 'demo';
type Source = { state: 'live' } | { state: 'reconnecting'; attempt: number } | { state: 'unavailable'; since: string } | null;

/** Un servidor simulado: lo que sabe de la sesión y lo que le llegó. */
interface FakeServer {
  mode: Mode;
  sourceStatus: Source;
  lastLiveEventAt: string | null;
  posts: Record<string, unknown>[];
  puts: Record<string, unknown>[];
}

type FakeWindow = Window & { __radarSources: unknown[]; __emit(type: string, data: unknown): boolean; __fail(): void };

/** Reemplaza `EventSource` en el navegador por uno que la prueba maneja con `__emit` y `__fail`. */
const FAKE_EVENT_SOURCE = `
  window.__radarSources = [];
  class FakeEventSource {
    constructor(url) { this.url = url; this.listeners = {}; this.onerror = null; this.closed = false; window.__radarSources.push(this); }
    addEventListener(type, listener) { (this.listeners[type] = this.listeners[type] || []).push(listener); }
    close() { this.closed = true; }
  }
  const current = () => window.__radarSources.filter((s) => !s.closed).at(-1);
  window.EventSource = FakeEventSource;
  window.__emit = (type, data) => {
    const source = current();
    if (!source) return false;
    for (const listener of source.listeners[type] || []) listener({ data: JSON.stringify(data) });
    return true;
  };
  window.__fail = () => { const source = current(); if (source && source.onerror) source.onerror(new Event('error')); };
`;

const emit = (page: Page, type: string, data: unknown) => page.evaluate(([t, d]) => (window as unknown as FakeWindow).__emit(t as string, d), [type, data] as const);
const fail = (page: Page) => page.evaluate(() => (window as unknown as FakeWindow).__fail());
const waitForStream = (page: Page, count = 1) => page.waitForFunction((n) => (window as unknown as FakeWindow).__radarSources.length >= n, count);

const readyMessage = (s: FakeServer) => ({ mode: s.mode, liveAvailable: true, sourceStatus: s.sourceStatus, lastLiveEventAt: s.lastLiveEventAt });
const statusMessage = (s: FakeServer) => ({ mode: s.mode, sourceStatus: s.sourceStatus, lastLiveEventAt: s.lastLiveEventAt, degraded: 0 });

/** Responde como un servidor con Fuente CT. El `PUT { mode }` cambia el modo y manda el `status`, como el real. */
async function fakeServer(page: Page, initial: Partial<FakeServer> = {}): Promise<FakeServer> {
  const server: FakeServer = { mode: 'live', sourceStatus: { state: 'live' }, lastLiveEventAt: null, posts: [], puts: [], ...initial };
  await page.addInitScript(FAKE_EVENT_SOURCE);
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
  await page.route('**/api/radar/session/fake/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/radar/session/fake', async (route) => {
    const request = route.request();
    await route.fulfill({ status: 204 });
    if (request.method() !== 'PUT') return;
    const body = request.postDataJSON() as { mode?: Mode };
    server.puts.push(body);
    if (body.mode) {
      server.mode = body.mode;
      await emit(page, 'status', statusMessage(server));
    }
  });
  const create = (route: Route) => {
    const body = route.request().postDataJSON() as { savedMode: Mode | null };
    server.posts.push(body);
    // Igual que el servidor real: el modo guardado, o "En vivo" si nunca se eligió (Req 2.9).
    server.mode = body.savedMode ?? 'live';
    return route.fulfill({ status: 201, json: { sessionId: 'fake', mode: server.mode, liveAvailable: true } });
  };
  await page.route('**/api/radar/session', create);
  // Reconectar tras perder la sesión usa la ruta "replace" (Req 10.x): crea una sesión igual que el POST normal.
  await page.route('**/api/radar/session/fake/replace', create);
  return server;
}

/** Abre el Radar y manda el `ready` que mandaría el servidor. */
async function openRadar(page: Page, server: FakeServer) {
  await page.goto('/radar');
  await waitForStream(page);
  await emit(page, 'ready', readyMessage(server));
}

const selector = (page: Page) => page.getByRole('group', { name: 'Modo del radar' });
const liveRadio = (page: Page) => selector(page).getByRole('radio', { name: 'En vivo' });
const demoRadio = (page: Page) => selector(page).getByRole('radio', { name: 'Invernadero (modo demo)' });
const liveLabel = (page: Page) => page.getByTestId('radar-live-label');
const demoLabel = (page: Page) => page.getByTestId('radar-mode-label');
const reconnectingLabel = (page: Page) => page.getByTestId('radar-reconnecting-label');
const storedMode = (page: Page) => page.evaluate(() => localStorage.getItem('cgm.radar.mode'));
const sample = (id: string, domain: string) => ({ id, receivedAt: new Date().toISOString(), primaryDomain: domain, extraCount: 0, issuer: 'R3' });

test.describe('cert-radar Requirements 1.5 y 2.8: estado de la fuente y selector de modo', () => {
  test('Req 1.5: en vivo, el estado dice "En vivo" y no aparece la etiqueta del Invernadero', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await expect(liveLabel(page)).toHaveText('En vivo');
    await expect(demoLabel(page)).toHaveCount(0);
    await expect(page.getByText(/No hay una fuente de Certificate Transparency configurada/)).toHaveCount(0);
  });

  test('Req 2.8: con Fuente CT, el selector muestra los dos modos con el actual elegido', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await expect(selector(page)).toBeVisible();
    await expect(liveRadio(page)).toBeChecked();
    await expect(demoRadio(page)).not.toBeChecked();
  });

  test('Req 2.8, 2.9 y 11.3: se cambia de modo con el teclado, el flujo del otro modo se quita y la elección se guarda', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await emit(page, 'sample', sample('s1', 'en-vivo.example'));
    const rows = page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem');
    await expect(rows).toHaveCount(1);
    await liveRadio(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(demoRadio(page)).toBeChecked();
    await expect.poll(() => server.puts).toEqual([{ mode: 'demo' }]);
    await expect(demoLabel(page)).toHaveText(/Invernadero \(modo demo\)/);
    await expect(liveLabel(page)).toHaveCount(0);
    // No se mezclan certificados reales con los grabados.
    await expect(rows).toHaveCount(0);
    expect(await storedMode(page)).toBe('"demo"');
  });

  test('Req 2.9: la primera vez no hay modo guardado; la próxima vez se abre en el que se eligió', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    expect(server.posts[0]).toMatchObject({ savedMode: null });
    expect(await storedMode(page)).toBeNull();
    await demoRadio(page).click();
    await expect(demoLabel(page)).toBeVisible();
    await page.reload();
    await waitForStream(page);
    expect(server.posts.at(-1)).toMatchObject({ savedMode: 'demo' });
    await emit(page, 'ready', readyMessage(server));
    await expect(demoLabel(page)).toBeVisible();
    await expect(demoRadio(page)).toBeChecked();
    await liveRadio(page).click();
    await expect(liveLabel(page)).toBeVisible();
    expect(await storedMode(page)).toBe('"live"');
  });

  test('Req 2.8: cambiar el modo en una pestaña no cambia las que ya estaban abiertas, ni siquiera al reconectarse', async ({ page, context }) => {
    const a = await fakeServer(page);
    await openRadar(page, a);
    const other = await context.newPage();
    const b = await fakeServer(other);
    await openRadar(other, b);
    await demoRadio(other).click();
    await expect(demoLabel(other)).toBeVisible();
    expect(await storedMode(other)).toBe('"demo"');
    // La pestaña A sigue en vivo y no mandó ningún cambio.
    await expect(liveLabel(page)).toBeVisible();
    await expect(liveRadio(page)).toBeChecked();
    expect(a.puts).toEqual([]);
    // Si A pierde la conexión, la sesión nueva sigue siendo "En vivo": no lee lo que guardó la otra pestaña.
    await fail(page);
    await waitForStream(page, 2);
    expect(a.posts.at(-1)).toMatchObject({ savedMode: 'live' });
  });

  test('Req 1.5: "Reconectando" y el Invernadero muestran la hora del último certificado real', async ({ page }) => {
    const server = await fakeServer(page, { sourceStatus: { state: 'reconnecting', attempt: 2 }, lastLiveEventAt: new Date().toISOString() });
    await openRadar(page, server);
    await expect(reconnectingLabel(page)).toHaveText('Reconectando');
    await expect(page.getByText(/^Último certificado real: \d{2}:\d{2}:\d{2}$/)).toBeVisible();
    await demoRadio(page).click();
    await expect(demoLabel(page)).toBeVisible();
    await expect(page.getByText(/^Último certificado real: \d{2}:\d{2}:\d{2}$/)).toBeVisible();
  });

  test('Req 1.5: la fuente que todavía no informó se muestra como "Conectando…"', async ({ page }) => {
    const server = await fakeServer(page, { sourceStatus: null });
    await openRadar(page, server);
    await expect(page.getByRole('status', { name: 'Estado de la conexión' })).toContainText('Conectando…');
    await emit(page, 'status', { ...statusMessage(server), sourceStatus: { state: 'live' } });
    await expect(liveLabel(page)).toBeVisible();
  });
});

test.describe('cert-radar Requirements 2.4 y 2.7: ofrecimientos, sin cambiar de modo solos', () => {
  const since = () => new Date(Date.now() - 31_000).toISOString();

  test('Req 2.4: con la fuente sin responder más de 30 segundos, ofrece el Modo demo y no cambia solo', async ({ page }) => {
    const server = await fakeServer(page, { sourceStatus: { state: 'unavailable', since: since() } });
    await openRadar(page, server);
    const offer = page.getByTestId('source-offer-to-demo');
    await expect(offer).toContainText('no responde desde hace más de 30 segundos');
    await expect(reconnectingLabel(page)).toBeVisible();
    // Sigue en vivo hasta que el usuario acepte.
    await expect(liveRadio(page)).toBeChecked();
    expect(server.puts).toEqual([]);
    await offer.getByRole('button', { name: 'Pasar al Invernadero' }).click();
    await expect.poll(() => server.puts).toEqual([{ mode: 'demo' }]);
    await expect(demoLabel(page)).toBeVisible();
    await expect(offer).toBeHidden();
    expect(await storedMode(page)).toBe('"demo"');
  });

  test('Req 2.4: mientras la fuente solo está reconectando, todavía no ofrece nada', async ({ page }) => {
    const server = await fakeServer(page, { sourceStatus: { state: 'reconnecting', attempt: 3 } });
    await openRadar(page, server);
    await expect(reconnectingLabel(page)).toBeVisible();
    await expect(page.getByTestId('source-offer-to-demo')).toHaveCount(0);
  });

  test('Req 2.7: si el usuario pasó al Modo demo y la fuente vuelve, sigue en el Invernadero y se le ofrece volver a "En vivo"', async ({ page }) => {
    const server = await fakeServer(page, { sourceStatus: { state: 'unavailable', since: since() } });
    await openRadar(page, server);
    await page.getByTestId('source-offer-to-demo').getByRole('button', { name: 'Pasar al Invernadero' }).click();
    await expect(demoLabel(page)).toBeVisible();
    // Mientras la fuente no vuelve, no hay nada que ofrecer.
    await expect(page.getByTestId('source-offer-to-live')).toHaveCount(0);
    // La fuente vuelve.
    server.sourceStatus = { state: 'live' };
    await emit(page, 'status', statusMessage(server));
    const offer = page.getByTestId('source-offer-to-live');
    await expect(offer).toContainText('ya volvió');
    // No cambia solo.
    await expect(demoLabel(page)).toBeVisible();
    await expect(demoRadio(page)).toBeChecked();
    expect(server.puts).toEqual([{ mode: 'demo' }]);
    await offer.getByRole('button', { name: 'Volver a En vivo' }).click();
    await expect.poll(() => server.puts.at(-1)).toEqual({ mode: 'live' });
    await expect(liveLabel(page)).toBeVisible();
    await expect(offer).toBeHidden();
    expect(await storedMode(page)).toBe('"live"');
  });

  test('Req 2.7: si el usuario eligió el Modo demo por su cuenta, con la fuente funcionando, no se le ofrece volver', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await demoRadio(page).click();
    await expect(demoLabel(page)).toBeVisible();
    await expect(page.getByTestId('source-offer-to-live')).toHaveCount(0);
    // El selector sigue disponible para volver cuando quiera.
    await expect(liveRadio(page)).toBeEnabled();
  });
});

test.describe('cert-radar Requirement 2.6 y 2.9: sin Fuente CT (el servidor real de pruebas)', () => {
  test('Req 2.6: no aparece el selector, el estado es el Invernadero y se explica cómo configurar una fuente', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
    await page.goto('/radar');
    await expect(demoLabel(page)).toHaveText(/Invernadero \(modo demo\)/);
    await expect(selector(page)).toHaveCount(0);
    await expect(page.getByText(/No hay una fuente de Certificate Transparency configurada/)).toContainText('CT_SOURCE_URL');
  });

  test('Req 2.9: aunque se hubiera elegido "En vivo", sin Fuente CT empieza en el Invernadero y conserva lo guardado', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('cgm.radar.introDismissed', 'true');
      localStorage.setItem('cgm.radar.mode', '"live"');
    });
    await page.goto('/radar');
    await expect(demoLabel(page)).toHaveText(/Invernadero \(modo demo\)/);
    await expect(page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem').first()).toBeVisible();
    expect(await storedMode(page)).toBe('"live"');
  });
});

test.describe('cert-radar Requirements 10.17 y 10.22: saturación en pantalla', () => {
  const counters = (capacityDroppedSinceOpen: number) => ({ eventsLast60s: 100, totalSinceOpen: 400, discarded: 0, capacityDroppedSinceOpen, matchesLastMinute: null });
  const dropped = (page: Page) => page.getByTestId('counter-capacity-dropped');

  test('Req 10.22: "semillas sin analizar por saturación" no aparece con 0 y aparece con un valor simulado', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await emit(page, 'counters', counters(0));
    await expect(page.getByTestId('counter-total')).toHaveText('400');
    await expect(dropped(page)).toHaveCount(0);
    await emit(page, 'counters', counters(12));
    await expect(dropped(page)).toHaveText(/^12 semillas.* sin analizar por saturación$/);
    await emit(page, 'counters', counters(0));
    await expect(dropped(page)).toHaveCount(0);
  });

  test('Req 10.22 y 15.3: el término "semillas" del contador explica qué es una semilla', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await emit(page, 'counters', counters(3));
    await expect(dropped(page)).toBeVisible();
    await expect(dropped(page).getByText('semillas', { exact: true })).toBeVisible();
    await dropped(page).getByText('semillas', { exact: true }).hover();
    await expect(page.getByRole('tooltip', { name: /un certificado TLS recién publicado/ })).toBeVisible();
  });

  test('Req 10.17: el aviso del nivel 1 dice que se pausó la muestra, el del nivel 2 también la búsqueda, y se quita al normalizarse', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    const notice = page.getByTestId('radar-degraded');
    await expect(notice).toHaveAttribute('data-level', '0');
    await expect(notice).toBeEmpty();
    await emit(page, 'status', { ...statusMessage(server), degraded: 1 });
    await expect(notice).toHaveText('El radar está saturado: se pausó la muestra de semillas. Los hallazgos siguen llegando');
    await emit(page, 'status', { ...statusMessage(server), degraded: 2 });
    await expect(notice).toHaveText('El radar está saturado: se pausaron la muestra de semillas y la búsqueda. Los hallazgos siguen llegando');
    await emit(page, 'status', { ...statusMessage(server), degraded: 0 });
    await expect(notice).toBeEmpty();
  });

  test('Req 10.17: el aviso es una región que se anuncia al lector de pantalla y los hallazgos siguen llegando', async ({ page }) => {
    const server = await fakeServer(page);
    await openRadar(page, server);
    await emit(page, 'status', { ...statusMessage(server), degraded: 2 });
    await expect(page.getByRole('status').filter({ hasText: 'El radar está saturado' })).toHaveAttribute('aria-live', 'polite');
    await emit(page, 'finding', {
      kind: 'emission',
      event: sample('f1', 'mi-sitio.example'),
      matched: 'mi-sitio.example',
      watched: 'mi-sitio.example',
    });
    await expect(page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem')).toHaveCount(1);
  });
});
