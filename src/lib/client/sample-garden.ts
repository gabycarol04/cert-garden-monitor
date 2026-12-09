import type { CertResult, HealthStatus } from '@/types/cert';

/** Jardín de muestra con datos simulados para la guía (Requirement 14.3). No se conecta a nada. */
export interface SamplePlant {
  result: CertResult;
}

const CHECKED_AT = '2025-06-01T12:00:00.000Z';

function sample(
  domain: string,
  status: HealthStatus,
  extra: Partial<CertResult> = {},
): SamplePlant {
  return {
    result: {
      domain,
      host: domain,
      port: 443,
      status,
      daysRemaining: null,
      expiredDays: null,
      notAfter: null,
      notBefore: null,
      issuer: status === 'ERROR' ? null : 'Ejemplo CA',
      commonName: status === 'ERROR' ? null : domain,
      san: status === 'ERROR' ? [] : [domain],
      issues: [],
      error: null,
      errorMessage: null,
      checkedAt: CHECKED_AT,
      cached: false,
      ...extra,
    },
  };
}

export const SAMPLE_GARDEN: readonly SamplePlant[] = [
  sample('tienda.example.com', 'ROTTEN', { daysRemaining: -13, expiredDays: 12, issues: ['expired'] }),
  sample('viejo.example.com', 'ERROR', { error: 'timeout', errorMessage: 'Tiempo de espera agotado (timeout)' }),
  sample('blog.example.com', 'DRY', { daysRemaining: 4 }),
  sample('api.example.com', 'WILTING', { daysRemaining: 21 }),
  sample('www.example.com', 'HEALTHY', { daysRemaining: 120 }),
  sample('docs.example.com', 'HEALTHY', { daysRemaining: 75 }),
  sample('app.example.com', 'HEALTHY', { daysRemaining: 45 }),
];
