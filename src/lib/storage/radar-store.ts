import { createLocalStore } from './local-store';

/**
 * Claves `cgm.radar.*` en localStorage (cert-radar, sección "Estado y almacenamiento" del diseño).
 * Las demás claves (Lista de vigilancia, umbral, filtros, emisiones y modo) se agregan en sus tareas.
 */

/** Si el usuario ya cerró la explicación de la primera visita (Requirement 3.4). */
export const introDismissedStore = createLocalStore<boolean>('cgm.radar.introDismissed', false, (raw) => JSON.parse(raw) === true);
