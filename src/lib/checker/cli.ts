import { EXAMPLE_DOMAINS } from '@/lib/domains/parse';
import { es } from '@/lib/i18n/es';
import type { CertResult, HealthStatus } from '@/types/cert';
import { handleCheckRequest } from './handle-request';
import type { CertChecker } from './service';

/** Estados que hacen que el comando termine con error (Requirement 11.4). */
const FAILING: readonly HealthStatus[] = ['DRY', 'ROTTEN', 'ERROR'];

export const EXIT_OK = 0;
export const EXIT_ATTENTION = 1;
export const EXIT_USAGE = 2;

export interface CliIO {
  out: (text: string) => void;
  err: (text: string) => void;
}

function daysText(r: CertResult): string {
  if (r.status === 'ERROR') return r.errorMessage ?? '—';
  if (r.status === 'ROTTEN') return es.expiredAgo(r.expiredDays ?? 0);
  return es.days(r.daysRemaining ?? 0);
}

/** Tabla de texto con dominio, vencimiento, días restantes y estado (Requirement 11.1). */
export function formatTable(results: CertResult[]): string {
  const header = [es.table.domain, es.table.expires, es.table.days, es.table.status];
  const rows = results.map((r) => [r.domain, r.notAfter ? r.notAfter.slice(0, 10) : '—', daysText(r), es.status[r.status]]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd();
  return [line(header), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map(line)].join('\n');
}

/**
 * Ejecuta el comando con los argumentos ya separados y devuelve el código de salida.
 * Usa la misma validación, Verificador, clasificación y bloqueo de IP que la API (Requirement 11.5).
 */
export async function runCheckCli(args: string[], checker: CertChecker, io: CliIO): Promise<number> {
  const json = args.includes('--json');
  const unknown = args.filter((a) => a.startsWith('-') && a !== '--json');
  if (unknown.length > 0) {
    io.err(`Opción desconocida: ${unknown.join(', ')}\nUso: npm run check -- [--json] [dominio ...]`);
    return EXIT_USAGE;
  }

  const given = args.filter((a) => !a.startsWith('-'));
  const domains = given.length > 0 ? given : [...EXAMPLE_DOMAINS]; // Requirement 11.2

  const response = await handleCheckRequest(JSON.stringify({ domains }), checker);
  if (response.status !== 200) {
    io.err(response.body.error);
    return EXIT_USAGE;
  }

  const { results } = response.body;
  io.out(json ? JSON.stringify({ results }, null, 2) : formatTable(results)); // Requirement 11.3
  return results.some((r) => FAILING.includes(r.status)) ? EXIT_ATTENTION : EXIT_OK;
}
