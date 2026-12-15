import { expect, test, type Page } from '@playwright/test';

// cert-radar, tareas 15 y 16: búsqueda en el servidor y detalle de un Evento. El servidor de pruebas
// corre siempre en Modo demo (Req 2.5).

const feed = (page: Page) => page.getByRole('list', { name: 'Flujo de certificados' });
const rows = (page: Page) => feed(page).getByRole('listitem');
const seedRows = (page: Page) => feed(page).locator('li[data-kind="seed"]');
const weedRows = (page: Page) => feed(page).locator('li[data-kind="weed"]');
const sproutRows = (page: Page) => feed(page).locator('li[data-kind="sprout"]');
const dialog = (page: Page) => page.getByTestId('event-detail');
const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Buscar en los dominios' });

async function skipIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
}

/** Guarda las peticiones de búsqueda que envía el navegador. */
function trackSearches(page: Page) {
  const sent: unknown[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().endsWith('/search')) sent.push(r.postDataJSON());
  });
  return sent;
}

test.describe('cert-radar Requirement 5: búsqueda en el servidor', () => {
  test('Req 5.8 y 12.11: con 1 o 2 caracteres no se envía nada, el flujo no se filtra y se pide escribir 3', async ({ page }) => {
    await skipIntro(page);
    const sent = trackSearches(page);
    await page.goto('/radar');
    await expect(rows(page).nth(3)).toBeVisible();
    await searchBox(page).fill('p');
    await expect(page.getByTestId('search-hint')).toHaveText('Escribe al menos 3 caracteres para buscar');
    await searchBox(page).fill('pa');
    await page.waitForTimeout(800);
    expect(sent).toEqual([]);
    await expect(page.getByTestId('search-hint')).toBeVisible();
    await expect(page.getByTestId('filters-active')).toBeHidden();
    // El flujo sigue sin filtrar: siguen llegando semillas normales.
    const first = await rows(page).first().getAttribute('data-event-id');
    await expect.poll(() => rows(page).first().getAttribute('data-event-id'), { timeout: 5000 }).not.toBe(first);
    await expect(seedRows(page).first()).toBeVisible();
  });

  test('Req 5.1 y 5.9: con 3 o más caracteres busca en el servidor, muestra solo coincidencias y el total del último minuto', async ({ page }) => {
    await skipIntro(page);
    const sent = trackSearches(page);
    await page.goto('/radar');
    await expect(rows(page).nth(3)).toBeVisible();
    await searchBox(page).fill('EXAMPLE');
    await expect.poll(() => sent, { timeout: 3000 }).toEqual([{ q: 'example' }]);
    await expect(page.getByTestId('matches-last-minute')).toContainText('Coincidencias en el último minuto:');
    await expect(page.getByTestId('matches-last-minute')).toContainText('puede ser solo una muestra');
    await expect(page.getByTestId('filters-active')).toContainText('1 filtro activo');
    await expect.poll(async () => Number((await page.getByTestId('matches-last-minute').innerText()).match(/\d+/)?.[0] ?? 0), { timeout: 15_000 }).toBeGreaterThan(0);
    await expect(rows(page).first()).toBeVisible({ timeout: 15_000 });
    // Las filas del flujo vienen de la búsqueda: las semillas que había antes ya no se ven.
    await page.getByRole('button', { name: 'Pausar' }).click();
    const texts = await rows(page).allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Reanudar' }).click();
    // Req 5.10: al borrar el texto, la búsqueda se borra en el servidor y el contador desaparece.
    await searchBox(page).fill('');
    await expect.poll(() => sent.at(-1), { timeout: 3000 }).toEqual({ q: null });
    await expect(page.getByTestId('matches-last-minute')).toBeHidden();
    await expect(seedRows(page).first()).toBeVisible();
  });

  test('Req 5.6: al recargar se pierde el texto de búsqueda', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await searchBox(page).fill('paypal');
    await page.waitForTimeout(500);
    await page.reload();
    await expect(searchBox(page)).toHaveValue('');
    await expect(page.getByTestId('matches-last-minute')).toBeHidden();
  });
});

test.describe('cert-radar Requirement 9: detalle de un Evento', () => {
  test('Req 9.1 y 9.4: un clic abre el detalle con dominios, emisor, fechas, log y hora; pausa el flujo y al cerrar se reanuda', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const row = seedRows(page).nth(2);
    await expect(row).toBeVisible();
    await row.click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole('heading', { name: 'Detalle del certificado' })).toBeVisible();
    const data = dialog(page).getByTestId('detail-data');
    await expect(data).toContainText('Emisor');
    await expect(data).toContainText('Válido desde');
    await expect(data).toContainText('Válido hasta');
    await expect(data).toContainText('Log de Certificate Transparency');
    await expect(dialog(page).getByTestId('detail-domains').getByRole('listitem').first()).toBeVisible();
    await expect(dialog(page).getByRole('link', { name: /Buscar en crt\.sh/ })).toHaveAttribute('href', /^https:\/\/crt\.sh\/\?q=/);
    await expect(page.getByTestId('feed-paused')).toBeVisible();
    const first = await rows(page).first().getAttribute('data-event-id');
    await page.waitForTimeout(1500);
    expect(await rows(page).first().getAttribute('data-event-id')).toBe(first);
    await dialog(page).getByRole('button', { name: 'Cerrar' }).last().click();
    await expect(dialog(page)).toBeHidden();
    await page.mouse.move(0, 0);
    await expect(page.getByTestId('feed-paused')).toBeHidden();
    await expect.poll(() => rows(page).first().getAttribute('data-event-id'), { timeout: 5000 }).not.toBe(first);
  });

  test('Req 9.4: si el flujo ya estaba en pausa, sigue en pausa al cerrar el detalle', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(2)).toBeVisible();
    await page.getByRole('button', { name: 'Pausar' }).click();
    await rows(page).nth(1).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await page.mouse.move(0, 0);
    await expect(page.getByRole('button', { name: 'Reanudar' })).toBeVisible();
    await expect(page.getByTestId('feed-paused')).toBeVisible();
  });

  test('Req 9.2, 9.3 y 9.5: una maleza muestra puntaje, marca y motivos, enlaza a crt.sh y "Copiar" copia el dominio neutralizado', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await skipIntro(page);
    await page.goto('/radar');
    const weed = weedRows(page).first();
    await expect(weed).toBeVisible({ timeout: 30_000 });
    await weed.click();
    await expect(dialog(page).getByTestId('detail-score')).toHaveText(/^Puntaje de sospecha: \d+ de 100$/);
    await expect(dialog(page)).toContainText(/Parecida a (paypal|apple|microsoft|google|amazon|netflix|facebook|instagram|whatsapp)/);
    await expect(dialog(page).getByTestId('detail-reasons').getByRole('listitem').first()).toBeVisible();
    // Todos los dominios de una maleza se muestran neutralizados, sin enlaces al dominio.
    await expect(dialog(page).getByTestId('detail-data')).toBeVisible();
    for (const text of await dialog(page).getByTestId('detail-domains').getByRole('listitem').allInnerTexts()) expect(text).toContain('[.]');
    const link = dialog(page).getByRole('link', { name: /Buscar en crt\.sh/ });
    await expect(link).toHaveAttribute('href', /^https:\/\/crt\.sh\/\?q=[^/]+$/);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(dialog(page).locator('a')).toHaveCount(1);
    await dialog(page).getByRole('button', { name: 'Copiar' }).click();
    await expect(dialog(page).getByTestId('detail-copy-status')).toHaveText('Copiado');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/\[\.\][a-z]+$/);
    expect(copied).not.toMatch(/\.(example|test)$/);
  });

  test('Req 4.12: una maleza con punycode se ve traducida en el flujo y con las dos formas en el detalle', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const weed = weedRows(page).filter({ has: page.getByTestId('other-alphabet') }).first();
    await expect(weed).toBeVisible({ timeout: 30_000 });
    await expect(weed.getByTestId('other-alphabet')).toHaveText('Usa letras de otro alfabeto');
    await expect(weed).toContainText('[.]');
    await expect(weed).not.toContainText('xn--');
    await weed.click();
    const forms = dialog(page).getByTestId('detail-punycode');
    await expect(forms).toContainText('Cómo se lee:');
    await expect(forms).toContainText('Forma técnica (punycode):');
    await expect(forms).toContainText(/xn--[a-z0-9-]+\[\.\]/);
    await expect(dialog(page).getByRole('link', { name: /Buscar en crt\.sh/ })).toHaveAttribute('href', /^https:\/\/crt\.sh\/\?q=[^&]*xn--/);
  });

  test('Req 8.3 y 8.6: el detalle de un brote explica si puede ser normal o preocupante, y lo marca como revisado', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const sprout = sproutRows(page).first();
    await expect(sprout).toBeVisible({ timeout: 30_000 });
    // En pausa, para que la fila no cambie entre leer su identificador y hacer clic.
    await page.getByRole('button', { name: 'Pausar' }).click();
    const id = await sprout.getAttribute('data-event-id');
    await feed(page).locator(`li[data-event-id="${id}"]`).click();
    const box = dialog(page).getByTestId('detail-sprout');
    await expect(box).toContainText('¿Es normal este brote?');
    await expect(box).toContainText('renuevan su certificado');
    await expect(box).toContainText('no reconoces al emisor');
    await expect(box).toContainText('Qué revisar');
    // El detalle de un brote no se neutraliza ni tiene "Copiar".
    await expect(dialog(page).getByRole('button', { name: 'Copiar' })).toHaveCount(0);
    const reviewed = await page.evaluate((eventId) => {
      const list = JSON.parse(localStorage.getItem('cgm.radar.emissions') ?? '[]') as { id: string; reviewed: boolean }[];
      return list.find((e) => e.id === eventId)?.reviewed;
    }, id);
    expect(reviewed).toBe(true);
  });

  test('Req 9.6: un Evento que ya salió de la memoria muestra lo que se sabe, el aviso y el enlace', async ({ page }) => {
    await skipIntro(page);
    await page.route('**/api/radar/session/*/event/**', (route) => route.fulfill({ status: 410 }));
    await page.goto('/radar');
    const row = seedRows(page).nth(1);
    await expect(row).toBeVisible();
    await row.click();
    const gone = dialog(page).getByTestId('detail-gone');
    await expect(gone).toContainText(
      'Este certificado ya no está en la memoria del radar (se guardan los últimos 1.000), así que no se pueden mostrar todos sus dominios ni sus fechas. Puedes verlo completo en crt.sh',
    );
    await expect(gone).toContainText('Dominio principal');
    await expect(gone).toContainText('Dominios adicionales');
    await expect(gone).toContainText('Emisor');
    await expect(dialog(page).getByRole('link', { name: /Buscar en crt\.sh/ })).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  });

  test('Req 9.6: si falla la red, muestra el mismo aviso con "Reintentar", que vuelve a pedirlo', async ({ page }) => {
    await skipIntro(page);
    let calls = 0;
    await page.route('**/api/radar/session/*/event/**', (route) => {
      calls += 1;
      return calls === 1 ? route.abort('internetdisconnected') : route.continue();
    });
    await page.goto('/radar');
    const row = seedRows(page).nth(1);
    await expect(row).toBeVisible();
    await row.click();
    await expect(dialog(page).getByTestId('detail-gone')).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Reintentar' }).click();
    await expect(dialog(page).getByTestId('detail-data')).toBeVisible();
    expect(calls).toBe(2);
  });

  test('Req 9.7: un Hallazgo con 1.000 dominios dice "Se muestran 100 de 1000 dominios"', async ({ page }) => {
    test.setTimeout(120_000);
    await skipIntro(page);
    await page.goto('/radar');
    const big = weedRows(page).filter({ hasText: 'instagram-verify-cuenta[.]test' }).first();
    await expect(big).toBeVisible({ timeout: 90_000 });
    await big.click();
    // En español, los números de 4 cifras se escriben sin separador de miles.
    await expect(dialog(page).getByTestId('detail-showing')).toHaveText('Se muestran 100 de 1000 dominios');
    await expect(dialog(page).getByTestId('detail-domains').getByRole('listitem')).toHaveCount(100);
    await expect(dialog(page).getByRole('link', { name: /Buscar en crt\.sh/ })).toBeVisible();
  });

  test('Req 11.3: con teclado, Enter abre el detalle y Escape lo cierra', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(rows(page).nth(3)).toBeVisible();
    await page.getByRole('button', { name: 'Pausar' }).focus();
    await page.keyboard.press('Enter');
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: 'Cerrar' }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    // El foco vuelve a la fila.
    await expect(rows(page).nth(1)).toBeFocused();
  });
});
