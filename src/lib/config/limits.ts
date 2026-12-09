/**
 * Límites del sistema (Requirement 4.15). Este es el único lugar donde se definen: la interfaz,
 * la API y el comando de terminal los leen de aquí. No dependen de Next.js ni del navegador.
 */

/** Máximo de dominios que se pueden guardar en Mi lista (Requirement 4.8). */
export const LIST_DOMAIN_LIMIT = 50;

/** Máximo de dominios que la API acepta en una sola petición (Requirement 9.2). */
export const REQUEST_DOMAIN_LIMIT = 50;
