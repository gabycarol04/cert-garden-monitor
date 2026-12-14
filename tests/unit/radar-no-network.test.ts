import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', 'src', 'lib', 'radar');
/** El único archivo que podrá conectarse a algo: el adaptador de la Fuente CT (tarea 19). */
const SOURCE_ADAPTER = path.join('source', 'certstream-source.ts');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

const NETWORK_MODULES = ['dns', 'net', 'tls', 'http', 'https', 'http2', 'dgram', 'child_process'];

describe('cert-radar Requirements 10.1 y 10.5: el Radar no se conecta a los dominios ni reporta a terceros', () => {
  const sources = files(ROOT).map((f) => ({ file: path.relative(ROOT, f), text: readFileSync(f, 'utf8') }));

  it('hay archivos que revisar', () => {
    expect(sources.length).toBeGreaterThan(5);
  });

  it.each(NETWORK_MODULES)('Req 10.1: ningún archivo de lib/radar importa el módulo de red "%s"', (mod) => {
    const pattern = new RegExp(`from\\s+['"](node:)?${mod}['"]|require\\(\\s*['"](node:)?${mod}['"]`);
    expect(sources.filter((s) => pattern.test(s.text)).map((s) => s.file)).toEqual([]);
  });

  it('Req 10.1 y 10.5: nada en lib/radar hace fetch ni abre WebSockets, salvo el adaptador de la Fuente CT', () => {
    const offenders = sources.filter((s) => s.file !== SOURCE_ADAPTER && /\bfetch\s*\(|new\s+WebSocket\b|from\s+['"]ws['"]/.test(s.text));
    expect(offenders.map((s) => s.file)).toEqual([]);
  });
});
