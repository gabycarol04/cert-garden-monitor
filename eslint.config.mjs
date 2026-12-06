import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // El Verificador solo corre en el servidor: los componentes del navegador no pueden importarlo.
    files: ['src/components/**/*.{ts,tsx}', 'src/lib/storage/**/*.ts', 'src/lib/client/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@/lib/checker', '@/lib/checker/*'], message: 'lib/checker solo se usa en el servidor.' }] },
      ],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
]);
