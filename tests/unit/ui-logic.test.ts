import { describe, expect, it } from 'vitest';
import { cardCaption, daysLabel, loadingCaption } from '@/lib/client/format';
import type { CertResult, CheckErrorCode } from '@/types/cert';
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

describe('Requirement 15: texto de dos líneas en las tarjetas', () => {
  const base = SAMPLE_GARDEN.find((p) => p.result.status === 'HEALTHY')!.result;
  const make = (extra: Partial<CertResult>): CertResult => ({ ...base, ...extra });

  it.each([
    ['HEALTHY', 74],
    ['WILTING', 21],
    ['DRY', 1],
  ] as const)('Req 15.2: %s muestra "Expira en" y los días', (status, days) => {
    const r = make({ status, daysRemaining: days });
    expect(cardCaption(r, es)).toEqual({ caption: 'Expira en', value: es.days(days) });
    expect(cardCaption(r, en)).toEqual({ caption: 'Expires in', value: en.days(days) });
  });

  it('Req 15.2: Podrida muestra "Vencido hace" y los días', () => {
    const r = make({ status: 'ROTTEN', daysRemaining: -13, expiredDays: 12 });
    expect(cardCaption(r, es)).toEqual({ caption: 'Vencido hace', value: '12 días' });
    expect(cardCaption(r, en)).toEqual({ caption: 'Expired', value: '12 days ago' });
    const one = make({ status: 'ROTTEN', expiredDays: 1 });
    expect(cardCaption(one, es).value).toBe('1 día');
    expect(cardCaption(one, en).value).toBe('1 day ago');
  });

  it('Req 15.2: Podrida vencida hace menos de un día muestra "Vencido" y "hoy"', () => {
    const r = make({ status: 'ROTTEN', daysRemaining: -1, expiredDays: 0 });
    expect(cardCaption(r, es)).toEqual({ caption: 'Vencido', value: 'hoy' });
    expect(cardCaption(r, en)).toEqual({ caption: 'Expired', value: 'today' });
  });

  it.each(Object.keys(es.errorsShort) as CheckErrorCode[])('Req 15.8: el error %s tiene motivo corto', (code) => {
    const r = make({ status: 'ERROR', error: code });
    for (const t of [es, en]) {
      const { caption, value } = cardCaption(r, t);
      expect(caption).toBe('Error');
      expect(value).toBe(t.errorsShort[code]);
      expect(value.split(' ').length).toBeLessThanOrEqual(3);
    }
  });

  it('Req 15.8: un error sin código muestra el texto genérico', () => {
    expect(cardCaption(make({ status: 'ERROR', error: null }), es)).toEqual({ caption: 'Error', value: 'Error' });
  });

  it('Req 15.2: mientras revisa muestra "Revisando…" y una raya', () => {
    expect(loadingCaption(es)).toEqual({ caption: 'Revisando…', value: '—' });
    expect(loadingCaption(en)).toEqual({ caption: 'Checking…', value: '—' });
  });
});
