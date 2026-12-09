import { Fragment } from 'react';

interface Props {
  domain: string;
  className?: string;
  /** Texto al pasar el cursor; útil cuando el nombre se corta con "…". */
  title?: string;
}

/** Nombre de dominio que, si no cabe, se corta después de un punto y no en medio de una palabra (Requirement 15.4). */
export function DomainName({ domain, className = '', title }: Props) {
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
