import { X509Certificate } from 'node:crypto';
import { promises as dns } from 'node:dns';
import tls from 'node:tls';
import { classifyCertificate } from '@/lib/health/classify';
import { es } from '@/lib/i18n/es';
import { targetKey } from '@/lib/domains/parse';
import type { CertIssue, CertResult, CheckErrorCode } from '@/types/cert';
import { isAllowedIp } from './ip-guard';

export type Resolver = (host: string) => Promise<string[]>;

export interface CheckOptions {
  now: () => Date;
  resolve?: Resolver;
  isAllowed?: (ip: string) => boolean;
  /** Tiempo máximo total de la revisión (Requirement 5.5). */
  timeoutMs?: number;
}

export const defaultResolver: Resolver = async (host) => {
  const records = await dns.lookup(host, { all: true, verbatim: true });
  return [...new Set(records.map((r) => r.address))];
};

class CheckError extends Error {
  constructor(readonly code: CheckErrorCode) {
    super(code);
  }
}

export function errorResult(host: string, port: number, code: CheckErrorCode, now: Date): CertResult {
  return {
    domain: targetKey({ host, port }),
    host,
    port,
    status: 'ERROR',
    daysRemaining: null,
    expiredDays: null,
    notAfter: null,
    notBefore: null,
    issuer: null,
    commonName: null,
    san: [],
    issues: [],
    error: code,
    errorMessage: es.errors[code],
    checkedAt: now.toISOString(),
    cached: false,
  };
}

interface Handshake {
  raw: Buffer;
  authError: string | null;
}

/**
 * Solo completa el handshake TLS y lee el certificado (Requirement 9.3). No envía HTTP.
 * Acepta cualquier certificado para poder leer también los inválidos (Requirement 5.4).
 */
function handshake(ip: string, port: number, servername: string, signal: AbortSignal): Promise<Handshake> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: ip, port, servername, rejectUnauthorized: false });
    const onAbort = () => {
      socket.destroy();
      reject(new CheckError('timeout'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    const done = () => signal.removeEventListener('abort', onAbort);

    socket.once('secureConnect', () => {
      done();
      const peer = socket.getPeerCertificate();
      const authErr = socket.authorizationError as unknown;
      socket.destroy();
      if (!peer || !peer.raw) return reject(new CheckError('no_certificate'));
      const code = authErr ? ((authErr as { code?: string }).code ?? String(authErr)) : null;
      resolve({ raw: peer.raw, authError: code });
    });
    socket.once('error', (err: NodeJS.ErrnoException) => {
      done();
      socket.destroy();
      reject(err);
    });
  });
}

/** Lee un campo de un nombre (subject o issuer). Node devuelve undefined si el nombre está vacío (Requirement 5.10). */
function readName(dn: string | undefined, key: string): string | null {
  if (!dn) return null;
  for (const line of dn.split('\n')) {
    const idx = line.indexOf('=');
    if (idx > 0 && line.slice(0, idx) === key) return line.slice(idx + 1);
  }
  return null;
}

export function buildResult(host: string, port: number, raw: Buffer, authError: string | null, now: Date): CertResult {
  const cert = new X509Certificate(raw);
  const notAfter = cert.validToDate;
  const notBefore = cert.validFromDate;
  const commonName = readName(cert.subject, 'CN');
  const issuer =
    readName(cert.issuer, 'CN') ?? readName(cert.issuer, 'O') ?? (cert.issuer ? cert.issuer.replace(/\n/g, ', ') : null);
  const san = (cert.subjectAltName ?? '')
    .split(', ')
    .filter((entry) => entry.startsWith('DNS:'))
    .map((entry) => entry.slice(4));

  const issues: CertIssue[] = [];
  if (now.getTime() > notAfter.getTime()) issues.push('expired');
  else if (now.getTime() < notBefore.getTime()) issues.push('not_yet_valid');
  const selfSigned = cert.checkIssued(cert) && cert.verify(cert.publicKey);
  if (selfSigned) issues.push('self_signed');
  if (!cert.checkHost(host)) issues.push('hostname_mismatch');
  const coveredErrors = ['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'DEPTH_ZERO_SELF_SIGNED_CERT'];
  if (authError && !selfSigned && !coveredErrors.includes(authError)) issues.push('untrusted');

  const health = classifyCertificate(notAfter, now);
  return {
    domain: targetKey({ host, port }),
    host,
    port,
    status: health.status,
    daysRemaining: health.daysRemaining,
    expiredDays: health.expiredDays,
    notAfter: notAfter.toISOString(),
    notBefore: notBefore.toISOString(),
    issuer,
    commonName,
    san,
    issues,
    error: null,
    errorMessage: null,
    checkedAt: now.toISOString(),
    cached: false,
  };
}

const TLS_ERROR_CODES = new Set(['ECONNRESET', 'EPROTO', 'ERR_SSL_WRONG_VERSION_NUMBER']);
const MAX_ATTEMPTS = 3;

async function fetchCertificate(
  host: string,
  port: number,
  resolve: Resolver,
  isAllowed: (ip: string) => boolean,
  signal: AbortSignal,
): Promise<Handshake> {
  let ips: string[];
  try {
    ips = await resolve(host);
  } catch {
    throw new CheckError('dns_error');
  }
  if (signal.aborted) throw new CheckError('timeout');
  if (ips.length === 0) throw new CheckError('dns_error');
  // Si alguna IP no es pública se rechaza todo, y se conecta a la IP ya validada (evita DNS rebinding).
  if (!ips.every(isAllowed)) throw new CheckError('address_not_allowed');

  let lastError: CheckErrorCode = 'connection_error';
  for (const ip of ips) {
    // Un corte de conexión (ECONNRESET) suele ser pasajero: se reintenta una vez, dentro del mismo límite de tiempo.
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await handshake(ip, port, host, signal);
      } catch (err) {
        if (err instanceof CheckError) throw err;
        const code = (err as NodeJS.ErrnoException).code ?? '';
        if (code === 'ECONNRESET' && attempt < MAX_ATTEMPTS && !signal.aborted) continue;
        if (code === 'ECONNREFUSED') lastError = 'connection_refused';
        else if (TLS_ERROR_CODES.has(code) || code.startsWith('ERR_SSL')) throw new CheckError('tls_error');
        else lastError = 'connection_error';
        break;
      }
    }
  }
  throw new CheckError(lastError);
}

/** Revisa un dominio. Nunca lanza: los fallos se devuelven con estado ERROR (Requirement 5.5 a 5.7). */
export async function checkDomain(host: string, port: number, options: CheckOptions): Promise<CertResult> {
  const { now, resolve = defaultResolver, isAllowed = isAllowedIp, timeoutMs = 10_000 } = options;
  const controller = new AbortController();
  const timeout = new Promise<never>((_, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new CheckError('timeout'));
    }, timeoutMs);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  });

  try {
    const { raw, authError } = await Promise.race([
      fetchCertificate(host, port, resolve, isAllowed, controller.signal),
      timeout,
    ]);
    return buildResult(host, port, raw, authError, now());
  } catch (err) {
    const code = err instanceof CheckError ? err.code : 'internal_error';
    return errorResult(host, port, code, now());
  } finally {
    controller.abort();
  }
}
