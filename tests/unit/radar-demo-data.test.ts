import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_DOMAINS } from '@/lib/domains/parse';
import { hasAnomalousStructure as structureOf } from '@/lib/radar/detect/structure';
import { DEMO_EMISSION_DOMAINS, generateDemoEvents, renderDemoFile, type DemoEntry, type DemoKind } from '@/lib/radar/demo/generate';

const FILE = path.resolve(import.meta.dirname, '..', '..', 'data', 'radar', 'demo-events.jsonl');
const entries = generateDemoEvents();
const ofKind = (...kinds: DemoKind[]): DemoEntry[] => entries.filter((e) => kinds.includes(e.kind));

/** Marcas de uso masivo de la Lista de vigilancia inicial (Requirement 6.1). */
const BRANDS = ['paypal', 'apple', 'microsoft', 'google', 'amazon', 'netflix', 'facebook', 'instagram', 'whatsapp'];
const RESERVED = /\.(example|test)$/;
/** Palabras de engaño del Requirement 7.2e. */
const DECEPTION = ['login', 'secure', 'seguro', 'verify', 'verificar', 'account', 'cuenta', 'update', 'soporte', 'support', 'wallet', 'pago', 'billing', 'gift', 'gifts', 'regalo', 'deals', 'promo', 'premio', 'prime', 'id', 'reembolso', 'refund'];
/** Requirement 7.2f, con un Dominio registrado de dos etiquetas (`algo.example` o `algo.test`). */
function hasAnomalousStructure(domain: string): boolean {
  const labels = domain.split('.');
  const { manyLabels, manyHyphens } = structureOf(labels.slice(0, -2), labels.slice(-2));
  return manyLabels || manyHyphens;
}

/** Formato válido de una línea: lo mismo que exigirá el Modo demo (Requirement 1.7). */
function parseValid(raw: string): { domains: string[]; issuer: string } | null {
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    const { domains, issuer } = v as { domains?: unknown; issuer?: unknown };
    if (!Array.isArray(domains) || domains.length === 0 || !domains.every((d) => typeof d === 'string')) return null;
    if (typeof issuer !== 'string') return null;
    return { domains, issuer };
  } catch {
    return null;
  }
}
const domainsOf = (e: DemoEntry): string[] => parseValid(e.line)?.domains ?? [];

describe('cert-radar Requirement 2.3: archivo grabado del Modo demo', () => {
  it('Req 2.3: tiene al menos 1.000 Eventos válidos', () => {
    expect(entries.filter((e) => parseValid(e.line)).length).toBeGreaterThanOrEqual(1000);
  });

  it('Req 2.3: generar dos veces da exactamente el mismo archivo', () => {
    expect(renderDemoFile(generateDemoEvents())).toBe(renderDemoFile(entries));
  });

  it('Req 2.3: el archivo guardado en el proyecto está al día (npm run radar:demo-data)', () => {
    const saved = readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
    expect(saved).toBe(renderDemoFile(entries));
  });

  it.each(['a', 'b', 'c', 'd'])('Req 2.3: hay al menos 10 imitaciones de la señal (%s)', (signal) => {
    expect(ofKind(`imitation-${signal}` as DemoKind).length).toBeGreaterThanOrEqual(10);
  });

  it('Req 2.3 y 7.2a: hay imitaciones con la marca contenida sola, sin palabra de engaño ni estructura anómala', () => {
    const alone = ofKind('imitation-a-alone');
    expect(alone.length).toBeGreaterThanOrEqual(8);
    for (const e of alone) {
      const words = domainsOf(e)[0].split(/[.-]/);
      expect(words).toContain(e.brand);
      expect(words.some((w) => DECEPTION.includes(w))).toBe(false);
      expect(hasAnomalousStructure(domainsOf(e)[0])).toBe(false);
    }
  });

  it('Req 2.3 y 7.2f: hay imitaciones con estructura anómala (4 o más etiquetas antes del Dominio registrado, o 3 o más guiones)', () => {
    const structure = ofKind('imitation-f');
    expect(structure.length).toBeGreaterThanOrEqual(8);
    for (const e of structure) expect(hasAnomalousStructure(domainsOf(e)[0])).toBe(true);
    const byLabels = structure.filter((e) => domainsOf(e)[0].split('.').length - 2 >= 4);
    expect(byLabels.length).toBeGreaterThan(0);
    expect(byLabels.length).toBeLessThan(structure.length);
  });

  it('Req 2.3: todas las imitaciones y dominios sospechosos son inventados, en .example o .test', () => {
    const suspicious = ofKind('imitation-a', 'imitation-b', 'imitation-c', 'imitation-d', 'imitation-a-alone', 'imitation-f').flatMap(domainsOf);
    const inLarge = ofKind('large-suspicious').flatMap(domainsOf).filter((d) => BRANDS.some((b) => d.includes(b)));
    const inPriority = ofKind('emission-priority').flatMap(domainsOf).filter((d) => !DEMO_EMISSION_DOMAINS.some((w) => d === w || d.endsWith(`.${w}`) || d === `*.${w}`));
    for (const domain of [...suspicious, ...inLarge, ...inPriority]) expect(domain).toMatch(RESERVED);
    expect(inLarge).toHaveLength(1);
  });

  it('Req 2.3: las imitaciones IDN están en punycode', () => {
    for (const e of ofKind('imitation-d')) expect(domainsOf(e)[0]).toMatch(/^xn--/);
  });

  it('Req 2.3: hay Emisiones inesperadas para github.com y wikipedia.org, que están en la Lista de ejemplo', () => {
    for (const watched of DEMO_EMISSION_DOMAINS) {
      expect(EXAMPLE_DOMAINS).toContain(watched);
      const domains = ofKind('emission').flatMap(domainsOf);
      expect(domains).toContain(watched);
      expect(domains.some((d) => d.endsWith(`.${watched}`) && !d.startsWith('*.'))).toBe(true);
      expect(domains).toContain(`*.${watched}`);
    }
  });

  it('Req 8.7: hay Emisiones inesperadas que además se parecen a una marca', () => {
    const priority = ofKind('emission-priority');
    expect(priority.length).toBeGreaterThanOrEqual(2);
    for (const e of priority) {
      const domains = domainsOf(e);
      expect(domains.some((d) => DEMO_EMISSION_DOMAINS.some((w) => d === w || d.endsWith(`.${w}`)))).toBe(true);
      expect(domains.some((d) => d.includes(e.brand!) || d.includes(e.brand!.replace('l', '1')))).toBe(true);
    }
  });

  it('Req 7.6 y 9.7: hay certificados con 1.000 dominios, uno con un dominio sospechoso, y uno con más de 1.000', () => {
    expect(ofKind('large').every((e) => domainsOf(e).length === 1000)).toBe(true);
    expect(ofKind('large').length).toBeGreaterThanOrEqual(2);
    expect(domainsOf(ofKind('large-suspicious')[0])).toHaveLength(1000);
    expect(domainsOf(ofKind('oversized')[0]).length).toBeGreaterThan(1000);
  });

  it('Req 12.6: hay Eventos con HTML y scripts en sus dominios y en el emisor', () => {
    const html = ofKind('html').map((e) => parseValid(e.line)!);
    expect(html.some((e) => e.domains.some((d) => d.includes('<script>')))).toBe(true);
    expect(html.some((e) => e.issuer.includes('<script>'))).toBe(true);
  });

  it('Req 1.7: hay líneas con formato inválido, y todas las demás son válidas', () => {
    const invalid = ofKind('invalid');
    expect(invalid.length).toBeGreaterThanOrEqual(5);
    for (const e of invalid) expect(parseValid(e.line)).toBeNull();
    for (const e of entries.filter((x) => x.kind !== 'invalid')) expect(parseValid(e.line)).not.toBeNull();
  });

  it('Req 2.3: los Eventos legítimos son inventados y no contienen marcas ni dominios de la Lista de ejemplo', () => {
    const legit = ofKind('legit', 'large', 'oversized').flatMap(domainsOf);
    for (const domain of legit) {
      expect(domain).toMatch(/\.example$/);
      expect(BRANDS.some((b) => domain.includes(b))).toBe(false);
    }
  });

  it('las fechas son ISO en UTC y no dependen del reloj', () => {
    for (const e of entries.filter((x) => x.kind !== 'invalid')) {
      const v = JSON.parse(e.line) as { notBefore: string; notAfter: string };
      expect(v.notBefore).toMatch(/Z$/);
      expect(Date.parse(v.notAfter)).toBeGreaterThan(Date.parse(v.notBefore));
    }
  });
});
