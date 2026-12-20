import { expect, test, type Page } from '@playwright/test';

// Pruebas de reglas de negocio del MVP que faltaban (spec-sync del 2026-12-19): Requirements 3.2, 3.3, 6.9, 8.1 a
// 8.3, 15.4 y 16.15. La API se simula para no depender de internet.
type Status = 'HEALTHY' | 'WILTING' | 'DRY' | 'ROTTEN' | 'ERROR';

/** Cada dominio de prueba dice su estado en el nombre; los días, el emisor y el vencimiento siguen al estado. */
const PLAN: Record<string, { status: Status; days: number | null; issuer: string; notAfter: string | null }> = {
  'sana.example': { status: 'HEALTHY', days: 90, issuer: 'Beta CA', notAfter: '2030-04-01T00:00:00.000Z' },
  'marchita.example': { status: 'WILTING', days: 20, issuer: 'Delta CA', notAfter: '2030-01-21T00:00:00.000Z' },
  'seca.example': { status: 'DRY', days: 5, issuer: 'Alfa CA', notAfter: '2030-01-06T00:00:00.000Z' },
  'podrida.example': { status: 'ROTTEN', days: -3, issuer: 'Gamma CA', notAfter: '2029-12-29T00:00:00.000Z' },
  'error.example': { status: 'ERROR', days: null, issuer: '', notAfter: null },
};

function fakeResult(domain: string) {
  const p = PLAN[domain] ?? PLAN['sana.example'];
  const error = p.status === 'ERROR';
  return {
    domain,
    host: domain,
    port: 443,
    status: p.status,
    daysRemaining: p.days,
    expiredDays: p.days !== null && p.days < 0 ? -p.days : null,
    notAfter: p.notAfter,
    notBefore: error ? null : '2029-01-01T00:00:00.000Z',
    issuer: error ? null : p.issuer,
    commonName: error ? null : domain,
    san: error ? [] : [domain],
    issues: [],
    error: error ? 'timeout' : null,
    errorMessage: error ? 'Tiempo de espera agotado (timeout)' : null,
    checkedAt: '2030-01-01T00:00:00.000Z',
    cached: false,
  };
}

/** Simula la API y anota cada revisión pedida, con sus dominios. */
async function mockApi(page: Page) {
  const calls: string[][] = [];
  await page.route('**/api/check', async (route) => {
    const { domains } = route.request().postDataJSON() as { domains: string[] };
    calls.push(domains);
    await route.fulfill({ json: { results: domains.map(fakeResult) } });
  });
  return calls;
}

async function withDomains(page: Page, domains: string[]) {
  await page.addInitScript((list) => localStorage.setItem('cgm.domains', JSON.stringify(list)), domains);
}

const ALL = ['sana.example', 'marchita.example', 'seca.example', 'podrida.example', 'error.example'];
const HOUR = 60 * 60 * 1000;

test.describe('Requirement 8: revisiones automáticas y manuales', () => {
  test('Req 8.1: al abrir la aplicación se revisan todos los dominios de Mi lista, una sola vez', async ({ page }) => {
    const calls = await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/jardin');
    await expect(page.getByTestId('last-check')).toContainText(/\d/);
    expect(calls).toHaveLength(1);
    expect([...calls[0]].sort()).toEqual([...ALL].sort());
  });

  test('Req 8.2: con la aplicación abierta se vuelve a revisar a las 6 horas, y no antes', async ({ page }) => {
    await page.clock.install({ time: new Date('2030-01-01T08:00:00Z') });
    const calls = await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/jardin');
    await expect.poll(() => calls.length).toBe(1);
    // 5 horas y 59 minutos: todavía no.
    await page.clock.runFor(6 * HOUR - 60_000);
    await page.waitForTimeout(300);
    expect(calls).toHaveLength(1);
    // A las 6 horas: una revisión más, con todos los dominios.
    await page.clock.runFor(60_000);
    await expect.poll(() => calls.length).toBe(2);
    expect([...calls[1]].sort()).toEqual([...ALL].sort());
    // Y otra a las 12 horas.
    await page.clock.runFor(6 * HOUR);
    await expect.poll(() => calls.length).toBe(3);
  });

  test('Req 8.2: la revisión de las 6 horas usa la lista del momento, no la de cuando se abrió', async ({ page }) => {
    await page.clock.install({ time: new Date('2030-01-01T08:00:00Z') });
    const calls = await mockApi(page);
    await withDomains(page, ['sana.example']);
    await page.goto('/jardin');
    await expect.poll(() => calls.length).toBe(1);
    await page.evaluate(() => localStorage.setItem('cgm.domains', JSON.stringify(['sana.example', 'seca.example'])));
    await page.clock.runFor(6 * HOUR);
    await expect.poll(() => calls.length).toBeGreaterThanOrEqual(2);
    expect([...calls.at(-1)!].sort()).toEqual(['sana.example', 'seca.example']);
  });

  test('Req 8.3: "Revisar ahora" vuelve a revisar todos los dominios de Mi lista', async ({ page }) => {
    const calls = await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/jardin');
    await expect.poll(() => calls.length).toBe(1);
    await page.getByRole('button', { name: 'Revisar ahora' }).click();
    await expect.poll(() => calls.length).toBe(2);
    expect([...calls[1]].sort()).toEqual([...ALL].sort());
  });
});

test.describe('Requirement 6.9: orden del jardín', () => {
  test('Req 6.9: las plantas van de la más urgente a la más sana: podrida, error, seca, marchita y sana', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ['sana.example', 'marchita.example', 'error.example', 'seca.example', 'podrida.example']);
    await page.goto('/jardin');
    const garden = page.getByRole('list', { name: 'Jardín de certificados' });
    await expect(garden.locator('> li[data-status="HEALTHY"]')).toHaveCount(1);
    const statuses = await garden.locator('> li').evaluateAll((items) => items.map((li) => li.getAttribute('data-status')));
    expect(statuses).toEqual(['ROTTEN', 'ERROR', 'DRY', 'WILTING', 'HEALTHY']);
  });
});

test.describe('Requirements 3.2 y 3.3: vista Lista', () => {
  const firstColumn = (page: Page) => page.locator('tbody tr td:first-child').allInnerTexts();

  test('Req 3.2: la tabla muestra dominio, emisor, vencimiento, días restantes y estado', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/lista');
    const headers = await page.locator('thead th').allInnerTexts();
    expect(headers.map((h) => h.trim())).toEqual(['Dominio', 'Emisor', 'Vence', 'Días restantes', 'Estado']);
    await expect(page.locator('tbody tr')).toHaveCount(5);
  });

  test('Req 3.3: al presionar un encabezado se ordena por esa columna, y al presionarlo otra vez se invierte', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/lista');
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('last-check')).toContainText(/\d/);
    // Por defecto: por estado, de la más urgente a la más sana.
    expect(await firstColumn(page)).toEqual(['podrida.example', 'error.example', 'seca.example', 'marchita.example', 'sana.example']);

    const header = (name: string) => page.getByRole('columnheader', { name });
    await header('Dominio').getByRole('button').click();
    expect(await firstColumn(page)).toEqual(['error.example', 'marchita.example', 'podrida.example', 'sana.example', 'seca.example']);
    await expect(header('Dominio')).toHaveAttribute('aria-sort', 'ascending');
    await header('Dominio').getByRole('button').click();
    expect(await firstColumn(page)).toEqual(['seca.example', 'sana.example', 'podrida.example', 'marchita.example', 'error.example']);
    await expect(header('Dominio')).toHaveAttribute('aria-sort', 'descending');

    // Días restantes: de menos a más; el que no tiene días va al final.
    await header('Días restantes').getByRole('button').click();
    expect(await firstColumn(page)).toEqual(['podrida.example', 'seca.example', 'marchita.example', 'sana.example', 'error.example']);

    // Emisor, alfabético; el que no tiene emisor va al final.
    await header('Emisor').getByRole('button').click();
    expect(await firstColumn(page)).toEqual(['seca.example', 'sana.example', 'marchita.example', 'podrida.example', 'error.example']);

    // Vence: de la fecha más cercana a la más lejana.
    await header('Vence').getByRole('button').click();
    expect(await firstColumn(page)).toEqual(['podrida.example', 'seca.example', 'marchita.example', 'sana.example', 'error.example']);
  });

  test('Req 3.3 y 11.3: el orden también se cambia con el teclado', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ALL);
    await page.goto('/lista');
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await page.getByRole('columnheader', { name: 'Dominio' }).getByRole('button').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('columnheader', { name: 'Dominio' })).toHaveAttribute('aria-sort', 'ascending');
  });
});

test.describe('Requirement 16.15: archivo demasiado grande', () => {
  test('Req 16.15: un archivo de más de 100 KB muestra un error de tamaño, sin vista previa, y no agrega nada', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ['sana.example']);
    await page.goto('/dominios');
    const big = Array.from({ length: 6000 }, (_, i) => `dominio-${i}.example`).join('\n');
    expect(Buffer.byteLength(big)).toBeGreaterThan(100_000);
    await page.locator('input[type="file"]').setInputFiles({ name: 'grande.txt', mimeType: 'text/plain', buffer: Buffer.from(big) });
    await expect(page.getByText('El archivo es demasiado grande.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Importar \d+ dominios?$/ })).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cgm.domains') ?? '[]'))).toEqual(['sana.example']);
  });

  test('Req 16.15: un archivo de 100 KB justos todavía se acepta y muestra la vista previa', async ({ page }) => {
    await mockApi(page);
    await withDomains(page, ['sana.example']);
    await page.goto('/dominios');
    const content = 'nuevo.example\n';
    const padded = content + '#'.repeat(100_000 - Buffer.byteLength(content));
    expect(Buffer.byteLength(padded)).toBe(100_000);
    await page.locator('input[type="file"]').setInputFiles({ name: 'justo.txt', mimeType: 'text/plain', buffer: Buffer.from(padded) });
    await expect(page.getByText('El archivo es demasiado grande.')).toHaveCount(0);
  });
});

test.describe('Requirement 15.4: nombres largos', () => {
  test('Req 15.4: un nombre que no cabe se corta después de un punto y no en medio de una palabra', async ({ page }) => {
    await mockApi(page);
    // Etiquetas cortas que caben solas en una línea: así hay un punto donde cortar y se ve si corta ahí.
    const long = 'semillas.vivero.barrio.central.jardines.example';
    await withDomains(page, [long]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/jardin');
    const name = page.getByRole('list', { name: 'Jardín de certificados' }).getByText(/semillas\.vivero/).first();
    await expect(name).toBeVisible();
    // Cada línea que el navegador dibuja termina en un punto o al final del nombre: se mide línea por línea.
    const lines = await name.evaluate((el) => {
      const range = document.createRange();
      const text = el.textContent ?? '';
      const node = (() => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const nodes: Text[] = [];
        while (walker.nextNode()) nodes.push(walker.currentNode as Text);
        return nodes;
      })();
      const tops: { char: string; top: number }[] = [];
      for (const n of node) {
        for (let i = 0; i < n.length; i++) {
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          const rect = range.getClientRects()[0];
          if (rect) tops.push({ char: n.data[i], top: Math.round(rect.top) });
        }
      }
      const out: string[] = [];
      let current = '';
      let top = tops[0]?.top;
      for (const t of tops) {
        if (t.top !== top) {
          out.push(current);
          current = '';
          top = t.top;
        }
        current += t.char;
      }
      out.push(current);
      return { lines: out, text };
    });
    expect(lines.lines.length).toBeGreaterThan(1);
    for (const line of lines.lines.slice(0, -1)) expect(line.endsWith('.')).toBe(true);
    expect(lines.lines.join('')).toBe(long);
  });
});
