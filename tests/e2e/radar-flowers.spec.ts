import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// cert-radar, tareas 17 y 18: panel "Flores protegidas" y exportar hallazgos. Modo demo (Req 2.5).

const feed = (page: Page) => page.getByRole('list', { name: 'Flujo de certificados' });
const weedRows = (page: Page) => feed(page).locator('li[data-kind="weed"]');
const panel = (page: Page) => page.getByTestId('flowers-panel');
const brandItem = (page: Page, brand: string) => page.getByTestId('flowers-list').locator(`li[data-brand="${brand}"]`);

async function skipIntro(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
}

async function openPanel(page: Page) {
  await page.getByRole('button', { name: 'Editar flores protegidas' }).click();
  await expect(page.getByLabel('Marca', { exact: true })).toBeVisible();
}

async function addBrand(page: Page, brand: string, officials = '') {
  await page.getByLabel('Marca', { exact: true }).fill(brand);
  await page.getByLabel('Dominios oficiales (opcional)').fill(officials);
  await panel(page).getByRole('button', { name: 'Agregar' }).click();
}

/** Las peticiones PUT de la sesión (no la búsqueda), con su cuerpo. */
function trackUpdates(page: Page) {
  const sent: Record<string, unknown>[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && /\/api\/radar\/session\/[^/]+$/.test(r.url())) sent.push(r.postDataJSON());
  });
  return sent;
}

const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test.describe('cert-radar Requirement 6: Flores protegidas', () => {
  test('Req 6.1, 6.2, 6.6 y 6.8: agrega marcas con y sin Dominios oficiales, las envía al servidor y las conserva al recargar', async ({ page }) => {
    await skipIntro(page);
    const sent = trackUpdates(page);
    await page.goto('/radar');
    await expect(panel(page)).toContainText('9 marcas');
    await openPanel(page);
    await expect(brandItem(page, 'paypal')).toContainText('paypal.com');
    await addBrand(page, 'Banco Ejemplo', 'www.bancoejemplo.example');
    await expect(brandItem(page, 'bancoejemplo')).toContainText('bancoejemplo.example');
    await expect(page.getByTestId('flowers-notice')).toHaveText('Se agregó bancoejemplo.');
    await addBrand(page, 'tiendita');
    await expect(brandItem(page, 'tiendita')).toContainText('Sin dominios oficiales');
    await expect(panel(page)).toContainText('11 marcas');
    await expect.poll(() => sent.filter((b) => 'watchlist' in b).length).toBeGreaterThanOrEqual(2);
    expect((sent.filter((b) => 'watchlist' in b).at(-1)!.watchlist as { brand: string }[]).map((e) => e.brand)).toContain('tiendita');
    await page.reload();
    await expect(panel(page)).toContainText('11 marcas');
    expect(((await stored(page, 'cgm.radar.watchlist')) as { brand: string; officials: string[] }[]).find((e) => e.brand === 'bancoejemplo')).toEqual({
      brand: 'bancoejemplo',
      officials: ['bancoejemplo.example'],
    });
  });

  test('Req 6.3 y 6.4: explica qué caracteres se aceptan y no duplica una marca', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await openPanel(page);
    await addBrand(page, 'banco!');
    await expect(page.getByTestId('flowers-error')).toContainText('solo puede tener letras de la a a la z, números y guiones');
    await addBrand(page, 'PayPal');
    await expect(page.getByTestId('flowers-error')).toHaveText('La marca paypal ya está en tus flores protegidas.');
    await expect(page.getByTestId('flowers-list').locator('li[data-brand="paypal"]')).toHaveCount(1);
  });

  test('Req 6.5: con 50 marcas no deja agregar más y dice por qué', async ({ page }) => {
    await skipIntro(page);
    await page.addInitScript(() => {
      const list = Array.from({ length: 50 }, (_, i) => ({ brand: `marca${i}`, officials: [] }));
      localStorage.setItem('cgm.radar.watchlist', JSON.stringify(list));
    });
    await page.goto('/radar');
    await openPanel(page);
    await expect(panel(page).getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await expect(page.getByTestId('flowers-error')).toHaveText('Ya tienes 50 flores protegidas, el máximo. Quita una para agregar otra.');
  });

  test('Req 6.9: edita los Dominios oficiales de una marca inicial', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await openPanel(page);
    await page.getByRole('button', { name: 'Editar netflix' }).click();
    await page.getByLabel('Dominios oficiales de netflix').fill('netflix.com\nwww.nflxvideo.net');
    await panel(page).getByRole('button', { name: 'Guardar' }).click();
    await expect(brandItem(page, 'netflix')).toContainText('netflix.com, nflxvideo.net');
  });

  test('Req 6.10: sugiere como oficiales los dominios de Mi lista que contienen la marca, y los marca solo si se confirma', async ({ page }) => {
    await skipIntro(page);
    await page.addInitScript(() => localStorage.setItem('cgm.domains', JSON.stringify(['www.mibanco.example', 'tienda-otrobanco.example'])));
    await page.goto('/radar');
    await openPanel(page);
    await addBrand(page, 'mibanco');
    const suggestion = page.getByTestId('flowers-suggestion');
    await expect(suggestion).toContainText('mibanco.example');
    // Antes de confirmar, no es oficial.
    await expect(brandItem(page, 'mibanco')).toContainText('Sin dominios oficiales');
    await suggestion.getByRole('button', { name: 'Sí, marcarlos como oficiales' }).click();
    await expect(brandItem(page, 'mibanco')).toContainText('mibanco.example');
    await addBrand(page, 'otrobanco');
    await expect(suggestion).toContainText('tienda-otrobanco.example');
    await suggestion.getByRole('button', { name: 'No, dejarlos así' }).click();
    await expect(suggestion).toBeHidden();
    await expect(brandItem(page, 'otrobanco')).toContainText('Sin dominios oficiales');
  });

  test('Req 7.3: el umbral va de 50 a 95 de 5 en 5, se envía al servidor y se recuerda; un valor guardado inválido da 70', async ({ page }) => {
    await skipIntro(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('ya')) localStorage.setItem('cgm.radar.threshold', '72');
      sessionStorage.setItem('ya', '1');
    });
    const sent = trackUpdates(page);
    await page.goto('/radar');
    await openPanel(page);
    const slider = page.getByRole('slider', { name: /Umbral de sospecha/ });
    await expect(slider).toHaveValue('70');
    await expect(slider).toHaveAttribute('min', '50');
    await expect(slider).toHaveAttribute('max', '95');
    await expect(slider).toHaveAttribute('step', '5');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('threshold-value')).toHaveText('75');
    await expect.poll(() => sent.at(-1)).toEqual({ threshold: 75 });
    await page.reload();
    await openPanel(page);
    await expect(page.getByRole('slider', { name: /Umbral de sospecha/ })).toHaveValue('75');
  });

  test('Req 6.11: sin flores protegidas lo avisa junto al contador y "Restaurar lista inicial" las vuelve a poner', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await openPanel(page);
    for (const brand of ['paypal', 'apple', 'microsoft', 'google', 'amazon', 'netflix', 'facebook', 'instagram', 'whatsapp']) {
      await page.getByRole('button', { name: `Quitar ${brand}` }).click();
    }
    const empty = page.getByTestId('flowers-empty');
    await expect(empty).toContainText('No tienes flores protegidas: no se buscan imitaciones');
    await empty.getByRole('button', { name: 'Restaurar lista inicial' }).click();
    await expect(empty).toBeHidden();
    await expect(panel(page)).toContainText('9 marcas');
  });

  test('Req 6.7: al quitar una marca, las filas ya marcadas conservan su marca', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    const weed = weedRows(page).first();
    await expect(weed).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Pausar' }).click();
    const label = (await weed.getByTestId('weed-label').innerText()).match(/Parecida a (\S+)/)![1];
    await openPanel(page);
    await page.getByRole('button', { name: `Quitar ${label}` }).click();
    await expect(brandItem(page, label)).toHaveCount(0);
    await expect(weed.getByTestId('weed-label')).toContainText(`Parecida a ${label}`);
  });
});

test.describe('cert-radar Requirement 14: exportar hallazgos', () => {
  test('Req 14.1 a 14.3: descarga un CSV con BOM, columnas técnicas y malezas neutralizadas', async ({ page }) => {
    await skipIntro(page);
    await page.goto('/radar');
    await expect(weedRows(page).first()).toBeVisible({ timeout: 30_000 });
    await expect(feed(page).locator('li[data-kind="sprout"]').first()).toBeVisible({ timeout: 30_000 });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar hallazgos (CSV)' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^hallazgos-radar-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = readFileSync((await file.path())!, 'utf8');
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain('"Tipo","Dominio","Marca imitada","Puntaje","Motivos","Emisor","Hora (UTC)"');
    expect(text).toContain('"Dominio sospechoso"');
    expect(text).toContain('"Emisión inesperada"');
    expect(text).toMatch(/"Dominio sospechoso","[^"]*\[\.\][^"]*"/);
    expect(text).not.toMatch(/"Dominio sospechoso","[^"[]*\.(example|test)"/);
  });
});
