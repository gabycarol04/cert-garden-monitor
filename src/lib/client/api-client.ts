import { REQUEST_DOMAIN_LIMIT } from '@/lib/config/limits';
import type { CertResult, CheckResponseBody } from '@/types/cert';

/** Error al hablar con la API. status es null si no hubo respuesta. El texto se traduce al mostrarlo. */
export class ApiError extends Error {
  constructor(readonly status: number | null) {
    super(status === null ? 'unreachable' : `status ${status}`);
  }
}

async function requestBatch(domains: string[]): Promise<CertResult[]> {
  let res: Response;
  try {
    res = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domains }),
    });
  } catch {
    throw new ApiError(null);
  }
  if (!res.ok) throw new ApiError(res.status);
  const data = (await res.json()) as CheckResponseBody;
  return data.results;
}

/** Divide la lista en tandas de como mucho `size` dominios, sin cambiar el orden. */
export function toBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

export interface CheckOutcome {
  results: CertResult[];
  /** Error de la primera tanda que falló, o null si todas salieron bien. */
  error: ApiError | null;
}

/**
 * La Interfaz web solo habla con la API (Requirement 5.1). Si hay más dominios que el Límite por
 * petición, los envía en tandas, una tras otra (Requirement 4.16). Una tanda que falla no detiene a las
 * demás. onBatch se llama al terminar cada tanda que salió bien, para ir actualizando las tarjetas.
 */
export async function requestCheck(
  domains: readonly string[],
  onBatch?: (results: CertResult[]) => void,
): Promise<CheckOutcome> {
  const results: CertResult[] = [];
  let error: ApiError | null = null;
  for (const batch of toBatches(domains, REQUEST_DOMAIN_LIMIT)) {
    try {
      const fresh = await requestBatch(batch);
      results.push(...fresh);
      onBatch?.(fresh);
    } catch (err) {
      error ??= err instanceof ApiError ? err : new ApiError(null);
    }
  }
  return { results, error };
}
