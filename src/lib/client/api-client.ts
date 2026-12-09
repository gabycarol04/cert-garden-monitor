import type { CertResult, CheckResponseBody } from '@/types/cert';

/** Error al hablar con la API. status es null si no hubo respuesta. El texto se traduce al mostrarlo. */
export class ApiError extends Error {
  constructor(readonly status: number | null) {
    super(status === null ? 'unreachable' : `status ${status}`);
  }
}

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
    throw new ApiError(null);
  }
  if (!res.ok) throw new ApiError(res.status);
  const data = (await res.json()) as CheckResponseBody;
  return data.results;
}
