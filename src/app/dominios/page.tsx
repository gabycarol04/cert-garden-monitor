import type { Metadata } from 'next';
import { DomainsView } from '@/components/DomainsView';
import { es } from '@/lib/i18n/es';

export const metadata: Metadata = { title: es.nav.domains };

export default function DomainsPage() {
  return <DomainsView />;
}
