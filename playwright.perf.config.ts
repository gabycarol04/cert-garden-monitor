import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas de rendimiento del Radar en el navegador (cert-radar, tarea 23): `npm run test:perf`, segunda parte.
 * Puerto 3200 con `RADAR_DEMO_RATE=500` (Requirement 11.1) y puerto 3201 con 20 Eventos por segundo
 * (Requirement 11.2); `scripts/perf-servers.mjs` arranca los dos. La prueba de memoria dura 30 minutos.
 */
export default defineConfig({
  testDir: 'tests/perf',
  testMatch: ['latency.perf.ts', 'memory.perf.ts'],
  timeout: 40 * 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3200', trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/perf-servers.mjs',
    url: 'http://localhost:3200/jardin',
    timeout: 600_000,
    reuseExistingServer: false,
  },
});