import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Pruebas de rendimiento del servidor del Radar (cert-radar, tarea 23): `npm run test:perf`, primera parte.
 * Solo toma `tests/perf/detection.perf.ts`; las de navegador usan `playwright.perf.config.ts`.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/perf/detection.perf.ts'],
    testTimeout: 300_000,
    env: { CT_SOURCE_URL: '' },
  },
});