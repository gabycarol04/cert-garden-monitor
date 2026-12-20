/**
 * Cálculo de la franja de semillas (cert-radar, Requirement 15.4; fila `SeedStrip` del diseño). Lógica pura.
 *
 * Cada semilla representa un grupo de Eventos. El tamaño del grupo es el menor de 1, 5, 25 o 100 que deja como
 * máximo 12 semillas, y siempre hay al menos 4 cruzando, así que la franja se mueve a cualquier ritmo. El ritmo se
 * ve en la velocidad: `duración = máx(6, 14 − log2(ritmo + 1))` segundos, de 14 s sin Eventos a 6 s con 500 por segundo.
 */
export const SEED_GROUP_SIZES: readonly number[] = [1, 5, 25, 100];
export const SEED_MAX = 12;
export const SEED_MIN = 4;
export const SEED_SLOWEST_S = 14;
export const SEED_FASTEST_S = 6;

export interface SeedPlan {
  /** Eventos que representa cada semilla. */
  groupSize: number;
  /** Semillas que cruzan la franja. */
  count: number;
  /** Segundos que tarda una semilla en cruzar. */
  durationS: number;
}

/** `ratePerS`: Eventos por segundo (en la vista, los de los últimos 60 s divididos por 60). */
export function seedPlan(ratePerS: number): SeedPlan {
  const rate = Number.isFinite(ratePerS) && ratePerS > 0 ? ratePerS : 0;
  const groupSize = SEED_GROUP_SIZES.find((size) => Math.ceil(rate / size) <= SEED_MAX) ?? SEED_GROUP_SIZES[SEED_GROUP_SIZES.length - 1];
  const count = Math.max(SEED_MIN, Math.min(SEED_MAX, Math.ceil(rate / groupSize)));
  const durationS = Math.max(SEED_FASTEST_S, SEED_SLOWEST_S - Math.log2(rate + 1));
  return { groupSize, count, durationS };
}
