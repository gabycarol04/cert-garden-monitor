import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Versión de producción: no choca con un "npm run dev" abierto y prueba lo mismo que se publicaría.
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    // Modo demo siempre, aunque haya una Fuente CT configurada (cert-radar, Req 2.5). En local todas las
    // pestañas comparten un solo cupo por IP, y la suite abre el Radar muchas veces por minuto (Req 10.16).
    env: { CT_SOURCE_URL: '', RADAR_SESSIONS_PER_IP_PER_MIN: '1000' },
    url: `http://localhost:${PORT}/jardin`,
    timeout: 480_000,
    reuseExistingServer: false,
  },
});
