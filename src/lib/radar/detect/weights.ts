/**
 * Pesos de las señales de sospecha (cert-radar, Requirement 7.2; sección "Pesos congelados" del diseño).
 *
 * CONGELADOS: no se cambian sin la aprobación explícita de la dueña del proyecto (Requirement 12.16),
 * aunque una prueba falle. Un cambio aprobado se hace solo aquí y se anota en el diseño con la fecha.
 *
 * Último cambio aprobado: 2026-12-13. El error tipográfico pasó a un solo peso de 60 (antes 70 y 60),
 * la marca pegada usa el peso completo si hay una palabra de engaño, y se agregaron online, auth y portal.
 */
export const WEIGHTS = {
  /** (a) La marca es una etiqueta o una palabra separada por guiones, o hay una palabra de engaño. */
  containedFull: 50,
  /** (a) La marca solo aparece pegada a otra palabra y el dominio no tiene ninguna palabra de engaño. */
  containedPartial: 40,
  /** (b) Caracteres parecidos. */
  substitution: 75,
  /** (c) Error tipográfico. Por debajo del umbral por defecto: solo no marca un dominio. */
  typo: 60,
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

/** (e) Las 26 palabras de engaño, en español y en inglés (Requirements 7.2e y 13.2). */
export const DECEPTION_WORDS: readonly string[] = [
  'login', 'secure', 'seguro', 'verify', 'verificar', 'account', 'cuenta', 'update', 'soporte', 'support', 'wallet', 'pago',
  'billing', 'gift', 'gifts', 'regalo', 'deals', 'promo', 'premio', 'prime', 'id', 'reembolso', 'refund', 'online', 'auth',
  'portal',
];

/**
 * Raíz con que se busca cada palabra de engaño, para reconocer otras formas: `verif` encuentra
 * verify, verified, verificar y verificacion; `secur`, secure y security; `segur`, seguro y seguridad.
 * Las palabras sin raíz se buscan tal cual, y así también encuentran su plural (regalos, cuentas, pagos).
 */
export const DECEPTION_STEMS: Readonly<Record<string, string>> = {
  verify: 'verif',
  verificar: 'verif',
  secure: 'secur',
  seguro: 'segur',
  update: 'updat',
  deals: 'deal',
  gifts: 'gift',
};

/** `id` solo cuenta como etiqueta completa o palabra separada por guiones (Requirement 7.2e). */
export const WHOLE_WORD_ONLY: ReadonlySet<string> = new Set(['id']);
