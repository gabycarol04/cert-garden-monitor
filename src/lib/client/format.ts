import { es } from '@/lib/i18n/es';
import type { CertResult } from '@/types/cert';

/** Texto corto bajo cada planta: días restantes, "Vencido hace N días" o el motivo del error. */
export function daysLabel(r: CertResult): string {
  if (r.status === 'ERROR') return r.errorMessage ?? es.status.ERROR;
  if (r.status === 'ROTTEN') return es.expiredAgo(r.expiredDays ?? 0);
  return es.days(r.daysRemaining ?? 0);
}

export function formatDateTime(value: string | Date | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('es', { dateStyle: 'medium', timeZone: 'UTC' });
}
