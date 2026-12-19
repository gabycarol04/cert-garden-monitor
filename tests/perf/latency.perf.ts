import { expect, test, type Page } from '@playwright/test';

/**
 * Latencia de la interfaz con el servidor recibiendo 500 Eventos por segundo (cert-radar, tarea 23;
 * Requirement 11.1). Mide, dentro del navegador, desde el momento real del clic o de la tecla (la marca
 * de tiempo del evento) hasta el cuadro siguiente al que ya muestra el cambio. Hace 20 intentos, la mitad
 * con el ratón y la mitad con el teclado, y exige menos de 100 ms en al menos 19.
 */
const ATTEMPTS = 20;
const LIMIT_MS = 100;
const PASSING = 19;

/** Espera el cambio de nombre del botón de pausa y devuelve cuántos ms pasaron desde la entrada. */
function watchResponse(page: Page, label: string): Promise<number> {
  return page.evaluate(
    (expected) =>
      new Promise<number>((resolve) => {
        let start: number | null = null;
        const onInput = (event: Event) => {
          if (start === null) start = event.timeStamp;
        };
        addEventListener('click', onInput, true);
        addEventListener('keydown', onInput, true);
        const changed = () => [...document.querySelectorAll('button')].some((b) => (b.textContent ?? '').trim().startsWith(expected));
        const frame = () => {
          if (start !== null && changed()) {
            // Un cuadro más: el cambio ya está en el DOM, y se ve cuando termina ese cuadro.
            requestAnimationFrame(() => {
              removeEventListener('click', onInput, true);
              removeEventListener('keydown', onInput, true);
              resolve(performance.now() - start!);
            });
            return;
          }
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
    label,
  );
}

test('Req 11.1: con 500 Eventos por segundo, el clic y la tecla responden en menos de 100 ms en al menos 19 de 20 intentos', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cgm.radar.introDismissed', 'true'));
  await page.goto('/radar');
  const rows = page.getByRole('list', { name: 'Flujo de certificados' }).getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  // El servidor de esta prueba manda 500 por segundo: se comprueba que de verdad llegan, no solo que el flujo se mueve.
  await expect.poll(async () => Number((await page.getByTestId('counter-last60s').innerText()).replace(/\D/g, '')), { timeout: 30_000 }).toBeGreaterThan(2500);
  await page.waitForTimeout(2000);

  const times: number[] = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    const pausing = i % 2 === 0;
    const response = watchResponse(page, pausing ? 'Reanudar' : 'Pausar');
    const button = page.getByRole('button', { name: pausing ? 'Pausar' : 'Reanudar' });
    if (i % 4 < 2) {
      await button.click();
    } else {
      await button.focus();
      await page.keyboard.press('Enter');
    }
    times.push(await response);
    await page.waitForTimeout(250);
  }

  const fast = times.filter((ms) => ms < LIMIT_MS).length;
  const sorted = [...times].sort((a, b) => a - b);
  console.info(
    `[perf 11.1] ${ATTEMPTS} intentos, ${fast} por debajo de ${LIMIT_MS} ms. Mínimo ${sorted[0].toFixed(1)} ms, mediana ${sorted[Math.floor(ATTEMPTS / 2)].toFixed(1)} ms, máximo ${sorted.at(-1)!.toFixed(1)} ms.`,
  );
  expect(fast).toBeGreaterThanOrEqual(PASSING);
  // Si el servidor descartó Eventos por capacidad, la medición no vale (Requirement 12.10).
  await expect(page.getByTestId('counter-capacity-dropped')).toHaveCount(0);
});