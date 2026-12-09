'use client';

import Link from 'next/link';
import { STATUS_ORDER } from '@/lib/health/classify';
import { useI18n } from './I18nProvider';
import { PlantArt } from './plants/PlantArt';
import { STATUS_ICON } from './StatusBadge';

/** Leyenda de estados (Requirement 6.10). */
export function Legend() {
  const { t } = useI18n();
  return (
    <section
      aria-labelledby="leyenda"
      className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="leyenda" className="font-semibold">
          {t.garden.legend}
        </h2>
        <Link href="/guia" className="text-sm font-medium text-emerald-800 underline dark:text-emerald-300">
          {t.nav.guide}
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[...STATUS_ORDER].reverse().map((s) => {
          const Icon = STATUS_ICON[s];
          return (
            <li key={s} className="flex items-center gap-3">
              {/* Una sola planta por estado, para que todas las filas se vean iguales. */}
              <PlantArt status={s} className="w-9 shrink-0" />
              <div className="text-sm leading-snug">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {t.status[s]}
                </p>
                <p className="text-stone-600 dark:text-stone-400">{t.statusDescription[s]}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
