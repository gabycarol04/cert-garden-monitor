'use client';
import { useId, type ReactNode } from 'react';

/**
 * Un término de la metáfora del jardín con su significado técnico en un tooltip, que aparece al
 * pasar el cursor y con el foco del teclado (cert-radar, Requirement 15.3).
 */
export function MetaphorTerm({ children, help }: { children: ReactNode; help: string }) {
  const id = useId();
  return (
    <span className="group relative inline-block">
      <span
        tabIndex={0}
        aria-describedby={id}
        className="cursor-help rounded-sm underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
      >
        {children}
      </span>
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none invisible absolute bottom-full left-0 z-40 mb-2 w-64 max-w-[80vw] rounded-md bg-stone-900 px-3 py-2 text-sm font-normal text-white opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 dark:bg-stone-700"
      >
        {help}
      </span>
    </span>
  );
}
