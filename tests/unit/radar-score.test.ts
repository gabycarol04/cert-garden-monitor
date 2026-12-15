import { domainToASCII } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { bestSuspicion, compileWatchlist, isSuspicious } from '@/lib/radar/detect/score';
import { DECEPTION_WORDS, WEIGHTS } from '@/lib/radar/detect/weights';

const initial = compileWatchlist(INITIAL_WATCHLIST);
const score = (...domains: string[]) => bestSuspicion(prepareEvent(domains), initial);

describe('cert-radar: pesos congelados (Requirement 12.16)', () => {
  it('los pesos y las 26 palabras de engaño son los aprobados el 2026-12-13; cambiarlos requiere la aprobación de la dueña del proyecto', () => {
    expect(WEIGHTS).toEqual({ containedFull: 50, containedPartial: 40, substitution: 75, typo: 60, idn: 85, deception: 25, structure: 15 });
    expect(DECEPTION_WORDS).toHaveLength(26);
    expect(DECEPTION_WORDS).toEqual(expect.arrayContaining(['online', 'auth', 'portal', 'secure']));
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
    ['paypa1.example', 75, 'paypal'], // el mismo cambio de letra cuenta una vez: b (75), no b + c
    ['amazom-login.example', 85, 'amazon'], // error tipográfico (60) + engaño
    ['x.y.z.w.amazom.example', 75, 'amazon'], // error tipográfico (60) + estructura anómala
    ['aple.example', 60, 'apple'],
    ['aple-id.example', 85, 'apple'],
    ['apples.com', 40, 'apple'],
    ['paypalreembolso.test', 75, 'paypal'], // marca pegada + engaño pegado: peso completo
    ['applepaid.com', 40, 'apple'],
    ['apple-id.example', 75, 'apple'],
    ['instagramverified.example', 75, 'instagram'], // "verified" se reconoce por la raíz "verif"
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

describe('cert-radar Requirements 7.2c, 7.2e y 7.11: reglas del 2026-12-13', () => {
  it('Req 7.2c: un error tipográfico solo da 60 y no llega al umbral, en marcas de 5 y de 6 o más letras', () => {
    expect(score('amazom.example')).toMatchObject({ score: 60 });
    expect(score('aple.example')).toMatchObject({ score: 60 });
    expect(isSuspicious(score('netflx.example')!.score, 70)).toBe(false);
  });

  it('Req 7.2b y 7.2c: el mismo cambio de letra no suma dos veces', () => {
    expect(score('googie.com')).toMatchObject({ score: 75, reasons: [{ code: 'substitution' }] });
  });

  it('Req 7.2a: la marca pegada usa 40 sin palabras de engaño y 50 con una', () => {
    expect(score('microsoftteams.example')).toMatchObject({ score: 40 });
    expect(score('microsoftteams-login.example')).toMatchObject({ score: 75 });
  });

  it('Req 7.2e: las palabras de engaño se reconocen pegadas, en plural y en otras formas', () => {
    for (const d of ['paypal-regalos.example', 'paypal-verificacion.example', 'paypal-online.example', 'paypal-auth.example', 'paypal-portal.example', 'paypal-security.example']) {
      expect(score(d)!.reasons.some((r) => r.code === 'deception')).toBe(true);
    }
  });

  it('Req 7.11: una palabra de la lista de excepciones no suma, aunque contenga la marca o se le parezca', () => {
    for (const d of ['googly.com', 'pineapple.com', 'applebees-gift.com', 'amazonas-regalo.com', 'amazonia-reembolso.org', 'crabapple-login.com', 'googol.com', 'amazonite.example']) {
      expect(score(d)).toBeNull();
    }
  });

  it('Req 7.11: el resto del dominio se sigue analizando', () => {
    expect(score('apple-pineapple.example')).toMatchObject({ brand: 'apple', score: 50 });
  });
});