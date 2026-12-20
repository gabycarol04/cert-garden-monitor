import { Fragment } from 'react';
import { NEUTRAL_DOT } from '@/lib/radar-shared/neutralize';

interface Props {
  domain: string;
  className?: string;
  /** Texto al pasar el cursor; útil cuando el nombre se corta con "…". */
  title?: string;
  /**
   * El dominio ya viene neutralizado con `[.]` (cert-radar, Requirement 13.4): `[.]` se trata como
   * un solo bloque que nunca se corta por dentro, y se puede cortar después de él.
   */
  neutralized?: boolean;
}

/** Nombre de dominio que, si no cabe, se corta después de un punto y no en medio de una palabra (Requirement 15.4). */
export function DomainName({ domain, className = '', title, neutralized = false }: Props) {
  if (neutralized) {
    // Separa por `[.]` y por `.`, conservando cuál era cada separador.
    const parts = domain.split(/(\[\.\]|\.)/);
    return (
      <span title={title} className={`[overflow-wrap:anywhere] ${className}`}>
        {parts.map((part, i) =>
          part === NEUTRAL_DOT ? (
            <Fragment key={i}>
              <span className="inline-block whitespace-nowrap">{NEUTRAL_DOT}</span>
              <wbr />
            </Fragment>
          ) : part === '.' ? (
            <Fragment key={i}>
              .<wbr />
            </Fragment>
          ) : (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
      </span>
    );
  }
  const parts = domain.split('.');
  return (
    <span title={title} className={`[overflow-wrap:anywhere] ${className}`}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && (
            <>
              .<wbr />
            </>
          )}
        </Fragment>
      ))}
    </span>
  );
}
