'use client';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

const card = 'flex flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900';

/**
 * Contadores del Radar, con los nombres de la metáfora (cert-radar, Requirement 4.6). Las semillas
 * son globales y las envía el servidor. Malezas y brotes son de esta pestaña, desde que se abrió la
 * vista. Los brotes se cuentan desde la tarea 13; hasta entonces valen 0.
 */
export function RadarCounters() {
  const { t, locale } = useI18n();
  const { counters, weeds } = useRadar();
  const c = t.radar.counters;
  const terms = t.radar.terms;
  const n = (value: number | undefined) => (value ?? 0).toLocaleString(locale);

  return (
    <section aria-label={c.label} className="flex flex-col gap-2">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
            <MetaphorTerm help={terms.seedHelp}>{terms.seeds}</MetaphorTerm> {c.total}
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
        </div>
        <div className={card}>
          <dt className="text-sm text-stone-600 dark:text-stone-400">
            <MetaphorTerm help={terms.sproutHelp}>{terms.sprouts}</MetaphorTerm> {c.sprouts}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="counter-sprouts">
            {n(0)}
          </dd>
        </div>
      </dl>
      {/* Requirement 1.7: los certificados con formato inválido se cuentan aparte. */}
      <p className="text-sm text-stone-600 dark:text-stone-400">
        {c.discarded} <span className="tabular-nums">{n(counters?.discarded)}</span>
      </p>
    </section>
  );
}
