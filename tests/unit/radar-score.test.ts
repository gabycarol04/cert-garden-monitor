import { domainToASCII } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious } from '@/lib/radar/detect/score';
import { DECEPTION_WORDS, WEIGHTS } from '@/lib/radar/detect/weights';

const initial = compileWatchlist(INITIAL_WATCHLIST);
const score = (...domains: string[]) => bestSuspicion(prepareEvent(domains), initial);

describe('cert-radar: pesos congelados (Requirement 12.16)', () => {
  it('los pesos y las 23 palabras de engaño son los aprobados; cambiarlos requiere la aprobación de la dueña del proyecto', () => {
    expect(WEIGHTS).toEqual({ containedFull: 50, containedPartial: 40, substitution: 75, typoLong: 70, typoShort: 60, idn: 85, deception: 25, structure: 15 });
    expect(DECEPTION_WORDS).toHaveLength(23);
  });
});

describe('cert-radar Requirement 7.3: Umbral de sospecha', () => {
  it('Req 7.3 y 12.1: con el umbral en 70, un puntaje de 69 no es sospechoso, y 70 y 71 sí', () => {
    expect([69, 70, 71].map((s) => isSuspicious(s, 70))).toEqual([false, true, true]);
  });
});

describe('cert-radar Requirement 7.1: suma, tope y señales que solo suman acompañadas', () => {
  it.each([
    ['paypal.seguridad-cuenta.example', 75, 'paypal'],
    ['apple-pie-recipes.example', 50, 'apple'],
    ['paypal-gifts.example', 75, 'paypal'],
    ['paypa1.example', 100, 'paypal'], // b + c: también está a una letra de "paypal"
    ['amazom.example', 70, 'amazon'],
    ['aple.example', 60, 'apple'],
    ['aple-id.example', 85, 'apple'],
    ['apples.com', 40, 'apple'],
    ['applebees-gift.com', 65, 'apple'],
    ['applepaid.com', 40, 'apple'],
    ['apple-id.example', 75, 'apple'],
    ['googly.com', 70, 'google'],
    // 3 etiquetas antes del Dominio registrado: no llega a estructura anómala (hacen falta 4).
    ['login.secure.account.paypal-verify.example', 75, 'paypal'],
    ['x.login.secure.account.paypal-verify.example', 90, 'paypal'],
  ])('Req 7.1: %s da %i, parecido a %s (tabla del diseño)', (domain, expected, brand) => {
    expect(score(domain)).toMatchObject({ score: expected, brand });
  });

  it('Req 7.1: el esqueleto IDN de "раypal" da 85', () => {
    expect(score(domainToASCII('раypal.example'))).toMatchObject({ score: 85, brand: 'paypal' });
  });

  it('Req 7.1: (e) y (f) no suman sin alguna de (a) a (d)', () => {
    expect(score('login.secure.account.update.flores.example')).toBeNull();
  });

  it('Req 7.1: el puntaje nunca pasa de 100', () => {
    expect(score('a.b.c.d.paypa1-login-cuenta-segura.test')!.score).toBe(100);
  });

  it('Req 7.5: guarda los motivos que sumaron puntaje', () => {
    expect(score('paypal-login.example')!.reasons).toEqual([
      { code: 'contained', brand: 'paypal', partial: false },
      { code: 'deception', word: 'login' },
    ]);
  });
});

describe('cert-radar Requirements 7.4, 7.8 y 7.9', () => {
  it('Req 7.4: un Dominio oficial y sus subdominios dan 0', () => {
    expect(score('login.paypal.com')).toBeNull();
    expect(score('www.apple.com')).toBeNull();
    expect(score('secure-login.paypal.com')).toBeNull();
  });

  it('Req 7.8: si dos marcas empatan, gana la que aparece primero en la lista', () => {
    const a = compileWatchlist([{ brand: 'paypal', officials: [] }, { brand: 'amazon', officials: [] }]);
    const b = compileWatchlist([{ brand: 'amazon', officials: [] }, { brand: 'paypal', officials: [] }]);
    const event = prepareEvent(['paypal-amazon.example']);
    expect(bestSuspicion(event, a)!.brand).toBe('paypal');
    expect(bestSuspicion(event, b)!.brand).toBe('amazon');
  });

  it('Req 7.1: en un Evento con varios dominios, se queda con el puntaje más alto', () => {
    expect(score('flores.example', 'paypal-login.example', 'apple-pie.example')).toMatchObject({ domain: 'paypal-login.example', score: 75 });
  });

  it('Req 7.9: un comodín se analiza sin "*."', () => {
    expect(score('*.paypa1.com')).toMatchObject({ domain: 'paypa1.com', brand: 'paypal' });
  });

  it('Req 6.11: con la Lista de vigilancia vacía no hay sospechosos', () => {
    expect(bestSuspicion(prepareEvent(['paypa1.example']), [])).toBeNull();
  });
});
