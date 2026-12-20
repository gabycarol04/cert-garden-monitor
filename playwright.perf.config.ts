import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas de rendimiento del Radar en el navegador (cert-radar, tarea 23): `npm run test:perf`, segunda parte.
 * Latencia del Requirement 11.1, con el servidor en el puerto 3200 a `RADAR_DEMO_RATE=500`. La memoria del
 * Requirement 11.2 dura 31 minutos y tiene su propio comando: `npm run test:soak`.
 */
export default defineConfig({
  testDir: 'tests/perf',
  testMatch: ['latency.perf.ts'],
  timeout: 5 * 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3200', trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/perf-server.mjs 3200 500',
    url: 'http://localhost:3200/jardin',
    timeout: 600_000,
    reuseExistingServer: false,
  },
});