import { BookOpen, Flower2, ListPlus, Radar, Table2, type LucideIcon } from 'lucide-react';
import type { Dictionary } from '@/lib/i18n';

export interface ViewEntry {
  href: string;
  /** Clave del nombre en el diccionario (t.nav). */
  labelKey: keyof Pick<Dictionary['nav'], 'garden' | 'list' | 'domains' | 'radar' | 'guide'>;
  /** Título de la barra superior, si es distinto del nombre del menú (cert-radar, Requirement 3.1). */
  titleKey?: keyof Pick<Dictionary['nav'], 'radarTitle'>;
  /**
   * La barra superior no muestra la última revisión ni "Revisar ahora", que son del jardín (cert-radar,
   * Requirement 13.6; Requirement 8.4 del MVP).
   */
  hideGardenStatus?: boolean;
  icon: LucideIcon;
}

/**
 * Opciones del menú (Requirement 3.6). Para agregar una vista nueva, como "Radar" en la
 * Fase 2 (cert-radar), se agrega una entrada aquí, su texto en los diccionarios y su página en src/app/<ruta>/page.tsx.
 */
export const VIEWS: readonly ViewEntry[] = [
  { href: '/jardin', labelKey: 'garden', icon: Flower2 },
  { href: '/lista', labelKey: 'list', icon: Table2 },
  { href: '/dominios', labelKey: 'domains', icon: ListPlus },
  { href: '/radar', labelKey: 'radar', titleKey: 'radarTitle', hideGardenStatus: true, icon: Radar },
  { href: '/guia', labelKey: 'guide', icon: BookOpen },
];
