import { expect, test, type Locator, type Page } from '@playwright/test';

// cert-radar, tarea 6. El servidor de pruebas corre siempre en Modo demo (Req 2.5).

const nav = (page: Page) => page.locator('nav#menu-principal');
const feed = (page: Page) => page.getByRole('list', { name: 'Flujo de certificados' });
const rows = (page: Page) => feed(page).getByRole('listitem');

/** Cierra la explicación de la primera visita antes de cargar, para las pruebas que no la miran. */
async function skipIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
}

/** Simula la sesión y el stream con eventos fijos, para probar contenido exacto. */
async function fakeStream(page: Page, samples: { primaryDomain: string; issuer: string; extraCount?: number }[]) {
  let round = 0;
  // Playwright usa la última ruta registrada que coincide: las generales van primero.
  await page.route('**/api/radar/session/fake/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/radar/session/fake', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/radar/session', (route) =>
    route.fulfill({ status: 201, json: { sessionId: 'fake', mode: 'demo', liveAvailable: false } }),
  );
  await page.route('**/api/radar/session/fake/stream', (route) => {
    round += 1;
    const events = [
      `event: ready\ndata: ${JSON.stringify({ mode: 'demo', liveAvailable: false, sourceStatus: null, lastLiveEventAt: null })}\n\n`,
      ...samples.map(
        (s, i) =>
          `event: sample\ndata: ${JSON.stringify({ id: `r${round}-${i}`, receivedAt: new Date().toISOString(), extraCount: 0, ...s })}\n\n`,
      ),
    ];
    return route.fulfill({ status: 200, contentType: 'text/event-stream', body: events.join('') });
  });
}

/** Luminancia WCAG de un color CSS, con el mismo método que las pruebas del MVP. */
async function luminanceOf(locator: Locator, which: 'text' | 'bg') {
  return locator.evaluate((el, w) => {
    let target: Element | null = el;
    let css = getComputedStyle(el).color;
    if (w === 'bg') {
      // El fondo efectivo es el del primer ancestro que no es transparente.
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

test.describe('cert-radar Requirement 3: vista Radar en el menú', () => {
  test('Req 3.1: "Radar" va entre "Mis dominios" y "Guía", abre /radar y el título es "Radar del jardín"', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/jardin');
    const labels = await nav(page).getByRole('link').allInnerTexts();
    expect(labels.map((l) => l.trim())).toEqual(['Jardín', 'Lista', 'Mis dominios', 'Radar', 'Guía']);
    await nav(page).getByRole('link', { name: 'Radar' }).click();
    await expect(page).toHaveURL(/\/radar$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Radar del jardín');
    await expect(nav(page).getByRole('link', { name: 'Radar' })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle('Radar del jardín · Cert Garden Monitor');
  });

  test('Req 3.3: con el menú colapsado y en móvil, "Radar" funciona como las demás opciones', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/jardin');
    await page.getByRole('button', { name: 'Colapsar menú' }).click();
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'true');
    const link = nav(page).getByRole('link', { name: 'Radar' });
    await link.hover();
    await expect(nav(page).getByRole('tooltip').filter({ hasText: 'Radar' })).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/radar$/);

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/jardin');
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await page.locator('nav#menu-movil').getByRole('link', { name: 'Radar' }).click();
    await expect(page).toHaveURL(/\/radar$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Radar del jardín');
  });

  test('Req 3.2, 2.2, 2.6 y 10.4: muestra en orden la franja, los avisos, el estado "Invernadero" y los contadores', async ({ page }) => {
    await page.goto('/radar');
    const responsible = page.getByText('Los hallazgos son automáticos y pueden ser falsos positivos. No visites los dominios sospechosos.');
    const demo = page.getByText(/No hay una fuente de Certificate Transparency configurada/);
    const intro = page.getByRole('heading', { name: 'Qué muestra el radar' });
    const status = page.getByTestId('radar-mode-label');
    await expect(responsible).toBeVisible();
    await expect(demo).toContainText('CT_SOURCE_URL');
    await expect(status).toHaveText(/Invernadero \(modo demo\)/);
    const order = await Promise.all(
      [page.getByTestId('seed-strip'), responsible, demo, intro, status, page.getByTestId('counter-total'), feed(page)].map(async (l) => (await l.boundingBox())!.y),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test('Req 3.4: la explicación de la primera visita se cierra y no vuelve a aparecer', async ({ page }) => {
    await page.goto('/radar');
    const intro = page.getByRole('heading', { name: 'Qué muestra el radar' });
    await expect(intro).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver la guía' })).toHaveAttribute('href', '/guia#radar');
    await page.getByRole('button', { name: 'Entendido' }).click();
    await expect(intro).toBeHidden();
    await page.reload();
    await expect(page.getByTestId('radar-mode-label')).toBeVisible();
    await expect(intro).toBeHidden();
  });
});

test.describe('cert-radar Requirement 4: flujo de eventos', () => {
  test('Req 4.1, 4.3 y 11.6: llegan semillas con hora, dominio y emisor, como máximo 10 por segundo y nunca más de 200 filas', async ({ page }) => {
    test.setTimeout(90_000);
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await expect(rows(page).first().locator('time')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    await expect(rows(page).first()).toContainText(/\.example|\.test|\.org|\.com/);
    // A 10 semillas por segundo, se llega a 200 filas en unos 20 segundos.
    const started = Date.now();
    await expect(rows(page)).toHaveCount(200, { timeout: 45_000 });
    expect(Date.now() - started).toBeGreaterThan(15_000);
    await page.waitForTimeout(2000);
    await expect(rows(page)).toHaveCount(200);
    await expect(page.getByTestId('counter-total')).not.toHaveText('0');
  });

  test('Req 4.4: "Pausar" congela el flujo, los contadores siguen y "Reanudar" lo vuelve a mover', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(2)).toBeVisible();
    await page.getByRole('button', { name: 'Pausar' }).click();
    await expect(page.getByRole('button', { name: 'Reanudar' })).toBeVisible();
    const first = await rows(page).first().getAttribute('data-event-id');
    const total = Number((await page.getByTestId('counter-total').innerText()).replace(/\D/g, ''));
    await page.waitForTimeout(2500);
    expect(await rows(page).first().getAttribute('data-event-id')).toBe(first);
    expect(Number((await page.getByTestId('counter-total').innerText()).replace(/\D/g, ''))).toBeGreaterThan(total);
    await page.getByRole('button', { name: 'Reanudar' }).click();
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect.poll(() => rows(page).first().getAttribute('data-event-id'), { timeout: 5000 }).not.toBe(first);
  });

  test('Req 4.5: el flujo se pausa mientras el cursor está encima', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(2)).toBeVisible();
    await rows(page).nth(1).hover();
    await expect(page.getByTestId('feed-paused')).toBeVisible();
    const first = await rows(page).first().getAttribute('data-event-id');
    await page.waitForTimeout(2000);
    expect(await rows(page).first().getAttribute('data-event-id')).toBe(first);
    await page.mouse.move(0, 0);
    await expect(page.getByTestId('feed-paused')).toBeHidden();
    await expect.poll(() => rows(page).first().getAttribute('data-event-id'), { timeout: 5000 }).not.toBe(first);
  });

  test('Req 11.3: con teclado se pausa y se recorren las filas con las flechas', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(3)).toBeVisible();
    await page.getByRole('button', { name: 'Pausar' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Reanudar' })).toBeFocused();
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(rows(page).nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(rows(page).nth(2)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(rows(page).nth(1)).toBeFocused();
  });

  test('Req 10.3 y 12.6: un dominio o un emisor con HTML se muestra como texto y no se ejecuta', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await skipIntro(page);
    await fakeStream(page, [
      { primaryDomain: '<script>alert(1)</script>.example', issuer: '<img src=x onerror=alert(2)>' },
      { primaryDomain: '<b>negrita</b>.example', issuer: 'Prueba', extraCount: 3 },
    ]);
    await page.goto('/radar');
    await expect(feed(page)).toContainText('<script>alert(1)</script>.example');
    await expect(feed(page)).toContainText('<img src=x onerror=alert(2)>');
    await expect(feed(page)).toContainText('<b>negrita</b>.example');
    await expect(feed(page).locator('script, img, b')).toHaveCount(0);
    await expect(feed(page).getByLabel('y 3 dominios más').first()).toHaveText('+3');
    expect(dialogs).toEqual([]);
  });
});

test.describe('cert-radar Requirements 13 y 15: idioma, modos y accesibilidad', () => {
  test('Req 13.1: cambiar el idioma traduce el Radar sin cortar la conexión', async ({ page }) => {
    await skipIntro(page);
    let sessions = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/radar/session')) sessions += 1;
    });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garden radar');
    await expect(page.getByTestId('radar-mode-label')).toHaveText(/Greenhouse \(demo mode\)/);
    await expect(page.getByText('Findings are automatic and may be false positives. Do not visit suspicious domains.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    const first = await page.getByRole('list', { name: 'Certificate feed' }).getByRole('listitem').first().getAttribute('data-event-id');
    await expect
      .poll(() => page.getByRole('list', { name: 'Certificate feed' }).getByRole('listitem').first().getAttribute('data-event-id'), { timeout: 5000 })
      .not.toBe(first);
    expect(sessions).toBe(1);
  });

  test('Req 15.3: cada término de la metáfora muestra su significado técnico con el cursor y con el teclado', async ({ page }) => {
    await page.goto('/radar');
    const term = page.getByTestId('radar-mode-label').locator('[tabindex="0"]');
    await term.focus();
    await expect(page.getByRole('tooltip', { name: /Invernadero: modo demo/ })).toBeVisible();
    await term.blur();
    await expect(page.getByRole('tooltip', { name: /Invernadero: modo demo/ })).toBeHidden();
    const weeds = page.locator('dt').filter({ hasText: 'Malezas imitadoras' }).locator('[tabindex="0"]');
    await weeds.hover();
    await expect(page.getByRole('tooltip', { name: /dominio que se parece a una marca/ }).first()).toBeVisible();
  });

  test('Req 15.5 y 15.6: la franja es decorativa, oculta para lectores de pantalla, y queda quieta con movimiento reducido', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const strip = page.getByTestId('seed-strip');
    await expect(strip).toHaveAttribute('aria-hidden', 'true');
    const seed = strip.locator('.seed-drift').first();
    await expect(seed).toHaveCSS('animation-name', 'seed-drift');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(seed).toHaveCSS('animation-name', 'none');
  });

  test('Req 4.10: con movimiento reducido, el flujo se actualiza sin animaciones de desplazamiento', async ({ page }) => {
    await skipIntro(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/radar');
    await expect(rows(page).nth(2)).toBeVisible();
    const firstId = await rows(page).first().getAttribute('data-event-id');
    // Llegan filas nuevas arriba.
    await expect.poll(() => rows(page).first().getAttribute('data-event-id')).not.toBe(firstId);
    // Ni la lista ni sus filas tienen animaciones o transiciones, ni la página se desplaza sola.
    const motion = await feed(page).evaluate((list) => {
      const els = [list, ...list.querySelectorAll<HTMLElement>(':scope > li')];
      return {
        animated: els.filter((el) => getComputedStyle(el).animationName !== 'none').length,
        transitioned: els.filter((el) => getComputedStyle(el).transitionDuration.split(',').some((d) => parseFloat(d) > 0)).length,
        smooth: getComputedStyle(document.documentElement).scrollBehavior,
        scrollY: window.scrollY,
      };
    });
    expect(motion).toEqual({ animated: 0, transitioned: 0, smooth: 'auto', scrollY: 0 });
  });
  test('Req 11.5: el texto del flujo y de los avisos tiene contraste suficiente en modo claro y oscuro', async ({ page }) => {
    await skipIntro(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    const targets = () => [
      rows(page).first().locator('time'),
      rows(page).first().locator('span').first(),
      page.getByText(/^Los hallazgos son automáticos/),
      page.getByText(/^No hay una fuente de Certificate Transparency/),
      page.getByTestId('counter-total'),
    ];
    for (const mode of ['claro', 'oscuro']) {
      if (mode === 'oscuro') {
        await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
        await expect(page.locator('html')).toHaveClass(/dark/);
      }
      for (const target of targets()) {
        const ratio = contrast(await luminanceOf(target, 'text'), await luminanceOf(target, 'bg'));
        expect(ratio, `${mode}: ${await target.innerText()}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('Req 11.5: en móvil no hay desplazamiento horizontal', async ({ page }) => {
    await skipIntro(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/radar');
    await expect(rows(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});

test.describe('cert-radar Requirements 4.8, 4.9 y 7: malezas imitadoras', () => {
  const weedRows = (page: Page) => feed(page).locator('li[data-kind="weed"]');

  test('Req 4.8, 4.9, 7.7 y 10.2: una maleza se resalta con su etiqueta y la marca, neutralizada y sin enlace', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const weed = weedRows(page).first();
    await expect(weed).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Pausar' }).click();
    await expect(weed.getByTestId('weed-label')).toContainText('Maleza imitadora');
    await expect(weed.getByTestId('weed-label')).toContainText(/Parecida a (paypal|apple|microsoft|google|amazon|netflix|facebook|instagram|whatsapp)/);
    await expect(weed).toContainText('[.]');
    await expect(weed.locator('a')).toHaveCount(0);
    await expect(weed.locator('svg')).not.toHaveCount(0);
    // Req 7.7: nunca dice que es fraudulento o malicioso.
    await expect(feed(page)).not.toContainText(/fraud|malicios/i);
    await expect(page.getByTestId('counter-weeds')).not.toHaveText('0');
  });

  test('Req 11.4: el lector de pantalla anuncia la maleza nueva, con el dominio neutralizado', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const announcer = page.getByTestId('findings-announcer');
    await expect(announcer).toHaveAttribute('aria-live', 'polite');
    await expect(announcer).toContainText(/^Nueva maleza imitadora: .*\[\.\].*, parecida a /, { timeout: 30_000 });
    // El flujo no se anuncia fila por fila.
    await expect(feed(page)).not.toHaveAttribute('aria-live');
  });

  test('Req 15.4: la franja muestra semillas ámbar cuando hay malezas', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(weedRows(page).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('seed-strip').locator('[data-seed="weed"]').first()).toBeAttached();
  });

  test('Req 13.3: el texto de una maleza tiene contraste de 4.5:1 y su ícono de 3:1, en modo claro y oscuro', async ({ page }) => {
    await skipIntro(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/radar');
    const weed = weedRows(page).first();
    await expect(weed).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Pausar' }).click();
    for (const mode of ['claro', 'oscuro']) {
      if (mode === 'oscuro') {
        await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
        await expect(page.locator('html')).toHaveClass(/dark/);
      }
      const bg = await luminanceOf(weed, 'bg');
      for (const target of [weed.locator('time'), weed.getByTestId('weed-label'), weed.locator(':scope > span').last()]) {
        expect(contrast(await luminanceOf(target, 'text'), bg), `${mode}: ${await target.innerText()}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(await luminanceOf(weed.getByTestId('weed-label').locator('svg'), 'text'), bg), `${mode}: ícono`).toBeGreaterThanOrEqual(3);
    }
  });
});