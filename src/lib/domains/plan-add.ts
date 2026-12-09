import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { parseTarget, splitDomainInput, targetKey } from './parse';

/** Qué se agrega y qué se omite, y por qué (Requirement 4.5, 4.6, 4.12 a 4.14, 16.9 y 16.12). */
export interface AddPlan {
  /** Claves normalizadas que se agregarían, en el orden en que aparecen. Ya caben en Mi lista. */
  toAdd: string[];
  /** Dominio repetido: ya estaba en Mi lista o aparece más de una vez en la entrada. */
  duplicates: string[];
  /** Texto original que no es un dominio válido. */
  invalid: string[];
  /** Válidos y no repetidos que no caben por el Límite de Mi lista. */
  overLimit: string[];
  /** La entrada no tenía ningún texto (por ejemplo un archivo vacío). */
  empty: boolean;
}

/** Mi lista está llena si tiene tantos dominios como el Límite de Mi lista, o más (Requirement 4.8). */
export function isListFull(count: number, limit: number = LIST_DOMAIN_LIMIT): boolean {
  return count >= limit;
}

/** Función pura: no guarda nada. La usan el campo "Agregar dominio" y la importación. */
export function planAdd(text: string, current: readonly string[], limit: number = LIST_DOMAIN_LIMIT): AddPlan {
  const tokens = splitDomainInput(text);
  const plan: AddPlan = { toAdd: [], duplicates: [], invalid: [], overLimit: [], empty: tokens.length === 0 };
  const seen = new Set(current);
  const free = Math.max(0, limit - current.length);

  for (const token of tokens) {
    const target = parseTarget(token);
    if (!target) {
      plan.invalid.push(token);
      continue;
    }
    const key = targetKey(target);
    if (seen.has(key)) {
      plan.duplicates.push(key);
      continue;
    }
    seen.add(key);
    if (plan.toAdd.length < free) plan.toAdd.push(key);
    else plan.overLimit.push(key);
  }
  return plan;
}

/** Cantidad total de dominios omitidos. */
export function omittedCount(plan: AddPlan): number {
  return plan.duplicates.length + plan.invalid.length + plan.overLimit.length;
}
