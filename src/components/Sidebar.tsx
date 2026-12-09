'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsLeft, ChevronsRight, Sprout, X } from 'lucide-react';
import { useEffect, useRef, type Ref } from 'react';
import { VIEWS } from '@/lib/client/views';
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
  return (
    <ul className="flex flex-1 flex-col gap-1">
      {VIEWS.map(({ href, labelKey, icon: Icon }, i) => {
        const active = pathname === href;
        const label = t.nav[labelKey];
        return (
          <li key={href}>
            <Link
              ref={i === 0 ? firstLinkRef : undefined}
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              aria-label={collapsed ? label : undefined}
              className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 whitespace-nowrap transition-colors ${
                collapsed ? 'justify-center' : ''
              } ${active ? 'bg-emerald-600 font-semibold text-white' : 'hover:bg-white/10'}`}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              {collapsed ? <Tooltip>{label}</Tooltip> : <span>{label}</span>}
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
