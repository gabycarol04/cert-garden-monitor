'use client';

import { LOCALES } from '@/lib/i18n';
import { useI18n } from './I18nProvider';

/** Selector de idioma con el estilo de los botones de la barra (Requirement 13.2 y 15.6). */
export function LanguageSelect() {
  const { locale, t, setLocale } = useI18n();
  return (
    <div
      role="group"
      aria-label={t.language.label}
      className="inline-flex rounded-lg border border-stone-300 p-0.5 dark:border-stone-700"
    >
      {LOCALES.map((l) => {
        const active = l === locale;
        return (
          <button
            key={l}
            type="button"
            lang={l}
            onClick={() => setLocale(l)}
            aria-pressed={active}
            aria-label={t.language[l]}
            title={t.language[l]}
            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold tracking-wide uppercase transition-colors ${
              active
                ? 'bg-emerald-700 text-white'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
            }`}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}
