'use client';

import { AlertTriangle, Skull } from 'lucide-react';
import { useMemo, useState } from 'react';
import { daysLabel } from '@/lib/client/format';
import { statusRank } from '@/lib/health/classify';
import { es } from '@/lib/i18n/es';
import type { HealthStatus } from '@/types/cert';
import { CertDetail } from './CertDetail';
import { ExampleNotice } from './ExampleNotice';
import { useGarden } from './GardenProvider';
import { Legend } from './Legend';
import { PlantArt } from './plants/PlantArt';

const CARD: Record<HealthStatus, string> = {
  HEALTHY: 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900',
  WILTING: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  DRY: 'border-stone-300 bg-stone-100 dark:border-stone-700 dark:bg-stone-800',
  // Borde rojo de peligro (Requirement 6.5)
  ROTTEN: 'border-red-600 border-[3px] bg-stone-900 text-red-50 ring-4 ring-red-600/20 dark:bg-black',
  ERROR: 'border-dashed border-orange-500 bg-white dark:bg-stone-900',
};

const DAYS_TEXT: Record<HealthStatus, string> = {
  HEALTHY: 'text-emerald-700 dark:text-emerald-400',
  WILTING: 'text-amber-800 dark:text-amber-300',
  DRY: 'text-stone-600 dark:text-stone-300',
  ROTTEN: 'font-bold text-red-300',
  ERROR: 'text-orange-800 dark:text-orange-300',
};

const cardBase =
  'relative flex h-full w-full flex-col items-center gap-1 rounded-2xl border-2 p-3 text-center transition-shadow';

export function GardenView() {
  const { domains, results, pending, isExample } = useGarden();
  const [selected, setSelected] = useState<string | null>(null);

  // Requirement 6.9: de la más urgente a la más sana. Los que aún no tienen resultado van al final.
  const ordered = useMemo(
    () =>
      [...domains].sort((a, b) => {
        const ra = results[a] ? statusRank(results[a].status) : 99;
        const rb = results[b] ? statusRank(results[b].status) : 99;
        return ra - rb || a.localeCompare(b);
      }),
    [domains, results],
  );

  const selectedResult = selected ? results[selected] : undefined;

  return (
    <div className="flex flex-col gap-6">
      {isExample && <ExampleNotice />}
      <ul aria-label={es.garden.label} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 md:gap-4">
        {ordered.map((domain) => {
          const r = results[domain];
          if (!r || pending.has(domain)) {
            return (
              <li key={domain} aria-busy="true" data-status="LOADING">
                <div className={`${cardBase} border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900`}>
                  <PlantArt status="LOADING" />
                  <span className="font-semibold break-all">{domain}</span>
                  <span className="text-sm text-stone-500">{es.garden.loading}</span>
                </div>
              </li>
            );
          }
          return (
            <li key={domain} data-status={r.status}>
              <button
                type="button"
                onClick={() => setSelected(domain)}
                aria-label={`${domain}: ${es.status[r.status]}, ${daysLabel(r)}. ${es.garden.seeDetail}`}
                aria-pressed={selected === domain}
                className={`${cardBase} ${CARD[r.status]} cursor-pointer hover:shadow-md ${
                  selected === domain ? 'outline-2 outline-emerald-600' : ''
                }`}
              >
                {r.status === 'ROTTEN' && (
                  <Skull className="absolute top-2 right-2 size-5 text-red-400" aria-hidden="true" />
                )}
                {/* La key por estado vuelve a montar el dibujo para animar el cambio (Requirement 6.11). */}
                <span key={r.status} className="plant-enter block">
                  <PlantArt status={r.status} />
                </span>
                <span className="font-semibold break-all">{domain}</span>
                <span className={`inline-flex items-center gap-1 text-sm ${DAYS_TEXT[r.status]}`}>
                  {r.status === 'ERROR' && <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />}
                  {daysLabel(r)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {selectedResult && <CertDetail result={selectedResult} onClose={() => setSelected(null)} />}
      <Legend />
    </div>
  );
}
