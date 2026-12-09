import type { Metadata } from 'next';
import { GuideView } from '@/components/GuideView';
import { es } from '@/lib/i18n/es';

export const metadata: Metadata = { title: es.nav.guide };

export default function GuidePage() {
  return <GuideView />;
}
