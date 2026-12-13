import { describe, expect, it } from 'vitest';
import { initialMode } from '@/lib/radar-shared/initial-mode';

describe('cert-radar Requirement 2.9: modo con que arranca el Radar', () => {
  it('Req 2.9: con Fuente CT y sin modo guardado, empieza en "En vivo"', () => {
    expect(initialMode(true, null)).toBe('live');
  });

  it('Req 2.9: con Fuente CT, usa el modo guardado', () => {
    expect(initialMode(true, 'demo')).toBe('demo');
    expect(initialMode(true, 'live')).toBe('live');
  });

  it('Req 2.6 y 2.9: sin Fuente CT empieza en Invernadero, aunque se hubiera elegido "En vivo"', () => {
    expect(initialMode(false, 'live')).toBe('demo');
    expect(initialMode(false, 'demo')).toBe('demo');
    expect(initialMode(false, null)).toBe('demo');
  });
});
