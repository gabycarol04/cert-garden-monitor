import { Linter } from 'eslint';
import { describe, expect, it, vi } from 'vitest';

/**
 * structure.md: nada de lib/checker ni de lib/radar puede importarse desde el navegador.
 *
 * Se usa la configuración real de `eslint.config.mjs`. Los plugins de Next.js se reemplazan por
 * listas vacías porque cargarlos tarda más de un minuto y no tienen que ver con esta regla; la regla
 * `no-restricted-imports` es del núcleo de ESLint y se prueba con su motor real.
 */
vi.mock('eslint-config-next/core-web-vitals', () => ({ default: [] }));
vi.mock('eslint-config-next/typescript', () => ({ default: [] }));

// La ruta va en una variable porque eslint.config.mjs no tiene tipos para TypeScript.
const CONFIG_PATH: string = '../../eslint.config.mjs';
const { default: config } = (await import(/* @vite-ignore */ CONFIG_PATH)) as { default: Linter.Config[] };
const linter = new Linter({ configType: 'flat' });

function restrictedMessages(filePath: string, source: string): string[] {
  return linter
    .verify(source, config, { filename: filePath })
    .filter((m) => m.ruleId === 'no-restricted-imports')
    .map((m) => m.message);
}

const BROWSER_FILES = ['src/components/RadarLintProbe.tsx', 'src/lib/client/radar-lint-probe.ts', 'src/lib/storage/radar-lint-probe.ts'];

describe('structure.md: lib/checker y lib/radar solo se usan en el servidor', () => {
  it('hay un solo bloque con no-restricted-imports, para que ninguno reemplace al otro', () => {
    expect(config.filter((block) => block.rules?.['no-restricted-imports'])).toHaveLength(1);
  });

  it.each(BROWSER_FILES)('%s no puede importar lib/radar', (file) => {
    expect(restrictedMessages(file, "import { hub } from '@/lib/radar/hub';\nexport const x = hub;\n")).toEqual([
      expect.stringContaining('lib/radar solo se usa en el servidor'),
    ]);
    expect(restrictedMessages(file, "import * as radar from '@/lib/radar';\nexport const x = radar;\n")).toHaveLength(1);
  });

  it.each(BROWSER_FILES)('%s sigue sin poder importar lib/checker', (file) => {
    expect(restrictedMessages(file, "import { checkTls } from '@/lib/checker/tls-check';\nexport const x = checkTls;\n")).toEqual([
      expect.stringContaining('lib/checker solo se usa en el servidor'),
    ]);
  });

  it('el navegador sí puede importar lib/radar-shared y lib/config', () => {
    const source =
      "import { neutralize } from '@/lib/radar-shared/neutralize';\nimport { RADAR_FEED_ROWS } from '@/lib/config/radar-limits';\nexport const x = [neutralize, RADAR_FEED_ROWS];\n";
    expect(restrictedMessages('src/components/RadarLintProbe.tsx', source)).toEqual([]);
  });

  it('el servidor (rutas de la API) sí puede importar lib/radar', () => {
    expect(restrictedMessages('src/app/api/radar/session/route.ts', "import { hub } from '@/lib/radar/hub';\nexport const x = hub;\n")).toEqual([]);
  });
});
