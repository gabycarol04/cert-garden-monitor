'use client';
import Link from 'next/link';
import { AlertTriangle, CircleQuestionMark, Info, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { introDismissedStore } from '@/lib/storage/radar-store';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

const box = 'rounded-2xl border p-4';

/**
 * Aviso de uso responsable, siempre visible y con el término técnico (Requirements 10.4 y 15.9). Usa
 * fondo gris con borde ámbar, para no confundirse con una fila de maleza (sección "Colores" del diseño).
 */
export function ResponsibleNotice() {
  const { t } = useI18n();
  return (
    <p className={`${box} flex items-start gap-3 border-amber-600 bg-stone-100 text-stone-900 dark:border-amber-400 dark:bg-stone-800 dark:text-stone-100`}>
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
      <span>{t.radar.responsible}</span>
    </p>
  );
}

/** Aviso de una línea del Modo demo cuando no hay Fuente CT configurada (Requirement 2.6). */
export function DemoNotice() {
  const { t } = useI18n();
  const { connection } = useRadar();
  if (connection.mode !== 'demo' || connection.liveAvailable) return null;
  return (
    <p className={`${box} flex items-start gap-3 border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100`}>
      <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span>{t.radar.demoNotice}</span>
    </p>
  );
}

/**
 * Botón de ayuda (?) para volver a abrir la explicación de la primera visita (Requirement 3.4). Abre o cierra
 * la explicación, y al abrirla deja el foco en su título, para que quien usa el teclado la encuentre.
 */
export function RadarHelpButton() {
  const { t } = useI18n();
  const dismissed = useSyncExternalStore(introDismissedStore.subscribe, introDismissedStore.get, introDismissedStore.getServer);
  return (
    <div className="flex justify-end">
      <button
        type="button"
        aria-label={t.radar.help}
        aria-expanded={!dismissed}
        title={t.radar.help}
        onClick={() => {
          introDismissedStore.set(!dismissed);
          if (dismissed) setTimeout(() => document.getElementById('radar-intro')?.focus(), 0);
        }}
        className="inline-flex size-11 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
      >
        <CircleQuestionMark className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Explicación de la primera visita, que se cierra y no vuelve a aparecer (Requirement 3.4). */
export function IntroNotice() {
  const { t } = useI18n();
  const dismissed = useSyncExternalStore(introDismissedStore.subscribe, introDismissedStore.get, introDismissedStore.getServer);
  if (dismissed) return null;
  const { intro, terms } = t.radar;
  return (
    <section aria-labelledby="radar-intro" className={`${box} border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900`}>
      <h2 id="radar-intro" tabIndex={-1} className="mb-2 font-semibold outline-none">
        {intro.title}
      </h2>
      <p className="text-stone-700 dark:text-stone-300">{intro.body}</p>
      <p className="mt-3 font-medium">{intro.colorsTitle}</p>
      <ul className="mt-1 flex flex-col gap-1 text-stone-700 dark:text-stone-300">
        <li>
          <MetaphorTerm help={terms.seedHelp}>{terms.seed}</MetaphorTerm>, {intro.seed}
        </li>
        <li>
          <MetaphorTerm help={terms.weedHelp}>{terms.weed}</MetaphorTerm>, {intro.weed}
        </li>
        <li>
          <MetaphorTerm help={terms.sproutHelp}>{terms.sprout}</MetaphorTerm>, {intro.sprout}
        </li>
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => introDismissedStore.set(true)}
          className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800"
        >
          {intro.close}
        </button>
        <Link href="/guia#radar" className="font-medium text-emerald-800 underline underline-offset-4 dark:text-emerald-300">
          {intro.guide}
        </Link>
      </div>
    </section>
  );
}

/** Aviso al volver de un corte: los Hallazgos de ese intervalo no se recuperan (Requirement 1.9). */
export function RecoveredNotice() {
  const { t } = useI18n();
  const { connection, dismissRecovered } = useRadar();
  if (!connection.recoveredFromLoss) return null;
  return (
    <p role="status" className={`${box} flex items-start gap-3 border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800`}>
      <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{t.radar.lostFindings}</span>
      <button type="button" onClick={dismissRecovered} aria-label={t.radar.dismiss} className="rounded p-1 hover:bg-stone-200 dark:hover:bg-stone-700">
        <X className="size-4" aria-hidden="true" />
      </button>
    </p>
  );
}

/**
 * Ofrecimientos sobre la Fuente CT en vivo (cert-radar, Requirements 2.4 y 2.7). Nunca cambian el modo
 * solos: solo ofrecen. Si la fuente no responde desde hace más de 30 segundos, ofrece pasar al Modo
 * demo; si el usuario pasó por ese ofrecimiento y la fuente vuelve, ofrece volver a "En vivo".
 */
export function SourceOffer() {
  const { t } = useI18n();
  const { connection, sourceStatus, awaitingLive, acceptDemoOffer, setMode } = useRadar();
  const o = t.radar.offers;
  if (connection.state !== 'open' || !connection.liveAvailable) return null;
  const offer =
    connection.mode === 'live' && sourceStatus?.state === 'unavailable'
      ? { text: o.unavailable, label: o.toDemo, action: acceptDemoOffer, id: 'to-demo' }
      : connection.mode === 'demo' && awaitingLive && sourceStatus?.state === 'live'
        ? { text: o.returned, label: o.toLive, action: () => setMode('live'), id: 'to-live' }
        : null;
  if (!offer) return null;
  return (
    <div role="status" data-testid={`source-offer-${offer.id}`} className={`${box} flex flex-wrap items-center gap-3 border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800`}>
      <Info className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{offer.text}</span>
      <button
        type="button"
        onClick={offer.action}
        className="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 font-medium text-white hover:bg-emerald-800"
      >
        {offer.label}
      </button>
    </div>
  );
}

const noticeButton =
  'inline-flex min-h-11 items-center rounded-lg border border-stone-400 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-500 dark:bg-stone-900 dark:hover:bg-stone-800';

/**
 * Aviso cuando el servidor no abrió la conexión (cert-radar, Requirements 10.11, 10.12, 10.16 y 10.18):
 * radar lleno, demasiadas conexiones seguidas o servidor saturado. Nunca ofrece el Modo demo, porque
 * en el servidor ocupa un lugar igual que "En vivo". No reintenta solo: "Reintentar" hace un `POST`
 * nuevo cuando el usuario lo pide, para no gastar el cupo por IP. "Usar la lista inicial" solo se
 * ofrece cuando esa configuración ya está en uso, porque si no, también se rechazaría.
 */
export function RejectedNotice() {
  const { t } = useI18n();
  const { connection, retryConnection, restoreInitialAndRetry } = useRadar();
  const { reject } = connection;
  if (connection.state !== 'rejected' || !reject) return null;
  const c = t.radar.capacity;
  const text = reject.reason === 'rate_limited' ? c.rateLimited(reject.retryAfterS ?? 60) : c.full;
  const full = reject.reason !== 'rate_limited';
  return (
    <div role="alert" data-testid="radar-rejected" data-reason={reject.reason} className={`${box} flex flex-col gap-3 border-stone-400 bg-stone-100 dark:border-stone-500 dark:bg-stone-800`}>
      <p className="flex items-start gap-3">
        <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <span>{text}</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={retryConnection} className={noticeButton}>
          {c.retry}
        </button>
        {reject.reason === 'max_groups' && reject.initialAvailable && (
          <button type="button" onClick={restoreInitialAndRetry} className={noticeButton}>
            {c.useInitial}
          </button>
        )}
        {full && (
          <Link href="/guia#radar-lleno" className="font-medium text-emerald-800 underline underline-offset-4 dark:text-emerald-300">
            {c.guide}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Aviso de que la Lista de vigilancia nueva se guardó pero todavía no se aplica, porque los grupos
 * del servidor están llenos (cert-radar, Requirement 10.13). El servidor sigue con la lista anterior.
 */
export function ListFullNotice() {
  const { t } = useI18n();
  const { listBlocked, retryList, connection } = useRadar();
  if (!listBlocked || connection.state !== 'open') return null;
  return (
    <div role="status" data-testid="radar-list-full" className={`${box} flex flex-wrap items-center gap-3 border-stone-400 bg-stone-100 dark:border-stone-500 dark:bg-stone-800`}>
      <Info className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t.radar.capacity.listFull}</span>
      <button type="button" onClick={retryList} className={noticeButton}>
        {t.radar.capacity.retry}
      </button>
    </div>
  );
}

/**
 * Aviso de 5 segundos al volver de una pestaña oculta más de 5 minutos (cert-radar, Requirement 10.20).
 * Va en una región `aria-live="polite"`, para que los lectores de pantalla lo anuncien, y reemplaza al
 * aviso del Requirement 1.9, así no aparecen dos seguidos.
 */
export function ReturnedNotice() {
  const { t } = useI18n();
  const { connection } = useRadar();
  return (
    <div role="status" aria-live="polite" data-testid="radar-returned">
      {connection.returnedFromHidden && (
        <p className={`${box} flex items-start gap-3 border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800`}>
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>{t.radar.returned}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Aviso del modo degradado (cert-radar, Requirement 10.17): el texto del nivel 1 (sin muestra de
 * semillas) o del nivel 2 (sin muestra ni búsqueda). Va en una región `aria-live="polite"` que siempre
 * existe, para que el lector de pantalla anuncie el cambio. Los Hallazgos siguen llegando.
 */
export function DegradedNotice() {
  const { t } = useI18n();
  const { degraded } = useRadar();
  return (
    <div role="status" aria-live="polite" data-testid="radar-degraded" data-level={degraded}>
      {degraded > 0 && (
        <p className={`${box} flex items-start gap-3 border-amber-600 bg-stone-100 text-stone-900 dark:border-amber-400 dark:bg-stone-800 dark:text-stone-100`}>
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <span>{degraded === 2 ? t.radar.degraded.level2 : t.radar.degraded.level1}</span>
        </p>
      )}
    </div>
  );
}
