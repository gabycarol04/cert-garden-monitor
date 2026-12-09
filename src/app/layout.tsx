import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { es } from '@/lib/i18n/es';
import { THEME_KEY } from '@/lib/storage/local-store';
import './globals.css';

export const metadata: Metadata = {
  title: { default: es.appName, template: `%s · ${es.appName}` },
  description: 'Vigila los certificados HTTPS de tus dominios como si fueran un jardín.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
};

/**
 * Se ejecuta antes de pintar la página: aplica el modo guardado o, si no hay, el del sistema.
 * Así no hay parpadeo del otro modo al cargar (Requirement 12.1 y 12.3).
 */
const themeScript = `(function(){try{var v=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_KEY)})||'null');var d=v==='dark'||(v!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light'}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: el script de modo cambia la clase de <html> antes de que React cargue.
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-stone-50 text-stone-900 antialiased dark:bg-stone-950 dark:text-stone-100">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
