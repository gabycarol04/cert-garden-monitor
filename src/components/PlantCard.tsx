'use client';

import { Skull } from 'lucide-react';
import { cardCaption, loadingCaption, type CardCaption } from '@/lib/client/format';
import type { CertResult, HealthStatus } from '@/types/cert';
import { DomainName } from './DomainName';
import { useI18n } from './I18nProvider';
import { PlantArt } from './plants/PlantArt';

type CardStatus = HealthStatus | 'LOADING';

const CARD: Record<CardStatus, string> = {
  HEALTHY: 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900',
  WILTING: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  DRY: 'border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800',
  // Borde rojo de peligro (mismo grosor que las demás, reforzado con un anillo, para no cambiar la altura). Fondo claro en modo claro; en modo oscuro, un malva medio que da
  // 3.1:1 contra el tallo (#3b1f3a) y 4.6:1 contra el texto blanco (Requirement 6.5 y 15.3).
  ROTTEN:
    'border-red-600 bg-red-50 ring-4 ring-red-600/25 dark:bg-[#9a6672] dark:text-white dark:ring-red-600/40',
  ERROR: 'border-dashed border-orange-500 bg-white dark:bg-stone-900',
  LOADING: 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900',
};

const TEXT: Record<CardStatus, string> = {
  HEALTHY: 'text-emerald-700 dark:text-emerald-400',
  WILTING: 'text-amber-800 dark:text-amber-300',
  DRY: 'text-stone-600 dark:text-stone-300',
  ROTTEN: 'text-red-700 dark:text-white',
  ERROR: 'text-orange-800 dark:text-orange-300',
  LOADING: 'text-stone-500 dark:text-stone-400',
};

const cardBase =
  'relative flex h-full w-full flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center transition-shadow';

/**
 * Estructura común de todas las tarjetas (Requirement 15.2 y 15.7): dibujo de alto fijo,
 * nombre con dos líneas reservadas y dos líneas de texto sin íconos.
 */
function CardBody({ status, domain, text }: { status: CardStatus; domain: string; text: CardCaption }) {
  return (
    <>
      {status === 'ROTTEN' && (
        // La calavera distingue Podrida sin depender del color (Requirement 6.6). No está en la zona de texto.
        <Skull className="absolute top-2 right-2 size-5 text-red-600 dark:text-red-950" aria-hidden="true" />
      )}
      {/* La key por estado vuelve a montar el dibujo para animar el cambio (Requirement 6.11). */}
      <span key={status} className={`block shrink-0 ${status === 'LOADING' ? '' : 'plant-enter'}`}>
        <PlantArt status={status} />
      </span>
      <div data-testid="card-text" className="flex w-full flex-col items-center gap-0.5">
        <DomainName
          domain={domain}
          title={domain}
          className="line-clamp-2 min-h-10 w-full text-sm leading-5 font-semibold"
        />
        <span className={`w-full truncate text-xs leading-4 ${TEXT[status]}`}>{text.caption}</span>
        <span className={`w-full truncate text-sm leading-5 font-semibold ${TEXT[status]}`}>{text.value}</span>
      </div>
    </>
  );
}

interface Props {
  result: CertResult;
  selected?: boolean;
  /** Si se pasa, la tarjeta es un botón que abre el detalle. */
  onSelect?: () => void;
}

/** Tarjeta de una planta con su dominio y su texto de dos líneas (Requirement 6.1 a 6.7 y 15). */
export function PlantCard({ result: r, selected = false, onSelect }: Props) {
  const { t } = useI18n();
  const text = cardCaption(r, t);
  const body = <CardBody status={r.status} domain={r.domain} text={text} />;
  const className = `${cardBase} ${CARD[r.status]}`;

  if (!onSelect) return <div className={className}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${r.domain}: ${t.status[r.status]}, ${text.caption} ${text.value}. ${t.garden.seeDetail}`}
      aria-pressed={selected}
      className={`${className} cursor-pointer hover:shadow-md ${selected ? 'outline-2 outline-emerald-600' : ''}`}
    >
      {body}
    </button>
  );
}

/** Tarjeta mientras se revisa el dominio, con la misma estructura y altura (Requirement 6.12 y 15.2). */
export function LoadingCard({ domain }: { domain: string }) {
  const { t } = useI18n();
  return (
    <div className={`${cardBase} ${CARD.LOADING}`}>
      <CardBody status="LOADING" domain={domain} text={loadingCaption(t)} />
    </div>
  );
}
