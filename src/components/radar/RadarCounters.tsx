'use client';
import { useSyncExternalStore } from 'react';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { watchlistStore } from '@/lib/storage/radar-store';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

const card = 'flex flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900';

/**
 * Contadores del Radar, con los nombres de la metáfora (cert-radar, Requirement 4.6). Las semillas
 * son globales y las envía el servidor. Malezas y brotes son de esta pestaña, desde que se abrió la
 * vista.
 */
export function RadarCounters() {
  const { t, locale } = useI18n();
  const { counters, weeds, sprouts, search } = useRadar();
  const watchlist = useSyncExternalStore(watchlistStore.subscribe, watchlistStore.get, watchlistStore.getServer);
  const c = t.radar.counters;
  const terms = t.radar.terms;
  const n = (value: number | undefined) => (value ?? 0).toLocaleString(locale);

  return (
    <section aria-label={c.label} className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className={card}>
          <dt className="text-sm text-stone-600 dark:text-stone-400">
            <MetaphorTerm help={terms.seedHelp}>{terms.seeds}</MetaphorTerm> {c.last60s}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="counter-last60s">
            {n(counters?.eventsLast60s)}
          </dd>
        </div>
        <div className={card}>
          <dt className="text-sm text-stone-600 dark:text-stone-400">
            <MetaphorTerm help={terms.seedHelp} align="end">{terms.seeds}</MetaphorTerm> {c.total}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="counter-total">
            {n(counters?.totalSinceOpen)}
          </dd>
        </div>
        <div className={card}>
          <dt className="text-sm text-stone-600 dark:text-stone-400">
            <MetaphorTerm help={terms.weedHelp}>{terms.weeds}</MetaphorTerm> {c.weeds}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="counter-weeds">
            {n(weeds)}
          </dd>
          {/* Requirement 6.11: sin flores protegidas no se buscan imitaciones. */}
          {watchlist.length === 0 && (
            <dd className="flex flex-col items-start gap-2 text-sm" data-testid="flowers-empty">
              <span>{t.radar.flowers.empty}</span>
              <button
                type="button"
                onClick={() => watchlistStore.set([...INITIAL_WATCHLIST])}
                className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800"
              >
                {t.radar.flowers.restore}
              </button>
            </dd>
          )}
        </div>
        <div className={card}>
          <dt className="text-sm text-stone-600 dark:text-stone-400">
            <MetaphorTerm help={terms.sproutHelp} align="end">{terms.sprouts}</MetaphorTerm> {c.sprouts}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="counter-sprouts">
            {n(sprouts)}
          </dd>
        </div>
      </dl>
      {/* Requirement 5.9: con una búsqueda activa, el total del último minuto y que el flujo es una muestra. */}
      {search !== null && counters?.matchesLastMinute != null && (
        <p className="text-sm" data-testid="matches-last-minute">
          <span className="font-medium">{t.radar.matches.lastMinute(n(counters.matchesLastMinute))}</span>{' '}
          <span className="text-stone-600 dark:text-stone-400">{t.radar.matches.sample}</span>
        </p>
      )}
      {/* Requirement 10.22: los Eventos descartados por capacidad, solo si hubo alguno. */}
      {(counters?.capacityDroppedSinceOpen ?? 0) > 0 && (
        <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="counter-capacity-dropped">
          <span className="tabular-nums">{n(counters?.capacityDroppedSinceOpen)}</span>{' '}
          <MetaphorTerm help={terms.seedHelp}>{c.unanalyzedTerm}</MetaphorTerm> {c.unanalyzedRest}
        </p>
      )}
      {/* Requirement 1.7: los certificados con formato inválido se cuentan aparte. */}
      <p className="text-sm text-stone-600 dark:text-stone-400">
        {c.discarded} <span className="tabular-nums">{n(counters?.discarded)}</span>
      </p>
    </section>
  );
}
