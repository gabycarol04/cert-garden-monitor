import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { es } from '@/lib/i18n/es';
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className="bg-stone-50 text-stone-900 antialiased dark:bg-stone-950 dark:text-stone-100">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
