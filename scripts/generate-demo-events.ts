/**
 * Genera data/radar/demo-events.jsonl, el archivo del Modo demo (cert-radar, Requirement 2.3).
 * Uso: npm run radar:demo-data. Siempre da el mismo archivo.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateDemoEvents, renderDemoFile } from '../src/lib/radar/demo/generate';

const target = path.resolve(import.meta.dirname, '..', 'data', 'radar', 'demo-events.jsonl');
const entries = generateDemoEvents();
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, renderDemoFile(entries), 'utf8');

const counts = new Map<string, number>();
for (const e of entries) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
console.log(`Archivo generado: ${path.relative(process.cwd(), target)} (${entries.length} líneas)`);
for (const [kind, n] of counts) console.log(`  ${kind}: ${n}`);
