'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsLeft, ChevronsRight, Sprout, X } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore, type Ref } from 'react';
import { unreviewedCount } from '@/lib/client/radar-emissions';
import { VIEWS } from '@/lib/client/views';
import { emissionsStore } from '@/lib/storage/radar-store';
import { useI18n } from './I18nProvider';

/** Tooltip que aparece a la derecha al pasar el cursor o el foco (Requirement 2.3 y 2.9). */
function Tooltip({ children }: { children: string }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none invisible absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 rounded-md bg-stone-900 px-2.5 py-1 text-sm whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100 dark:bg-stone-700"
    >
      {children}
    </span>
  );
}

interface NavListProps {
  collapsed: boolean;
  onNavigate?: () => void;
  firstLinkRef?: Ref<HTMLAnchorElement>;
}

function NavList({ collapsed, onNavigate, firstLinkRef }: NavListProps) {
  const pathname = usePathname();
  const { t } = useI18n();
  // Brotes en tu terreno sin revisar, visibles desde cualquier vista (cert-radar, Requirement 8.6).
  const emissions = useSyncExternalStore(emissionsStore.subscribe, emissionsStore.get, emissionsStore.getServer);
  const pending = unreviewedCount(emissions);
  return (
    <ul className="flex flex-1 flex-col gap-1">
      {VIEWS.map(({ href, labelKey, icon: Icon }, i) => {
        const active = pathname === href;
        const label = t.nav[labelKey];
        const badge = href === '/radar' && pending > 0 ? pending : 0;
        const name = badge > 0 ? `${label}, ${t.nav.radarUnreviewed(badge)}` : label;
        return (
          <li key={href}>
            <Link
              ref={i === 0 ? firstLinkRef : undefined}
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              aria-label={collapsed || badge > 0 ? name : undefined}
              className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 whitespace-nowrap transition-colors ${
                collapsed ? 'justify-center' : ''
              } ${active ? 'bg-emerald-600 font-semibold text-white' : 'hover:bg-white/10'}`}
            >
              <span className="relative shrink-0">
                <Icon className="size-5" aria-hidden="true" />
                {badge > 0 && collapsed && (
                  <span
                    aria-hidden="true"
                    data-testid="radar-badge"
                    className="absolute -top-2 -right-2.5 min-w-5 rounded-full bg-sky-300 px-1 text-center text-xs leading-5 font-bold text-sky-950"
                  >
                    {badge}
                  </span>
                )}
              </span>
              {collapsed ? <Tooltip>{name}</Tooltip> : <span>{label}</span>}
              {badge > 0 && !collapsed && (
                <span aria-hidden="true" data-testid="radar-badge" className="ml-auto min-w-6 rounded-full bg-sky-300 px-2 text-center text-sm leading-6 font-bold text-sky-950">
                  {badge}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <Sprout className="size-6 shrink-0 text-emerald-300" aria-hidden="true" />
      {!collapsed && <span className="font-bold whitespace-nowrap">Cert Garden</span>}
    </div>
  );
}

const panelClass = 'flex-col gap-2 bg-emerald-950 p-2 text-emerald-50';

/** Menú de escritorio, 768 px o más (Requirement 2.1 a 2.5, 2.9 y 2.10). */
export function DesktopSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const Chevron = collapsed ? ChevronsRight : ChevronsLeft;
  const label = collapsed ? t.nav.expand : t.nav.collapse;
  return (
    <nav
      id="menu-principal"
      aria-label={t.nav.label}
      data-collapsed={collapsed}
      className={`${panelClass} sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-200 md:flex ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* El botón va arriba, junto al nombre, para que nada lo tape abajo. */}
      <div className={collapsed ? 'flex flex-col items-center gap-1' : 'flex items-center justify-between'}>
        <Brand collapsed={collapsed} />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-controls="menu-principal"
          aria-label={label}
          className="group relative rounded-lg p-2 hover:bg-white/10"
        >
          <Chevron className="size-5" aria-hidden="true" />
          <Tooltip>{label}</Tooltip>
        </button>
      </div>
      <NavList collapsed={collapsed} />
    </nav>
  );
}

/** Menú móvil, menos de 768 px: panel superpuesto (Requirement 2.6). */
export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const firstLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    firstLink.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <nav
        id="menu-movil"
        aria-label={t.nav.label}
        className={`${panelClass} absolute inset-y-0 left-0 flex w-64 max-w-[80vw] shadow-2xl`}
      >
        <div className="flex items-center justify-between">
          <Brand collapsed={false} />
          <button type="button" onClick={onClose} aria-label={t.nav.close} className="rounded-lg p-2 hover:bg-white/10">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <NavList collapsed={false} onNavigate={onClose} firstLinkRef={firstLink} />
      </nav>
    </div>
  );
}
