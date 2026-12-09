import type { Dictionary } from '@/lib/i18n';
import type { CertResult } from '@/types/cert';

/** Motivo del error en el idioma elegido (Requirement 13.4). */
export function errorText(r: CertResult, t: Dictionary): string {
  return r.error ? t.errors[r.error] : (r.errorMessage ?? t.status.ERROR);
}

/** Texto corto bajo cada planta: días restantes, "Vencido hace N días" o el motivo del error. */
export function daysLabel(r: CertResult, t: Dictionary): string {
  if (r.status === 'ERROR') return errorText(r, t);
  if (r.status === 'ROTTEN') return t.expiredAgo(r.expiredDays ?? 0);
  return t.days(r.daysRemaining ?? 0);
}

export function formatDateTime(value: string | Date | null, locale: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
}
