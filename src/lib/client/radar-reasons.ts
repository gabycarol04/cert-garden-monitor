import type { Dictionary } from '@/lib/i18n';
import type { Reason } from '@/types/radar';

/** Un motivo de sospecha en lenguaje sencillo, en el idioma elegido (Requirements 7.5 y 13.1). */
export function reasonText(r: Reason, t: Dictionary['radar']['reasons']): string {
  switch (r.code) {
    case 'contained':
      return r.partial ? t.containedPartial(r.brand) : t.contained(r.brand);
    case 'substitution':
      return r.from === '?' ? t.substitutionUnknown : t.substitution(r.from, r.to);
    case 'typo':
      return t.typo(r.word);
    case 'idn':
      return t.idn(r.skeleton);
    case 'deception':
      return t.deception(r.word);
    case 'structure':
      return r.kind === 'many_labels' ? t.manyLabels : t.manyHyphens;
  }
}
