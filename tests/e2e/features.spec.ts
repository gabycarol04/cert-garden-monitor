import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

// Requirement 2.9, 12, 13, 14, 15 y 16. La API se simula para no depender de internet.
function fakeResult(domain: string) {
  return {
    domain,
    host: domain,
    port: 443,
    status: domain.startsWith('vencido') ? 'ROTTEN' : 'HEALTHY',
    daysRemaining: domain.startsWith('vencido') ? -4 : 60,
    expiredDays: domain.startsWith('vencido') ? 3 : null,
    notAfter: '2030-01-01T00:00:00.000Z',
    notBefore: '2024-01-01T00:00:00.000Z',
    issuer: domain.startsWith('malo') ? '=HYPERLINK("http://x")' : 'Prueba CA',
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
  const calls: string[][] = [];
  await page.route('**/api/check', async (route) => {
    const { domains } = route.request().postDataJSON() as { domains: string[] };
    calls.push(domains);
    await route.fulfill({ json: { results: domains.map(fakeResult) } });
  });
  return calls;
}

const nav = (page: Page) => page.locator('nav#menu-principal');

test('Req 2.9: el botón de colapsar es solo un ícono, con nombre y tooltip', async ({ page }) => {
  await mockApi(page);
  await page.goto('/jardin');
  const button = page.getByRole('button', { name: 'Colapsar menú' });
  await expect(button).toBeVisible();
  // Lo único con texto dentro del botón es el tooltip, que está oculto hasta pasar el cursor.
  await expect(button.locator(':scope > :not(svg):not([role="tooltip"])')).toHaveCount(0);
  await expect(page.getByRole('tooltip', { name: 'Colapsar menú' })).toBeHidden();
  await button.hover();
  await expect(page.getByRole('tooltip', { name: 'Colapsar menú' })).toBeVisible();
});

test.describe('Requirement 12: modo claro y oscuro', () => {
  test('Req 12.1: sigue al sistema la primera vez', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();
    await mockApi(page);
    await page.goto('/jardin');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await context.close();
  });

  test('Req 12.2 y 12.3: cambia sin recargar y se recuerda al recargar', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await mockApi(page);
    await page.goto('/jardin');
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.getByRole('button', { name: 'Cambiar a modo claro' })).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.getByRole('button', { name: 'Cambiar a modo claro' }).click();
    await page.reload();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });
});

test.describe('Requirement 13: idioma', () => {
  test('Req 13.1 a 13.5: cambia a inglés sin volver a revisar y lo recuerda', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/jardin');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('button', { name: /github\.com: Sana/ })).toBeVisible();
    const before = calls.length;

    await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Garden', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /github\.com: Healthy, expires in 60 days/ })).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'My domains' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(calls.length).toBe(before);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Garden', level: 1 })).toBeVisible();
    await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click();
    await expect(page.getByRole('heading', { name: 'Jardín', level: 1 })).toBeVisible();
  });
});

test.describe('Requirement 14: guía', () => {
  test('Req 14.1 a 14.4: la guía muestra todos los estados y un jardín de muestra', async ({ page }) => {
    await mockApi(page);
    await page.addInitScript(() => localStorage.setItem('cgm.domains', JSON.stringify(['propio.com'])));
    await page.goto('/jardin');
    await nav(page).getByRole('link', { name: 'Guía' }).click();
    await expect(page).toHaveURL(/\/guia$/);

    for (const status of ['HEALTHY', 'WILTING', 'DRY', 'ROTTEN', 'ERROR']) {
      await expect(page.locator(`[data-guide-status="${status}"]`)).toBeVisible();
    }
    await expect(page.getByText('Faltan más de 30 días para que venza.').first()).toBeVisible();

    const sample = page.getByRole('list', { name: 'Jardín de muestra' });
    await expect(page.getByText('Ejemplo', { exact: true })).toBeVisible();
    for (const status of ['HEALTHY', 'WILTING', 'DRY', 'ROTTEN', 'ERROR']) {
      await expect(sample.locator(`[data-status="${status}"]`).first()).toBeVisible();
    }
  });

  test('Req 14.5: la lista de ejemplo enlaza a la guía', async ({ page }) => {
    await mockApi(page);
    await page.goto('/jardin');
    await page.getByRole('link', { name: 'mira la guía con todos los estados' }).click();
    await expect(page).toHaveURL(/\/guia$/);
  });
});

test.describe('Requirement 15: diseño de plantas y contenido', () => {
  test('Req 15.2 y 15.3: "Expira en" sobre los días y tarjeta Podrida clara en modo claro', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await mockApi(page);
    await page.addInitScript(() => localStorage.setItem('cgm.domains', JSON.stringify(['sano.com', 'vencido.com'])));
    await page.goto('/jardin');

    const healthy = page.getByRole('button', { name: /^sano\.com: Sana, expira en 60 días/ });
    await expect(healthy).toBeVisible();
    await expect(healthy).toContainText('Expira en');

    const rotten = page.getByRole('button', { name: /^vencido\.com: Podrida, Vencido hace 3 días/ });
    await expect(rotten).not.toContainText('Expira en');
    const bg = await rotten.evaluate((el) => getComputedStyle(el).backgroundColor);
    const [r, g, b] = bg.match(/\d+/g)!.map(Number);
    expect((r + g + b) / 3).toBeGreaterThan(200); // fondo claro, no negro

    await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    const darkBg = await rotten.evaluate((el) => getComputedStyle(el).backgroundColor);
    const [dr, dg, db] = darkBg.match(/[\d.]+/g)!.map(Number);
    expect((dr + dg + db) / 3).toBeLessThan(60);
  });

  test('Req 15.5: el contenido usa todo el ancho junto al menú', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await mockApi(page);
    for (const path of ['/dominios', '/guia']) {
      await page.goto(path);
      const main = await page.locator('main').boundingBox();
      const child = await page.locator('main > *').first().boundingBox();
      expect(child!.width).toBeGreaterThan(main!.width - 60);
    }
  });

  test('Req 15.6: el selector de idioma son botones con el estilo de la barra', async ({ page }) => {
    await mockApi(page);
    await page.goto('/jardin');
    await expect(page.locator('header select')).toHaveCount(0);
    const group = page.getByRole('group', { name: 'Idioma' });
    await expect(group.getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true');
    await expect(group.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('Requirement 16: importar y exportar', () => {
  test('Req 16.1 y 16.2: explica qué archivo acepta y rechaza otros tipos', async ({ page }) => {
    await mockApi(page);
    await page.goto('/dominios');
    await expect(page.getByText(/Acepta un archivo de texto \(\.txt\) con un dominio por línea/)).toBeVisible();

    const input = page.locator('input[type="file"]');
    await input.setInputFiles({ name: 'dominios.json', mimeType: 'application/json', buffer: Buffer.from('["a.com"]') });
    await expect(page.getByText(/"dominios\.json" no es un archivo \.txt/)).toBeVisible();
    await expect(page.getByText('Todavía no agregaste dominios.')).toBeVisible();

    await input.setInputFiles({ name: 'mis.txt', mimeType: 'text/plain', buffer: Buffer.from('uno.com\ndos.com, tres.com') });
    await expect(page.getByRole('list', { name: 'Mi lista' }).getByRole('listitem')).toHaveCount(3);
  });

  test('Req 16.3, 16.4 y 16.7: exporta la lista y el reporte CSV', async ({ page }) => {
    await mockApi(page);
    await page.addInitScript(() =>
      localStorage.setItem('cgm.domains', JSON.stringify(['sano.com', 'vencido.com', 'malo.com'])),
    );
    await page.goto('/dominios');
    await expect(page.getByRole('list', { name: 'Mi lista' }).getByText('Sana').first()).toBeVisible();

    const [txt] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar lista (.txt)' }).click(),
    ]);
    expect(txt.suggestedFilename()).toBe('mis-dominios.txt');
    expect(await readFile((await txt.path())!, 'utf8')).toBe('sano.com\nvencido.com\nmalo.com\n');

    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Reporte CSV' }).click()]);
    expect(csv.suggestedFilename()).toMatch(/^reporte-certificados-\d{4}-\d{2}-\d{2}\.csv$/);
    const content = await readFile((await csv.path())!, 'utf8');
    const lines = content.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^"vencido\.com","Podrida","Vencido hace 3 días"/);
    expect(content).toContain(`"'=HYPERLINK(""http://x"")"`);
  });

  test('Req 16.5, 16.6 y 16.8: el reporte PDF se abre para imprimir, sin menú ni botones', async ({ page }) => {
    await mockApi(page);
    await page.addInitScript(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () => {
        (window as unknown as { __printed: number }).__printed++;
      };
    });
    await page.goto('/lista');
    await expect(page.getByRole('cell', { name: 'Prueba CA' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Reporte PDF' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

    await page.emulateMedia({ media: 'print' });
    const report = page.getByTestId('print-report');
    await expect(report).toBeVisible();
    await expect(report.getByRole('heading', { name: 'Reporte de certificados' })).toBeVisible();
    await expect(report.getByText(/Generado el/)).toBeVisible();
    await expect(report.getByRole('cell', { name: 'github.com', exact: true })).toBeVisible();
    await expect(nav(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Revisar ahora' })).toBeHidden();
  });
});
