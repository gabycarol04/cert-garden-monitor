import { describe, expect, it } from 'vitest';
import { daysLabel } from '@/lib/client/format';
import { SAMPLE_GARDEN } from '@/lib/client/sample-garden';
import { EXAMPLE_DOMAINS, parseTarget } from '@/lib/domains/parse';
import { dictionaries } from '@/lib/i18n';
import { en } from '@/lib/i18n/en';
import { es } from '@/lib/i18n/es';

/** Todas las claves del diccionario, con su ruta (por ejemplo "nav.guide"). */
function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('Requirement 13: idiomas', () => {
  it('Req 13.2: inglés tiene exactamente los mismos textos que español', () => {
    expect(keys(en).sort()).toEqual(keys(es).sort());
  });

  it('Req 13.2: ningún texto en inglés está vacío', () => {
    const empty = keys(en).filter((path) => {
      const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en);
      return typeof value === 'string' && value.trim() === '';
    });
    expect(empty).toEqual([]);
  });

  it('Req 13.4: el motivo del error se muestra en el idioma elegido', () => {
    const r = SAMPLE_GARDEN.find((p) => p.result.status === 'ERROR')!.result;
    expect(daysLabel(r, dictionaries.es)).toBe('Tiempo de espera agotado (timeout)');
    expect(daysLabel(r, dictionaries.en)).toBe('Connection timed out');
  });
});

describe('Requirement 14: guía y lista de ejemplo', () => {
  it('Req 14.3: el jardín de muestra tiene todos los estados', () => {
    const statuses = new Set(SAMPLE_GARDEN.map((p) => p.result.status));
    expect([...statuses].sort()).toEqual(['DRY', 'ERROR', 'HEALTHY', 'ROTTEN', 'WILTING']);
  });

  it('Req 14.5: la lista de ejemplo incluye un dominio que da Error y todos son válidos', () => {
    expect(EXAMPLE_DOMAINS).toContain('no-existe.invalid');
    for (const d of EXAMPLE_DOMAINS) expect(parseTarget(d)).not.toBeNull();
  });
});
