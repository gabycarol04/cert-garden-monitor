'use client';

import Link from 'next/link';
import { useI18n } from './I18nProvider';

const linkClass = 'font-semibold text-emerald-800 underline dark:text-emerald-300';

/** Invitación a agregar dominios propios y enlace a la guía (Requirement 4.10 y 14.5). */
export function ExampleNotice() {
  const { t } = useI18n();
  return (
    <p className="mb-4 rounded-xl border border-lime-300 bg-lime-50 px-4 py-3 text-sm dark:border-lime-800 dark:bg-lime-950/60">
      {t.garden.exampleNotice}{' '}
      <Link href="/dominios" className={linkClass}>
        {t.garden.exampleCta}
      </Link>{' '}
      {t.garden.exampleSuffix}{' '}
      <Link href="/guia" className={linkClass}>
        {t.garden.guideCta}
      </Link>
      .
    </p>
  );
}
