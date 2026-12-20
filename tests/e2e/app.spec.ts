import { expect, test, type Page } from '@playwright/test';

// Requirement 10.5. La API se simula para que las pruebas no dependan de internet.
function fakeResult(domain: string) {
  return {
    domain,
    host: domain.split(':')[0],
    port: Number(domain.split(':')[1] ?? 443),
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
  const calls: string[][] = [];
  await page.route('**/api/check', async (route) => {
    const { domains } = route.request().postDataJSON() as { domains: string[] };
    calls.push(domains);
    await route.fulfill({ json: { results: domains.map(fakeResult) } });
  });
  return calls;
}

const nav = (page: Page) => page.locator('nav#menu-principal');

test.describe('Requirement 2: menú lateral', () => {
  test('Req 2.2 a 2.5: colapsa, muestra tooltips, expande y lo recuerda al recargar', async ({ page }) => {
    await mockApi(page);
    await page.goto('/jardin');
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'false');
    await expect(nav(page).getByText('Lista', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Colapsar menú' }).click();
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'true');
    await expect(nav(page)).toHaveCSS('width', '64px');

    await nav(page).getByRole('link', { name: 'Lista' }).hover();
    await expect(page.getByRole('tooltip', { name: 'Lista' })).toBeVisible();

    await page.reload();
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'true');

    await page.getByRole('button', { name: 'Expandir menú' }).click();
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'false');
    await page.reload();
    await expect(nav(page)).toHaveAttribute('data-collapsed', 'false');
  });

  test('Req 2.8: se usa con Tab y Enter', async ({ page }) => {
    await mockApi(page);
    await page.goto('/jardin');
    const listLink = nav(page).getByRole('link', { name: 'Lista' });
    for (let i = 0; i < 10 && !(await listLink.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(listLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/lista$/);
  });

  test('Req 2.6: en móvil se abre como panel y se cierra al elegir una opción', async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/jardin');
    await expect(nav(page)).toBeHidden();
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    const mobileNav = page.locator('nav#menu-movil');
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole('link', { name: 'Lista' }).click();
    await expect(page).toHaveURL(/\/lista$/);
    await expect(mobileNav).toBeHidden();
    // Req 1.5: sin desplazamiento horizontal
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('Requirement 3: vistas', () => {
  test('Req 3.5 y 2.7: cambiar de vista cambia la URL y no vuelve a consultar', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/jardin');
    await expect(page.getByRole('button', { name: /github\.com: Sana/ })).toBeVisible();
    expect(calls).toHaveLength(1);

    await nav(page).getByRole('link', { name: 'Lista' }).click();
    await expect(page).toHaveURL(/\/lista$/);
    await expect(nav(page).getByRole('link', { name: 'Lista' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Prueba CA' }).first()).toBeVisible();

    await nav(page).getByRole('link', { name: 'Mis dominios' }).click();
    await expect(page.getByLabel('Agregar dominio')).toBeVisible();
    await nav(page).getByRole('link', { name: 'Jardín' }).click();
    await expect(page.getByRole('button', { name: /github\.com: Sana/ })).toBeVisible();
    expect(calls).toHaveLength(1);
  });
});

test.describe('Requirement 4: gestión de dominios', () => {
  test('Req 4.1 a 4.7, 4.9 y 4.10: con la Lista de ejemplo a la vista, agrega, avisa, quita y conserva Mi lista', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/dominios');
    await expect(page.getByText(/lista de ejemplo/)).toBeVisible();

    const input = page.getByLabel('Agregar dominio');
    await input.fill('https://Ejemplo.com/ruta, otro.com:8443');
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();

    const list = page.getByRole('list', { name: 'Mi lista' });
    await expect(list.getByText('ejemplo.com', { exact: true })).toBeVisible();
    await expect(list.getByText('otro.com:8443', { exact: true })).toBeVisible();
    await expect.poll(() => calls.at(-1)).toEqual(['ejemplo.com', 'otro.com:8443']);

    await input.fill('ejemplo.com');
    await input.press('Enter');
    // Req 4.6 y 4.12: el repetido se indica en el resumen.
    const summary = page.getByTestId('add-summary');
    await expect(summary).toContainText('No se agregó ningún dominio. Se omitió 1.');
    await expect(summary.getByText('Repetidos (1)')).toBeVisible();

    await input.fill('no es valido');
    await input.press('Enter');
    // Req 4.5 y 4.12: los inválidos también.
    await expect(summary.getByText('No válidos (3)')).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(2);

    await page.reload();
    await expect(page.getByRole('list', { name: 'Mi lista' }).getByRole('listitem')).toHaveCount(2);

    await page.getByRole('button', { name: 'Quitar ejemplo.com' }).click();
    await expect(page.getByRole('list', { name: 'Mi lista' }).getByText('ejemplo.com', { exact: true })).toHaveCount(0);

    await nav(page).getByRole('link', { name: 'Jardín' }).click();
    await expect(page.getByRole('button', { name: /otro\.com:8443/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^ejemplo\.com/ })).toHaveCount(0);
  });

  test('Req 4.8: no permite más de 50 dominios', async ({ page }) => {
    await mockApi(page);
    await page.addInitScript(() => {
      localStorage.setItem('cgm.domains', JSON.stringify(Array.from({ length: 50 }, (_, i) => `d${i}.com`)));
    });
    await page.goto('/dominios');
    await expect(page.getByLabel('Agregar dominio')).toBeDisabled();
    await expect(page.getByText(/Mi lista está llena \(50 de 50\)/)).toBeVisible();
  });
});
