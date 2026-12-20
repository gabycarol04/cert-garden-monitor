import type { Dictionary } from '@/lib/i18n';
import { neutralize } from '@/lib/radar-shared/neutralize';
import type { Finding } from '@/types/radar';
import type { StoredEmission } from './radar-emissions';
import { reasonText } from './radar-reasons';
import { csvCell } from './report';

/**
 * CSV de hallazgos del Radar (cert-radar, Requirements 14.1 a 14.3 y 15.9). Usa el mismo `csvCell` y
 * el mismo BOM UTF-8 que el reporte del MVP, así que se abre bien en Excel y Google Sheets, con
 * tildes y eñes, y un valor que empieza con = + - @ no se ejecuta como fórmula.
 */

interface CsvRow {
  id: string;
  receivedAt: string;
  cells: string[];
}

/** Hora en UTC, AAAA-MM-DD HH:MM:SS, para que las hojas de cálculo la entiendan. */
const utc = (iso: string) => iso.replace('T', ' ').slice(0, 19);

/**
 * Una fila por Hallazgo: los recibidos desde que se abrió la vista (hasta 500) y los brotes
 * guardados en el navegador, sin repetir ninguno (por el identificador del certificado), del más
 * nuevo al más viejo. Las malezas van neutralizadas; los brotes, con el dominio original (14.3).
 */
export function buildRadarCsv(findings: readonly Finding[], emissions: readonly StoredEmission[], t: Dictionary): string {
  const c = t.radar.csv;
  const rows = new Map<string, CsvRow>();
  for (const f of findings) {
    if (rows.has(f.event.id)) continue;
    const cells =
      f.kind === 'suspicious'
        ? [c.suspicious, neutralize(f.domain), f.brand, String(f.score), f.reasons.map((r) => reasonText(r, t.radar.reasons)).join('; '), f.event.issuer, utc(f.event.receivedAt)]
        : [c.emission, f.matched, '', '', c.emissionReason(f.watched), f.event.issuer, utc(f.event.receivedAt)];
    rows.set(f.event.id, { id: f.event.id, receivedAt: f.event.receivedAt, cells });
  }
  for (const e of emissions) {
    if (rows.has(e.id)) continue;
    rows.set(e.id, { id: e.id, receivedAt: e.receivedAt, cells: [c.emission, e.matched, '', '', c.emissionReason(e.watched), e.issuer, utc(e.receivedAt)] });
  }
  const col = c.columns;
  const header = [col.type, col.domain, col.brand, col.score, col.reasons, col.issuer, col.time];
  const body = [...rows.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).map((r) => r.cells);
  return '\uFEFF' + [header, ...body].map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
