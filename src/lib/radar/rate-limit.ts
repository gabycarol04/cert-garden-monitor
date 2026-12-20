import { RADAR_RATE_WINDOW_MS } from '@/lib/config/radar-limits';

/**
 * Cupo de creación de sesiones por dirección IP (cert-radar, Requirement 10.16): como máximo
 * `max` por minuto, con una ventana deslizante en memoria. Solo se anotan las sesiones que el
 * servidor llega a abrir; consultar el cupo no lo gasta. Así, una pestaña que reintenta con la espera
 * del Requirement 1.9 (1, 2, 4, 8, 16 y 30 s) no se bloquea sola: solo el intento que funciona crea
 * una sesión.
 *
 * La dirección se usa solo como clave en memoria: nunca se escribe en logs.
 */
export type QuotaResult = { ok: true } | { ok: false; retryAfterS: number };

export class SessionRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly now: () => number,
    private readonly windowMs: number = RADAR_RATE_WINDOW_MS,
  ) {}

  /** Si cabe otra sesión para esa clave. No gasta cupo. */
  check(key: string): QuotaResult {
    const now = this.now();
    const list = this.prune(key, now);
    if (list.length < this.max) return { ok: true };
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((list[0] + this.windowMs - now) / 1000)) };
  }

  /** Anota una sesión creada. */
  record(key: string): void {
    const list = this.prune(key, this.now());
    list.push(this.now());
    this.hits.set(key, list);
  }

  /** Quita las claves sin ninguna creación en la última ventana (se llama en la limpieza de cada 10 s). */
  sweep(): void {
    const now = this.now();
    for (const key of [...this.hits.keys()]) this.prune(key, now);
  }

  /** Cuántas claves tiene guardadas, para las pruebas. */
  get size(): number {
    return this.hits.size;
  }

  private prune(key: string, now: number): number[] {
    const kept = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (kept.length === 0) this.hits.delete(key);
    else this.hits.set(key, kept);
    return kept;
  }
}

/**
 * La clave del cupo de una petición. Con `RADAR_TRUST_PROXY=true`, es la última dirección de
 * `X-Forwarded-For`, que agrega el balanceador de confianza (en AWS, el ALB). Sin proxy, todas las
 * peticiones comparten un solo cupo, porque los Route Handlers no exponen la IP del cliente; con un
 * solo usuario local eso no molesta.
 */
export function quotaKey(headers: Headers, trustProxy: boolean): string {
  if (!trustProxy) return 'local';
  const last = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  // Un valor enorme no se guarda como clave.
  return last && last.length <= 64 ? last : 'unknown';
}
