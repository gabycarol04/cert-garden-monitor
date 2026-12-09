import { describe, expect, it } from 'vitest';
import { isListFull, omittedCount, planAdd } from '@/lib/domains/plan-add';

describe('Requirement 4 y 16: qué se agrega y qué se omite (planAdd)', () => {
  it('Req 4.2: agrega cada dominio válido por separado, en orden', () => {
    expect(planAdd('b.com\na.com, c.com d.com', [], 50).toAdd).toEqual(['b.com', 'a.com', 'c.com', 'd.com']);
  });

  it('Req 4.6: un dominio que ya está en Mi lista es repetido', () => {
    const plan = planAdd('a.com b.com', ['a.com'], 50);
    expect(plan.toAdd).toEqual(['b.com']);
    expect(plan.duplicates).toEqual(['a.com']);
  });

  it('Req 4.6 (glosario): un dominio repetido dentro de la entrada solo se agrega una vez', () => {
    const plan = planAdd('A.com https://a.com/x a.com:443 a.com:8443', [], 50);
    expect(plan.toAdd).toEqual(['a.com', 'a.com:8443']);
    expect(plan.duplicates).toEqual(['a.com', 'a.com']);
  });

  it('Req 4.5: los textos inválidos se omiten con su texto original', () => {
    const plan = planAdd('ok.com no_valido localhost', [], 50);
    expect(plan.toAdd).toEqual(['ok.com']);
    expect(plan.invalid).toEqual(['no_valido', 'localhost']);
  });

  it('Req 4.13: llegar justo al límite no omite nada', () => {
    const plan = planAdd('c.com', ['a.com', 'b.com'], 3);
    expect(plan.toAdd).toEqual(['c.com']);
    expect(omittedCount(plan)).toBe(0);
    expect(isListFull(3, 3)).toBe(true);
  });

  it('Req 4.14: lo que no cabe queda en "sin espacio", sin perder el orden', () => {
    const plan = planAdd('c.com d.com e.com', ['a.com', 'b.com'], 3);
    expect(plan.toAdd).toEqual(['c.com']);
    expect(plan.overLimit).toEqual(['d.com', 'e.com']);
  });

  it('Req 4.14: con Mi lista llena no se agrega nada', () => {
    const plan = planAdd('c.com', ['a.com', 'b.com'], 2);
    expect(plan.toAdd).toEqual([]);
    expect(plan.overLimit).toEqual(['c.com']);
  });

  it('Req 4.14: los repetidos no ocupan lugar en el espacio libre', () => {
    const plan = planAdd('a.com c.com', ['a.com', 'b.com'], 3);
    expect(plan.toAdd).toEqual(['c.com']);
    expect(plan.overLimit).toEqual([]);
  });

  it.each(['', '   \n\t  '])('Req 16.12: una entrada vacía (%j) se marca como vacía', (text) => {
    const plan = planAdd(text, [], 50);
    expect(plan.empty).toBe(true);
    expect(plan.toAdd).toEqual([]);
  });

  it('no modifica Mi lista: es una función pura', () => {
    const current = Object.freeze(['a.com']);
    planAdd('b.com', current, 50);
    expect(current).toEqual(['a.com']);
  });
});
