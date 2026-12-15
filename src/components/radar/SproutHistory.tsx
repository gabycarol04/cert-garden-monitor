'use client';
import { CheckCheck, Sprout } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { markAllReviewed, markExpected, unreviewedCount } from '@/lib/client/radar-emissions';
import { emissionsStore } from '@/lib/storage/radar-store';
import { DomainName } from '../DomainName';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';

/**
 * Historial de brotes en tu terreno (cert-radar, Requirements 8.4 a 8.6). Muestra las últimas 50
 * Emisiones inesperadas guardadas en el navegador, también las de visitas anteriores. Las que no son
 * "Esperada" se resaltan en celeste con borde punteado; "Esperada" deja de resaltarla y la conserva.
 */
export function SproutHistory() {
  const { t, locale } = useI18n();
  const h = t.radar.history;
  const emissions = useSyncExternalStore(emissionsStore.subscribe, emissionsStore.get, emissionsStore.getServer);
  const pending = unreviewedCount(emissions);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' });
  return (
    <section aria-labelledby="radar-sprouts" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="radar-sprouts" className="text-lg font-semibold">
            {h.title}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">{h.hint}</p>
        </div>
        {pending > 0 && (
          <button
            type="button"
            onClick={() => emissionsStore.set(markAllReviewed(emissionsStore.get()))}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800"
          >
            <CheckCheck className="size-4" aria-hidden="true" />
            {h.markAll}
          </button>
        )}
      </div>
      {emissions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-600 dark:border-stone-700 dark:text-stone-400">
          {h.empty}
        </p>
      ) : (
        <ul aria-labelledby="radar-sprouts" className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
          {emissions.map((e) => (
            <li
              key={e.id}
              data-testid="sprout-history-item"
              data-expected={e.expected}
              data-reviewed={e.reviewed}
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${
                e.expected ? '' : 'border-l-4 border-dotted border-sky-600 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-50'
              }`}
            >
              <time dateTime={e.receivedAt} className="font-mono text-sm tabular-nums">
                {when.format(new Date(e.receivedAt))}
              </time>
              <span className="min-w-0 flex-1">
                <span className="mr-2 inline-flex items-center gap-1 text-sm font-semibold">
                  <Sprout className="size-4 shrink-0" aria-hidden="true" />
                  <MetaphorTerm help={t.radar.terms.sproutHelp}>{t.radar.terms.sprout}</MetaphorTerm>
                  <span>· {t.radar.finding.forDomain(e.watched)}</span>
                </span>
                <DomainName domain={e.matched} className="font-medium" />
                <span className="block text-sm">
                  {h.issuer} {e.issuer}
                </span>
              </span>
              {e.expected ? (
                <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-sm font-medium text-stone-800 dark:bg-stone-700 dark:text-stone-100">{h.expectedBadge}</span>
              ) : (
                <>
                  {!e.reviewed && <span className="text-sm font-medium">{h.unreviewed}</span>}
                  <button
                    type="button"
                    onClick={() => emissionsStore.set(markExpected(emissionsStore.get(), e.id))}
                    aria-label={h.markExpectedLabel(e.matched)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-sky-700 bg-white px-3 font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-300 dark:bg-stone-900 dark:text-sky-100 dark:hover:bg-sky-900"
                  >
                    {h.markExpected}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
