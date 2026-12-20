import { domainToUnicode } from 'node:url';

/**
 * Nombre que se muestra de una maleza imitadora (cert-radar, Requirement 4.12): cada etiqueta en
 * punycode (`xn--`) se traduce a sus letras originales, para que el usuario vea cómo se leería el
 * dominio, por ejemplo `gоogle.example` con una "о" cirílica. Las demás etiquetas quedan igual.
 * Una etiqueta `xn--` que no se puede traducir se muestra tal cual.
 *
 * Solo corre en el servidor: el navegador no trae `domainToUnicode`.
 */
export function toDisplayDomain(domain: string): string {
  if (!domain.includes('xn--')) return domain;
  return domain
    .split('.')
    .map((label) => {
      if (!label.startsWith('xn--')) return label;
      const unicode = domainToUnicode(label);
      return unicode && unicode !== label ? unicode : label;
    })
    .join('.');
}
