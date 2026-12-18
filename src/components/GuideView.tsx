'use client';

import { SAMPLE_GARDEN } from '@/lib/client/sample-garden';
import { STATUS_ORDER } from '@/lib/health/classify';
import { useI18n } from './I18nProvider';
import { PlantCard } from './PlantCard';
import { PlantArt } from './plants/PlantArt';
import { STATUS_ICON } from './StatusBadge';

const box = 'rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900';

/** Guía de estados, disponible siempre en el menú (Requirement 14). */
export function GuideView() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      <p className="text-stone-700 dark:text-stone-300">{t.guide.intro}</p>

      <section aria-labelledby="guia-estados" className={box}>
        <h2 id="guia-estados" className="mb-4 text-lg font-semibold">
          {t.guide.statesTitle}
        </h2>
        <ul className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
          {[...STATUS_ORDER].reverse().map((s) => {
            const Icon = STATUS_ICON[s];
            return (
              <li key={s} data-guide-status={s} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                <div className="flex shrink-0 justify-center sm:w-24">
                  <PlantArt status={s} className="w-16" />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="flex items-center gap-2 font-semibold">
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    {t.status[s]}
                  </h3>
                  <p className="font-medium">{t.statusDescription[s]}</p>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{t.guide.advice[s]}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="guia-muestra" className={box}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h2 id="guia-muestra" className="text-lg font-semibold">
            {t.guide.sampleTitle}
          </h2>
          <span className="rounded-full bg-lime-100 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-lime-900 uppercase dark:bg-lime-900/60 dark:text-lime-100">
            {t.guide.sampleBadge}
          </span>
        </div>
        <p className="mb-4 text-sm text-stone-600 dark:text-stone-400">{t.guide.sampleNote}</p>
        <ul
          aria-label={t.guide.sampleTitle}
          className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 md:gap-4"
        >
          {SAMPLE_GARDEN.map(({ result }) => (
            <li key={result.domain} data-status={result.status}>
              <PlantCard result={result} />
            </li>
          ))}
        </ul>
      </section>
      {/* La sección "Radar del jardín" se completa en la tarea 24; aquí está el apartado al que enlaza el aviso de radar lleno. */}
      <section aria-labelledby="guia-radar" className={box}>
        <h2 id="guia-radar" className="mb-3 text-lg font-semibold">
          {t.guide.radarTitle}
        </h2>
        <div id="radar-lleno" className="scroll-mt-20">
          <h3 className="mb-1 font-semibold">{t.guide.radarFullTitle}</h3>
          <p className="text-stone-700 dark:text-stone-300">{t.guide.radarFullBody}</p>
        </div>
      </section>    </div>
  );
}
