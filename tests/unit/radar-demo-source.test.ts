import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_EVENTS_FILE } from '@/lib/radar/hub';
import { DemoSource, loadDemoLines, parseDemoLine } from '@/lib/radar/source/demo-source';
import type { RadarEvent } from '@/types/radar';

const START = Date.UTC(2026, 11, 10, 12, 0, 0);
const line = (domains: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ domains, issuer: "Let's Encrypt R10", notBefore: '2026-11-01T00:00:00.000Z', notAfter: '2027-01-30T00:00:00.000Z', log: 'Oak', ...extra });

function run(lines: string[], rate: number) {
  const events: RadarEvent[] = [];
  let discarded = 0;
  const source = new DemoSource({ lines, rate, now: () => Date.now() });
  source.start({ onEvent: (e) => events.push(e), onDiscard: () => (discarded += 1), onStatus: () => {} });
  return { source, events, discarded: () => discarded };
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('cert-radar Requirement 2.1: Modo demo', () => {
  it('Req 2.1: emite 20 Eventos por segundo, en tandas cada 50 ms', () => {
    const { source, events } = run([line(['a.example']), line(['b.example'])], 20);
    vi.advanceTimersByTime(50);
    expect(events).toHaveLength(1);
    vi.advanceTimersByTime(950);
    expect(events).toHaveLength(20);
    vi.advanceTimersByTime(2000);
    expect(events).toHaveLength(60);
    source.stop();
  });

  it('Req 2.1: con un ritmo configurado de 500, emite 500 por segundo (25 por tanda)', () => {
    const { source, events } = run([line(['a.example'])], 500);
    vi.advanceTimersByTime(50);
    expect(events).toHaveLength(25);
    vi.advanceTimersByTime(950);
    expect(events).toHaveLength(500);
    source.stop();
  });

  it('Req 2.1: un ritmo que no es múltiplo de la tanda se mantiene exacto (7 por segundo)', () => {
    const { source, events } = run([line(['a.example'])], 7);
    vi.advanceTimersByTime(10_000);
    expect(events).toHaveLength(70);
    source.stop();
  });

  it('Req 2.1: al terminar el archivo vuelve a empezar, con un identificador nuevo en cada vuelta', () => {
    const { source, events } = run([line(['uno.example']), line(['dos.example']), line(['tres.example'])], 20);
    vi.advanceTimersByTime(350);
    expect(events.map((e) => e.domains[0])).toEqual(['uno.example', 'dos.example', 'tres.example', 'uno.example', 'dos.example', 'tres.example', 'uno.example']);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    source.stop();
  });

  it('Req 2.1: la hora de recepción es la del servidor, no la del archivo', () => {
    const { source, events } = run([line(['a.example'], { receivedAt: '2000-01-01T00:00:00.000Z' })], 20);
    vi.advanceTimersByTime(1000);
    expect(events[0].receivedAt).toBe(new Date(START + 50).toISOString());
    expect(events.at(-1)!.receivedAt).toBe(new Date(START + 1000).toISOString());
    source.stop();
  });

  it('Req 1.7: las líneas inválidas se cuentan como descartadas y no interrumpen el flujo', () => {
    const { source, events, discarded } = run(['no es JSON {', line(['a.example']), '{}', line([]), line(['b.example'])], 20);
    vi.advanceTimersByTime(250);
    expect(events.map((e) => e.domains[0])).toEqual(['a.example', 'b.example']);
    expect(discarded()).toBe(3);
    source.stop();
  });

  it('Req 7.6: de un certificado con más de 1.000 dominios se guardan 1.000 y se cuentan los demás', () => {
    const parsed = parseDemoLine(line(Array.from({ length: 1050 }, (_, i) => `n${i}.example`)));
    expect(parsed!.domains).toHaveLength(1000);
    expect(parsed!.domainsOmitted).toBe(50);
  });

  it('Req 1.7: rechaza formatos que no son un certificado', () => {
    for (const raw of ['[]', 'null', '"texto"', '{"domains":"a.example","issuer":"x"}', '{"domains":[1],"issuer":"x"}', '{"domains":["a.example"]}']) {
      expect(parseDemoLine(raw)).toBeNull();
    }
    expect(parseDemoLine(`${line(['a.example'])}\r`)).not.toBeNull();
  });

  it('Req 2.1: al detenerse deja de emitir, y lee el archivo una sola vez aunque vuelva a arrancar', () => {
    const load = vi.fn(() => [line(['a.example'])]);
    const events: RadarEvent[] = [];
    const source = new DemoSource({ lines: load, rate: 20, now: () => Date.now() });
    const handlers = { onEvent: (e: RadarEvent) => events.push(e), onDiscard: () => {}, onStatus: () => {} };
    source.start(handlers);
    vi.advanceTimersByTime(500);
    source.stop();
    vi.advanceTimersByTime(5000);
    expect(events).toHaveLength(10);
    source.start(handlers);
    vi.advanceTimersByTime(500);
    expect(events).toHaveLength(20);
    expect(load).toHaveBeenCalledTimes(1);
    source.stop();
  });

  it('Req 2.3: el archivo real del proyecto se lee entero, con al menos 1.000 Eventos válidos', () => {
    vi.useRealTimers();
    const lines = loadDemoLines(DEMO_EVENTS_FILE);
    const valid = lines.map(parseDemoLine).filter(Boolean);
    expect(valid.length).toBeGreaterThanOrEqual(1000);
    expect(lines.length - valid.length).toBe(6);
  });
});
