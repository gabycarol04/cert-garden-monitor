'use client';

import { AlertTriangle, Skull } from 'lucide-react';
import { daysLabel } from '@/lib/client/format';
import type { CertResult, HealthStatus } from '@/types/cert';
import { DomainName } from './DomainName';
import { useI18n } from './I18nProvider';
import { PlantArt } from './plants/PlantArt';

const CARD: Record<HealthStatus, string> = {
  HEALTHY: 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900',
  WILTING: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  DRY: 'border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800',
  // Borde rojo de peligro; fondo claro en modo claro y oscuro en modo oscuro (Requirement 6.5 y 15.3).
  ROTTEN: 'border-[3px] border-red-600 bg-red-50 ring-4 ring-red-600/15 dark:bg-stone-950 dark:ring-red-600/25',
  ERROR: 'border-dashed border-orange-500 bg-white dark:bg-stone-900',
};

const DAYS_TEXT: Record<HealthStatus, string> = {
  HEALTHY: 'text-emerald-700 dark:text-emerald-400',
  WILTING: 'text-amber-800 dark:text-amber-300',
  DRY: 'text-stone-600 dark:text-stone-300',
  ROTTEN: 'font-bold text-red-700 dark:text-red-300',
  ERROR: 'text-orange-800 dark:text-orange-300',
};

const SHOWS_DAYS_LEFT: readonly HealthStatus[] = ['HEALTHY', 'WILTING', 'DRY'];

export const cardBase =
  'relative flex h-full w-full flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center transition-shadow';

interface Props {
  result: CertResult;
  selected?: boolean;
  /** Si se pasa, la tarjeta es un botón que abre el detalle. */
  onSelect?: () => void;
}

/** Tarjeta de una planta con su dominio y sus días (Requirement 6.1 a 6.7 y 15.2). */
export function PlantCard({ result: r, selected = false, onSelect }: Props) {
  const { t } = useI18n();
  const showsDaysLeft = SHOWS_DAYS_LEFT.includes(r.status);
  const label = daysLabel(r, t);

  const content = (
    <>
      {r.status === 'ROTTEN' && (
        <Skull className="absolute top-2 right-2 size-5 text-red-600 dark:text-red-400" aria-hidden="true" />
      )}
      {/* La key por estado vuelve a montar el dibujo para animar el cambio (Requirement 6.11). */}
      <span key={r.status} className="plant-enter block">
        <PlantArt status={r.status} />
      </span>
      <DomainName domain={r.domain} className="font-semibold" />
      {showsDaysLeft ? (
        <span className={`flex flex-col text-sm leading-tight ${DAYS_TEXT[r.status]}`}>
          <span className="text-xs opacity-80">{t.garden.expiresIn}</span>
          <span className="font-medium">{label}</span>
        </span>
      ) : (
        <span className={`inline-flex items-center gap-1 text-sm ${DAYS_TEXT[r.status]}`}>
          {r.status === 'ERROR' && <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />}
          {label}
        </span>
      )}
    </>
  );

  const className = `${cardBase} ${CARD[r.status]}`;
  if (!onSelect) return <div className={className}>{content}</div>;

  const spoken = showsDaysLeft ? `${t.garden.expiresIn.toLowerCase()} ${label}` : label;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${r.domain}: ${t.status[r.status]}, ${spoken}. ${t.garden.seeDetail}`}
      aria-pressed={selected}
      className={`${className} cursor-pointer hover:shadow-md ${selected ? 'outline-2 outline-emerald-600' : ''}`}
    >
      {content}
    </button>
  );
}
