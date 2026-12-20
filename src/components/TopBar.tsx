'use client';

import { usePathname } from 'next/navigation';
import { Menu, RefreshCw } from 'lucide-react';
import { VIEWS } from '@/lib/client/views';
import { formatDateTime } from '@/lib/client/format';
import { useGarden } from './GardenProvider';
import { useI18n } from './I18nProvider';
import { LanguageSelect } from './LanguageSelect';
import { ThemeToggle } from './ThemeToggle';

export function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const { lastCheckedAt, pending, checkNow, apiError } = useGarden();
  const busy = pending.size > 0;
  const view = VIEWS.find((v) => v.href === pathname);

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-stone-200 bg-white px-4 py-3 md:px-6 dark:border-stone-800 dark:bg-stone-900">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t.nav.open}
          aria-controls="menu-movil"
          className="rounded-lg border border-stone-300 p-2 md:hidden dark:border-stone-700"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <h1 className="text-xl font-semibold">{view ? t.nav[view.titleKey ?? view.labelKey] : ''}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {/* Requirement 8.4: solo en las vistas del jardín; el Radar no la muestra (cert-radar, Requirement 13.6). */}
        {!view?.hideGardenStatus && (
          <>
        <span className="text-sm text-stone-600 dark:text-stone-400" aria-live="polite" data-testid="last-check">
          {t.topBar.lastCheck}{' '}
          {lastCheckedAt ? formatDateTime(lastCheckedAt, t.locale) : busy ? t.topBar.checking : t.topBar.never}
        </span>
        <button
          type="button"
          onClick={checkNow}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`size-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
          {busy ? t.topBar.checking : t.topBar.checkNow}
        </button>
          </>
        )}
        <LanguageSelect />
        <ThemeToggle />
      </div>
      {apiError && (
        <p role="alert" className="basis-full text-sm text-red-700 dark:text-red-400">
          {apiError.status === null ? t.api.unreachable : t.api.failed(apiError.status)}
        </p>
      )}
    </header>
  );
}
