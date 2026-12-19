import { RADAR_DEGRADE_HOLD_S, RADAR_DEGRADE_LEVELS, RADAR_RECOVER_S } from '@/lib/config/radar-limits';
import type { DegradedLevel } from '@/types/radar';

/**
 * Medición de la carga y niveles del modo degradado (cert-radar, Requirements 10.17 y 10.18).
 *
 * La carga es el tiempo que el servidor dedicó a analizar Eventos durante un segundo, dividido por ese
 * segundo, en %. `tick` se llama una vez por segundo y mira cuántos segundos seguidos la carga estuvo
 * por encima, o por debajo, de cada nivel:
 * - nivel 1 (70 %): se pausa la muestra de Eventos normales;
 * - nivel 2 (85 %): se pausan también las coincidencias de búsqueda;
 * - rechazo (95 %): no se aceptan Conexiones del Radar nuevas.
 * Un nivel se activa con `RADAR_DEGRADE_HOLD_S` segundos seguidos por encima y se apaga con
 * `RADAR_RECOVER_S` segundos seguidos por debajo. Cuenta segundos, no mira relojes: así se prueba sin esperar.
 */
export class LoadMonitor {
  private busyMs = 0;
  private readonly above = [0, 0, 0];
  private readonly below = [0, 0, 0];
  private readonly active = [false, false, false];
  /** La carga del último segundo medido, en %. */
  lastPct = 0;

  constructor(private readonly levels: readonly [number, number, number] = RADAR_DEGRADE_LEVELS) {}

  /** Suma tiempo de análisis al segundo en curso. */
  addBusy(ms: number): void {
    this.busyMs += ms;
  }

  /** Nivel de pausa actual: 0 normal, 1 sin muestra, 2 sin muestra ni coincidencias. */
  get level(): DegradedLevel {
    return this.active[1] ? 2 : this.active[0] ? 1 : 0;
  }

  /** Si se están rechazando las Conexiones del Radar nuevas por saturación (Requirement 10.18). */
  get overloaded(): boolean {
    return this.active[2];
  }

  /** Cierra el segundo en curso con el tiempo acumulado. */
  tick(): void {
    const pct = Math.min(100, this.busyMs / 10);
    this.busyMs = 0;
    this.observe(pct);
  }

  /** Registra la carga de un segundo, ya calculada. */
  observe(pct: number): void {
    this.lastPct = pct;
    for (let i = 0; i < this.levels.length; i++) {
      if (pct >= this.levels[i]) {
        this.above[i] += 1;
        this.below[i] = 0;
        if (!this.active[i] && this.above[i] >= RADAR_DEGRADE_HOLD_S) this.active[i] = true;
      } else {
        this.below[i] += 1;
        this.above[i] = 0;
        if (this.active[i] && this.below[i] >= RADAR_RECOVER_S) this.active[i] = false;
      }
    }
  }

  /** Vuelve a cero (cuando no queda ninguna sesión y ya no se mide). */
  reset(): void {
    this.busyMs = 0;
    this.lastPct = 0;
    for (let i = 0; i < this.levels.length; i++) {
      this.above[i] = 0;
      this.below[i] = 0;
      this.active[i] = false;
    }
  }
}
