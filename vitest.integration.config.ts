import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * `npm run test:integration`: pruebas que se conectan a servicios reales de internet (badssl.com y
 * github.com, Requirement 10.2 de cert-garden-monitor). Se corren aparte de `npm test` porque
 * dependen de la red y de que esos sitios respondan a tiempo.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    // El Verificador espera hasta 10 s por dominio; 15 s deja margen para que la prueba no corte antes.
    testTimeout: 15_000,
    // Un reintento automático, por si el sitio responde lento una vez.
    retry: 1,
    env: { CT_SOURCE_URL: '' },
  },
});
