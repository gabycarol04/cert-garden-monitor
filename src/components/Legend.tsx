import { STATUS_ORDER } from '@/lib/health/classify';
import { es } from '@/lib/i18n/es';
import { PlantArt } from './plants/PlantArt';
import { STATUS_ICON } from './StatusBadge';

/** Leyenda de estados (Requirement 6.10). */
export function Legend() {
  return (
    <section
      aria-labelledby="leyenda"
      className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
    >
      <h2 id="leyenda" className="mb-3 font-semibold">
        {es.garden.legend}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[...STATUS_ORDER].reverse().map((s) => {
          const Icon = STATUS_ICON[s];
          return (
            <li key={s} className="flex items-center gap-3">
              <PlantArt status={s} className="w-10 shrink-0" />
              <div className="text-sm leading-snug">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {es.status[s]}
                </p>
                <p className="text-stone-600 dark:text-stone-400">{es.statusDescription[s]}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
