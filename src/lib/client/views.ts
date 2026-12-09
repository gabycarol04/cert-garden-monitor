import { BookOpen, Flower2, ListPlus, Table2, type LucideIcon } from 'lucide-react';
import type { Dictionary } from '@/lib/i18n';

export interface ViewEntry {
  href: string;
  /** Clave del nombre en el diccionario (t.nav). */
  labelKey: keyof Pick<Dictionary['nav'], 'garden' | 'list' | 'domains' | 'guide'>;
  icon: LucideIcon;
}

/**
 * Opciones del menú (Requirement 3.6). Para agregar una vista nueva, como "Radar" en la
 * Fase 2, se agrega una entrada aquí, su texto en los diccionarios y su página en src/app/<ruta>/page.tsx.
 */
export const VIEWS: readonly ViewEntry[] = [
  { href: '/jardin', labelKey: 'garden', icon: Flower2 },
  { href: '/lista', labelKey: 'list', icon: Table2 },
  { href: '/dominios', labelKey: 'domains', icon: ListPlus },
  { href: '/guia', labelKey: 'guide', icon: BookOpen },
];
