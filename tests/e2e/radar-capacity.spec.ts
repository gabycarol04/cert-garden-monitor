import { expect, test, type Page } from '@playwright/test';

// cert-radar, tareas 20 y 21: límites de capacidad y pestañas ocultas. El servidor de pruebas corre
// siempre en Modo demo (Req 2.5). Los rechazos por los máximos se simulan con `page.route`, que
// devuelve el 429 que mandaría el servidor; lo demás usa el servidor real.

const feed = (page: Page) => page.getByRole('list', { name: 'Flujo de certificados' });
const rows = (page: Page) => feed(page).getByRole('listitem');
const rejectedNotice = (page: Page) => page.getByTestId('radar-rejected');
const FULL_TEXT = 'El radar está lleno. Vuelve a intentarlo en unos minutos';
const RETURNED_TEXT = 'El radar se pausó mientras no lo mirabas y ya se reconectó. Los hallazgos de ese tiempo no se recuperan';

async function skipIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
}

type Reject = { reason: string; retryAfterS?: number; initialAvailable?: boolean };

/**
 * Responde 429 a las primeras creaciones de sesión (`POST /api/radar/session`) y deja pasar las demás
 * al servidor real. Guarda los cuerpos de todas las peticiones.
 */
async function rejectCreations(page: Page, reject: Reject, times = 1) {
  const bodies: Record<string, unknown>[] = [];
  await page.route('**/api/radar/session', (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    bodies.push(request.postDataJSON() as Record<string, unknown>);
    if (bodies.length <= times) {
      const headers: Record<string, string> = {};
      if (reject.retryAfterS !== undefined) headers['Retry-After'] = String(reject.retryAfterS);
      return route.fulfill({ status: 429, headers, json: reject });
    }
    return route.continue();
  });
  return bodies;
}

test.describe('cert-radar Requirements 10.11, 10.12 y 10.18: aviso de radar lleno', () => {
  test('Req 10.11: muestra el aviso con "Reintentar" y el enlace a la Guía, nunca ofrece el Modo demo y no reintenta solo', async ({ page }) => {
    await skipIntro(page);
    const bodies = await rejectCreations(page, { reason: 'max_sessions' });
    await page.goto('/radar');
    const notice = rejectedNotice(page);
    await expect(notice).toContainText(FULL_TEXT);
    await expect(notice).toHaveAttribute('role', 'alert');
    await expect(notice.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(notice.getByRole('link', { name: 'Qué significa que el radar esté lleno' })).toHaveAttribute('href', '/guia#radar-lleno');
    await expect(page.getByTestId('radar-rejected-label')).toHaveText('Sin conexión con el radar');
    // Sin Modo demo: ni su etiqueta, ni su aviso, ni un botón para pasar a él.
    await expect(page.getByTestId('radar-mode-label')).toHaveCount(0);
    await expect(page.getByText(/No hay una fuente de Certificate Transparency configurada/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /invernadero|demo/i })).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    // No reintenta solo, para no gastar el cupo por IP.
    await page.waitForTimeout(3500);
    expect(bodies).toHaveLength(1);
  });

  test('Req 10.11: "Reintentar" hace un POST nuevo, y si ya hay lugar, el aviso desaparece y llegan certificados', async ({ page }) => {
    await skipIntro(page);
    const bodies = await rejectCreations(page, { reason: 'max_sessions' });
    await page.goto('/radar');
    await rejectedNotice(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(rejectedNotice(page)).toBeHidden();
    await expect(rows(page).first()).toBeVisible();
    expect(bodies).toHaveLength(2);
  });

  test('Req 3.5 y 10.11: el enlace del aviso lleva al apartado "Cuando el radar está lleno" de la Guía', async ({ page }) => {
    await skipIntro(page);
    await rejectCreations(page, { reason: 'max_sessions' });
    await page.goto('/radar');
    await rejectedNotice(page).getByRole('link', { name: 'Qué significa que el radar esté lleno' }).click();
    await expect(page).toHaveURL(/\/guia#radar-lleno$/);
    const section = page.locator('#radar-lleno');
    await expect(section.getByRole('heading', { name: 'Cuando el radar está lleno' })).toBeVisible();
    await expect(section).toContainText('5 minutos');
    await expect(section).toBeInViewport();
  });

  test('Req 10.12: con "max_groups" y la lista inicial en uso, ofrece "Usar la lista inicial", que la restaura y reintenta', async ({ page }) => {
    await skipIntro(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('listaPuesta')) localStorage.setItem('cgm.radar.watchlist', JSON.stringify([{ brand: 'tiendita', officials: [] }]));
      sessionStorage.setItem('listaPuesta', '1');
    });
    const bodies = await rejectCreations(page, { reason: 'max_groups', initialAvailable: true });
    await page.goto('/radar');
    const notice = rejectedNotice(page);
    await expect(notice).toContainText(FULL_TEXT);
    expect((bodies[0].watchlist as { brand: string }[]).map((e) => e.brand)).toEqual(['tiendita']);
    await notice.getByRole('button', { name: 'Usar la lista inicial' }).click();
    await expect(notice).toBeHidden();
    await expect(rows(page).first()).toBeVisible();
    expect(bodies).toHaveLength(2);
    expect((bodies[1].watchlist as { brand: string }[]).map((e) => e.brand)).toEqual(['paypal', 'apple', 'microsoft', 'google', 'amazon', 'netflix', 'facebook', 'instagram', 'whatsapp']);
    const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('cgm.radar.watchlist') ?? '[]') as { brand: string }[]).length);
    expect(stored).toBe(9);
  });

  test('Req 10.12: con "max_groups" y la lista inicial sin uso, no ofrece "Usar la lista inicial", porque también se rechazaría', async ({ page }) => {
    await skipIntro(page);
    await rejectCreations(page, { reason: 'max_groups', initialAvailable: false });
    await page.goto('/radar');
    await expect(rejectedNotice(page)).toContainText(FULL_TEXT);
    await expect(rejectedNotice(page).getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(rejectedNotice(page).getByRole('button', { name: 'Usar la lista inicial' })).toHaveCount(0);
  });

  test('Req 10.18: el aviso de un servidor saturado es el mismo, también sin Modo demo', async ({ page }) => {
    await skipIntro(page);
    await rejectCreations(page, { reason: 'overloaded' });
    await page.goto('/radar');
    await expect(rejectedNotice(page)).toContainText(FULL_TEXT);
    await expect(rejectedNotice(page)).toHaveAttribute('data-reason', 'overloaded');
    await expect(page.getByTestId('radar-mode-label')).toHaveCount(0);
  });
});

test.describe('cert-radar Requirement 10.16: demasiadas conexiones seguidas', () => {
  test('Req 10.16: dice cuántos segundos esperar, sin el enlace a la Guía, y "Reintentar" funciona', async ({ page }) => {
    await skipIntro(page);
    const bodies = await rejectCreations(page, { reason: 'rate_limited', retryAfterS: 17 });
    await page.goto('/radar');
    const notice = rejectedNotice(page);
    await expect(notice).toContainText('Demasiadas conexiones seguidas. Vuelve a intentarlo en 17 segundos');
    await expect(notice.getByRole('link')).toHaveCount(0);
    await page.waitForTimeout(2500);
    expect(bodies).toHaveLength(1);
    await notice.getByRole('button', { name: 'Reintentar' }).click();
    await expect(notice).toBeHidden();
    await expect(rows(page).first()).toBeVisible();
  });

  test('Req 10.16: con 1 segundo, el texto va en singular', async ({ page }) => {
    await skipIntro(page);
    await rejectCreations(page, { reason: 'rate_limited', retryAfterS: 1 });
    await page.goto('/radar');
    await expect(rejectedNotice(page)).toContainText('Vuelve a intentarlo en 1 segundo');
    await expect(rejectedNotice(page)).not.toContainText('1 segundos');
  });

  test('Req 13.1: el aviso está en inglés cuando se elige ese idioma', async ({ page }) => {
    await skipIntro(page);
    await rejectCreations(page, { reason: 'rate_limited', retryAfterS: 9 });
    await page.goto('/radar');
    await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
    await expect(rejectedNotice(page)).toContainText('Too many connections in a row. Try again in 9 seconds');
    await expect(rejectedNotice(page).getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});

test.describe('cert-radar Requirement 10.13: cambiar las flores protegidas con los grupos llenos', () => {
  test('Req 10.13: el cambio se guarda, el aviso lo explica, y "Reintentar" vuelve a enviar la lista', async ({ page }) => {
    await skipIntro(page);
    const puts: Record<string, unknown>[] = [];
    let blocked = true;
    await page.route(/\/api\/radar\/session\/[^/]+$/, (route) => {
      const request = route.request();
      if (request.method() !== 'PUT') return route.fallback();
      const body = request.postDataJSON() as Record<string, unknown>;
      if (!('watchlist' in body)) return route.fallback();
      puts.push(body);
      return blocked ? route.fulfill({ status: 429, json: { reason: 'max_groups', initialAvailable: false } }) : route.continue();
    });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await page.getByRole('button', { name: 'Editar flores protegidas' }).click();
    await page.getByLabel('Marca', { exact: true }).fill('tiendita');
    await page.getByTestId('flowers-panel').getByRole('button', { name: 'Agregar' }).click();
    const notice = page.getByTestId('radar-list-full');
    await expect(notice).toContainText('El radar está lleno: tus flores protegidas nuevas se guardaron, pero se aplicarán cuando haya lugar');
    // Se guardó en el navegador, aunque el servidor no la aplicó.
    const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('cgm.radar.watchlist') ?? '[]') as { brand: string }[]).map((e) => e.brand));
    expect(stored).toContain('tiendita');
    // El resto del Radar sigue funcionando.
    await expect(rows(page).first()).toBeVisible();
    blocked = false;
    await notice.getByRole('button', { name: 'Reintentar' }).click();
    await expect(notice).toBeHidden();
    expect(puts).toHaveLength(2);
    expect((puts[1].watchlist as { brand: string }[]).map((e) => e.brand)).toContain('tiendita');
  });
});

test.describe('cert-radar Requirement 10.15: reconexión con replace', () => {
  test('Req 10.15 y 1.9: al cortarse el stream, la pestaña pide replace sobre su sesión, el servidor la acepta y avisa que se perdieron hallazgos', async ({ page }) => {
    await skipIntro(page);
    // Guarda los EventSource reales, para poder cortar el stream a propósito.
    await page.addInitScript(() => {
      const Native = window.EventSource;
      const all: EventSource[] = [];
      (window as unknown as { __es: EventSource[] }).__es = all;
      window.EventSource = class extends Native {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          all.push(this);
        }
      };
    });
    const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/radar/session') && r.status() === 201);
    await page.goto('/radar');
    const { sessionId } = (await (await created).json()) as { sessionId: string };
    await expect(rows(page).first()).toBeVisible();
    const replaced = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/radar/session/${sessionId}/replace`));
    await page.evaluate(() => (window as unknown as { __es: EventSource[] }).__es.at(-1)!.dispatchEvent(new Event('error')));
    const response = await replaced;
    expect(response.status()).toBe(201);
    // La sesión nueva trae su propia cookie, con otra ruta que la anterior. (Al cortar el stream, el servidor ya descartó la
    // sesión anterior por su cuenta; replace cubre el caso en que el corte no le llegó.)
    const cookies = (await response.headerValue('set-cookie')) ?? '';
    expect(cookies).toMatch(/^cgm_radar=[^;]+; Path=\/api\/radar\/session\/[0-9a-f-]{36};/);
    expect(cookies).not.toContain(`/api/radar/session/${sessionId};`);
    await expect(page.getByText(/Se recuperó la conexión/)).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __es: EventSource[] }).__es.length)).toBe(2);
    await expect(rows(page).first()).toBeVisible();
  });
});

test.describe('cert-radar Requirements 10.19 y 10.20: pestañas ocultas', () => {
  /** Simula que la pestaña se oculta o se vuelve a ver (los navegadores sin pantalla siempre dicen "visible"). */
  const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  const sessionDeleted = (page: Page) => page.waitForRequest((r) => r.method() === 'DELETE' && /\/api\/radar\/session\/[^/]+$/.test(r.url()));

  test('Req 10.19 y 10.20: a los 5 minutos oculta cierra la conexión, y al volver a verse reconecta sola con el aviso de 5 segundos', async ({ page }) => {
    await skipIntro(page);
    await page.clock.install();
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await expect(page.getByTestId('radar-returned')).toHaveAttribute('aria-live', 'polite');
    await setVisibility(page, 'hidden');
    // Antes de los 5 minutos, nada se cierra.
    await page.clock.fastForward('04:50');
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('radar-live-label').or(page.getByTestId('radar-mode-label'))).toBeVisible();
    // Al pasar los 5 minutos, el próximo mensaje de contadores cierra la conexión y libera el lugar.
    const deleted = sessionDeleted(page);
    await page.clock.fastForward('00:20');
    await deleted;
    // Al volver a verse, crea una sesión nueva sin esperas.
    const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/radar/session') && r.status() === 201);
    await setVisibility(page, 'visible');
    await created;
    const notice = page.getByTestId('radar-returned');
    await expect(notice).toContainText(RETURNED_TEXT);
    // Reemplaza al aviso del 1.9: no aparecen los dos.
    await expect(page.getByText(/Se recuperó la conexión/)).toHaveCount(0);
    await expect(rows(page).first()).toBeVisible();
    // A los 5 segundos, el aviso se va.
    await page.clock.fastForward(5000);
    await expect(notice).not.toContainText(RETURNED_TEXT);
  });

  test('Req 10.19: si se vuelve a ver antes de los 5 minutos, no se cierra nada ni aparece el aviso', async ({ page }) => {
    await skipIntro(page);
    await page.clock.install();
    let deletes = 0;
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletes += 1;
    });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await setVisibility(page, 'hidden');
    await page.clock.fastForward('03:00');
    await page.waitForTimeout(1500);
    await setVisibility(page, 'visible');
    await page.waitForTimeout(1500);
    expect(deletes).toBe(0);
    await expect(page.getByTestId('radar-returned')).not.toContainText(RETURNED_TEXT);
  });

  test('Req 10.20: si el servidor responde 429 al volver, muestra el aviso de radar lleno, sin el de vuelta, y no reintenta sola', async ({ page }) => {
    await skipIntro(page);
    await page.clock.install();
    let creations = 0;
    let full = false;
    await page.route('**/api/radar/session', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      creations += 1;
      return full ? route.fulfill({ status: 429, json: { reason: 'max_sessions' } }) : route.continue();
    });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await setVisibility(page, 'hidden');
    const deleted = sessionDeleted(page);
    await page.clock.fastForward('05:20');
    await deleted;
    // Mientras estuvo oculta, otra persona ocupó el lugar.
    full = true;
    await setVisibility(page, 'visible');
    await expect(rejectedNotice(page)).toContainText(FULL_TEXT);
    await expect(page.getByTestId('radar-returned')).not.toContainText(RETURNED_TEXT);
    await page.clock.fastForward('02:00');
    await page.waitForTimeout(1500);
    expect(creations).toBe(2);
    // "Reintentar", cuando ya hay lugar, la reconecta.
    full = false;
    await rejectedNotice(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(rejectedNotice(page)).toBeHidden();
    await expect(rows(page).first()).toBeVisible();
    expect(creations).toBe(3);
  });
});
