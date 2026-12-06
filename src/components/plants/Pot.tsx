import type { ReactNode } from 'react';

/** Maceta común a todas las plantas. */
export function Pot() {
  return (
    <g>
      <rect x="22" y="86" width="56" height="8" rx="2" fill="#9a4a24" />
      <path d="M26 94 H74 L68 118 H32 Z" fill="#c2693a" />
      <path d="M30 99 H70" stroke="#9a4a24" strokeWidth="2" />
    </g>
  );
}

/** Lienzo SVG común. Por defecto mide w-24; se puede cambiar con className. */
export function PlantSvg({ children, className = 'w-24' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 100 120" className={`h-auto ${className}`} aria-hidden="true" focusable="false">
      {children}
      <Pot />
    </svg>
  );
}
