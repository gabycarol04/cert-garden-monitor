import { RADAR_SAMPLE_PER_S } from '@/lib/config/radar-limits';
import type { RadarMode, RadarSseEventName, RadarSseMessages } from '@/types/radar';

/** Lo que el servidor manda por el stream de una sesión: un mensaje con nombre o un latido. */
export type RadarOutgoing =
  | { [K in RadarSseEventName]: { kind: 'event'; event: K; data: RadarSseMessages[K] } }[RadarSseEventName]
  | { kind: 'heartbeat' };

/** Recibe los mensajes de una sesión. La ruta del stream (tarea 4) los escribe en formato SSE. */
export type RadarSink = (message: RadarOutgoing) => void;

/**
 * Estado de una Conexión del Radar (cert-radar, Requirements 4.2 y 10.9). Solo vive en memoria,
 * dentro de `RadarHub`, y se descarta entero al cerrarse. Las listas, la búsqueda y los Hallazgos
 * se agregan en las tareas siguientes.
 */
export class RadarSession {
  private sink: RadarSink | null = null;
  private sampleSecond = -1;
  private sampleSent = 0;

  constructor(
    readonly id: string,
    readonly mode: RadarMode,
    /** Totales de la fuente al abrir la sesión, para contar desde ese momento (Requirement 4.6). */
    readonly totalAtOpen: number,
    readonly capacityDroppedAtOpen: number,
  ) {}

  get attached(): boolean {
    return this.sink !== null;
  }

  attach(sink: RadarSink): void {
    this.sink = sink;
  }

  detach(): void {
    this.sink = null;
  }

  send<K extends RadarSseEventName>(event: K, data: RadarSseMessages[K]): void {
    this.sink?.({ kind: 'event', event, data } as RadarOutgoing);
  }

  heartbeat(): void {
    this.sink?.({ kind: 'heartbeat' });
  }

  /**
   * Cupo de la muestra: como máximo `RADAR_SAMPLE_PER_S` Eventos normales por segundo de reloj,
   * en el orden en que llegan (Requirements 1.8, 4.2 y 11.6). Los Hallazgos no usan este cupo.
   */
  takeSampleSlot(nowMs: number): boolean {
    const second = Math.floor(nowMs / 1000);
    if (second !== this.sampleSecond) {
      this.sampleSecond = second;
      this.sampleSent = 0;
    }
    if (this.sampleSent >= RADAR_SAMPLE_PER_S) return false;
    this.sampleSent += 1;
    return true;
  }
}
