'use client';

import type { AddPlan } from '@/lib/domains/plan-add';
import { DomainName } from './DomainName';
import { useI18n } from './I18nProvider';

/**
 * Un bloque desplegable por cada motivo con al menos un dominio (Requirement 4.12 y 16.9).
 * Cerrados por defecto, para que una importación grande no llene la pantalla.
 */
export function DomainGroups({ plan, includeAdded = false }: { plan: AddPlan; includeAdded?: boolean }) {
  const { t } = useI18n();
  const groups: { key: string; title: string; items: string[] }[] = [
    ...(includeAdded ? [{ key: 'add', title: t.domains.previewWillAdd(plan.toAdd.length), items: plan.toAdd }] : []),
    { key: 'dup', title: t.domains.groupDuplicates(plan.duplicates.length), items: plan.duplicates },
    { key: 'inv', title: t.domains.groupInvalid(plan.invalid.length), items: plan.invalid },
    { key: 'over', title: t.domains.groupOverLimit(plan.overLimit.length), items: plan.overLimit },
  ].filter((g) => g.items.length > 0);

  if (groups.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {groups.map((g) => (
        <details key={g.key} data-group={g.key} className="rounded-lg bg-black/5 px-3 py-1.5 dark:bg-white/5">
          <summary className="cursor-pointer text-sm font-medium">{g.title}</summary>
          <ul className="mt-1 max-h-48 list-inside list-disc overflow-y-auto text-sm">
            {g.items.map((d, i) => (
              <li key={`${d}-${i}`}>
                <DomainName domain={d} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
