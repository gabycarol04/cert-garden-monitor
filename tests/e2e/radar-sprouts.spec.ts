import { expect, test, type Locator, type Page } from '@playwright/test';

// cert-radar, tareas 13 y 14: brotes en tu terreno y filtros del navegador. El servidor de pruebas
// corre siempre en Modo demo (Req 2.5).

const nav = (page: Page) => page.locator('nav#menu-principal');
const feed = (page: Page) => page.getByRole('list', { name: 'Flujo de certificados' });
const rows = (page: Page) => feed(page).getByRole('listitem');
const sproutRows = (page: Page) => feed(page).locator('li[data-kind="sprout"]');
const weedRows = (page: Page) => feed(page).locator('li[data-kind="weed"]');
const number = async (l: Locator) => Number((await l.innerText()).replace(/\D/g, ''));

async function skipIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
}

type Summary = { id: string; receivedAt: string; primaryDomain: string; extraCount: number; issuer: string };
type FakeMessage = { event: 'sample'; data: Summary } | { event: 'finding'; data: Record<string, unknown> };

const summary = (id: string, primaryDomain: string, issuer = "Let's Encrypt R10"): Summary => ({
  id,
  receivedAt: new Date().toISOString(),
  primaryDomain,
  extraCount: 0,
  issuer,
});
const sample = (id: string, domain: string, issuer?: string): FakeMessage => ({ event: 'sample', data: summary(id, domain, issuer) });
const sprout = (id: string, domain: string, watched: string, issuer?: string): FakeMessage => ({
  event: 'finding',
  data: { kind: 'emission', event: summary(id, domain, issuer), matched: domain, watched },
});
const weed = (id: string, domain: string, brand: string, issuer?: string): FakeMessage => ({
  event: 'finding',
  data: { kind: 'suspicious', event: summary(id, domain, issuer), domain, displayDomain: domain, brand, score: 75, reasons: [] },
});

/**
 * Simula la sesión y el stream. Los mensajes llegan una sola vez por carga de la página: las
 * reconexiones siguientes solo reciben `ready`, para que nada se repita mientras la prueba mira la pantalla.
 */
async function fakeStream(page: Page, messages: FakeMessage[]) {
  let round = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) round = 0;
  });
  await page.route('**/api/radar/session/fake/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/radar/session/fake', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/radar/session', (route) => route.fulfill({ status: 201, json: { sessionId: 'fake', mode: 'demo', liveAvailable: false } }));
  await page.route('**/api/radar/session/fake/stream', (route) => {
    round += 1;
    const ready = `event: ready\ndata: ${JSON.stringify({ mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null })}\n\n`;
    const body = round === 1 ? messages.map((m) => `event: ${m.event}\ndata: ${JSON.stringify(m.data)}\n\n`).join('') : '';
    return route.fulfill({ status: 200, contentType: 'text/event-stream', body: ready + body });
  });
}

/** Luminancia WCAG de un color CSS, con el mismo método que las demás pruebas. */
async function luminanceOf(locator: Locator, which: 'text' | 'bg') {
  return locator.evaluate((el, w) => {
    let target: Element | null = el;
    let css = getComputedStyle(el).color;
    if (w === 'bg') {
      css = 'rgba(0, 0, 0, 0)';
      while (target && /rgba\(.*,\s*0\)$|transparent/.test(css)) {
        css = getComputedStyle(target).backgroundColor;
        target = target.parentElement;
      }
    }
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }, which);
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Una emisión guardada en `cgm.radar.emissions`, como la deja el Radar. */
const stored = (id: string, matched: string, reviewed = false) => ({
  id,
  receivedAt: '2026-12-13T12:00:00.000Z',
  primaryDomain: matched,
  extraCount: 0,
  issuer: "Let's Encrypt R10",
  matched,
  watched: 'github.com',
  reviewed,
  expected: false,
});

test.describe('cert-radar Requirements 4.7, 8 y 13.3: brotes en tu terreno', () => {
  test('Req 4.7, 4.6, 8.1 y 12.4: con Mi lista vacía, llega un brote de github.com desde la Lista de ejemplo', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const row = sproutRows(page).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Pausar' }).click();
    await expect(row.getByTestId('sprout-label')).toContainText('Brote en tu terreno');
    await expect(row.getByTestId('sprout-label')).toContainText(/en (github\.com|wikipedia\.org)/);
    await expect(row.getByTestId('sprout-label').locator('svg')).toHaveCount(1);
    // Un brote no se neutraliza: es un dominio de Mi lista.
    await expect(row).not.toContainText('[.]');
    await expect(page.getByTestId('counter-sprouts')).not.toHaveText('0');
    // Req 8.4: queda guardado para revisarlo después.
    await expect(page.getByTestId('sprout-history-item').first()).toBeVisible();
  });

  test('Req 8.7 y 4.11: con Mi lista, un certificado de github.com ya no es un brote', async ({ page }) => {
    await skipIntro(page);
    await page.addInitScript(() => localStorage.setItem('cgm.domains', JSON.stringify(['mi-sitio.example'])));
    let sent: unknown = null;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/radar/session')) sent = r.postDataJSON();
    });
    await page.goto('/radar');
    await expect(rows(page).nth(30)).toBeVisible({ timeout: 30_000 });
    expect(sent).toMatchObject({ myDomains: ['mi-sitio.example'] });
    await expect(sproutRows(page)).toHaveCount(0);
  });

  test('Req 10.9: al cambiar Mi lista en otra pestaña, el Radar la reenvía con un PUT', async ({ page, context }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    const put = page.waitForRequest((r) => r.method() === 'PUT' && /\/api\/radar\/session\/[^/]+$/.test(r.url()));
    const other = await context.newPage();
    await other.goto('/jardin');
    await other.evaluate(() => localStorage.setItem('cgm.domains', JSON.stringify(['otra-pestana.example'])));
    expect((await put).postDataJSON()).toEqual({ myDomains: ['otra-pestana.example'] });
    expect((await (await put).response())!.status()).toBe(204);
  });

  test('Req 8.2: una sola notificación con dominio, emisor y hora, que se agrupa y no tapa el menú', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, [sprout('s1', 'api.github.com', 'github.com', 'Sectigo R36')]);
    await page.goto('/radar');
    const toast = page.getByTestId('emission-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('Brote en tu terreno');
    await expect(toast).toContainText('api.github.com');
    await expect(toast).toContainText('Sectigo R36');
    await expect(toast.locator('time')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    const menu = (await nav(page).boundingBox())!;
    const box = (await toast.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(menu.x + menu.width);
    await toast.getByRole('button', { name: 'Cerrar notificación' }).click();
    await expect(toast).toBeHidden();
  });

  test('Req 8.2: si llega otro brote con la notificación visible, se reemplaza por "N brotes nuevos en tu terreno"', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, [sprout('s1', 'api.github.com', 'github.com'), sample('n1', 'flores.example'), sprout('s2', 'es.wikipedia.org', 'wikipedia.org')]);
    await page.goto('/radar');
    await expect(page.getByTestId('emission-toast')).toHaveCount(1);
    await expect(page.getByTestId('emission-toast-text')).toHaveText('2 brotes nuevos en tu terreno');
  });

  test('Req 8.6: el indicador del menú muestra los brotes sin revisar desde cualquier vista, con nombre accesible, también colapsado', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, [sprout('s1', 'api.github.com', 'github.com'), sprout('s2', 'gist.github.com', 'github.com')]);
    await page.goto('/radar');
    await expect(page.getByTestId('sprout-history-item')).toHaveCount(2);
    await nav(page).getByRole('link', { name: 'Jardín' }).click();
    await expect(page).toHaveURL(/\/jardin$/);
    const radar = nav(page).getByRole('link', { name: 'Radar, 2 brotes sin revisar' });
    await expect(radar).toBeVisible();
    await expect(radar.getByTestId('radar-badge')).toHaveText('2');
    await page.getByRole('button', { name: 'Colapsar menú' }).click();
    await expect(nav(page).getByRole('link', { name: 'Radar, 2 brotes sin revisar' }).getByTestId('radar-badge')).toHaveText('2');
  });

  test('Req 8.4, 8.5 y 8.6: "Esperada" deja de resaltarla y la conserva; "Marcar todas como revisadas" quita el indicador', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, []);
    await page.addInitScript(
      (list) => {
        if (!localStorage.getItem('cgm.radar.emissions')) localStorage.setItem('cgm.radar.emissions', JSON.stringify(list));
      },
      [stored('e1', 'api.github.com'), stored('e2', 'gist.github.com'), stored('e3', 'old.github.com', true)],
    );
    await page.goto('/radar');
    const items = page.getByTestId('sprout-history-item');
    await expect(items).toHaveCount(3);
    await expect(nav(page).getByRole('link', { name: 'Radar, 2 brotes sin revisar' })).toBeVisible();
    await page.getByRole('button', { name: 'Marcar api.github.com como esperada' }).click();
    const first = items.filter({ hasText: 'api.github.com' });
    await expect(first).toHaveAttribute('data-expected', 'true');
    await expect(first).toContainText('Esperada');
    await expect(first).toHaveCSS('border-left-width', '0px');
    await expect(nav(page).getByRole('link', { name: 'Radar, 1 brote sin revisar' })).toBeVisible();
    // Se conserva al recargar.
    await page.reload();
    await expect(items).toHaveCount(3);
    await expect(items.filter({ hasText: 'api.github.com' })).toHaveAttribute('data-expected', 'true');
    await page.getByRole('button', { name: 'Marcar todas como revisadas' }).click();
    await expect(nav(page).getByTestId('radar-badge')).toHaveCount(0);
    await expect(nav(page).getByRole('link', { name: 'Radar', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar todas como revisadas' })).toBeHidden();
  });

  test('Req 13.3 y 15.8: brote y maleza se distinguen por borde, ícono y etiqueta, con contraste suficiente en claro y oscuro', async ({ page }) => {
    await skipIntro(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await fakeStream(page, [weed('w1', 'paypa1-login.example', 'paypal'), sprout('s1', 'api.github.com', 'github.com')]);
    await page.goto('/radar');
    const s = sproutRows(page).first();
    const w = weedRows(page).first();
    await expect(s).toBeVisible();
    await expect(w).toBeVisible();
    await expect(s).toHaveCSS('border-left-style', 'dotted');
    await expect(w).toHaveCSS('border-left-style', 'solid');
    await expect(s.getByTestId('sprout-label')).toContainText('Brote en tu terreno');
    await expect(w.getByTestId('weed-label')).toContainText('Maleza imitadora');
    for (const mode of ['claro', 'oscuro']) {
      if (mode === 'oscuro') {
        await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
        await expect(page.locator('html')).toHaveClass(/dark/);
      }
      for (const [row, label] of [
        [s, s.getByTestId('sprout-label')],
        [w, w.getByTestId('weed-label')],
      ] as const) {
        const bg = await luminanceOf(row, 'bg');
        for (const target of [row.locator('time'), label, row.locator(':scope > span').last()]) {
          expect(contrast(await luminanceOf(target, 'text'), bg), `${mode}: ${await target.innerText()}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(await luminanceOf(label.locator('svg'), 'text'), bg), `${mode}: ícono`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test('Req 15.4: la franja dibuja semillas celestes cuando hay brotes', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, [sprout('s1', 'api.github.com', 'github.com'), sample('n1', 'flores.example')]);
    await page.goto('/radar');
    await expect(page.getByTestId('seed-strip').locator('[data-seed="sprout"]').first()).toBeAttached();
  });
});

test.describe('cert-radar Requirement 5: filtros en el navegador', () => {
  const mixed = [
    sample('n1', 'flores.example', 'Emisor A'),
    sample('n2', 'tulipanes.example', 'Emisor B'),
    weed('w1', 'paypa1-login.example', 'paypal', 'Emisor A'),
    sprout('s1', 'api.github.com', 'github.com', 'Emisor B'),
    sample('n3', 'rosas.example', 'Emisor C'),
  ];

  test('Req 5.2 y 5.4: "Solo hallazgos" deja solo malezas y brotes, y se indica con "Limpiar filtros"', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, mixed);
    await page.goto('/radar');
    await expect(rows(page)).toHaveCount(5);
    await page.getByRole('checkbox', { name: 'Solo hallazgos' }).check();
    await expect(rows(page)).toHaveCount(2);
    await expect(feed(page).locator('li[data-kind="seed"]')).toHaveCount(0);
    await expect(page.getByTestId('filters-active')).toContainText('1 filtro activo');
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByTestId('filters-active')).toBeHidden();
  });

  test('Req 5.3: el filtro de emisor deja solo los certificados de los emisores elegidos', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, mixed);
    await page.goto('/radar');
    await expect(rows(page)).toHaveCount(5);
    await page.locator('summary').click();
    await page.getByRole('checkbox', { name: 'Emisor A' }).check();
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole('checkbox', { name: 'Emisor C' }).check();
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByText('Emisor (2)')).toBeVisible();
    // Combinado con "Solo hallazgos": solo la maleza de Emisor A.
    await page.getByRole('checkbox', { name: 'Solo hallazgos' }).check();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toHaveAttribute('data-kind', 'weed');
    await expect(page.getByTestId('filters-active')).toContainText('2 filtros activos');
  });

  test('Req 5.6: al recargar se conserva "Solo hallazgos" y se olvida el emisor', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, mixed);
    await page.goto('/radar');
    await expect(rows(page)).toHaveCount(5);
    await page.locator('summary').click();
    await page.getByRole('checkbox', { name: 'Emisor B' }).check();
    await page.getByRole('checkbox', { name: 'Solo hallazgos' }).check();
    await expect(rows(page)).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'Solo hallazgos' })).toBeChecked();
    await expect(page.getByText('Emisor (1)')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(2);
  });

  test('Req 5.5: los contadores siguen contando todos los certificados aunque el flujo esté filtrado', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(5)).toBeVisible();
    await page.getByRole('checkbox', { name: 'Solo hallazgos' }).check();
    const before = await number(page.getByTestId('counter-total'));
    await expect.poll(() => number(page.getByTestId('counter-total')), { timeout: 10_000 }).toBeGreaterThan(before + 20);
    // El flujo muestra muchas menos filas que las que cuenta el contador.
    expect(await rows(page).count()).toBeLessThan(await number(page.getByTestId('counter-total')));
    await expect(feed(page).locator('li[data-kind="seed"]')).toHaveCount(0);
  });

  test('Req 5.4 y 11.3: los filtros se usan solo con teclado', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, mixed);
    await page.goto('/radar');
    await expect(rows(page)).toHaveCount(5);
    const only = page.getByRole('checkbox', { name: 'Solo hallazgos' });
    await only.focus();
    await page.keyboard.press('Space');
    await expect(only).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(page.locator('summary')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('checkbox', { name: 'Emisor A' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'Limpiar filtros' }).focus();
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(5);
  });

  test('Req 5.2: si ningún certificado coincide, el flujo lo dice', async ({ page }) => {
    await skipIntro(page);
    await fakeStream(page, [sample('n1', 'flores.example')]);
    await page.goto('/radar');
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole('checkbox', { name: 'Solo hallazgos' }).check();
    await expect(page.getByTestId('feed-empty')).toHaveText('Ningún certificado del flujo coincide con los filtros.');
  });
});
