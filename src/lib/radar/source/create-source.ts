import { CertStreamSource } from './certstream-source';
import type { CtSource, CtSourceConfig, SourceKind } from './ct-source';
import { DemoSource } from './demo-source';

/**
 * Crea la fuente de un tipo (cert-radar, Requirement 1.1). `RadarHub` la llama una sola vez por tipo
 * mientras haya sesiones, así que hay a lo sumo una conexión con la Fuente CT por proceso (10.7).
 */
export interface CreateSourceDeps {
  config: CtSourceConfig;
  now: () => number;
  /** Las líneas del archivo del Modo demo y su ritmo, que lee `RadarHub` la primera vez que se piden. */
  demo: { lines: () => readonly string[]; rate: number };
}

export function createSource(kind: SourceKind, deps: CreateSourceDeps): CtSource {
  if (kind === 'demo') return new DemoSource({ lines: deps.demo.lines, rate: deps.demo.rate, now: deps.now });
  if (deps.config.kind !== 'configured') throw new Error('No hay una Fuente CT configurada');
  return new CertStreamSource({ url: deps.config.url, now: deps.now });
}
