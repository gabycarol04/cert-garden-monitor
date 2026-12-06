import { Flower2, ListPlus, Table2, type LucideIcon } from 'lucide-react';
import { es } from '@/lib/i18n/es';

export interface ViewEntry {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Opciones del menú (Requirement 3.6). Para agregar una vista nueva, como "Radar" en la
 * Fase 2, se agrega una entrada aquí y su página en src/app/<ruta>/page.tsx.
 */
export const VIEWS: readonly ViewEntry[] = [
  { href: '/jardin', label: es.nav.garden, icon: Flower2 },
  { href: '/lista', label: es.nav.list, icon: Table2 },
  { href: '/dominios', label: es.nav.domains, icon: ListPlus },
];
