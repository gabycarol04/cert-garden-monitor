'use client';
import { Sprout, X } from 'lucide-react';
import { formatClock } from '@/lib/client/radar-feed';
import { DomainName } from '../DomainName';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

/**
 * Notificación de brotes en tu terreno (cert-radar, Requirement 8.2). Una sola, abajo a la derecha
 * del contenido, para no tapar el menú, que está a la izquierda. Si llega otro brote mientras se ve,
 * se reemplaza por "N brotes nuevos en tu terreno". Se queda hasta que el usuario la cierra. El lector
 * de pantalla la recibe por `FindingsAnnouncer`, así que esta no es una región viva.
 */
export function EmissionToast() {
  const { t, locale } = useI18n();
  const { toast, dismissToast } = useRadar();
  if (!toast) return null;
  const { latest, count } = toast;
  const tt = t.radar.toast;
  return (
    <aside
      aria-label={tt.label}
      data-testid="emission-toast"
      className="fixed right-4 bottom-4 left-4 z-30 flex items-start gap-3 rounded-2xl border-l-4 border-dotted border-sky-600 bg-sky-50 p-4 text-sky-950 shadow-lg sm:left-auto sm:w-96 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-50"
    >
      <Sprout className="mt-0.5 size-5 shrink-0 text-sky-800 dark:text-sky-200" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {count > 1 ? (
          <p className="font-semibold" data-testid="emission-toast-text">
            {tt.grouped(count)}
          </p>
        ) : (
          <>
            <p className="font-semibold text-sky-800 dark:text-sky-200">
              <MetaphorTerm help={t.radar.terms.sproutHelp}>{t.radar.terms.sprout}</MetaphorTerm>
            </p>
            <p data-testid="emission-toast-text">
              <DomainName domain={latest.matched} className="font-medium" />
            </p>
            <p className="text-sm">
              {tt.issuer} {latest.event.issuer} · <time dateTime={latest.event.receivedAt}>{formatClock(latest.event.receivedAt, locale)}</time>
            </p>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={dismissToast}
        aria-label={tt.close}
        className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
