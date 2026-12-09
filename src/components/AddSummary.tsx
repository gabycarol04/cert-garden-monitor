'use client';

import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { omittedCount, type AddPlan } from '@/lib/domains/plan-add';
import { DomainGroups } from './DomainGroups';
import { useI18n } from './I18nProvider';

export type SummaryKind = 'success' | 'warning' | 'error';

/** Confirmación si no se omitió nada, advertencia si hubo repetidos o inválidos, error si algo no cupo. */
export function summaryKind(plan: AddPlan): SummaryKind {
  if (plan.overLimit.length > 0) return 'error';
  return omittedCount(plan) > 0 ? 'warning' : 'success';
}

const STYLE: Record<SummaryKind, string> = {
  success: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100',
  warning: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100',
  error: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100',
};

const ICON = { success: CheckCircle2, warning: AlertTriangle, error: XCircle } as const;

/**
 * Resumen de agregados y omitidos (Requirement 4.5, 4.6, 4.12 y 4.14). Recibe los datos, no el texto,
 * así cambia de idioma al momento.
 */
export function AddSummary({ plan, id }: { plan: AddPlan; id?: string }) {
  const { t } = useI18n();
  const kind = summaryKind(plan);
  const Icon = ICON[kind];
  const omitted = omittedCount(plan);

  return (
    <div
      id={id}
      role={kind === 'error' ? 'alert' : 'status'}
      data-testid="add-summary"
      data-kind={kind}
      className={`flex flex-col gap-2 rounded-xl border px-3 py-2 text-sm ${STYLE[kind]}`}
    >
      <p className="flex items-start gap-2 font-medium">
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {t.domains.summaryAdded(plan.toAdd.length)}
          {omitted > 0 && ` ${t.domains.summaryOmitted(omitted)}`}
          {plan.overLimit.length > 0 && ` ${t.domains.overLimitError(plan.overLimit.length, LIST_DOMAIN_LIMIT)}`}
        </span>
      </p>
      <DomainGroups plan={plan} />
    </div>
  );
}
