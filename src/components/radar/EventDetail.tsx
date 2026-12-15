'use client';
import { AlertTriangle, Copy, ExternalLink, RotateCw, Sprout, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { markReviewed } from '@/lib/client/radar-emissions';
import { formatClock, type FeedRow } from '@/lib/client/radar-feed';
import type { Dictionary } from '@/lib/i18n';
import { neutralize } from '@/lib/radar-shared/neutralize';
import { emissionsStore } from '@/lib/storage/radar-store';
import type { EventDetail as EventDetailData, Reason } from '@/types/radar';
import { DomainName } from '../DomainName';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { NeutralizedName } from './NeutralizedName';
import { useRadar } from './RadarProvider';

/** Un motivo de sospecha en lenguaje sencillo, en el idioma elegido (Requirements 7.5 y 13.1). */
export function reasonText(r: Reason, t: Dictionary['radar']['reasons']): string {
  switch (r.code) {
    case 'contained':
      return r.partial ? t.containedPartial(r.brand) : t.contained(r.brand);
    case 'substitution':
      return r.from === '?' ? t.substitutionUnknown : t.substitution(r.from, r.to);
    case 'typo':
      return t.typo(r.word);
    case 'idn':
      return t.idn(r.skeleton);
    case 'deception':
      return t.deception(r.word);
    case 'structure':
      return r.kind === 'many_labels' ? t.manyLabels : t.manyHyphens;
  }
}

/** Enlace a la búsqueda pública de crt.sh, con el dominio sin `*.` y codificado (Requirement 9.3). */
export const crtShUrl = (domain: string) => `https://crt.sh/?q=${encodeURIComponent(domain.replace(/^\*\./, ''))}`;

type Load = { state: 'loading' } | { state: 'ok'; event: EventDetailData } | { state: 'gone' } | { state: 'error' };

/**
 * Detalle de un Evento del flujo (cert-radar, Requirements 8.3, 9.1 a 9.7 y 4.12). Es un `<dialog>`
 * modal: el foco queda dentro, Escape lo cierra y, al cerrar, el foco vuelve a la fila. Mientras está
 * abierto, el flujo queda en pausa (lo maneja `EventFeed`).
 *
 * El Hallazgo (maleza o brote) sale de la fila, que ya lo tiene; del servidor solo se piden los
 * dominios, las fechas y el log. Si el servidor ya no tiene el Evento (410) o falla la red, se muestra
 * lo que ya se sabe, con el aviso del 9.6 y, si falló la red, "Reintentar".
 */
export function EventDetail({ row, onClose }: { row: FeedRow; onClose: () => void }) {
  const { t, locale } = useI18n();
  const d = t.radar.detail;
  const { fetchDetail } = useRadar();
  const ref = useRef<HTMLDialogElement>(null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const { event, finding } = row;
  const weed = finding?.kind === 'suspicious' ? finding : null;
  const sprout = finding?.kind === 'emission' ? finding : null;

  const fetchNow = useCallback(() => {
    void fetchDetail(event.id).then((r) => setLoad(r.status === 'ok' ? { state: 'ok', event: r.data.event } : { state: r.status }));
  }, [event.id, fetchDetail]);
  const retry = () => {
    setLoad({ state: 'loading' });
    fetchNow();
  };

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    fetchNow();
    // Abrir el detalle de un brote lo cuenta como revisado (Requirement 8.6).
    if (sprout) emissionsStore.set(markReviewed(emissionsStore.get(), event.id));
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => ref.current?.close();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
  const when = (iso: string | null) => (iso ? date.format(new Date(iso)) : d.unknown);
  // El enlace a crt.sh y "Copiar" usan la forma xn--, que es la que sirve para buscar (4.12).
  const searchDomain = weed ? weed.domain : event.primaryDomain;
  const n = (v: number) => v.toLocaleString(locale);
  // En una maleza, todos los dominios del Evento se muestran neutralizados (Requirement 4.9).
  const name = (domain: string) => (weed ? <NeutralizedName domain={domain} /> : <DomainName domain={domain} />);

  const onCopy = async () => {
    if (!weed) return;
    try {
      // Requirement 9.5: se copia el Dominio neutralizado, nunca el original.
      await navigator.clipboard.writeText(neutralize(weed.domain));
      setCopy('done');
    } catch {
      setCopy('failed');
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="radar-detail-title"
      data-testid="event-detail"
      className="m-auto max-h-[85dvh] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-2xl backdrop:bg-black/50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="radar-detail-title" className="text-lg font-semibold">
            {d.title}
          </h2>
          <button type="button" onClick={close} aria-label={d.close} className="-m-2 inline-flex size-11 items-center justify-center rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {weed && (
          <section className="flex flex-col gap-2 rounded-xl border-l-4 border-solid border-amber-600 bg-amber-50 p-4 text-amber-950 dark:border-amber-400 dark:bg-amber-950/50 dark:text-amber-50">
            <p className="inline-flex flex-wrap items-center gap-1 font-semibold text-amber-800 dark:text-amber-200">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <MetaphorTerm help={t.radar.terms.weedHelp}>{t.radar.terms.weed}</MetaphorTerm>
              <span>· {t.radar.finding.looksLike(weed.brand)}</span>
            </p>
            {weed.displayDomain !== weed.domain ? (
              <dl className="grid gap-1" data-testid="detail-punycode">
                <dt className="text-sm">{d.displayForm}</dt>
                <dd className="font-medium">
                  <NeutralizedName domain={weed.displayDomain} />
                </dd>
                <dt className="text-sm">{d.punycodeForm}</dt>
                <dd className="font-medium">
                  <NeutralizedName domain={weed.domain} />
                </dd>
              </dl>
            ) : (
              <p className="font-medium">
                <NeutralizedName domain={weed.domain} />
              </p>
            )}
            <p data-testid="detail-score">{d.score(weed.score)}</p>
            <div>
              <p className="font-medium">{d.reasonsTitle}</p>
              <ul className="ml-5 list-disc" data-testid="detail-reasons">
                {weed.reasons.map((r, i) => (
                  <li key={i}>{reasonText(r, t.radar.reasons)}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {sprout && (
          <section className="flex flex-col gap-2 rounded-xl border-l-4 border-dotted border-sky-600 bg-sky-50 p-4 text-sky-950 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-50" data-testid="detail-sprout">
            <p className="inline-flex flex-wrap items-center gap-1 font-semibold text-sky-800 dark:text-sky-200">
              <Sprout className="size-4 shrink-0" aria-hidden="true" />
              <MetaphorTerm help={t.radar.terms.sproutHelp}>{t.radar.terms.sprout}</MetaphorTerm>
              <span>· {t.radar.finding.forDomain(sprout.watched)}</span>
            </p>
            <p className="font-semibold">{d.sproutTitle}</p>
            <p>{d.sproutNormal}</p>
            <p>{d.sproutWorrying}</p>
            <p>{d.sproutCheck}</p>
          </section>
        )}

        {load.state === 'loading' && (
          <p role="status" className="text-stone-600 dark:text-stone-400">
            {d.loading}
          </p>
        )}

        {(load.state === 'gone' || load.state === 'error') && (
          <section className="flex flex-col gap-3" data-testid="detail-gone">
            <p role="status" className="rounded-xl border border-stone-300 bg-stone-100 p-4 dark:border-stone-700 dark:bg-stone-800">
              {d.gone}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-stone-600 dark:text-stone-400">{d.received}</dt>
              <dd>
                <time dateTime={event.receivedAt}>{formatClock(event.receivedAt, locale)}</time>
              </dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.primary}</dt>
              <dd className="min-w-0">
                {name(weed ? weed.domain : event.primaryDomain)}
              </dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.extra}</dt>
              <dd>{n(event.extraCount)}</dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.issuer}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{event.issuer}</dd>
            </dl>
            {load.state === 'error' && (
              <button type="button" onClick={retry} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800">
                <RotateCw className="size-4" aria-hidden="true" />
                {d.retry}
              </button>
            )}
          </section>
        )}

        {load.state === 'ok' && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1" data-testid="detail-data">
              <dt className="text-stone-600 dark:text-stone-400">{d.received}</dt>
              <dd>
                <time dateTime={load.event.receivedAt}>{when(load.event.receivedAt)}</time>
              </dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.issuer}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{load.event.issuer}</dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.notBefore}</dt>
              <dd>{when(load.event.notBefore)}</dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.notAfter}</dt>
              <dd>{when(load.event.notAfter)}</dd>
              <dt className="text-stone-600 dark:text-stone-400">{d.log}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{load.event.logName ?? d.unknown}</dd>
            </dl>
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">{d.domains}</h3>
              {load.event.domainsTotal > load.event.domains.length && (
                <p className="text-sm font-medium" data-testid="detail-showing">
                  {d.showingOf(n(load.event.domains.length), n(load.event.domainsTotal))}
                </p>
              )}
              <ul className="max-h-60 overflow-y-auto rounded-xl border border-stone-200 p-2 dark:border-stone-700" data-testid="detail-domains">
                {load.event.domains.map((domain, i) => (
                  <li key={i} className="px-1 py-0.5">
                    {name(domain)}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {/* Requirement 9.3: un enlace a crt.sh, nunca al dominio. */}
          <a
            href={crtShUrl(searchDomain)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 font-medium text-emerald-800 underline underline-offset-4 dark:text-emerald-300"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            {d.crtsh}
            <span className="sr-only"> {d.crtshHint}</span>
          </a>
          {weed && (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800"
            >
              <Copy className="size-4" aria-hidden="true" />
              {d.copy}
            </button>
          )}
          <span role="status" className="text-sm" data-testid="detail-copy-status">
            {copy === 'done' ? d.copied : copy === 'failed' ? d.copyFailed : ''}
          </span>
          <button
            type="button"
            onClick={close}
            className="ml-auto inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 font-medium text-white hover:bg-emerald-800"
          >
            {d.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
