import { describe, expect, it, vi } from 'vitest';

// Requirement 4.15: solo se cambia el valor de configuración; el resto del código no se toca.
vi.mock('@/lib/config/limits', () => ({ LIST_DOMAIN_LIMIT: 3, REQUEST_DOMAIN_LIMIT: 50 }));

const { isListFull, planAdd } = await import('@/lib/domains/plan-add');
const { parseStoredDomains } = await import('@/lib/storage/local-store');

describe('Requirement 4.15: cambiar el Límite de Mi lista', () => {
  it('Req 4.15 y 4.14: con el límite en 3, el cuarto dominio queda sin espacio', () => {
    const plan = planAdd('a.com b.com c.com d.com', []);
    expect(plan.toAdd).toEqual(['a.com', 'b.com', 'c.com']);
    expect(plan.overLimit).toEqual(['d.com']);
  });

  it('Req 4.15 y 4.8: con el límite en 3, Mi lista se llena con 3', () => {
    expect(isListFull(2)).toBe(false);
    expect(isListFull(3)).toBe(true);
  });

  it('Req 4.8: una lista guardada con más dominios que el límite se lee completa y queda llena', () => {
    const stored = parseStoredDomains(JSON.stringify(['a.com', 'b.com', 'c.com', 'd.com']));
    expect(stored).toHaveLength(4);
    expect(isListFull(stored.length)).toBe(true);
    expect(planAdd('e.com', stored).overLimit).toEqual(['e.com']);
  });
});
