import { domainToASCII } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hasAnomalousStructure, labelHyphens } from '@/lib/radar/detect/structure';

const firstLabel = (unicode: string) => domainToASCII(`${unicode}.example`).split('.')[0];
const rawHyphens = (label: string) => [...label].filter((c) => c === '-').length;

describe('cert-radar Requirement 7.2f: estructura anómala', () => {
  it('Req 7.2f: un dominio punycode con solo los guiones del formato no suma estructura anómala', () => {
    const label = firstLabel('раypal'); // "р" y "а" cirílicas
    expect(label).toMatch(/^xn--/);
    expect(rawHyphens(label)).toBeGreaterThanOrEqual(3); // "xn--" más el guion de punycode
    expect(labelHyphens(label)).toBe(0);
    expect(hasAnomalousStructure([], [label, 'example']).manyHyphens).toBe(false);
  });

  it('Req 7.2f: un dominio punycode con 3 guiones en el nombre traducido sí suma', () => {
    const label = firstLabel('раypal-login-cuenta-segura');
    expect(label).toMatch(/^xn--/);
    expect(labelHyphens(label)).toBe(3);
    expect(hasAnomalousStructure([], [label, 'example']).manyHyphens).toBe(true);
  });

  it('Req 7.2f: en etiquetas normales, 3 guiones suman y 2 no', () => {
    expect(hasAnomalousStructure(['paypal-login-cuenta-segura']).manyHyphens).toBe(true);
    expect(hasAnomalousStructure(['paypal-login-cuenta']).manyHyphens).toBe(false);
  });

  it('Req 7.2f: 4 etiquetas antes del Dominio registrado suman y 3 no', () => {
    expect(hasAnomalousStructure(['a', 'b', 'c', 'd']).manyLabels).toBe(true);
    expect(hasAnomalousStructure(['a', 'b', 'c']).manyLabels).toBe(false);
  });

  it('Req 7.2f: un punycode inválido se cuenta sin el prefijo xn--', () => {
    expect(labelHyphens('xn--a-b-c-d')).toBe(3);
  });
});
