import type { Metadata } from 'next';
import { GardenView } from '@/components/GardenView';
import { es } from '@/lib/i18n/es';

export const metadata: Metadata = { title: es.nav.garden };

export default function GardenPage() {
  return <GardenView />;
}
