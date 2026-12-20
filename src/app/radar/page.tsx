import type { Metadata } from 'next';
import { RadarView } from '@/components/radar/RadarView';
import { es } from '@/lib/i18n/es';

export const metadata: Metadata = { title: es.nav.radarTitle };

/** Vista Radar (spec cert-radar, Requirement 3.1). */
export default function RadarPage() {
  return <RadarView />;
}
