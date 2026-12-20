import { describe, expect, it, vi } from 'vitest';
import { batchFindings, batchRows, summarizeBatch, type BufferedMessage } from '@/lib/client/radar-batch';
import { formatClock, pushMatch, pushRow, shouldAnnounce, type FeedRow } from '@/lib/client/radar-feed';
import { RADAR_ANNOUNCE_EVERY_MS, RADAR_BATCH_MS, RADAR_FEED_ROWS, RADAR_FINDINGS_IN_BROWSER } from '@/lib/config/radar-limits';
import type { EventSummary, Finding } from '@/types/radar';

/**
 * Mensajes del Radar agrupados (cert-radar, tarea 23; Requirement 11.1): aplicar un lote da exactamente lo mismo que
 * aplicar sus mensajes de a uno, en orden. Eso incluye el flujo (200 filas), los Hallazgos guardados para exportar
 * (Requirement 14.1), el anuncio al lector de pantalla, uno cada 10 segundos (Requirement 11.4), y los brotes en
 * tu terreno, que se agrupan en una sola notificación (Requirement 8.2).
 */
const summary = (n: number): EventSummary => ({ id: `e${n}`, receivedAt: new Date(Date.UTC(2026, 11, 13, 12, 0, 0) + n * 1000).toISOString(), primaryDomain: `d${n}.example`, extraCount: 0, issuer: 'R10' });
const weed = (n: number): Finding => ({ kind: 'suspicious', event: summary(n), domain: `paypa1-${n}.example`, displayDomain: `paypa1-${n}.example`, brand: 'paypal', score: 80, reasons: [] });
const sprout = (n: number): Finding => ({ kind: 'emission', event: summary(n), matched: `www${n}.mi-sitio.example`, watched: 'mi-sitio.example' });

/** Una mezcla de mensajes, en el orden en que podrían llegar. */
function messages(count: number, startAt = 0): BufferedMessage[] {
  return Array.from({ length: count }, (_, i): BufferedMessage => {
    const n = startAt + i;
    if (n % 7 === 3) return { kind: 'finding', finding: weed(n), at: 1_000 + n * 100 };
    if (n % 11 === 5) return { kind: 'finding', finding: sprout(n), at: 1_000 + n * 100 };
    if (n % 5 === 2) return { kind: 'match', event: summary(n % 3 === 0 ? n - 1 : n), q: 'paypal' };
    return { kind: 'sample', event: summary(n) };
  });
}

/** Lo que hacía el proveedor antes: un mensaje, una actualización. */
function oneByOne(rows: FeedRow[], findings: Finding[], batch: readonly BufferedMessage[], lastAnnouncedAt: number | null) {
  let weeds = 0;
  const emissions: Finding[] = [];
  let announced: Finding | null = null;
  for (const m of batch) {
    if (m.kind === 'sample') rows = pushRow(rows, { event: m.event, finding: null });
    else if (m.kind === 'match') rows = pushMatch(rows, m.event, m.q);
    else {
      rows = pushRow(rows, { event: m.finding.event, finding: m.finding });
      findings = pushRow(findings, m.finding, RADAR_FINDINGS_IN_BROWSER);
      if (m.finding.kind === 'suspicious') weeds += 1;
      else emissions.push(m.finding);
      if (shouldAnnounce(lastAnnouncedAt, m.at)) {
        lastAnnouncedAt = m.at;
        announced = m.finding;
      }
    }
  }
  return { rows, findings, weeds, emissions, announced, lastAnnouncedAt };
}

describe('cert-radar Requirement 11.1: los mensajes agrupados dan lo mismo que de a uno', () => {
  it('Req 11.1: el lote es de 100 ms', () => {
    expect(RADAR_BATCH_MS).toBe(100);
  });

  it('Req 4.3 y 11.1: el flujo queda igual, con las filas nuevas arriba y como máximo 200', () => {
    const batch = messages(500);
    const expected = oneByOne([], [], batch, null).rows;
    const actual = batchRows([], batch);
    expect(actual).toEqual(expected);
    expect(actual).toHaveLength(RADAR_FEED_ROWS);
  });

  it('Req 11.1: en tandas de 1, 7 o 45 mensajes el resultado final es el mismo', () => {
    const all = messages(300);
    const expected = oneByOne([], [], all, null).rows;
    for (const size of [1, 7, 45]) {
      let rows: FeedRow[] = [];
      for (let i = 0; i < all.length; i += size) rows = batchRows(rows, all.slice(i, i + size));
      expect(rows).toEqual(expected);
    }
  });

  it('Req 5.1: una coincidencia de la búsqueda marca la fila que ya estaba, también si llegó en el mismo lote', () => {
    const event = summary(1);
    const batch: BufferedMessage[] = [
      { kind: 'sample', event },
      { kind: 'match', event, q: 'paypal' },
    ];
    const rows = batchRows([], batch);
    expect(rows).toHaveLength(1);
    expect(rows[0].match).toBe('paypal');
  });

  it('Req 14.1: los Hallazgos guardados para exportar quedan igual y no pasan de 500', () => {
    const batch = messages(3000);
    expect(batchFindings([], batch)).toEqual(oneByOne([], [], batch, null).findings);
    expect(batchFindings([], batch).length).toBeLessThanOrEqual(RADAR_FINDINGS_IN_BROWSER);
  });

  it('Req 4.6: las malezas y los brotes del lote se cuentan igual', () => {
    const batch = messages(200);
    const expected = oneByOne([], [], batch, null);
    const result = summarizeBatch(batch, null);
    expect(result.weeds).toBe(expected.weeds);
    expect(result.emissions).toEqual(expected.emissions);
    expect(result.weeds).toBeGreaterThan(0);
    expect(result.emissions.length).toBeGreaterThan(0);
  });

  it('Req 8.2: los brotes de un lote se agrupan en una sola notificación con la cuenta total y el último brote', () => {
    const batch: BufferedMessage[] = [1, 2, 3].map((n) => ({ kind: 'finding', finding: sprout(n), at: 1000 + n }));
    const result = summarizeBatch(batch, null);
    expect(result.emissions).toHaveLength(3);
    expect(result.emissions.at(-1)).toEqual(sprout(3));
  });

  it('Req 11.4: se anuncia un solo Hallazgo por lote, el primero, y el siguiente solo pasados 10 segundos', () => {
    const t0 = 50_000;
    const first = summarizeBatch(
      [
        { kind: 'finding', finding: weed(1), at: t0 },
        { kind: 'finding', finding: weed(2), at: t0 + 50 },
      ],
      null,
    );
    expect(first.announce).toEqual(weed(1));
    expect(first.lastAnnouncedAt).toBe(t0);
    // 9,9 segundos después: no se anuncia. A los 10 segundos: sí.
    const tooSoon = summarizeBatch([{ kind: 'finding', finding: weed(3), at: t0 + RADAR_ANNOUNCE_EVERY_MS - 100 }], first.lastAnnouncedAt);
    expect(tooSoon.announce).toBeNull();
    expect(tooSoon.lastAnnouncedAt).toBe(t0);
    const later = summarizeBatch([{ kind: 'finding', finding: weed(4), at: t0 + RADAR_ANNOUNCE_EVERY_MS }], first.lastAnnouncedAt);
    expect(later.announce).toEqual(weed(4));
  });

  it('Req 11.4: el anuncio de un lote sale igual que anunciando mensaje por mensaje', () => {
    const batch = messages(400);
    const expected = oneByOne([], [], batch, null);
    const result = summarizeBatch(batch, null);
    expect(result.announce).toEqual(expected.announced);
    expect(result.lastAnnouncedAt).toBe(expected.lastAnnouncedAt);
  });

  it('Req 11.1: un lote sin mensajes no cambia nada', () => {
    const rows = batchRows([], messages(10));
    expect(batchRows(rows, [])).toBe(rows);
  });
});

describe('cert-radar Requirement 11.1: el formateador de hora se crea una sola vez por idioma', () => {
  it('Req 4.1 y 11.1: mil horas en el mismo idioma crean un solo formateador, y la hora sale igual que antes', () => {
    const create = vi.spyOn(Intl, 'DateTimeFormat');
    try {
      const iso = '2026-12-13T12:34:56.000Z';
      const reference = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
      create.mockClear();
      for (let i = 0; i < 1000; i++) expect(formatClock(iso, 'es')).toBe(reference);
      // Como máximo uno, si ese idioma no se había usado todavía en este archivo.
      expect(create.mock.calls.length).toBeLessThanOrEqual(1);
      create.mockClear();
      formatClock(iso, 'en');
      formatClock(iso, 'en');
      expect(create.mock.calls.length).toBeLessThanOrEqual(1);
    } finally {
      create.mockRestore();
    }
  });
});
