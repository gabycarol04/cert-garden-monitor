'use client';
import { Leaf, Loader2, RefreshCw, TriangleAlert, Wifi, WifiOff } from 'lucide-react';
import { formatClock } from '@/lib/client/radar-feed';
import type { RadarMode } from '@/types/radar';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';
import { useRadar } from './RadarProvider';

/**
 * Estado de la conexión: "En vivo", "Reconectando" o "Invernadero (modo demo)", con la hora del
 * último certificado real si lo hubo (cert-radar, Requirements 1.5 y 2.2). Si hay una Fuente CT
 * configurada, muestra también el control para elegir el modo (2.8): un grupo de dos opciones que se
 * usa con teclado, y cuya elección se recuerda (2.9).
 */
export function ConnectionStatus() {
  const { t, locale } = useI18n();
  const { connection, lastLiveEventAt, sourceStatus, setMode } = useRadar();
  const s = t.radar.status;
  // En modo en vivo, "Reconectando" también cuando la fuente pierde la conexión con el servicio de certificados.
  const sourceRetrying = connection.mode === 'live' && (sourceStatus?.state === 'reconnecting' || sourceStatus?.state === 'unavailable');
  const retrying = connection.state === 'reconnecting' || (connection.state === 'open' && sourceRetrying);
  let content;
  if (connection.state === 'failed') {
    content = (
      <>
        <TriangleAlert className="size-5 text-red-700 dark:text-red-400" aria-hidden="true" />
        <span>{s.failed}</span>
      </>
    );
  } else if (connection.state === 'rejected') {
    // Sin conexión por un máximo (Requirements 10.11, 10.12 y 10.16): el aviso de abajo explica por qué y qué hacer.
    content = (
      <>
        <WifiOff className="size-5 text-stone-600 dark:text-stone-400" aria-hidden="true" />
        <span className="font-semibold" data-testid="radar-rejected-label">{connection.reject?.reason === 'rate_limited' ? s.rejectedRate : s.rejected}</span>
      </>
    );
  } else if (retrying) {
    content = (
      <>
        <RefreshCw className="size-5 animate-spin text-amber-700 motion-reduce:animate-none dark:text-amber-400" aria-hidden="true" />
        <span className="font-semibold" data-testid="radar-reconnecting-label">
          {s.reconnecting}
        </span>
      </>
    );
  } else if (connection.state === 'connecting' || connection.mode === null || (connection.mode === 'live' && sourceStatus?.state !== 'live')) {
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
        <span className="font-semibold" data-testid="radar-live-label">
          {s.live}
        </span>
      </>
    );
  }
  const showLastLive = lastLiveEventAt !== null && (retrying || connection.mode === 'demo');
  const options: { mode: RadarMode; label: string }[] = [
    { mode: 'live', label: s.live },
    { mode: 'demo', label: s.demo },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div role="status" aria-label={s.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 dark:border-stone-700 dark:bg-stone-900">
          {content}
        </span>
        {showLastLive && <span className="text-sm text-stone-600 dark:text-stone-400">{s.lastLive(formatClock(lastLiveEventAt, locale))}</span>}
      </div>
      {connection.liveAvailable && connection.mode !== null && (
        <fieldset className="flex flex-wrap gap-2" data-testid="radar-mode-selector">
          <legend className="sr-only">{s.modeLabel}</legend>
          {options.map((o) => (
            <label
              key={o.mode}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 font-medium has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-600 dark:border-stone-700 dark:bg-stone-900 dark:has-[:checked]:border-emerald-400 dark:has-[:checked]:bg-emerald-950"
            >
              <input type="radio" name="radar-mode" value={o.mode} checked={connection.mode === o.mode} onChange={() => setMode(o.mode)} className="size-4 accent-emerald-700" />
              {o.label}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
