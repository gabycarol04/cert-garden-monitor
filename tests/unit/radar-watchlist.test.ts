import { describe, expect, it } from 'vitest';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { neutralize } from '@/lib/radar-shared/neutralize';
import { normalizeBrand, normalizeOfficial, validateWatchlist } from '@/lib/radar-shared/watchlist';

describe('cert-radar Requirement 6.3: normalizar marcas', () => {
  it.each([
    ['PayPal', 'paypal'],
    ['  Banco Ejemplo  ', 'bancoejemplo'],
    ['Telefónica', 'telefonica'],
    ['Peñalver', 'penalver'],
    ['mi-banco-24', 'mi-banco-24'],
  ])('Req 6.3: "%s" se guarda como "%s"', (raw, expected) => {
    expect(normalizeBrand(raw)).toEqual({ ok: true, brand: expected });
  });

  it.each(['banco_ejemplo', 'banco.ejemplo', 'banco@ejemplo', 'бaнк', 'emoji🙂'])('Req 6.3: "%s" tiene caracteres no permitidos', (raw) => {
    expect(normalizeBrand(raw)).toEqual({ ok: false, error: 'brand_chars' });
  });

  it('Req 6.3: acepta de 3 a 30 caracteres', () => {
    expect(normalizeBrand('ab')).toEqual({ ok: false, error: 'brand_length' });
    expect(normalizeBrand('abc').ok).toBe(true);
    expect(normalizeBrand('a'.repeat(30)).ok).toBe(true);
    expect(normalizeBrand('a'.repeat(31))).toEqual({ ok: false, error: 'brand_length' });
  });
});

describe('cert-radar Requirement 6.8: Dominios oficiales', () => {
  it('Req 6.8: se guarda el Dominio registrado, con las reglas de dominio del MVP', () => {
    expect(normalizeOfficial('www.BancoEjemplo.example')).toBe('bancoejemplo.example');
    expect(normalizeOfficial('https://login.banco.com.pa/ruta')).toBe('banco.com.pa');
    expect(normalizeOfficial('bancoejemplo.example:8443')).toBe('bancoejemplo.example');
    expect(normalizeOfficial('esto no es un dominio')).toBeNull();
    expect(normalizeOfficial('localhost')).toBeNull();
  });

  it('Req 6.8: un dominio oficial que es a la vez un sufijo privado (googleapis.com) se guarda tal cual', () => {
    expect(normalizeOfficial('googleapis.com')).toBe('googleapis.com');
    expect(normalizeOfficial('com')).toBeNull();
  });

  it('Req 6.8: una lista con dominios repetidos se guarda sin repetir', () => {
    const r = validateWatchlist([{ brand: 'Banco', officials: ['banco.com', 'www.banco.com', 'pagos.banco.com'] }]);
    expect(r).toEqual({ ok: true, watchlist: [{ brand: 'banco', officials: ['banco.com'] }] });
  });

  it('Req 6.8: más de 20 Dominios oficiales por marca no es válido', () => {
    const officials = Array.from({ length: 21 }, (_, i) => `banco${i}.com`);
    expect(validateWatchlist([{ brand: 'banco', officials }]).ok).toBe(false);
    expect(validateWatchlist([{ brand: 'banco', officials: officials.slice(0, 20) }]).ok).toBe(true);
  });

  it('Req 6.8: un campo vacío deja la marca sin Dominios oficiales', () => {
    expect(validateWatchlist([{ brand: 'banco', officials: [] }])).toEqual({ ok: true, watchlist: [{ brand: 'banco', officials: [] }] });
  });
});

describe('cert-radar Requirements 6.4 y 6.5: lista completa', () => {
  it('Req 6.4: una marca repetida no es válida, aunque cambien mayúsculas o tildes', () => {
    expect(validateWatchlist([{ brand: 'paypal', officials: [] }, { brand: 'PayPal', officials: [] }]).ok).toBe(false);
  });

  it('Req 6.5: 50 marcas se aceptan y 51 no', () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ brand: `marca${i}`, officials: [] }));
    expect(validateWatchlist(list(50)).ok).toBe(true);
    expect(validateWatchlist(list(51)).ok).toBe(false);
  });

  it('Req 6.1: la Lista de vigilancia inicial es válida y trae las 9 marcas de uso masivo, en orden', () => {
    const r = validateWatchlist(INITIAL_WATCHLIST);
    expect(r.ok).toBe(true);
    expect(INITIAL_WATCHLIST.map((e) => e.brand)).toEqual(['paypal', 'apple', 'microsoft', 'google', 'amazon', 'netflix', 'facebook', 'instagram', 'whatsapp']);
    if (r.ok) expect(r.watchlist).toEqual(INITIAL_WATCHLIST);
  });
});

describe('cert-radar Requirements 4.9 y 9.5: dominio neutralizado', () => {
  it.each([
    ['paypa1-login.com', 'paypa1-login[.]com'],
    ['login.paypal.seguridad-cuenta.example', 'login.paypal.seguridad-cuenta[.]example'],
    ['sinpunto', 'sinpunto'],
  ])('Req 4.9: %s → %s', (domain, expected) => {
    expect(neutralize(domain)).toBe(expected);
  });
});
