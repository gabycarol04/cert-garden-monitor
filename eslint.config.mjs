import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // El Verificador y el Radar solo corren en el servidor: los componentes del navegador no pueden importarlos.
    files: ['src/components/**/*.{ts,tsx}', 'src/lib/storage/**/*.ts', 'src/lib/client/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          // Las dos protecciones van en este mismo bloque: un segundo bloque con esta regla para
          // los mismos archivos reemplazaría a este y se perdería la del Verificador.
          patterns: [
            { group: ['@/lib/checker', '@/lib/checker/*'], message: 'lib/checker solo se usa en el servidor.' },
            { group: ['@/lib/radar', '@/lib/radar/*'], message: 'lib/radar solo se usa en el servidor.' },
          ],
        },
      ],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
]);
