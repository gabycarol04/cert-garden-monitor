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

export interface CardCaption {
  /** Etiqueta pequeña (primera línea). */
  caption: string;
  /** Valor en negrita (segunda línea). */
  value: string;
}

/** Texto de dos líneas bajo el nombre en cada tarjeta del jardín (Requirement 15.2 y 15.8). */
export function cardCaption(r: CertResult, t: Dictionary): CardCaption {
  switch (r.status) {
    case 'ROTTEN': {
      const days = r.expiredDays ?? 0;
      return days === 0
        ? { caption: t.garden.expiredTodayCaption, value: t.garden.today }
        : { caption: t.garden.expiredCaption, value: t.garden.expiredDaysValue(days) };
    }
    case 'ERROR':
      return { caption: t.garden.errorCaption, value: r.error ? t.errorsShort[r.error] : t.status.ERROR };
    default:
      return { caption: t.garden.expiresIn, value: t.days(r.daysRemaining ?? 0) };
  }
}

/** Texto de la tarjeta mientras se revisa el dominio. */
export function loadingCaption(t: Dictionary): CardCaption {
  return { caption: t.garden.loading, value: t.garden.noValue };
}

export function formatDateTime(value: string | Date | null, locale: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
}
