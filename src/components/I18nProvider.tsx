'use client';

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { dictionaries, type Dictionary, type Locale } from '@/lib/i18n';
import { localeStore } from '@/lib/storage/local-store';

interface I18nState {
  locale: Locale;
  t: Dictionary;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nState | null>(null);

/** Idioma de la interfaz (Requirement 13). Cambiarlo no vuelve a revisar los certificados. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(localeStore.subscribe, localeStore.get, localeStore.getServer);

  // Requirement 13.5: idioma declarado de la página.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nState>(
    () => ({ locale, t: dictionaries[locale], setLocale: (l) => localeStore.set(l) }),
    [locale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nState {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n debe usarse dentro de I18nProvider');
  return ctx;
}
