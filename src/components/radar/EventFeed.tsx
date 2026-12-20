'use client';
import { AlertTriangle, Download, Languages, Pause, Play, Sprout } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { buildRadarCsv } from '@/lib/client/radar-csv';
import { formatClock, type FeedRow } from '@/lib/client/radar-feed';
import { downloadFile, fileDate } from '@/lib/client/report';
import { emissionsStore } from '@/lib/storage/radar-store';
import { DomainName } from '../DomainName';
import { EventDetail } from './EventDetail';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { NeutralizedName } from './NeutralizedName';
import { useRadar } from './RadarProvider';

type PauseReason = 'button' | 'hover' | 'focus' | 'detail';

/**
 * Una fila del flujo: hora local, dominio principal, dominios adicionales y emisor (Requirement 4.1).
 * Una maleza imitadora se resalta en ámbar con borde continuo, un ícono de alerta, su etiqueta y la
 * marca imitada, y sus dominios se muestran neutralizados (Requirements 4.8, 4.9 y 7.7). Un brote en
 * tu terreno se resalta en celeste con borde punteado, el ícono de un brote y su etiqueta (4.7 y 4.11).
 *
 * Está memorizada (Requirement 11.1): una fila ya dibujada no se vuelve a dibujar cuando llega otra, porque su
 * fila (
ow), su posición y las funciones que recibe no cambian. Solo se redibuja si cambia el idioma o si
 * pasa a ser, o deja de ser, la fila con el foco.
 */
const EventRow = memo(function EventRow({ row, index, active, onFocusRow, onOpenRow }: { row: FeedRow; index: number; active: boolean; onFocusRow: (index: number) => void; onOpenRow: (row: FeedRow) => void }) {
  const { t, locale } = useI18n();
  const f = t.radar.feed;
  const { event, finding } = row;
  const weed = finding?.kind === 'suspicious' ? finding : null;
  const sprout = finding?.kind === 'emission' ? finding : null;
  const highlighted = weed !== null || sprout !== null;
  return (
    <li
      tabIndex={active ? 0 : -1}
      onFocus={() => onFocusRow(index)}
      // Requirement 9.1 y 11.3: un clic o Enter abre el detalle.
      onClick={() => onOpenRow(row)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpenRow(row);
        }
      }}
      data-event-id={event.id}
      data-kind={weed ? 'weed' : sprout ? 'sprout' : 'seed'}
      className={`grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-inset sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,16rem)] ${
        weed
          ? 'border-l-4 border-solid border-amber-600 bg-amber-50 text-amber-950 dark:border-amber-400 dark:bg-amber-950/50 dark:text-amber-50'
          : sprout
            ? 'border-l-4 border-dotted border-sky-600 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-50'
            : 'focus-visible:bg-emerald-50 dark:focus-visible:bg-emerald-950/40'
      }`}
    >
      <time dateTime={event.receivedAt} className={`font-mono text-sm tabular-nums ${highlighted ? '' : 'text-stone-600 dark:text-stone-400'}`}>
        {formatClock(event.receivedAt, locale)}
      </time>
      <span className="min-w-0">
        {weed && (
          <span className="mr-2 inline-flex items-center gap-1 text-sm font-semibold text-amber-800 dark:text-amber-200" data-testid="weed-label">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <MetaphorTerm help={t.radar.terms.weedHelp}>{t.radar.terms.weed}</MetaphorTerm>
            <span>· {t.radar.finding.looksLike(weed.brand)}</span>
          </span>
        )}
        {sprout && (
          <span className="mr-2 inline-flex items-center gap-1 text-sm font-semibold text-sky-800 dark:text-sky-200" data-testid="sprout-label">
            <Sprout className="size-4 shrink-0" aria-hidden="true" />
            <MetaphorTerm help={t.radar.terms.sproutHelp}>{t.radar.terms.sprout}</MetaphorTerm>
            <span>· {t.radar.finding.forDomain(sprout.watched)}</span>
          </span>
        )}
        {/* Requirement 10.3: todo el contenido del Evento se muestra como texto. */}
        {/* Requirement 4.12: una maleza con punycode se muestra traducida y neutralizada, nunca como xn--. */}
        {weed && weed.displayDomain !== weed.domain && (
          <span className="mr-2 inline-flex items-center gap-1 text-sm font-medium" data-testid="other-alphabet">
            <Languages className="size-4 shrink-0" aria-hidden="true" />
            {t.radar.detail.otherAlphabet}
          </span>
        )}
        {weed ? <NeutralizedName domain={weed.displayDomain} className="font-medium" /> : <DomainName domain={event.primaryDomain} className="font-medium" />}
        {event.extraCount > 0 && (
          <span className={`ml-2 text-sm ${highlighted ? '' : 'text-stone-600 dark:text-stone-400'}`} aria-label={f.moreLabel(event.extraCount)}>
            {f.more(event.extraCount)}
          </span>
        )}
      </span>
      <span className={`col-start-2 truncate text-sm sm:col-start-auto ${highlighted ? '' : 'text-stone-600 dark:text-stone-400'}`} title={event.issuer}>
        <span className="sr-only">{f.issuer} </span>
        {event.issuer}
      </span>
    </li>
  );
});
/**
 * Flujo de certificados (cert-radar, Requirements 4.1 a 4.5, 4.10, 9.1, 9.4 y 11.3). Las filas nuevas van
 * arriba. Mientras está en pausa, por el botón, por el cursor encima o por el foco del teclado, se
 * muestra una foto fija; los contadores siguen actualizándose. No tiene animaciones de
 * desplazamiento, así que cumple también con el movimiento reducido.
 */
export function EventFeed({ visible }: { visible?: (row: FeedRow) => boolean }) {
  const { t } = useI18n();
  const { rows, findings } = useRadar();
  const f = t.radar.feed;
  // Requirement 14.1: los Hallazgos de esta vista y los brotes guardados, en el idioma elegido.
  const exportCsv = () =>
    downloadFile(`${t.radar.csv.fileName}-${fileDate(new Date())}.csv`, buildRadarCsv(findings, emissionsStore.get(), t), 'text/csv;charset=utf-8');
  const [reasons, setReasons] = useState<ReadonlySet<PauseReason>>(new Set());
  const [frozen, setFrozen] = useState<FeedRow[] | null>(null);
  const [active, setActive] = useState(0);
  const [detail, setDetail] = useState<FeedRow | null>(null);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  // Con actualizaciones en función del valor anterior, porque abrir el detalle y mover el foco pasan a la vez.
  const setReason = useCallback((reason: PauseReason, on: boolean) => {
    setReasons((prev) => {
      if (prev.has(reason) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(reason);
      else next.delete(reason);
      if (prev.size === 0 && next.size > 0) setFrozen(rowsRef.current);
      if (prev.size > 0 && next.size === 0) setFrozen(null);
      return next;
    });
  }, []);

  // Requirements 9.1 y 9.4: el detalle pausa el flujo y, al cerrarlo, se reanuda si no estaba en pausa por otro motivo.
  const openDetail = useCallback(
    (row: FeedRow) => {
      setReason('detail', true);
      setDetail(row);
    },
    [setReason],
  );
  const closeDetail = () => {
    setDetail(null);
    setReason('detail', false);
  };

  // Los filtros del navegador (Requirement 5) se aplican sobre lo recibido; los contadores no cambian.
  // Con el flujo en pausa, rozen no cambia: la lista visible tampoco, y no se toca (Requirement 11.1).
  const received = frozen ?? rows;
  const shown = useMemo(() => (visible ? received.filter(visible) : received), [received, visible]);
  const manual = reasons.has('button');
  const activeIndex = Math.min(active, Math.max(0, shown.length - 1));

  const onKeyDown = (e: KeyboardEvent<HTMLOListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = Math.max(0, Math.min(shown.length - 1, activeIndex + (e.key === 'ArrowDown' ? 1 : -1)));
    setActive(next);
    e.currentTarget.querySelectorAll<HTMLElement>(':scope > li')[next]?.focus();
  };

  // Las filas se arman de nuevo solo si cambia lo que se ve; con el flujo en pausa, no se recorre la lista.
  const items = useMemo(
    () => shown.map((row, i) => <EventRow key={row.event.id} row={row} index={i} active={i === activeIndex} onFocusRow={setActive} onOpenRow={openDetail} />),
    [shown, activeIndex, openDetail],
  );
  return (
    <section aria-labelledby="radar-feed" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="radar-feed" className="text-lg font-semibold">
          {f.label}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={exportCsv} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800">
            <Download className="size-4" aria-hidden="true" />
            {t.radar.csv.button}
          </button>
          {reasons.size > 0 && (
            <span className="text-sm text-stone-600 dark:text-stone-400" data-testid="feed-paused">
              {f.paused}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReason('button', !manual)}
            aria-pressed={manual}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800"
          >
            {manual ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
            {manual ? f.resume : f.pause}
          </button>
        </div>
      </div>
      <p id="radar-feed-hint" className="sr-only">
        {f.keyboardHint}
      </p>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-600 dark:border-stone-700 dark:text-stone-400" data-testid="feed-empty">
          {received.length > 0 ? t.radar.filters.noMatches : f.empty}
        </p>
      ) : (
        <ol
          aria-label={f.label}
          aria-describedby="radar-feed-hint"
          onKeyDown={onKeyDown}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setReason('hover', true)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setReason('hover', false)}
          // Solo el foco del teclado pausa: un clic abre el detalle, y al cerrarlo el flujo sigue (9.4).
          onFocus={(e) => e.target.matches(':focus-visible') && setReason('focus', true)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setReason('focus', false)}
          className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900"
        >
          {items}
        </ol>
      )}
      {detail && <EventDetail key={detail.event.id} row={detail} onClose={closeDetail} />}
    </section>
  );
}
