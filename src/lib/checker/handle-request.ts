import { REQUEST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { parseTarget, type Target } from '@/lib/domains/parse';
import { es } from '@/lib/i18n/es';
import type { CheckErrorBody, CheckResponseBody } from '@/types/cert';
import type { CertChecker } from './service';

/**
 * Tamaño máximo del cuerpo. Sale del Límite por petición (un dominio con puerto mide como mucho
 * 259 caracteres) para que subir el límite no haga fallar peticiones válidas. Nunca baja de 20 KB.
 */
export const MAX_BODY_BYTES = Math.max(20_000, REQUEST_DOMAIN_LIMIT * 300 + 1_000);

export type HandledResponse =
  | { status: 200; body: CheckResponseBody }
  | { status: 400 | 413; body: CheckErrorBody };

/** Valida la petición y revisa los dominios (Requirement 5.1 y 9.2). */
export async function handleCheckRequest(rawBody: string, checker: CertChecker): Promise<HandledResponse> {
  if (rawBody.length > MAX_BODY_BYTES) return { status: 413, body: { error: es.api.tooLarge } };

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: es.api.invalidJson } };
  }

  const domains = (body as { domains?: unknown } | null)?.domains;
  if (!Array.isArray(domains) || !domains.every((d) => typeof d === 'string')) {
    return { status: 400, body: { error: es.api.mustBeList } };
  }
  if (domains.length === 0) return { status: 400, body: { error: es.api.empty } };
  if (domains.length > REQUEST_DOMAIN_LIMIT) {
    return { status: 400, body: { error: es.api.tooMany(REQUEST_DOMAIN_LIMIT) } };
  }

  const targets: Target[] = [];
  for (const d of domains) {
    const target = parseTarget(d);
    if (!target) return { status: 400, body: { error: es.api.invalidDomain(d.slice(0, 100)) } };
    targets.push(target);
  }

  return { status: 200, body: { results: await checker.checkMany(targets) } };
}
