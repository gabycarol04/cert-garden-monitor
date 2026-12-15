import { domainToASCII } from 'node:url';
import { describe, expect, it } from 'vitest';
import { prepareDomain, prepareEvent } from '@/lib/radar/detect/prepare';
import { compileWatchlist } from '@/lib/radar/detect/score';
import {
  containedSignal,
  deceptionSignal,
  idnSignal,
  isOneEditAway,
  structureSignal,
  substitutionSignal,
  typoSignal,
} from '@/lib/radar/detect/signals';

const brand = (name: string) => compileWatchlist([{ brand: name, officials: [] }])[0];
const p = (domain: string) => prepareDomain(domain)!;

describe('cert-radar Requirement 7.2: cada señal, con un caso que se detecta y uno que no', () => {
  it('Req 7.2a: marca contenida como palabra (peso completo) o dentro de otra palabra (peso reducido)', () => {
    expect(containedSignal(p('paypal.seguridad-cuenta.example'), brand('paypal'))).toEqual({ code: 'contained', brand: 'paypal', partial: false });
    expect(containedSignal(p('apple-id.example'), brand('apple'))).toMatchObject({ partial: false });
    expect(containedSignal(p('applesauce.com'), brand('apple'))).toMatchObject({ partial: true });
    expect(containedSignal(p('miamazonshop.org'), brand('amazon'))).toMatchObject({ partial: true });
    // Requirement 7.11: dentro de una palabra de la lista de excepciones, no cuenta.
    expect(containedSignal(p('applebees.com'), brand('apple'))).toBeNull();
    expect(containedSignal(p('amazonia.org'), brand('amazon'))).toBeNull();
    expect(containedSignal(p('jardin-flores.example'), brand('paypal'))).toBeNull();
  });

  it('Req 7.2a: una marca de 5 letras solo cuenta al inicio o al final de la etiqueta; una de 6 en cualquier posición', () => {
    expect(containedSignal(p('grapple.com'), brand('apple'))).not.toBeNull();
    expect(containedSignal(p('grapple-deals.com'), brand('apple'))).toBeNull(); // limitación conocida ("Riesgos", punto 8)
    expect(containedSignal(p('pineapple.com'), brand('apple'))).toBeNull(); // Requirement 7.11
    expect(containedSignal(p('xamazonx.example'), brand('amazon'))).toMatchObject({ partial: true });
  });

  it('Req 7.2b: sustitución de caracteres', () => {
    expect(substitutionSignal(p('paypa1.example'), brand('paypal'))).toEqual({ code: 'substitution', from: '1', to: 'l' });
    expect(substitutionSignal(p('micr0soft-teams.test'), brand('microsoft'))).toEqual({ code: 'substitution', from: '0', to: 'o' });
    expect(substitutionSignal(p('rnicrosoft.example'), brand('microsoft'))).toEqual({ code: 'substitution', from: 'rn', to: 'm' });
    expect(substitutionSignal(p('vvhatsapp.test'), brand('whatsapp'))).toEqual({ code: 'substitution', from: 'vv', to: 'w' });
    expect(substitutionSignal(p('in5tagram.example'), brand('instagram'))).toEqual({ code: 'substitution', from: '5', to: 's' });
    // Si el texto ya contiene la marca, no es sustitución.
    expect(substitutionSignal(p('paypal-1.example'), brand('paypal'))).toBeNull();
    expect(substitutionSignal(p('flores.example'), brand('paypal'))).toBeNull();
  });

  it('Req 7.2c: error tipográfico de una letra, solo en marcas de 5 o más', () => {
    expect(typoSignal(p('paypql.example'), brand('paypal'))).toEqual({ code: 'typo', word: 'paypql' });
    expect(typoSignal(p('gooqle-soporte.test'), brand('google'))).toEqual({ code: 'typo', word: 'gooqle' });
    expect(typoSignal(p('netfilx.example'), brand('netflix'))).not.toBeNull(); // dos letras intercambiadas
    expect(typoSignal(p('goggles.example'), brand('google'))).toBeNull(); // distancia 2
    expect(typoSignal(p('mets.example'), brand('meta'))).toBeNull(); // marca de 4 letras
  });

  it('Req 7.2c: no suma en la misma palabra que ya cumple (a) para la marca', () => {
    expect(typoSignal(p('apples.com'), brand('apple'))).toBeNull();
    expect(typoSignal(p('amazons.com'), brand('amazon'))).toBeNull();
    expect(typoSignal(p('apply.com'), brand('apple'))).toEqual({ code: 'typo', word: 'apply' });
  });

  it('Req 7.2d: caracteres internacionales', () => {
    const idn = domainToASCII('раypal.example'); // "р" y "а" cirílicas
    expect(idnSignal(p(idn), brand('paypal'))).toEqual({ code: 'idn', label: idn.split('.')[0], skeleton: 'paypal' });
    expect(idnSignal(p(domainToASCII('pаypai.example')), brand('paypal'))).not.toBeNull(); // a 1 de la marca
    expect(idnSignal(p(domainToASCII('café.example')), brand('paypal'))).toBeNull();
    expect(idnSignal(p('paypal.example'), brand('paypal'))).toBeNull(); // sin xn--
  });

  it('Req 7.2e y 13.2: palabras de engaño en español y en inglés', () => {
    expect(deceptionSignal(p('paypal-login.example'))).toEqual({ code: 'deception', word: 'login' });
    expect(deceptionSignal(p('cuenta.paypal.example'))).toEqual({ code: 'deception', word: 'cuenta' });
    expect(deceptionSignal(p('paypal-flores.example'))).toBeNull();
  });

  it('Req 7.2e: "id" solo cuenta como etiqueta completa o palabra separada por guiones', () => {
    expect(deceptionSignal(p('apple-id.com'))).toEqual({ code: 'deception', word: 'id' });
    expect(deceptionSignal(p('id.apple-login.com'))).not.toBeNull();
    expect(deceptionSignal(p('id.apple-flores.com'))).toEqual({ code: 'deception', word: 'id' });
    expect(deceptionSignal(p('applepaid.com'))).toBeNull();
    expect(deceptionSignal(p('idapple.com'))).toBeNull();
  });

  it('Req 7.2f: estructura anómala', () => {
    expect(structureSignal(p('a.b.c.d.paypal-verify.test'))).toEqual({ code: 'structure', kind: 'many_labels' });
    expect(structureSignal(p('paypal-login-cuenta-segura.test'))).toEqual({ code: 'structure', kind: 'many_hyphens' });
    expect(structureSignal(p('a.b.c.paypal.test'))).toBeNull();
  });

  it('distancia de edición exactamente 1', () => {
    expect(['paypai', 'paypl', 'paypall', 'papyal'].map((w) => isOneEditAway(w, 'paypal'))).toEqual([true, true, true, true]);
    expect(['paypal', 'pyapla', 'pa'].map((w) => isOneEditAway(w, 'paypal'))).toEqual([false, false, false]);
  });
});

describe('cert-radar Requirements 7.1 y 7.9: preparación de cada Evento', () => {
  it('Req 7.9: quita "*.", pasa a minúsculas y elimina los repetidos', () => {
    expect(prepareEvent(['*.PayPa1.example', 'paypa1.example', 'www.paypa1.example']).map((d) => d.domain)).toEqual(['paypa1.example', 'www.paypa1.example']);
  });

  it('usa la Public Suffix List con la sección privada', () => {
    expect(p('login.paypal.com').registered).toBe('paypal.com');
    expect(p('www.banco.com.pa').registered).toBe('banco.com.pa');
    expect(p('paypal-login.s3.amazonaws.com').registered).not.toBe('amazonaws.com');
  });

  it('Req 10.3: un nombre con HTML no se analiza', () => {
    expect(prepareDomain('<script>alert(1)</script>.example')).toBeNull();
  });
});
