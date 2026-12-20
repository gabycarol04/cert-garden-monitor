import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * `npm test`: solo pruebas que no dependen de internet.
 * Las que se conectan a servicios reales están en vitest.integration.config.ts (`npm run test:integration`).
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    testTimeout: 20_000,
    // Las pruebas nunca usan la Fuente CT real, aunque esté configurada en la terminal (cert-radar, Req 2.5).
    env: { CT_SOURCE_URL: '' },
  },
});
