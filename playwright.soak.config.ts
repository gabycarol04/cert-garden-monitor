import { defineConfig, devices } from '@playwright/test';

/**
 * Prueba de memoria del Radar (cert-radar, tarea 23; Requirement 11.2): `npm run test:soak`. Deja el Radar
 * abierto 30 minutos en Modo demo a 20 Eventos por segundo (servidor en el puerto 3201) y compara la memoria de
 * la página al final con la de los 5 minutos. Dura unos 31 minutos, así que va aparte de todo lo demás.
 */
export default defineConfig({
  testDir: 'tests/perf',
  testMatch: ['memory.perf.ts'],
  timeout: 40 * 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3201', trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/perf-server.mjs 3201 20',
    url: 'http://localhost:3201/jardin',
    timeout: 600_000,
    reuseExistingServer: false,
  },
});