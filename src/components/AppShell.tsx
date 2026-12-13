'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { VIEWS } from '@/lib/client/views';
import { sidebarStore } from '@/lib/storage/local-store';
import { GardenProvider } from './GardenProvider';
import { I18nProvider, useI18n } from './I18nProvider';
import { DesktopSidebar, MobileSidebar } from './Sidebar';
import { TopBar } from './TopBar';

/**
 * Estructura común a todas las vistas. Se mantiene montada al cambiar de vista, así que
 * los datos de la última revisión se conservan sin volver a consultar (Requirement 3.5).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <GardenProvider>
        <Shell>{children}</Shell>
      </GardenProvider>
    </I18nProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(sidebarStore.subscribe, sidebarStore.get, sidebarStore.getServer);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  // Título de la pestaña en el idioma elegido (Requirement 13.2).
  const view = VIEWS.find((v) => v.href === pathname);
  const title = view ? `${t.nav[view.titleKey ?? view.labelKey]} · ${t.appName}` : t.appName;
  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <>
      <a
        href="#contenido"
        className="sr-only z-50 rounded bg-white px-3 py-2 text-stone-900 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 print:hidden"
      >
        {t.skipToContent}
      </a>
      {/* print:hidden: al imprimir el reporte PDF no se muestran el menú ni los botones (Requirement 16.5). */}
      <div className="flex min-h-dvh print:hidden">
        <DesktopSidebar collapsed={collapsed} onToggle={() => sidebarStore.set(!collapsed)} />
        <MobileSidebar open={mobileOpen} onClose={closeMobile} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onOpenMenu={() => setMobileOpen(true)} />
          <main id="contenido" tabIndex={-1} className="flex-1 p-4 outline-none md:p-6">
            {children}
          </main>
        </div>
      </div>
    </>
  );
}
