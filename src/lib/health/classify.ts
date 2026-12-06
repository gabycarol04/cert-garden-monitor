import type { HealthStatus } from '@/types/cert';

const MS_PER_DAY = 86_400_000;

export interface HealthResult {
  status: Exclude<HealthStatus, 'ERROR'>;
  /** Días enteros hasta notAfter, redondeados hacia abajo (Requirement 7.6). */
  daysRemaining: number;
  /** Días enteros desde que venció; null si no venció. */
  expiredDays: number | null;
}

/**
 * Clasifica un certificado (Requirement 7). Función pura: recibe la hora actual.
 * Se compara el instante exacto para decidir si venció, así que un certificado que vence
 * en 1 segundo es DRY y uno que venció hace 1 segundo es ROTTEN.
 */
export function classifyCertificate(notAfter: Date, now: Date): HealthResult {
  const deltaMs = notAfter.getTime() - now.getTime();
  const daysRemaining = Math.floor(deltaMs / MS_PER_DAY);

  if (deltaMs < 0) {
    return { status: 'ROTTEN', daysRemaining, expiredDays: Math.floor(-deltaMs / MS_PER_DAY) };
  }
  if (daysRemaining > 30) return { status: 'HEALTHY', daysRemaining, expiredDays: null };
  if (daysRemaining >= 8) return { status: 'WILTING', daysRemaining, expiredDays: null };
  return { status: 'DRY', daysRemaining, expiredDays: null };
}

/** De la más urgente a la más sana (Requirement 6.9). */
export const STATUS_ORDER: readonly HealthStatus[] = ['ROTTEN', 'ERROR', 'DRY', 'WILTING', 'HEALTHY'];

export function statusRank(status: HealthStatus): number {
  return STATUS_ORDER.indexOf(status);
}
