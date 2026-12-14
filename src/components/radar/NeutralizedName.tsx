import { neutralize } from '@/lib/radar-shared/neutralize';
import { DomainName } from '../DomainName';

/**
 * Dominio neutralizado (cert-radar, Requirements 4.9 y 10.2): `paypa1-login[.]com`, como texto y sin
 * enlace. Se corta después de `[.]` y nunca dentro (Requirement 13.4).
 */
export function NeutralizedName({ domain, className }: { domain: string; className?: string }) {
  return <DomainName domain={neutralize(domain)} neutralized className={className} />;
}
