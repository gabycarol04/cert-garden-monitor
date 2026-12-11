import { randomBytes } from 'node:crypto';
import type { RadarEvent, SourceStatus } from '@/types/radar';

/**
 * Fuente de Eventos del Radar (cert-radar, Requirements 1.1 y 1.2).
 * Hay dos: el Modo demo (`DemoSource`) y CertStream (tarea 19). `RadarHub` mantiene una sola
 * instancia de cada una y la arranca o detiene según haya sesiones.
 */
export type SourceKind = 'demo' | 'certstream';

export interface SourceHandlers {
  onEvent(event: RadarEvent): void;
  onStatus(status: SourceStatus): void;
  /** Un mensaje incompleto o con formato inválido (Requirement 1.7). */
  onDiscard(): void;
}

export interface CtSource {
  readonly kind: SourceKind;
  start(handlers: SourceHandlers): void;
  stop(): void;
}

// Identificadores de Evento: únicos en el proceso y cortos, para pedir el detalle (Requirement 9.1).
// No son secretos: el detalle solo se entrega a una sesión con su cookie (tarea 16).
const ID_PREFIX = randomBytes(3).toString('hex');
let idCounter = 0;
export function nextEventId(): string {
  idCounter += 1;
  return `${ID_PREFIX}-${idCounter.toString(36)}`;
}
