import { describe, expect, it } from 'vitest';
import {
  RADAR_BODY_MAX_BYTES,
  RADAR_ENV_DEFAULTS,
  RADAR_FEED_ROWS,
  RADAR_FINDINGS_IN_BROWSER,
  RADAR_FINDINGS_PER_SESSION,
  RADAR_FINDING_DOMAINS_KEPT,
  RADAR_HIDDEN_CLOSE_MS,
  RADAR_INPUT_QUEUE,
  RADAR_MATCHES_PER_S,
  RADAR_MAX_BRANDS,
  RADAR_MAX_OFFICIALS_PER_BRAND,
  RADAR_RETRY_DELAYS_S,
  RADAR_SAMPLE_PER_S,
  RADAR_SAVED_EMISSIONS,
  RADAR_SEARCH_DEBOUNCE_MS,
  RADAR_SEARCH_MAX,
  RADAR_SEARCH_MIN,
  RADAR_SERVER_EVENTS,
  RADAR_SESSION_TTL_MS,
  RADAR_THRESHOLD_DEFAULT,
  readRadarEnvLimits,
} from '@/lib/config/radar-limits';

describe('cert-radar Requirement 10.8: límites del Radar en un solo lugar', () => {
  it('Req 10.8: los límites valen lo que dice la spec', () => {
    expect(RADAR_MAX_BRANDS).toBe(50);
    expect(RADAR_MAX_OFFICIALS_PER_BRAND).toBe(20);
    expect(RADAR_FEED_ROWS).toBe(200);
    expect(RADAR_SAMPLE_PER_S).toBe(10);
    expect(RADAR_SAVED_EMISSIONS).toBe(50);
    expect(RADAR_SERVER_EVENTS).toBe(1000);
    expect(RADAR_FINDINGS_PER_SESSION).toBe(500);
    expect(RADAR_FINDINGS_IN_BROWSER).toBe(500);
    expect(RADAR_FINDING_DOMAINS_KEPT).toBe(100);
    expect([RADAR_SEARCH_MIN, RADAR_SEARCH_MAX, RADAR_SEARCH_DEBOUNCE_MS, RADAR_MATCHES_PER_S]).toEqual([3, 100, 300, 20]);
    expect(RADAR_SESSION_TTL_MS).toBe(60_000);
    expect(RADAR_HIDDEN_CLOSE_MS).toBe(5 * 60_000);
    expect(RADAR_INPUT_QUEUE).toBe(1000);
    expect(RADAR_THRESHOLD_DEFAULT).toBe(70);
  });

  it('Req 1.4: las esperas entre reintentos son 1, 2, 4, 8, 16 y 30 segundos', () => {
    expect(RADAR_RETRY_DELAYS_S).toEqual([1, 2, 4, 8, 16, 30]);
  });

  it('el cuerpo máximo (384 KB) admite el caso válido más grande, de unos 272 KB', () => {
    const watchlist = Array.from({ length: RADAR_MAX_BRANDS }, (_, i) => ({
      brand: `marca-${String(i).padStart(24, '0')}`,
      officials: Array.from({ length: RADAR_MAX_OFFICIALS_PER_BRAND }, () => `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`),
    }));
    const myDomains = Array.from({ length: 50 }, () => `${'e'.repeat(63)}.${'f'.repeat(63)}.${'g'.repeat(63)}.${'h'.repeat(57)}.com:65535`);
    const body = JSON.stringify({ watchlist, myDomains, threshold: 70, savedMode: null, search: 'x'.repeat(RADAR_SEARCH_MAX) });
    expect(Buffer.byteLength(body)).toBeLessThan(RADAR_BODY_MAX_BYTES);
  });
});

describe('cert-radar Requirements 10.11, 10.12, 10.16 y 2.1: límites configurables', () => {
  it('Req 10.11, 10.12, 10.16 y 2.1: sin variables se usan los valores por defecto', () => {
    expect(readRadarEnvLimits({})).toEqual({
      RADAR_MAX_SESSIONS: 10,
      RADAR_MAX_GROUPS: 10,
      RADAR_SESSIONS_PER_IP_PER_MIN: 6,
      RADAR_DEMO_RATE: 20,
    });
    expect(RADAR_ENV_DEFAULTS.RADAR_MAX_GROUPS).toBe(RADAR_ENV_DEFAULTS.RADAR_MAX_SESSIONS);
  });

  it('Req 10.11 y 10.16: una variable válida cambia el límite', () => {
    const limits = readRadarEnvLimits({ RADAR_MAX_SESSIONS: '50', RADAR_SESSIONS_PER_IP_PER_MIN: ' 12 ', RADAR_DEMO_RATE: '500' });
    expect(limits.RADAR_MAX_SESSIONS).toBe(50);
    expect(limits.RADAR_SESSIONS_PER_IP_PER_MIN).toBe(12);
    expect(limits.RADAR_DEMO_RATE).toBe(500);
    expect(limits.RADAR_MAX_GROUPS).toBe(10);
  });

  it.each(['0', '-1', '10.5', '1e3', 'diez', '', '   '])('Req 10.12: el valor inválido "%s" usa el de por defecto', (raw) => {
    expect(readRadarEnvLimits({ RADAR_MAX_GROUPS: raw }).RADAR_MAX_GROUPS).toBe(10);
  });

  it('las demás variables del entorno no cambian nada', () => {
    expect(readRadarEnvLimits({ PATH: '/usr/bin', RADAR_FEED_ROWS: '5' })).toEqual(readRadarEnvLimits({}));
  });
});
