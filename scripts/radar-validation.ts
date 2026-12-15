/**
 * Conjunto de validación del Radar (cert-radar, Requirements 12.14 a 12.16; sección "Conjunto de
 * ajuste y conjunto de validación" del diseño).
 *
 *   npm run radar:validation-check
 *       Revisa el formato, las cantidades, los repetidos y las terminaciones. No calcula ningún
 *       puntaje, para no mostrar resultados que tienten a ajustar los pesos.
 *
 *   npm run radar:validation-hash -- --reason "<motivo>"
 *       Regenera la huella SHA-256 del archivo. Solo con la aprobación de la dueña del proyecto, y
 *       en un commit propio cuyo mensaje empiece con "test(radar): actualizar conjunto de validación".
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { INITIAL_WATCHLIST } from '../src/lib/radar-shared/initial-watchlist';

export const ROOT = path.resolve(import.meta.dirname, '..');
/**
 * Versión vigente: v2. La v1 (dataset-validation.json) quedó contaminada el 2026-12-13, porque sus
 * fallos se usaron para cambiar las reglas de detección. Se conserva como registro y ya no se prueba.
 */
export const VALIDATION_FILE = path.join(ROOT, 'tests', 'fixtures', 'radar', 'dataset-validation-v2.json');
export const HASH_FILE = path.join(ROOT, 'tests', 'fixtures', 'radar', 'dataset-validation-v2.sha256');
export const VALIDATION_V1_FILE = path.join(ROOT, 'tests', 'fixtures', 'radar', 'dataset-validation.json');
export const TUNING_FILE = path.join(ROOT, 'tests', 'fixtures', 'radar', 'dataset-tuning.json');

/** Cantidades aprobadas: 25 imitaciones (al menos 5 por señal de la a a la d) y 25 legítimos. */
export const REQUIRED = { imitations: 25, perSignal: 5, legitimate: 25 } as const;
export const SIGNALS = ['a', 'b', 'c', 'd'] as const;
const BRANDS = new Set(INITIAL_WATCHLIST.map((e) => e.brand));
const OFFICIALS = new Set(INITIAL_WATCHLIST.flatMap((e) => e.officials));
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const RESERVED = /\.(example|test)$/;

export interface ValidationSet {
  version: 1;
  imitations: { domain: string; brand: string; signal: (typeof SIGNALS)[number] }[];
  legitimate: { domain: string; note?: string }[];
}

/** El contenido normalizado (finales de línea `\n`), que es lo que mide la huella. */
export const normalize = (text: string) => text.replace(/\r\n/g, '\n');
export const sha256 = (text: string) => createHash('sha256').update(normalize(text), 'utf8').digest('hex');

/** Si el archivo todavía no tiene dominios. */
export function isEmptySet(value: Pick<ValidationSet, 'imitations' | 'legitimate'>): boolean {
  return value.imitations.length === 0 && value.legitimate.length === 0;
}

/** Dominios del conjunto de ajuste, que el de validación no puede repetir. */
export function tuningDomains(text: string): Set<string> {
  const tuning = JSON.parse(text) as { imitations: { domain: string }[]; legitimate: { domain: string }[] };
  return new Set([...tuning.imitations, ...tuning.legitimate].map((d) => d.domain.toLowerCase()));
}

/** Dominios que la v2 no puede repetir: los del conjunto de ajuste y los de la validación v1. */
export function excludedDomains(): Set<string> {
  return new Set([...tuningDomains(readFileSync(TUNING_FILE, 'utf8')), ...tuningDomains(readFileSync(VALIDATION_V1_FILE, 'utf8'))]);
}

/**
 * Revisa el archivo sin calcular puntajes. Devuelve la lista de problemas, en español; vacía si está bien.
 */
export function checkValidationSet(text: string, tuning: ReadonlySet<string>): string[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return ['El archivo no es JSON válido.'];
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ['El archivo debe ser un objeto JSON.'];
  const v = value as Record<string, unknown>;
  const errors: string[] = [];
  if (v.version !== 1) errors.push('"version" debe ser 1.');
  if (!Array.isArray(v.imitations)) errors.push('"imitations" debe ser una lista.');
  if (!Array.isArray(v.legitimate)) errors.push('"legitimate" debe ser una lista.');
  if (errors.length) return errors;

  const imitations = v.imitations as unknown[];
  const legitimate = v.legitimate as unknown[];
  const seen = new Map<string, string>();
  const checkDomain = (raw: unknown, where: string): string | null => {
    if (typeof raw !== 'string' || !HOST.test(raw)) {
      errors.push(`${where}: "${String(raw)}" no es un dominio válido (solo minúsculas, números, guiones y puntos; los IDN van en punycode, xn--).`);
      return null;
    }
    if (seen.has(raw)) errors.push(`${where}: "${raw}" está repetido (ya aparece en ${seen.get(raw)}).`);
    else seen.set(raw, where);
    if (tuning.has(raw)) errors.push(`${where}: "${raw}" ya está en el conjunto de ajuste o en la validación v1.`);
    return raw;
  };

  imitations.forEach((item, i) => {
    const where = `imitations[${i}]`;
    if (typeof item !== 'object' || item === null) return void errors.push(`${where}: debe ser un objeto { domain, brand, signal }.`);
    const { domain, brand, signal } = item as Record<string, unknown>;
    const d = checkDomain(domain, where);
    if (d && !RESERVED.test(d)) errors.push(`${where}: "${d}" debe terminar en .example o .test, porque es una imitación inventada.`);
    if (typeof brand !== 'string' || !BRANDS.has(brand)) errors.push(`${where}: "brand" debe ser una de las marcas de la lista inicial: ${[...BRANDS].join(', ')}.`);
    if (!SIGNALS.includes(signal as never)) errors.push(`${where}: "signal" debe ser "a", "b", "c" o "d".`);
  });
  legitimate.forEach((item, i) => {
    const where = `legitimate[${i}]`;
    if (typeof item !== 'object' || item === null) return void errors.push(`${where}: debe ser un objeto { domain, note? }.`);
    const { domain, note } = item as Record<string, unknown>;
    const d = checkDomain(domain, where);
    if (d && RESERVED.test(d)) errors.push(`${where}: "${d}" termina en .example o .test; los legítimos deben ser dominios reales.`);
    if (d && OFFICIALS.has(d)) errors.push(`${where}: "${d}" es un Dominio oficial de la lista inicial; esos ya se prueban aparte.`);
    if (note !== undefined && typeof note !== 'string') errors.push(`${where}: "note" debe ser texto.`);
  });

  if (imitations.length < REQUIRED.imitations) errors.push(`Faltan imitaciones: hay ${imitations.length} y hacen falta ${REQUIRED.imitations}.`);
  for (const s of SIGNALS) {
    const n = imitations.filter((x) => (x as Record<string, unknown> | null)?.signal === s).length;
    if (n < REQUIRED.perSignal) errors.push(`Faltan imitaciones de la señal (${s}): hay ${n} y hacen falta al menos ${REQUIRED.perSignal}.`);
  }
  if (legitimate.length < REQUIRED.legitimate) errors.push(`Faltan legítimos: hay ${legitimate.length} y hacen falta ${REQUIRED.legitimate}.`);
  return errors;
}

/** Lee `--reason "<motivo>"` de los argumentos. Exige al menos 10 caracteres. */
export function readReason(args: readonly string[]): string | null {
  const i = args.indexOf('--reason');
  const reason = i >= 0 ? args[i + 1]?.trim() : undefined;
  return reason && reason.length >= 10 && !reason.startsWith('--') ? reason : null;
}

export const COMMIT_PREFIX = 'test(radar): actualizar conjunto de validación';

/** Ejecuta un comando. Devuelve el código de salida; escribe los mensajes con `log`. */
export function run(command: string, args: readonly string[], log: (line: string) => void = console.log): number {
  const text = readFileSync(VALIDATION_FILE, 'utf8');
  const errors = checkValidationSet(text, excludedDomains());
  if (command === 'check') {
    if (errors.length) {
      log(`El conjunto de validación tiene ${errors.length} problema(s):`);
      for (const e of errors) log(`  - ${e}`);
      return 1;
    }
    log('El conjunto de validación tiene el formato y las cantidades correctas. No se calculó ningún puntaje.');
    return 0;
  }
  if (command === 'hash') {
    const reason = readReason(args);
    if (!reason) {
      log('Falta el motivo. Uso: npm run radar:validation-hash -- --reason "<motivo, al menos 10 caracteres>"');
      log('Solo con la aprobación de la dueña del proyecto (Requirement 12.16).');
      return 2;
    }
    if (errors.length) {
      log('No se genera la huella: primero corrige lo que indica npm run radar:validation-check.');
      return 1;
    }
    writeFileSync(HASH_FILE, `${sha256(text)}\n`, 'utf8');
    log(`Huella guardada en ${path.relative(ROOT, HASH_FILE)}.`);
    log('Haz un commit propio, sin código ni pesos, solo con el archivo y su huella:');
    log(`  git add ${path.relative(ROOT, VALIDATION_FILE)} ${path.relative(ROOT, HASH_FILE)}`);
    log(`  git commit -m "${COMMIT_PREFIX}" -m "Motivo: ${reason}" -m "Dominios que cambiaron: <lista>" -m "Aprobado por: <nombre>"`);
    return 0;
  }
  log('Uso: tsx scripts/radar-validation.ts check | hash --reason "<motivo>"');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command = '', ...args] = process.argv.slice(2);
  process.exitCode = run(command, args);
}
