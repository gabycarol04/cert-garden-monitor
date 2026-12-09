'use client';

import { AlertTriangle, Flower, Leaf, Skull, Wind } from 'lucide-react';
import type { HealthStatus } from '@/types/cert';
import { useI18n } from './I18nProvider';

/** Ícono por estado: los estados no dependen solo del color. */
export const STATUS_ICON = {
  HEALTHY: Flower,
  WILTING: Leaf,
  DRY: Wind,
  ROTTEN: Skull,
  ERROR: AlertTriangle,
} as const;

const STYLE: Record<HealthStatus, string> = {
  HEALTHY: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  WILTING: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200',
  DRY: 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-100',
  ROTTEN: 'bg-red-800 text-white dark:bg-red-700',
  ERROR: 'bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-200',
};

export function StatusBadge({ status }: { status: HealthStatus }) {
  const { t } = useI18n();
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${STYLE[status]}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {t.status[status]}
    </span>
  );
}
