import Link from 'next/link';
import { es } from '@/lib/i18n/es';

/** Invitación a agregar dominios propios cuando se muestra la Lista de ejemplo (Requirement 4.10). */
export function ExampleNotice() {
  return (
    <p className="mb-4 rounded-xl border border-lime-300 bg-lime-50 px-4 py-3 text-sm dark:border-lime-800 dark:bg-lime-950/60">
      {es.garden.exampleNotice}{' '}
      <Link href="/dominios" className="font-semibold text-emerald-800 underline dark:text-emerald-300">
        {es.garden.exampleCta}
      </Link>{' '}
      {es.garden.exampleSuffix}
    </p>
  );
}
