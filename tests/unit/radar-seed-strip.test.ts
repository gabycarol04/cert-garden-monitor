import { describe, expect, it } from 'vitest';
import { seedPlan } from '@/lib/client/seed-strip';

/** Franja de semillas (cert-radar, tarea 6.7; Requirement 15.4): cada semilla es un grupo de Eventos. */
describe('cert-radar Requirement 15.4: franja de semillas', () => {
  it('Req 15.4: a 1 Evento por segundo, cada semilla es 1 Evento, cruzan 4 y tardan 13 s', () => {
    expect(seedPlan(1)).toEqual({ groupSize: 1, count: 4, durationS: 13 });
  });

  it('Req 15.4: a 20 Eventos por segundo, cada semilla son 5 Eventos y cruzan 4', () => {
    const plan = seedPlan(20);
    expect(plan.groupSize).toBe(5);
    expect(plan.count).toBe(4);
    expect(plan.durationS).toBeCloseTo(14 - Math.log2(21), 10);
  });

  it('Req 15.4: a 500 Eventos por segundo, cada semilla son 100 Eventos, cruzan 5 y tardan 6 s', () => {
    expect(seedPlan(500)).toEqual({ groupSize: 100, count: 5, durationS: 6 });
  });

  it('Req 15.4: el grupo es el menor de 1, 5, 25 o 100 que deja como máximo 12 semillas', () => {
    expect(seedPlan(12).groupSize).toBe(1);
    expect(seedPlan(12).count).toBe(12);
    expect(seedPlan(13).groupSize).toBe(5);
    expect(seedPlan(60).groupSize).toBe(5);
    expect(seedPlan(61).groupSize).toBe(25);
    expect(seedPlan(300).groupSize).toBe(25);
    expect(seedPlan(301).groupSize).toBe(100);
  });

  it('Req 15.4: siempre cruzan entre 4 y 12 semillas, de 0 a 5.000 Eventos por segundo', () => {
    for (const rate of [0, 0.5, 1, 3, 7, 20, 59, 100, 250, 500, 1200, 5000]) {
      const { count } = seedPlan(rate);
      expect(count).toBeGreaterThanOrEqual(4);
      expect(count).toBeLessThanOrEqual(12);
    }
  });

  it('Req 15.4: la duración va de 14 s sin Eventos a 6 s, y nunca baja de 6 s', () => {
    expect(seedPlan(0).durationS).toBe(14);
    let previous = Infinity;
    for (const rate of [0, 1, 5, 20, 100, 255, 500, 10_000]) {
      const { durationS } = seedPlan(rate);
      expect(durationS).toBeLessThanOrEqual(previous);
      expect(durationS).toBeGreaterThanOrEqual(6);
      previous = durationS;
    }
  });

  it('Req 15.4: un ritmo inválido cuenta como 0', () => {
    expect(seedPlan(Number.NaN)).toEqual(seedPlan(0));
    expect(seedPlan(-3)).toEqual(seedPlan(0));
  });
});
