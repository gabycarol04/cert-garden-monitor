import { es } from '@/lib/i18n/es';
import type { CertResult, CheckResponseBody } from '@/types/cert';

export class ApiError extends Error {}

/** La Interfaz web solo habla con la API (Requirement 5.1). */
export async function requestCheck(domains: string[]): Promise<CertResult[]> {
  let res: Response;
  try {
    res = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domains }),
    });
  } catch {
    throw new ApiError(es.api.unreachable);
  }
  if (!res.ok) throw new ApiError(es.api.failed(res.status));
  const data = (await res.json()) as CheckResponseBody;
  return data.results;
}
