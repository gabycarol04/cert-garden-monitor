/** Tipos compartidos entre la API y la Interfaz web. */

export type HealthStatus = 'HEALTHY' | 'WILTING' | 'DRY' | 'ROTTEN' | 'ERROR';

export type CertIssue = 'expired' | 'not_yet_valid' | 'self_signed' | 'hostname_mismatch' | 'untrusted';

export type CheckErrorCode =
  | 'timeout'
  | 'dns_error'
  | 'connection_refused'
  | 'connection_error'
  | 'tls_error'
  | 'address_not_allowed'
  | 'no_certificate'
  | 'internal_error';

export interface CertResult {
  /** "host" si usa el puerto 443, "host:puerto" en otro caso. */
  domain: string;
  host: string;
  port: number;
  status: HealthStatus;
  daysRemaining: number | null;
  /** Días enteros desde que venció (solo ROTTEN). */
  expiredDays: number | null;
  notAfter: string | null;
  notBefore: string | null;
  issuer: string | null;
  commonName: string | null;
  san: string[];
  issues: CertIssue[];
  error: CheckErrorCode | null;
  /** Motivo del error en español. */
  errorMessage: string | null;
  checkedAt: string;
  cached: boolean;
}

export interface CheckRequestBody {
  domains: string[];
}

export interface CheckResponseBody {
  results: CertResult[];
}

export interface CheckErrorBody {
  error: string;
}
