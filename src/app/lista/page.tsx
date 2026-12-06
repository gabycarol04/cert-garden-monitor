import type { Metadata } from 'next';
import { ListView } from '@/components/ListView';
import { es } from '@/lib/i18n/es';

export const metadata: Metadata = { title: es.nav.list };

export default function ListPage() {
  return <ListView />;
}
