import { Fragment } from 'react';

/** Nombre de dominio que, si no cabe, se corta después de un punto y no en medio de una palabra (Requirement 15.4). */
export function DomainName({ domain, className = '' }: { domain: string; className?: string }) {
  const parts = domain.split('.');
  return (
    <span className={`[overflow-wrap:anywhere] ${className}`}>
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
