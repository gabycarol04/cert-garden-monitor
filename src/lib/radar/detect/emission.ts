import { EXAMPLE_DOMAINS, parseTarget } from '@/lib/domains/parse';

/**
 * Emisiones inesperadas (cert-radar, Requirements 8.1 y 8.7; sección "Paso 2" del diseño).
 *
 * El conjunto vigilado de una sesión es Mi lista, o la Lista de ejemplo si Mi lista está vacía,
 * siempre sin el puerto. Un dominio del Evento coincide si es igual a un dominio vigilado o es un
 * subdominio suyo; un comodín `*.ejemplo.com` cuenta como subdominio de `ejemplo.com`.
 *
 * Lógica pura: no depende de Next.js ni del navegador.
 */

/** El dominio del Evento que coincidió y el dominio vigilado al que corresponde. */
export interface EmissionMatch {
  matched: string;
  watched: string;
}

/**
 * Los hosts vigilados, sin puerto y sin repetir. `myDomains` ya viene validado por el servidor
 * (Requirement 10.10); un valor que no se pueda leer se ignora.
 */
export function watchedHosts(myDomains: readonly string[]): ReadonlySet<string> {
  const source = myDomains.length > 0 ? myDomains : EXAMPLE_DOMAINS;
  const hosts = new Set<string>();
  for (const domain of source) {
    const target = parseTarget(domain);
    if (target) hosts.add(target.host);
  }
  return hosts;
}

/** Normaliza un dominio del Evento: minúsculas, sin `*.` ni punto final. */
const normalize = (domain: string) => domain.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');

/**
 * El primer dominio del Evento que es un dominio vigilado o un subdominio suyo, o null.
 * Recorre los sufijos de cada dominio (`a.b.github.com` → `b.github.com` → `github.com` → `com`),
 * así que el costo depende de las etiquetas del dominio y no del tamaño de Mi lista.
 */
export function findEmission(domains: readonly string[], watched: ReadonlySet<string>): EmissionMatch | null {
  if (watched.size === 0) return null;
  for (const raw of domains) {
    const domain = normalize(raw);
    let suffix = domain;
    for (;;) {
      if (watched.has(suffix)) return { matched: domain, watched: suffix };
      const dot = suffix.indexOf('.');
      if (dot < 0) break;
      suffix = suffix.slice(dot + 1);
    }
  }
  return null;
}
