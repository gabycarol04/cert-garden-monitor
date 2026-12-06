import { describe, expect, it } from 'vitest';
import { classifyCertificate, STATUS_ORDER } from '@/lib/health/classify';

// Reloj simulado (Requirement 10.3): todas las fechas son relativas a este instante fijo.
const NOW = new Date('2025-06-01T12:00:00Z');
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(NOW.getTime() + ms);

describe('Requirement 7: clasificación del estado de salud', () => {
  it('Req 7.1: 90 días restantes es HEALTHY', () => {
    expect(classifyCertificate(at(90 * DAY), NOW)).toMatchObject({ status: 'HEALTHY', daysRemaining: 90 });
  });

  it('Req 7.1: 31 días restantes es HEALTHY (límite)', () => {
    expect(classifyCertificate(at(31 * DAY), NOW).status).toBe('HEALTHY');
  });

  it('Req 7.2: 30 días restantes es WILTING (límite)', () => {
    expect(classifyCertificate(at(30 * DAY), NOW)).toMatchObject({ status: 'WILTING', daysRemaining: 30 });
  });

  it('Req 7.6: 30 días y 23 horas se redondea hacia abajo a 30 y es WILTING', () => {
    expect(classifyCertificate(at(30 * DAY + 23 * HOUR), NOW)).toMatchObject({ status: 'WILTING', daysRemaining: 30 });
  });

  it('Req 7.2: 8 días restantes es WILTING (límite)', () => {
    expect(classifyCertificate(at(8 * DAY), NOW)).toMatchObject({ status: 'WILTING', daysRemaining: 8 });
  });

  it('Req 7.3: 7 días y 23 horas es DRY (límite)', () => {
    expect(classifyCertificate(at(7 * DAY + 23 * HOUR), NOW)).toMatchObject({ status: 'DRY', daysRemaining: 7 });
  });

  it('Req 7.3: 7 días restantes es DRY (límite)', () => {
    expect(classifyCertificate(at(7 * DAY), NOW).status).toBe('DRY');
  });

  it('Req 7.3: 0 días restantes sin vencer es DRY', () => {
    expect(classifyCertificate(at(5 * HOUR), NOW)).toMatchObject({ status: 'DRY', daysRemaining: 0, expiredDays: null });
  });

  it('Req 10.1: vence en 1 segundo es DRY', () => {
    expect(classifyCertificate(at(SECOND), NOW)).toMatchObject({ status: 'DRY', daysRemaining: 0, expiredDays: null });
  });

  it('Req 10.1: venció hace 1 segundo es ROTTEN', () => {
    expect(classifyCertificate(at(-SECOND), NOW)).toMatchObject({ status: 'ROTTEN', expiredDays: 0 });
  });

  it('Req 7.4: vencido hace 12 días y 3 horas es ROTTEN con 12 días vencido', () => {
    expect(classifyCertificate(at(-(12 * DAY + 3 * HOUR)), NOW)).toMatchObject({ status: 'ROTTEN', expiredDays: 12 });
  });

  it('Req 7.6: usa UTC aunque la fecha venga de otra zona horaria', () => {
    const notAfter = new Date('2025-06-11T07:00:00-05:00'); // = 2025-06-11T12:00Z, 10 días exactos
    expect(classifyCertificate(notAfter, NOW)).toMatchObject({ status: 'WILTING', daysRemaining: 10 });
  });

  it('Req 6.9: orden del más urgente al más sano', () => {
    expect(STATUS_ORDER).toEqual(['ROTTEN', 'ERROR', 'DRY', 'WILTING', 'HEALTHY']);
  });
});
