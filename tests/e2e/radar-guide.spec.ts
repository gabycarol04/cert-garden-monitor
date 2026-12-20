import { expect, test } from '@playwright/test';

// cert-radar, tarea 24: sección "Radar del jardín" de la Guía y botón de ayuda (?) de la vista Radar.
// Requirements 3.4, 3.5, 13.1 y 15.9.
const section = (page: import('@playwright/test').Page) => page.locator('section[aria-labelledby="guia-radar"]');

test.describe('cert-radar Requirements 3.5 y 15.9: sección "Radar del jardín" de la Guía', () => {
  test('Req 3.5: explica qué es Certificate Transparency, los colores, los brotes, las señales y el radar lleno', async ({ page }) => {
    await page.goto('/guia');
    const radar = section(page);
    await expect(radar.getByRole('heading', { level: 2, name: 'Radar del jardín' })).toBeVisible();
    for (const title of [
      'Qué es Certificate Transparency',
      'Qué significa cada color del flujo',
      'Los nombres del jardín y su término técnico',
      'Qué es un brote en tu terreno',
      'Por qué se marca una maleza imitadora',
      'Cuando el radar está lleno',
    ]) {
      await expect(radar.getByRole('heading', { level: 3, name: title })).toBeVisible();
    }
    await expect(radar.getByText(/registros públicos donde las autoridades certificadoras anotan/)).toBeVisible();
  });

  test('Req 13.3 y 15.8: cada color de la Guía se distingue también por ícono, texto y borde', async ({ page }) => {
    await page.goto('/guia');
    const weed = page.getByTestId('guide-color-weed');
    const sprout = page.getByTestId('guide-color-sprout');
    await expect(weed).toContainText('maleza imitadora');
    await expect(weed.locator('svg')).toHaveCount(1);
    await expect(sprout).toContainText('brote en tu terreno');
    await expect(sprout.locator('svg')).toHaveCount(1);
    await expect(page.getByTestId('guide-color-seed')).toContainText('semilla');
    await expect(weed).toHaveCSS('border-left-style', 'solid');
    await expect(sprout).toHaveCSS('border-left-style', 'dotted');
  });

  test('Req 15.9: cada término de la metáfora va acompañado de su término técnico', async ({ page }) => {
    await page.goto('/guia');
    const terms = page.getByTestId('guide-terms');
    for (const text of [
      'Semilla (certificado nuevo, o Evento)',
      'Maleza imitadora (dominio sospechoso)',
      'Brote en tu terreno (emisión inesperada)',
      'Flores protegidas (lista de vigilancia)',
      'Invernadero (modo demo)',
    ]) {
      await expect(terms.getByRole('term').filter({ hasText: text })).toBeVisible();
    }
  });

  test('Req 3.5 y 4.9: hay un ejemplo por cada señal, y todos van neutralizados', async ({ page }) => {
    await page.goto('/guia');
    const examples = page.getByTestId('guide-signal-example');
    await expect(examples).toHaveCount(6);
    const texts = await examples.allInnerTexts();
    expect(texts).toEqual([
      'paypal-login[.]example',
      'paypa1-cuenta[.]example',
      'paypall[.]example',
      'pаypal[.]example',
      'paypal-verificar-cuenta[.]example',
      'paypal.cuenta.segura.verifica[.]example',
    ]);
    // Ninguno termina en un punto que se pueda abrir: el último punto siempre es "[.]".
    for (const text of texts) expect(text).not.toMatch(/\.example$/);
  });

  test('Req 3.5 y 10.11: el enlace del aviso de radar lleno lleva a su apartado, que queda a la vista', async ({ page }) => {
    await page.goto('/guia#radar-lleno');
    const heading = page.getByRole('heading', { level: 3, name: 'Cuando el radar está lleno' });
    await expect(heading).toBeInViewport();
    await expect(page.locator('#radar-lleno')).toContainText('Reintentar');
  });

  test('Req 13.1: la sección se ve en inglés, con los nombres y los términos técnicos en inglés', async ({ page }) => {
    await page.goto('/guia');
    await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
    const radar = section(page);
    await expect(radar.getByRole('heading', { level: 2, name: 'Garden radar' })).toBeVisible();
    await expect(radar.getByRole('heading', { level: 3, name: 'What Certificate Transparency is' })).toBeVisible();
    await expect(radar.getByRole('heading', { level: 3, name: 'When the radar is full' })).toBeVisible();
    const terms = page.getByTestId('guide-terms');
    for (const text of ['Seed (new certificate, or Event)', 'Look-alike weed (suspicious domain)', 'Sprout on your plot (unexpected issuance)', 'Protected flowers (watchlist)', 'Greenhouse (demo mode)']) {
      await expect(terms.getByRole('term').filter({ hasText: text })).toBeVisible();
    }
    await expect(page.getByTestId('guide-signal-example').first()).toHaveText('paypal-login[.]example');
    await expect(radar).not.toContainText('Maleza imitadora');
  });

  test('Req 3.5: el enlace "Ver la guía" de la explicación inicial lleva a la sección "Radar del jardín"', async ({ page }) => {
    await page.goto('/radar');
    await page.getByRole('link', { name: 'Ver la guía' }).click();
    await expect(page).toHaveURL(/\/guia#radar$/);
    await expect(section(page).getByRole('heading', { level: 2, name: 'Radar del jardín' })).toBeInViewport();
  });
});

test.describe('cert-radar Requirement 3.4: botón de ayuda (?) para volver a abrir la explicación inicial', () => {
  test('Req 3.4: tras cerrar la explicación, el botón (?) la vuelve a abrir, y de nuevo la cierra', async ({ page }) => {
    await page.goto('/radar');
    const intro = page.getByRole('region', { name: 'Qué muestra el radar' });
    await expect(intro).toBeVisible();
    await page.getByRole('button', { name: 'Entendido' }).click();
    await expect(intro).toHaveCount(0);
    const help = page.getByRole('button', { name: 'Ayuda: qué muestra el radar' });
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await help.click();
    await expect(intro).toBeVisible();
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    await help.click();
    await expect(intro).toHaveCount(0);
  });

  test('Req 3.4 y 11.3: se abre con el teclado y el foco queda en el título de la explicación', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
    await page.goto('/radar');
    const help = page.getByRole('button', { name: 'Ayuda: qué muestra el radar' });
    await help.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Qué muestra el radar' })).toBeFocused();
  });

  test('Req 3.4: reabrir la explicación no cambia lo guardado para la próxima visita, y el botón tiene tamaño táctil', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
    await page.goto('/radar');
    const help = page.getByRole('button', { name: 'Ayuda: qué muestra el radar' });
    const box = await help.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await help.click();
    await page.getByRole('button', { name: 'Entendido' }).click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Qué muestra el radar' })).toHaveCount(0);
  });

  test('Req 13.1: el botón de ayuda y su nombre accesible también están en inglés', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
    await page.goto('/radar');
    await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('button', { name: 'Help: what the radar shows' })).toBeVisible();
  });
});
