'use client';
import { AlertTriangle, Sprout } from 'lucide-react';
import { neutralize } from '@/lib/radar-shared/neutralize';
import { useI18n } from '../I18nProvider';

const box = 'rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900';
const h3 = 'mb-1 font-semibold';
const body = 'text-stone-700 dark:text-stone-300';

/**
 * Sección "Radar del jardín" de la Guía (cert-radar, Requirements 3.5, 13.1 y 15.9): qué es Certificate
 * Transparency, qué significa cada color, cada término de la metáfora con su término técnico, qué es un brote en
 * tu terreno, cada señal de sospecha con un ejemplo neutralizado y qué significa que el radar esté lleno. El
 * apartado de radar lleno tiene el `id` al que enlaza el aviso (`/guia#radar-lleno`).
 */
export function GuideRadar() {
  const { t } = useI18n();
  const g = t.guide;
  return (
    <section aria-labelledby="guia-radar" id="radar" className={`${box} scroll-mt-20`}>
      <h2 id="guia-radar" className="mb-3 text-lg font-semibold">
        {g.radarTitle}
      </h2>
      <div className="flex flex-col gap-6">
        <p className={body}>{g.radarIntro}</p>

        <div>
          <h3 className={h3}>{g.radarCtTitle}</h3>
          <p className={body}>{g.radarCtBody}</p>
        </div>

        <div>
          <h3 className={h3}>{g.radarColorsTitle}</h3>
          <p className={`${body} mb-3`}>{g.radarColorsBody}</p>
          <ul className="flex flex-col gap-2" aria-label={g.radarColorsTitle}>
            <li className="flex flex-col gap-1 rounded-lg border border-stone-200 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3 dark:border-stone-800" data-testid="guide-color-seed">
              <span className="font-mono text-sm text-stone-600 dark:text-stone-400">12:00:00</span>
              <span className={body}>{g.radarColorSeed}</span>
            </li>
            <li
              className="flex flex-col gap-1 border-l-4 border-solid border-amber-600 bg-amber-50 px-4 py-2.5 text-amber-950 sm:flex-row sm:items-center sm:gap-3 dark:border-amber-400 dark:bg-amber-950/50 dark:text-amber-50"
              data-testid="guide-color-weed"
            >
              <AlertTriangle className="size-4 shrink-0 text-amber-800 dark:text-amber-200" aria-hidden="true" />
              <span>{g.radarColorWeed}</span>
            </li>
            <li
              className="flex flex-col gap-1 border-l-4 border-dotted border-sky-600 bg-sky-50 px-4 py-2.5 text-sky-950 sm:flex-row sm:items-center sm:gap-3 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-50"
              data-testid="guide-color-sprout"
            >
              <Sprout className="size-4 shrink-0 text-sky-800 dark:text-sky-200" aria-hidden="true" />
              <span>{g.radarColorSprout}</span>
            </li>
          </ul>
        </div>

        <div>
          <h3 className={h3}>{g.radarTermsTitle}</h3>
          <dl className="flex flex-col gap-3" data-testid="guide-terms">
            {g.radarTerms.map((term) => (
              <div key={term.name}>
                <dt className="font-medium">
                  {term.name} <span className="font-normal text-stone-600 dark:text-stone-400">({term.technical})</span>
                </dt>
                <dd className={body}>{term.body}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <h3 className={h3}>{g.radarSproutTitle}</h3>
          <p className={body}>{g.radarSproutBody}</p>
        </div>

        <div>
          <h3 className={h3}>{g.radarSignalsTitle}</h3>
          <p className={`${body} mb-3`}>{g.radarSignalsIntro}</p>
          <ol className="flex flex-col gap-3" data-testid="guide-signals">
            {g.radarSignals.map((signal) => (
              <li key={signal.title}>
                <p className="font-medium">{signal.title}</p>
                <p className={body}>{signal.body}</p>
                {/* Los ejemplos van neutralizados, como los dominios sospechosos del flujo (Requirement 4.9). */}
                <code className="mt-1 inline-block rounded bg-stone-100 px-2 py-0.5 font-mono text-sm break-all dark:bg-stone-800" data-testid="guide-signal-example">
                  {neutralize(signal.example)}
                </code>
              </li>
            ))}
          </ol>
        </div>

        <div id="radar-lleno" className="scroll-mt-20">
          <h3 className={h3}>{g.radarFullTitle}</h3>
          <p className={body}>{g.radarFullBody}</p>
        </div>
      </div>
    </section>
  );
}
