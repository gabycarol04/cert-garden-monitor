import { expect, test, type Page } from '@playwright/test';

// Requirement 4.8, 4.12 a 4.14 y 16.9 a 16.14. La API se simula para no depender de internet.
function fakeResult(domain: string) {
  return {
    domain,
    host: domain,
    port: 443,
    status: 'HEALTHY',
    daysRemaining: 60,
    expiredDays: null,
    notAfter: '2030-01-01T00:00:00.000Z',
    notBefore: '2024-01-01T00:00:00.000Z',
    issuer: 'Prueba CA',
    commonName: domain,
    san: [domain],
    issues: [],
    error: null,
    errorMessage: null,
    checkedAt: '2025-06-01T00:00:00.000Z',
    cached: false,
  };
}

async function mockApi(page: Page) {
  await page.route('**/api/check', async (route) => {
    const { domains } = route.request().postDataJSON() as { domains: string[] };
    await route.fulfill({ json: { results: domains.map(fakeResult) } });
  });
}

async function openWith(page: Page, domains: string[]) {
  await mockApi(page);
  await page.addInitScript((list) => {
    if (!sessionStorage.getItem('cgm.seeded')) {
      localStorage.setItem('cgm.domains', JSON.stringify(list));
      sessionStorage.setItem('cgm.seeded', '1');
    }
  }, domains);
  await page.goto('/dominios');
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('cgm.domains') ?? '[]') as string[]);
const fileInput = (page: Page) => page.locator('input[type="file"]');
const choose = (page: Page, name: string, content: string) =>
  fileInput(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
const preview = (page: Page) => page.getByTestId('import-preview');
const myList = (page: Page) => page.getByRole('list', { name: 'Mi lista' });
const fifty = (n: number) => Array.from({ length: n }, (_, i) => `d${i}.com`);

test('Req 16.9, 16.10, 16.13 y 4.12: vista previa, confirmar y resumen', async ({ page }) => {
  await openWith(page, ['ya.com']);
  await choose(page, 'mios.txt', 'uno.com\ndos.com\nUNO.com\nya.com\nno_valido\ntres.com');

  const p = preview(page);
  await expect(p).toBeVisible();
  await expect(p).toBeFocused();
  await expect(page.getByRole('region', { name: 'Vista previa de mios.txt' })).toBeVisible();
  await expect(p.getByText('Se agregarán 3 dominios.')).toBeVisible();
  await expect(p.getByText('Repetidos (2)')).toBeVisible();
  await expect(p.getByText('No válidos (1)')).toBeVisible();

  // Las listas están cerradas hasta abrirlas.
  await expect(p.locator('details[data-group="dup"]')).not.toHaveAttribute('open', '');
  await p.getByText('Repetidos (2)').click();
  await expect(p.locator('details[data-group="dup"]')).toContainText('ya.com');

  // Req 16.10: nada se agrega hasta confirmar.
  expect(await stored(page)).toEqual(['ya.com']);

  await p.getByRole('button', { name: 'Importar 3 dominios' }).click();
  await expect(p).toHaveCount(0);
  expect(await stored(page)).toEqual(['ya.com', 'uno.com', 'dos.com', 'tres.com']);

  const summary = page.getByTestId('add-summary');
  await expect(summary).toHaveAttribute('data-kind', 'warning');
  await expect(summary).toContainText('Se agregaron 3 dominios. Se omitieron 3.');

  // Sin duplicados en el jardín.
  await page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: 'Jardín' }).click();
  await expect(page.getByRole('button', { name: /^uno\.com:/ })).toHaveCount(1);
});

test('Req 16.11 y 16.14: cancelar y Esc dejan Mi lista igual y devuelven el foco', async ({ page }) => {
  await openWith(page, ['ya.com']);

  await choose(page, 'a.txt', 'uno.com dos.com');
  await preview(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(preview(page)).toHaveCount(0);
  await expect(fileInput(page)).toBeFocused();
  expect(await stored(page)).toEqual(['ya.com']);

  await choose(page, 'a.txt', 'uno.com dos.com');
  await expect(preview(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(preview(page)).toHaveCount(0);
  await expect(fileInput(page)).toBeFocused();
  expect(await stored(page)).toEqual(['ya.com']);
  await expect(myList(page).getByRole('listitem')).toHaveCount(1);
});

test('Req 16.12: archivo sin dominios válidos y archivo vacío', async ({ page }) => {
  await openWith(page, ['ya.com']);

  await choose(page, 'malos.txt', 'no_valido\nya.com\notro inválido');
  await expect(preview(page).getByText('Este archivo no tiene ningún dominio para agregar.')).toBeVisible();
  await expect(preview(page).getByText('No válidos (3)')).toBeVisible();
  await expect(preview(page).getByText('Repetidos (1)')).toBeVisible();
  await expect(preview(page).getByRole('button', { name: /^Importar/ })).toHaveCount(0);

  await preview(page).getByRole('button', { name: 'Cancelar' }).click();
  await choose(page, 'vacio.txt', '  \n  ');
  await expect(preview(page).getByText('El archivo está vacío.')).toBeVisible();
  await expect(preview(page).getByRole('button', { name: /^Importar/ })).toHaveCount(0);
  expect(await stored(page)).toEqual(['ya.com']);
});

test('Req 16.9, 4.14 y 4.8: un archivo que supera el límite', async ({ page }) => {
  await openWith(page, fifty(49));
  await choose(page, 'tres.txt', 'x1.com x2.com x3.com');

  await expect(preview(page).getByText('Se agregará 1 dominio.')).toBeVisible();
  await expect(preview(page).getByText('Sin espacio en Mi lista (2)')).toBeVisible();
  await preview(page).getByRole('button', { name: 'Importar 1 dominio' }).click();

  expect(await stored(page)).toHaveLength(50);
  const summary = page.getByTestId('add-summary');
  await expect(summary).toHaveAttribute('data-kind', 'error');
  await expect(summary).toContainText('2 dominios no se agregaron porque Mi lista llegó al máximo de 50.');

  // Req 4.8: lista llena, con controles desactivados pero visibles y aviso informativo.
  await expect(page.getByLabel('Agregar dominio')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Agregar', exact: true })).toBeDisabled();
  await expect(fileInput(page)).toBeDisabled();
  await expect(page.getByText('Importar archivo .txt')).toBeVisible();
  await expect(page.getByText(/Mi lista está llena \(50 de 50\)/)).toBeVisible();
});

test('Req 16.13: un doble clic en "Importar" agrega los dominios una sola vez', async ({ page }) => {
  await openWith(page, []);
  await choose(page, 'a.txt', 'uno.com dos.com');
  await preview(page).getByRole('button', { name: 'Importar 2 dominios' }).dblclick();
  expect(await stored(page)).toEqual(['uno.com', 'dos.com']);
  await expect(page.getByTestId('add-summary')).toContainText('Se agregaron 2 dominios.');
});

test('Req 16.13: al confirmar se calcula contra Mi lista actual', async ({ page }) => {
  await openWith(page, []);
  await choose(page, 'a.txt', 'uno.com dos.com');
  // Otra pestaña agrega uno.com mientras la vista previa está abierta.
  await page.evaluate(() => localStorage.setItem('cgm.domains', JSON.stringify(['uno.com'])));
  await preview(page).getByRole('button', { name: 'Importar 2 dominios' }).click();
  expect(await stored(page)).toEqual(['uno.com', 'dos.com']);
  await expect(page.getByTestId('add-summary')).toContainText('Se agregó 1 dominio. Se omitió 1.');
});

test('Req 4.13: llegar justo a 50 muestra confirmación y aviso informativo, sin error', async ({ page }) => {
  await openWith(page, fifty(49));
  const input = page.getByLabel('Agregar dominio');
  await input.fill('ultimo.com');
  await input.press('Enter');

  const summary = page.getByTestId('add-summary');
  await expect(summary).toHaveAttribute('data-kind', 'success');
  await expect(summary).toHaveAttribute('role', 'status');
  await expect(page.getByText(/Mi lista está llena \(50 de 50\)/)).toBeVisible();
  await expect(page.locator('main form [role="alert"]')).toHaveCount(0);
});

test('Req 4.12 y 13.2: resumen al pegar texto, con cambio de idioma', async ({ page }) => {
  await openWith(page, ['a.com']);
  const input = page.getByLabel('Agregar dominio');
  await input.fill('a.com, b.com c.com\nmal_dominio');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();

  const summary = page.getByTestId('add-summary');
  await expect(summary).toContainText('Se agregaron 2 dominios. Se omitieron 2.');
  await expect(summary.getByText('Repetidos (1)')).toBeVisible();
  await expect(summary.getByText('No válidos (1)')).toBeVisible();

  await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
  await expect(summary).toContainText('2 domains were added. 2 were skipped.');
  await expect(summary.getByText('Duplicates (1)')).toBeVisible();
});
