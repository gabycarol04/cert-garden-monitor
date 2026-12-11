import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    // Las pruebas nunca usan la Fuente CT real, aunque esté configurada en la terminal (cert-radar, Req 2.5).
    env: { CT_SOURCE_URL: '' },
    testTimeout: 20_000,
  },
});
