import { readFileSync } from 'node:fs';
import { RADAR_DEMO_BATCH_MS, RADAR_MAX_DOMAINS_PER_EVENT } from '@/lib/config/radar-limits';
import type { RadarEvent } from '@/types/radar';
import { nextEventId, type CtSource, type SourceHandlers } from './ct-source';

/**
 * Modo demo (cert-radar, Requirement 2.1): reproduce el archivo grabado a un ritmo fijo y,
 * al terminar, vuelve a empezar. El formato de cada línea está en lib/radar/demo/generate.ts.
 */

/** Un Evento leído del archivo, sin identificador ni hora de recepción. */
export type DemoEvent = Omit<RadarEvent, 'id' | 'receivedAt'>;

const optionalText = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/**
 * Lee una línea. Devuelve null si no es JSON, no es un objeto, o no tiene `domains` como lista
 * no vacía de textos o `issuer` como texto (Requirement 1.7). Los dominios que pasan de
 * `RADAR_MAX_DOMAINS_PER_EVENT` se cuentan en `domainsOmitted` (Requirement 7.6).
 */
export function parseDemoLine(raw: string): DemoEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const { domains, issuer } = v;
  if (!Array.isArray(domains) || domains.length === 0 || !domains.every((d) => typeof d === 'string')) return null;
  if (typeof issuer !== 'string') return null;
  return {
    domains: domains.slice(0, RADAR_MAX_DOMAINS_PER_EVENT),
    domainsOmitted: Math.max(0, domains.length - RADAR_MAX_DOMAINS_PER_EVENT),
    issuer,
    notBefore: optionalText(v.notBefore),
    notAfter: optionalText(v.notAfter),
    logName: optionalText(v.log),
  };
}

/** Las líneas del archivo, sin las vacías. Acepta `\n` y `\r\n`. */
export function loadDemoLines(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
}

export interface DemoSourceOptions {
  /** Las líneas del archivo, o una función que las carga la primera vez que arranca. */
  lines: readonly string[] | (() => readonly string[]);
  /** Eventos por segundo (Requirement 2.1, por defecto 20). */
  rate: number;
  /** Reloj, para la hora de recepción (tech.md regla 7). */
  now: () => number;
  batchMs?: number;
}

export class DemoSource implements CtSource {
  readonly kind = 'demo' as const;
  private entries: (DemoEvent | null)[] | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private pending = 0;

  constructor(private readonly options: DemoSourceOptions) {}

  start(handlers: SourceHandlers): void {
    if (this.timer) return;
    // Se lee y se interpreta una sola vez, la primera vez que arranca.
    if (!this.entries) {
      const { lines } = this.options;
      this.entries = (typeof lines === 'function' ? lines() : lines).map(parseDemoLine);
    }
    const entries = this.entries;
    if (entries.length === 0) return;
    const batchMs = this.options.batchMs ?? RADAR_DEMO_BATCH_MS;
    const perBatch = (this.options.rate * batchMs) / 1000;
    this.timer = setInterval(() => {
      // Se acumulan las fracciones, para que el ritmo sea exacto aunque no sea múltiplo de la tanda.
      this.pending += perBatch;
      const count = Math.floor(this.pending + 1e-9);
      this.pending -= count;
      const receivedAt = new Date(this.options.now()).toISOString();
      for (let i = 0; i < count; i++) {
        const entry = entries[this.next];
        this.next = (this.next + 1) % entries.length;
        if (entry) handlers.onEvent({ ...entry, id: nextEventId(), receivedAt });
        else handlers.onDiscard();
      }
    }, batchMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.pending = 0;
  }
}
