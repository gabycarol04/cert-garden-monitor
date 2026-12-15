import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DomainName } from '@/components/DomainName';
import { shouldAnnounce } from '@/lib/client/radar-feed';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { generateDemoEvents, type DemoKind } from '@/lib/radar/demo/generate';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious } from '@/lib/radar/detect/score';

describe('cert-radar Requirement 13.4: cortes de un dominio neutralizado', () => {
  it('Req 13.4: "[.]" es un solo bloque que no se corta por dentro, y se puede cortar después de él', () => {
    const html = renderToStaticMarkup(createElement(DomainName, { domain: 'login.paypa1-cuenta[.]example', neutralized: true }));
    expect(html).toContain('<span class="inline-block whitespace-nowrap">[.]</span><wbr/>');
    expect(html).toContain('login.<wbr/>');
    // El texto que se lee es el dominio neutralizado completo.
    expect(html.replace(/<[^>]+>/g, '')).toBe('login.paypa1-cuenta[.]example');
  });

  it('sin la opción, DomainName se comporta igual que en el MVP', () => {
    expect(renderToStaticMarkup(createElement(DomainName, { domain: 'a.b.com' }))).toBe('<span class="[overflow-wrap:anywhere] ">a.<wbr/>b.<wbr/>com</span>');
  });
});

describe('cert-radar Requirement 11.4: anuncios al lector de pantalla', () => {
  it('Req 11.4: como máximo un Hallazgo cada 10 segundos', () => {
    expect(shouldAnnounce(null, 0)).toBe(true);
    expect(shouldAnnounce(0, 9_999)).toBe(false);
    expect(shouldAnnounce(0, 10_000)).toBe(true);
  });
});

describe('cert-radar Requirement 2.3: malezas en la grabación del Invernadero', () => {
  const brands = compileWatchlist(INITIAL_WATCHLIST);
  const scored = generateDemoEvents().flatMap((e) => {
    let value: { domains?: unknown };
    try {
      value = JSON.parse(e.line);
    } catch {
      return [];
    }
    if (!Array.isArray(value.domains) || value.domains.length === 0 || value.domains.some((d) => typeof d !== 'string')) return [];
    return [{ kind: e.kind, brand: e.brand, best: bestSuspicion(prepareEvent(value.domains as string[]), brands) }];
  });
  const weeds = (threshold: number, kinds?: DemoKind[]) =>
    scored.filter((s) => s.best && isSuspicious(s.best.score, threshold) && (!kinds || kinds.includes(s.kind)));

  it.each(['imitation-a', 'imitation-b', 'imitation-d', 'imitation-f', 'large-suspicious'] as DemoKind[])(
    'Req 2.3: con el umbral en 70, todas las imitaciones "%s" se detectan con la marca correcta',
    (kind) => {
      const items = scored.filter((s) => s.kind === kind);
      expect(items.length).toBeGreaterThan(0);
      for (const s of items) expect(s.best).toMatchObject({ brand: s.brand });
      for (const s of items) expect(s.best!.score).toBeGreaterThanOrEqual(70);
    },
  );

  it('Req 2.3 y 7.2c: un error tipográfico con otra pista se marca; uno solo da 60 y no llega a 70', () => {
    const items = scored.filter((s) => s.kind === 'imitation-c');
    for (const s of items) expect(s.best).toMatchObject({ brand: s.brand });
    const pure = items.filter((s) => s.best!.score < 70);
    expect(pure.length).toBeGreaterThan(0);
    for (const s of pure) expect(s.best!.score).toBe(60);
    expect(items.length - pure.length).toBeGreaterThan(0);
  });

  it('Req 2.3 y 7.3: la marca contenida sola (50) no se marca con el umbral en 70, pero sí con el umbral en 50', () => {
    expect(weeds(70, ['imitation-a-alone'])).toHaveLength(0);
    expect(weeds(50, ['imitation-a-alone'])).toHaveLength(scored.filter((s) => s.kind === 'imitation-a-alone').length);
  });

  it('Req 2.3: ningún certificado legítimo se marca', () => {
    expect(weeds(50, ['legit', 'large', 'oversized', 'html'])).toEqual([]);
  });

  it('Req 2.3: una vuelta completa de la grabación da 57 malezas con el umbral en 70 (4 son brotes en tu terreno desde la tarea 13)', () => {
    const total = weeds(70);
    console.info(`Malezas por vuelta de la grabación: ${total.length}`);
    expect(total).toHaveLength(57);
    expect(weeds(70, ['emission-priority'])).toHaveLength(4);
  });
});
