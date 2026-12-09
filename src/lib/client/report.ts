import { statusRank } from '@/lib/health/classify';
import type { Dictionary } from '@/lib/i18n';
import type { CertResult } from '@/types/cert';
import { daysLabel } from './format';

/** Reportes CSV y PDF (Requirement 16). Solo usan los datos de la última revisión. */

export interface ReportRow {
  domain: string;
  result?: CertResult;
}

/** De la más urgente a la más sana; las que aún no tienen resultado van al final. */
export function sortForReport(rows: ReportRow[]): ReportRow[] {
  return [...rows].sort((a, b) => {
    const ra = a.result ? statusRank(a.result.status) : 99;
    const rb = b.result ? statusRank(b.result.status) : 99;
    return ra - rb || a.domain.localeCompare(b.domain);
  });
}

export function reportHeader(t: Dictionary): string[] {
  const c = t.report.columns;
  return [c.domain, c.status, c.days, c.validFrom, c.validTo, c.issuer, c.issues, c.lastCheck];
}

const isoDate = (value: string | null) => (value ? value.slice(0, 10) : '');

/** Una fila del reporte. Las fechas van en formato AAAA-MM-DD (UTC) para que las hojas de cálculo las entiendan. */
export function reportCells({ domain, result: r }: ReportRow, t: Dictionary): string[] {
  if (!r) return [domain, t.report.pending, '', '', '', '', '', ''];
  return [
    domain,
    t.status[r.status],
    daysLabel(r, t),
    isoDate(r.notBefore),
    isoDate(r.notAfter),
    r.issuer ?? '',
    r.issues.map((i) => t.issues[i]).join('; '),
    r.checkedAt.replace('T', ' ').slice(0, 16) + ' UTC',
  ];
}

/**
 * Celda CSV segura (Requirement 16.7). Un valor que empieza con = + - @ (o tabulación o retorno)
 * se antepone con ' para que la hoja de cálculo no lo ejecute como fórmula. El emisor viene del
 * certificado del sitio, así que no es confiable.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV con BOM UTF-8 para que Excel muestre bien tildes y eñes (Requirement 16.4). */
export function buildCsv(rows: ReportRow[], t: Dictionary): string {
  const lines = [reportHeader(t), ...sortForReport(rows).map((row) => reportCells(row, t))];
  return '\uFEFF' + lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadFile(fileName: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Fecha para el nombre del archivo: AAAA-MM-DD. */
export function fileDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}
