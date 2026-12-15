import { parseStoredEmissions, type StoredEmission } from '@/lib/client/radar-emissions';
import { createLocalStore } from './local-store';

/**
 * Claves `cgm.radar.*` en localStorage (cert-radar, sección "Estado y almacenamiento" del diseño).
 * Las demás claves (Lista de vigilancia, umbral y modo) se agregan en sus tareas.
 */

/** Si el usuario ya cerró la explicación de la primera visita (Requirement 3.4). */
export const introDismissedStore = createLocalStore<boolean>('cgm.radar.introDismissed', false, (raw) => JSON.parse(raw) === true);

const NO_EMISSIONS: StoredEmission[] = [];

/** Las últimas 50 Emisiones inesperadas, con "revisada" y "Esperada" (Requirements 8.4 a 8.6). */
export const emissionsStore = createLocalStore<StoredEmission[]>('cgm.radar.emissions', NO_EMISSIONS, parseStoredEmissions);

/** Filtro "Solo hallazgos", que se conserva al recargar (Requirement 5.6). */
export const onlyFindingsStore = createLocalStore<boolean>('cgm.radar.onlyFindings', false, (raw) => JSON.parse(raw) === true);
