/**
 * Pesos de las señales de sospecha (cert-radar, Requirement 7.2; sección "Pesos congelados" del diseño).
 *
 * CONGELADOS: no se cambian sin la aprobación explícita de la dueña del proyecto (Requirement 12.16),
 * aunque una prueba falle. Un cambio aprobado se hace solo aquí y se anota en el diseño con la fecha.
 */
export const WEIGHTS = {
  /** (a) La marca es una etiqueta o una palabra separada por guiones. */
  containedFull: 50,
  /** (a) La marca solo aparece dentro de una palabra más larga. */
  containedPartial: 40,
  /** (b) Caracteres parecidos. */
  substitution: 75,
  /** (c) Error tipográfico, en marcas de 6 o más caracteres (opción D). */
  typoLong: 70,
  /** (c) Error tipográfico, en marcas de 5 caracteres (opción D). */
  typoShort: 60,
  /** (d) Caracteres internacionales. */
  idn: 85,
  /** (e) Palabras de engaño; solo suma junto con alguna de (a) a (d). */
  deception: 25,
  /** (f) Estructura anómala; solo suma junto con alguna de (a) a (d). */
  structure: 15,
} as const;

export const SCORE_MAX = 100;
/** (a): una marca de 6 o más caracteres cuenta en cualquier posición. */
export const CONTAINED_ANYWHERE_MIN = 6;
/** (c): solo para marcas de 5 o más caracteres. */
export const TYPO_MIN_BRAND = 5;
/** (c): desde este largo se usa `typoLong`. */
export const TYPO_LONG_MIN = 6;

/** (e) Las 23 palabras de engaño, en español y en inglés (Requirements 7.2e y 13.2). */
export const DECEPTION_WORDS: readonly string[] = [
  'login', 'secure', 'seguro', 'verify', 'verificar', 'account', 'cuenta', 'update', 'soporte', 'support', 'wallet', 'pago',
  'billing', 'gift', 'gifts', 'regalo', 'deals', 'promo', 'premio', 'prime', 'id', 'reembolso', 'refund',
];

/** `id` solo cuenta como etiqueta completa o palabra separada por guiones (Requirement 7.2e). */
export const WHOLE_WORD_ONLY: ReadonlySet<string> = new Set(['id']);
