import { RADAR_HIDDEN_CLOSE_MS } from '@/lib/config/radar-limits';

/**
 * Pestañas ocultas (cert-radar, Requirements 10.19 y 10.20; sección "Pestañas ocultas" del diseño).
 *
 * Una pestaña que lleva 5 minutos seguidos oculta cierra su Conexión del Radar, para liberar su
 * lugar del máximo de sesiones, y la vuelve a abrir sola cuando se ve otra vez. Esta función decide
 * qué hacer. Es pura y recibe el reloj como parámetro (`tech.md`, regla 7).
 */
export type PageVisibility = 'visible' | 'hidden';

/** `close`: cerrar la conexión ahora. `reconnect`: abrir una nueva, sin esperas. `none`: no hacer nada. */
export type VisibilityAction = 'none' | 'close' | 'reconnect';

/**
 * @param state             si la pestaña se ve o está oculta en este momento.
 * @param hiddenSince       la hora (en milisegundos) en que se ocultó, o null si no estuvo oculta.
 * @param now               la hora actual.
 * @param closedByHidden    si la conexión ya se cerró por estar oculta demasiado tiempo.
 * @param hiddenCloseMs     cuánto tiempo oculta antes de cerrar (por defecto, 5 minutos).
 */
export function visibilityAction(
  state: PageVisibility,
  hiddenSince: number | null,
  now: number,
  closedByHidden: boolean,
  hiddenCloseMs: number = RADAR_HIDDEN_CLOSE_MS,
): VisibilityAction {
  const hiddenFor = hiddenSince === null ? 0 : now - hiddenSince;
  const tooLong = hiddenSince !== null && hiddenFor >= hiddenCloseMs;
  if (state === 'hidden') return tooLong && !closedByHidden ? 'close' : 'none';
  // Se ve de nuevo. Si la conexión se cerró por estar oculta, se reabre. Si el navegador cortó el
  // stream y la pestaña nunca llegó a cerrarla, pero estuvo oculta el tiempo del cierre o más, se
  // trata igual: se reabre sin la espera creciente del Requirement 1.9 (10.20).
  return closedByHidden || tooLong ? 'reconnect' : 'none';
}
