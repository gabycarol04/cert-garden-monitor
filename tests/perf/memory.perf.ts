import { expect, test, type CDPSession, type Page } from '@playwright/test';

/**
 * Memoria de la página con el Radar abierto 30 minutos en Modo demo a 20 Eventos por segundo (cert-radar,
 * tarea 23; Requirement 11.2): al final no puede pasar de 1,5 veces la medida a los 5 minutos. Usa el
 * servidor del puerto 3201. Mide la memoria de JavaScript que sigue en uso después de pedir una limpieza
 * (`HeapProfiler.collectGarbage`), que es lo que de verdad retiene la página. Dura unos 31 minutos.
 */
const BASE = 'http://localhost:3201';
const MINUTE = 60_000;
const MAX_RATIO = 1.5;

async function usedHeapMb(client: CDPSession): Promise<number> {
  await client.send('HeapProfiler.collectGarbage');
  const { metrics } = await client.send('Performance.getMetrics');
  const heap = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
  return heap / 1_048_576;
}

const domNodes = (page: Page) => page.evaluate(() => document.getElementsByTagName('*').length);

test('Req 11.2: tras 30 minutos a 20 Eventos por segundo, la memoria es como máximo 1,5 veces la de los 5 minutos', async ({ page }) => {
  test.setTimeout(40 * MINUTE);
  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
  await page.goto(`${BASE}/radar`);
  await expect(page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem').first()).toBeVisible();

  const started = Date.now();
  const sleepUntil = (minutes: number) => page.waitForTimeout(Math.max(0, started + minutes * MINUTE - Date.now()));
  const samples: { minute: number; heapMb: number; nodes: number }[] = [];
  for (const minute of [5, 10, 15, 20, 25, 30]) {
    await sleepUntil(minute);
    samples.push({ minute, heapMb: await usedHeapMb(client), nodes: await domNodes(page) });
  }
  const at5 = samples[0].heapMb;
  const at30 = samples.at(-1)!.heapMb;
  console.info(
    `[perf 11.2] Memoria de JavaScript en uso (MB) y nodos del DOM: ${samples.map((s) => `min ${s.minute}: ${s.heapMb.toFixed(1)} MB / ${s.nodes}`).join('; ')}. ` +
      `Razón 30 min / 5 min: ${(at30 / at5).toFixed(2)} (máximo ${MAX_RATIO}).`,
  );

  // La conexión sigue viva y el servidor recibió todo lo que mandó el Modo demo (Requirement 12.10).
  const total = Number((await page.getByTestId('counter-total').innerText()).replace(/\D/g, ''));
  expect(total).toBeGreaterThan(20 * 60 * 25);
  await expect(page.getByTestId('counter-capacity-dropped')).toHaveCount(0);
  expect(at30).toBeLessThanOrEqual(at5 * MAX_RATIO);
});