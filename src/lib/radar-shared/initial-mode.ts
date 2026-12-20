import type { RadarMode } from '@/types/radar';

/**
 * Modo con que arranca el Radar (cert-radar, Requirements 2.6, 2.8 y 2.9).
 *
 * | ¿Hay Fuente CT? | Modo guardado   | Empieza en |
 * |---|---|---|
 * | Sí              | ninguno         | En vivo    |
 * | Sí              | `live` o `demo` | Lo guardado |
 * | No              | cualquiera      | Invernadero (el guardado no se borra) |
 */
export function initialMode(liveAvailable: boolean, savedMode: RadarMode | null): RadarMode {
  if (!liveAvailable) return 'demo';
  return savedMode ?? 'live';
}
