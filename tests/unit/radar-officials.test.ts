import { describe, expect, it } from 'vitest';
import { INITIAL_WATCHLIST } from '@/lib/radar-shared/initial-watchlist';
import { prepareEvent } from '@/lib/radar/detect/prepare';
import { compileWatchlist, scoreDomain } from '@/lib/radar/detect/score';

const brands = compileWatchlist(INITIAL_WATCHLIST);
const officials = INITIAL_WATCHLIST.flatMap((e) => e.officials.map((domain) => ({ brand: e.brand, domain })));

/** El puntaje más alto de un dominio contra todas las marcas de la lista, sin aplicar el umbral. */
function maxScore(domain: string): { score: number; brand: string | null } {
  let best = { score: 0, brand: null as string | null };
  for (const d of prepareEvent([domain])) {
    for (const b of brands) {
      const { score } = scoreDomain(d, b);
      if (score > best.score) best = { score, brand: b.brand };
    }
  }
  return best;
}

describe('cert-radar Requirement 7.4: Dominios oficiales verificados (tarea 9)', () => {
  it('Req 7.4: quedaron los 28 dominios verificados con RDAP y con un documento oficial', () => {
    expect(officials).toHaveLength(28);
  });

  it.each(officials)('Req 7.4 y 12.2: $domain ($brand) da 0 contra todas las marcas', ({ domain }) => {
    expect(maxScore(domain)).toEqual({ score: 0, brand: null });
  });

  it.each(officials)('Req 7.4 y 12.2: un subdominio de $domain también da 0', ({ domain }) => {
    expect(maxScore(`login.secure.${domain}`)).toEqual({ score: 0, brand: null });
  });

  it('Req 7.4: un dominio que se quitó en la verificación ya no es oficial', () => {
    // paypal-community.com no tiene documento oficial: con una palabra de engaño se marca.
    expect(maxScore('login.paypal-community.com')).toEqual({ score: 75, brand: 'paypal' });
  });
});
