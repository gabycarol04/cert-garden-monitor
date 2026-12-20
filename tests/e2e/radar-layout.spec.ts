import { expect, test } from '@playwright/test';

// cert-radar, tarea 6.7: ajustes de la revisión de UI/UX. Requirements 13.6, 13.7 y 15.4; Requirement 8.4 del MVP.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
});

test.describe('cert-radar Requirement 13.6 y MVP 8.4: barra superior del Radar', () => {
  test('Req 13.6: en /radar no aparecen "Última revisión" ni "Revisar ahora"', async ({ page }) => {
    await page.goto('/radar');
    await expect(page.getByRole('heading', { level: 1, name: 'Radar del jardín' })).toBeVisible();
    await expect(page.getByTestId('last-check')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Revisar ahora' })).toHaveCount(0);
    // El idioma y el tema siguen en la barra.
    await expect(page.getByRole('group', { name: 'Idioma' })).toBeVisible();
  });

  test('MVP Req 8.4: en las vistas del jardín sí aparecen, también al volver del Radar', async ({ page }) => {
    for (const path of ['/jardin', '/lista', '/dominios', '/guia']) {
      await page.goto(path);
      await expect(page.getByTestId('last-check')).toBeVisible();
      await expect(page.getByRole('button', { name: /Revisar ahora|Revisando/ })).toBeVisible();
    }
    await page.goto('/radar');
    await expect(page.getByTestId('last-check')).toHaveCount(0);
    await page.locator('nav#menu-principal').getByRole('link', { name: 'Jardín' }).click();
    await expect(page.getByTestId('last-check')).toBeVisible();
  });
});

/**
 * Las cuatro tarjetas de contadores, medidas en el mismo instante y con la página ya quieta: al hidratarse, la
 * explicación inicial se quita y todo sube, así que medir de a una daría posiciones de dos momentos distintos.
 */
async function cardBoxes(page: import('@playwright/test').Page) {
  await expect(page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qué muestra el radar' })).toHaveCount(0);
  return page.evaluate(() =>
    ['counter-last60s', 'counter-total', 'counter-weeds', 'counter-sprouts'].map((id) => {
      const r = document.querySelector(`[data-testid="${id}"]`)!.parentElement!.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
}

test.describe('cert-radar Requirement 13.7: contadores en el celular', () => {
  test('Req 13.7: a 375 px los cuatro contadores van en una cuadrícula de 2 × 2', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/radar');
    const [a, b, c, d] = await cardBoxes(page);
    // Dos arriba, en la misma fila, y dos abajo.
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(Math.abs(c.y - d.y)).toBeLessThan(2);
    expect(c.y).toBeGreaterThan(a.y + a.height - 2);
    // Dos columnas: izquierda y derecha alineadas.
    expect(Math.abs(a.x - c.x)).toBeLessThan(2);
    expect(Math.abs(b.x - d.x)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(a.x + a.width - 2);
  });

  test('Req 13.7: en escritorio siguen en una fila de 4', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/radar');
    const ys = (await cardBoxes(page)).map((box) => box.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(2);
  });
});

test.describe('cert-radar Requirement 15.4: franja de semillas en el Modo demo', () => {
  test('Req 15.4: hay al menos 4 semillas animadas, cada una un grupo de Eventos, y cruzan a la velocidad del ritmo', async ({ page }) => {
    await page.goto('/radar');
    const strip = page.getByTestId('seed-strip');
    await expect(page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem').first()).toBeVisible();
    const seeds = strip.locator('.seed-drift');
    expect(await seeds.count()).toBeGreaterThanOrEqual(4);
    expect(await seeds.count()).toBeLessThanOrEqual(12);
    await expect(seeds.first()).toHaveCSS('animation-name', 'seed-drift');
    expect(['1', '5', '25', '100']).toContain(await strip.getAttribute('data-group-size'));
    const duration = Number(await strip.getAttribute('data-duration-s'));
    expect(duration).toBeGreaterThanOrEqual(6);
    expect(duration).toBeLessThanOrEqual(14);
    await expect(seeds.first()).toHaveCSS('animation-duration', `${Number(duration.toFixed(2))}s`);
  });
});
