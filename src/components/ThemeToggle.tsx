'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { themeStore, type Theme } from '@/lib/storage/local-store';
import { useI18n } from './I18nProvider';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

const isDarkNow = () => document.documentElement.classList.contains('dark');

/** Botón de modo claro u oscuro (Requirement 12). */
export function ThemeToggle() {
  const { t } = useI18n();
  // La clase "dark" del <html> la pone el script de layout.tsx antes de pintar, así no hay parpadeo.
  const dark = useSyncExternalStore(themeStore.subscribe, isDarkNow, () => false);

  // Mientras el usuario no elija, se sigue el modo del sistema (Requirement 12.1).
  useEffect(() => {
    const mql = window.matchMedia(DARK_QUERY);
    const onChange = () => {
      if (themeStore.get() === null) {
        applyTheme(mql.matches ? 'dark' : 'light');
        themeStore.set(null);
      }
    };
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const toggle = () => {
    const next: Theme = isDarkNow() ? 'light' : 'dark';
    applyTheme(next);
    themeStore.set(next);
  };

  const label = dark ? t.theme.toLight : t.theme.toDark;
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      data-theme={dark ? 'dark' : 'light'}
      className="rounded-lg border border-stone-300 p-2 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
