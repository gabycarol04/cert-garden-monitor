import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkValidationSet, excludedDomains, readReason, sha256, VALIDATION_FILE } from '../../scripts/radar-validation';

const tuning = excludedDomains();
const SIGNALS = ['a', 'b', 'c', 'd'];

/** Un conjunto que cumple todo, con dominios que no están en el de ajuste. */
function validSet() {
  return {
    version: 1,
    imitations: Array.from({ length: 25 }, (_, i) => ({ domain: `zz-imitacion-${i}.example`, brand: 'paypal', signal: SIGNALS[i % 4] })),
    legitimate: Array.from({ length: 25 }, (_, i) => ({ domain: `zz-legitimo-${i}.com` })),
  };
}
const check = (value: unknown) => checkValidationSet(JSON.stringify(value), tuning);

describe('cert-radar Requirement 12.14: npm run radar:validation-check', () => {
  it('Req 12.14: un conjunto completo y correcto no tiene problemas', () => {
    expect(check(validSet())).toEqual([]);
  });

  it('Req 12.14: el conjunto v2 completado por la dueña del proyecto pasa la revisión', () => {
    expect(checkValidationSet(readFileSync(VALIDATION_FILE, 'utf8'), tuning)).toEqual([]);
  });

  it('Req 12.14: un archivo vacío, con el formato, pide completar las cantidades', () => {
    const errors = check({ version: 1, imitations: [], legitimate: [] });
    expect(errors).toContain('Faltan imitaciones: hay 0 y hacen falta 25.');
    expect(errors).toContain('Faltan legítimos: hay 0 y hacen falta 25.');
    expect(errors.filter((e) => e.startsWith('Faltan imitaciones de la señal'))).toHaveLength(4);
  });

  it('Req 12.14: detecta un dominio repetido dentro del archivo', () => {
    const set = validSet();
    set.legitimate[3].domain = set.legitimate[0].domain;
    expect(check(set)).toEqual([expect.stringContaining('"zz-legitimo-0.com" está repetido')]);
  });

  it('Req 12.14: detecta un dominio que ya está en el conjunto de ajuste', () => {
    const set = validSet();
    set.imitations[0].domain = 'paypa1.example';
    set.legitimate[0].domain = 'googly.com';
    const errors = check(set);
    expect(errors).toContain('imitations[0]: "paypa1.example" ya está en el conjunto de ajuste o en la validación v1.');
    expect(errors).toContain('legitimate[0]: "googly.com" ya está en el conjunto de ajuste o en la validación v1.');
  });

  it('Req 12.14: la v2 tampoco puede repetir un dominio de la validación v1, que quedó contaminada', () => {
    const set = validSet();
    set.legitimate[0].domain = 'googie.com';
    expect(check(set)).toEqual(['legitimate[0]: "googie.com" ya está en el conjunto de ajuste o en la validación v1.']);
  });

  it('Req 12.14: una imitación debe terminar en .example o .test, y un legítimo no', () => {
    const set = validSet();
    set.imitations[0].domain = 'paypal-login.com';
    set.legitimate[0].domain = 'algo.test';
    const errors = check(set);
    expect(errors).toEqual([expect.stringContaining('"paypal-login.com" debe terminar en .example o .test'), expect.stringContaining('"algo.test" termina en .example o .test')]);
  });

  it('Req 12.14: faltan cantidades si hay menos de 25 imitaciones, menos de 5 de una señal o menos de 25 legítimos', () => {
    const set = validSet();
    // Sin la señal (d) quedan 19; se toman 18 (6 de cada una de las otras tres señales).
    set.imitations = set.imitations.filter((i) => i.signal !== 'd').slice(0, 18);
    set.legitimate = set.legitimate.slice(0, 24);
    expect(check(set)).toEqual([
      'Faltan imitaciones: hay 18 y hacen falta 25.',
      'Faltan imitaciones de la señal (d): hay 0 y hacen falta al menos 5.',
      'Faltan legítimos: hay 24 y hacen falta 25.',
    ]);
  });

  it('Req 12.14: la marca debe ser de la lista inicial, la señal de la a a la d, y no se aceptan Dominios oficiales', () => {
    const set = validSet();
    set.imitations[0].brand = 'bancoejemplo';
    set.imitations[1].signal = 'e';
    set.legitimate[0].domain = 'paypal.com';
    const errors = check(set);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain('"brand" debe ser una de las marcas de la lista inicial');
    expect(errors[1]).toContain('"signal" debe ser "a", "b", "c" o "d"');
    expect(errors[2]).toContain('"paypal.com" es un Dominio oficial');
  });

  it('Req 12.14: rechaza un dominio mal escrito y un JSON inválido', () => {
    const set = validSet();
    set.legitimate[0].domain = 'https://Ejemplo.com/ruta';
    expect(check(set)).toEqual([expect.stringContaining('no es un dominio válido')]);
    expect(checkValidationSet('no es JSON', tuning)).toEqual(['El archivo no es JSON válido.']);
  });
});

describe('cert-radar Requirement 12.16: npm run radar:validation-hash', () => {
  it('Req 12.16: se niega a correr sin --reason, o con un motivo de menos de 10 caracteres', () => {
    expect(readReason([])).toBeNull();
    expect(readReason(['--reason'])).toBeNull();
    expect(readReason(['--reason', 'corto'])).toBeNull();
    expect(readReason(['--reason', '--otra'])).toBeNull();
    expect(readReason(['--reason', 'Primera versión'])).toBe('Primera versión');
  });

  it('Req 12.16: la huella no cambia por los finales de línea de Windows', () => {
    expect(sha256('{\r\n  "a": 1\r\n}\r\n')).toBe(sha256('{\n  "a": 1\n}\n'));
    expect(sha256('a')).not.toBe(sha256('b'));
  });
});
