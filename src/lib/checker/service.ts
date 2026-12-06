import type { Target } from '@/lib/domains/parse';
import type { CertResult } from '@/types/cert';
import { checkDomain, errorResult } from './tls-check';

export type CheckFn = (host: string, port: number) => Promise<CertResult>;

export interface CertCheckerOptions {
  now: () => Date;
  check?: CheckFn;
  /** Conexiones simultáneas como máximo (Requirement 5.8). */
  maxConcurrency?: number;
  /** Vida de la caché (Requirement 5.9). */
  cacheTtlMs?: number;
}

export interface CertChecker {
  checkMany(targets: Target[]): Promise<CertResult[]>;
}

function createLimiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      // El lugar pasa directo al siguiente en la cola, así nunca se supera el máximo.
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}

export function createCertChecker(options: CertCheckerOptions): CertChecker {
  const { now, maxConcurrency = 10, cacheTtlMs = 60 * 60 * 1000 } = options;
  const check: CheckFn = options.check ?? ((host, port) => checkDomain(host, port, { now }));
  const limit = createLimiter(Math.max(1, maxConcurrency));
  const cache = new Map<string, { storedAt: number; result: CertResult }>();

  async function checkOne({ host, port }: Target): Promise<CertResult> {
    const key = `${host}:${port}`;
    const hit = cache.get(key);
    if (hit && now().getTime() - hit.storedAt < cacheTtlMs) return { ...hit.result, cached: true };

    let result: CertResult;
    try {
      result = await limit(() => check(host, port));
    } catch {
      result = errorResult(host, port, 'internal_error', now());
    }
    // Los errores no se guardan: suelen ser pasajeros (timeout, red caída).
    if (result.status !== 'ERROR') cache.set(key, { storedAt: now().getTime(), result });
    return result;
  }

  return {
    async checkMany(targets) {
      const unique = [...new Map(targets.map((t) => [`${t.host}:${t.port}`, t])).values()];
      return Promise.all(unique.map(checkOne)); // un fallo no detiene a los demás (Requirement 5.7)
    },
  };
}

const globalForChecker = globalThis as unknown as { certChecker?: CertChecker };

/** Instancia única del servidor; sobrevive a las recargas en desarrollo. */
export function getDefaultChecker(): CertChecker {
  globalForChecker.certChecker ??= createCertChecker({
    now: () => new Date(),
    maxConcurrency: Number(process.env.MAX_CONCURRENCY) || 10,
  });
  return globalForChecker.certChecker;
}
