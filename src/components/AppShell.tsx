'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { es } from '@/lib/i18n/es';
import { sidebarStore } from '@/lib/storage/local-store';
import { GardenProvider } from './GardenProvider';
import { DesktopSidebar, MobileSidebar } from './Sidebar';
import { TopBar } from './TopBar';

/**
 * Estructura común a todas las vistas. Se mantiene montada al cambiar de vista, así que
 * los datos de la última revisión se conservan sin volver a consultar (Requirement 3.5).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const collapsed = useSyncExternalStore(sidebarStore.subscribe, sidebarStore.get, sidebarStore.getServer);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <GardenProvider>
      <a
        href="#contenido"
        className="sr-only z-50 rounded bg-white px-3 py-2 text-stone-900 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {es.skipToContent}
      </a>
      <div className="flex min-h-dvh">
        <DesktopSidebar collapsed={collapsed} onToggle={() => sidebarStore.set(!collapsed)} />
        <MobileSidebar open={mobileOpen} onClose={closeMobile} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onOpenMenu={() => setMobileOpen(true)} />
          <main id="contenido" tabIndex={-1} className="flex-1 p-4 outline-none md:p-6">
            {children}
          </main>
        </div>
      </div>
    </GardenProvider>
  );
}
