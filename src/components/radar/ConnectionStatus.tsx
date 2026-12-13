'use client';
import { Leaf, Loader2, RefreshCw, TriangleAlert, Wifi } from 'lucide-react';
import { formatClock } from '@/lib/client/radar-feed';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

/**
 * Estado de la conexión: "En vivo", "Reconectando" o "Invernadero (modo demo)", con la hora del
 * último certificado real si lo hubo (cert-radar, Requirements 1.5 y 2.2).
 */
export function ConnectionStatus() {
  const { t, locale } = useI18n();
  const { connection, lastLiveEventAt } = useRadar();
  const s = t.radar.status;

  let content;
  if (connection.state === 'failed') {
    content = (
      <>
        <TriangleAlert className="size-5 text-red-700 dark:text-red-400" aria-hidden="true" />
        <span>{s.failed}</span>
      </>
    );
  } else if (connection.state === 'reconnecting') {
    content = (
      <>
        <RefreshCw className="size-5 animate-spin text-amber-700 motion-reduce:animate-none dark:text-amber-400" aria-hidden="true" />
        <span className="font-semibold">{s.reconnecting}</span>
      </>
    );
  } else if (connection.state === 'connecting' || connection.mode === null) {
    content = (
      <>
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>{s.connecting}</span>
      </>
    );
  } else if (connection.mode === 'demo') {
    content = (
      <>
        <Leaf className="size-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span className="font-semibold" data-testid="radar-mode-label">
          <MetaphorTerm help={t.radar.terms.greenhouseHelp}>{s.demo}</MetaphorTerm>
        </span>
      </>
    );
  } else {
    content = (
      <>
        <Wifi className="size-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span className="font-semibold">{s.live}</span>
      </>
    );
  }

  const showLastLive = lastLiveEventAt !== null && (connection.state === 'reconnecting' || connection.mode === 'demo');
  return (
    <div role="status" aria-label={s.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 dark:border-stone-700 dark:bg-stone-900">
        {content}
      </span>
      {showLastLive && <span className="text-sm text-stone-600 dark:text-stone-400">{s.lastLive(formatClock(lastLiveEventAt, locale))}</span>}
    </div>
  );
}
