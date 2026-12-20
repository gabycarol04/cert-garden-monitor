import { RADAR_FINDINGS_IN_BROWSER } from '@/lib/config/radar-limits';
import type { EventSummary, Finding } from '@/types/radar';

type Emission = Extract<Finding, { kind: 'emission' }>;
import { pushMatch, pushRow, shouldAnnounce, type FeedRow } from './radar-feed';

/**
 * Mensajes del Radar que se juntan antes de actualizar la pantalla (cert-radar, tarea 23; Requirement 11.1).
 * El navegador recibe decenas de mensajes por segundo; en vez de redibujar la vista con cada uno, se guardan y
 * se aplican todos juntos como máximo cada `RADAR_BATCH_MS`. El resultado es exactamente el de aplicarlos de a uno,
 * en el mismo orden: estas funciones son puras y están probadas contra eso.
 */
export type BufferedMessage =
  | { kind: 'sample'; event: EventSummary }
  /** `q`: la búsqueda activa cuando llegó la coincidencia. */
  | { kind: 'match'; event: EventSummary; q: string }
  /** `at`: cuándo llegó, para el límite de un anuncio cada 10 segundos (Requirement 11.4). */
  | { kind: 'finding'; finding: Finding; at: number };

/** El flujo después de aplicar el lote: las filas más nuevas arriba, hasta 200. */
export function batchRows(rows: readonly FeedRow[], batch: readonly BufferedMessage[]): FeedRow[] {
  let next = rows as FeedRow[];
  for (const message of batch) {
    if (message.kind === 'sample') next = pushRow(next, { event: message.event, finding: null });
    else if (message.kind === 'match') next = pushMatch(next, message.event, message.q);
    else next = pushRow(next, { event: message.finding.event, finding: message.finding });
  }
  return next;
}

/** Los Hallazgos guardados para exportar (Requirement 14.1), con el lote ya aplicado. */
export function batchFindings(findings: readonly Finding[], batch: readonly BufferedMessage[]): Finding[] {
  let next = findings as Finding[];
  for (const message of batch) if (message.kind === 'finding') next = pushRow(next, message.finding, RADAR_FINDINGS_IN_BROWSER);
  return next;
}

export interface BatchSummary {
  /** Malezas imitadoras del lote. */
  weeds: number;
  /** Brotes en tu terreno del lote, en el orden en que llegaron. */
  emissions: Emission[];
  /** El Hallazgo que se anuncia al lector de pantalla, si alguno del lote pasa el límite (Requirement 11.4). */
  announce: Finding | null;
  /** La hora del último anuncio, para el límite del siguiente lote. */
  lastAnnouncedAt: number | null;
}

export function summarizeBatch(batch: readonly BufferedMessage[], lastAnnouncedAt: number | null): BatchSummary {
  const summary: BatchSummary = { weeds: 0, emissions: [], announce: null, lastAnnouncedAt };
  for (const message of batch) {
    if (message.kind !== 'finding') continue;
    const { finding, at } = message;
    if (finding.kind === 'suspicious') summary.weeds += 1;
    else summary.emissions.push(finding);
    if (shouldAnnounce(summary.lastAnnouncedAt, at)) {
      summary.lastAnnouncedAt = at;
      summary.announce = finding;
    }
  }
  return summary;
}
