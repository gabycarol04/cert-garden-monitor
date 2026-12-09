'use client';

import { useMemo, useState } from 'react';
import { statusRank } from '@/lib/health/classify';
import { CertDetail } from './CertDetail';
import { ExampleNotice } from './ExampleNotice';
import { useGarden } from './GardenProvider';
import { useI18n } from './I18nProvider';
import { Legend } from './Legend';
import { LoadingCard, PlantCard } from './PlantCard';

export function GardenView() {
  const { t } = useI18n();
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
      <ul aria-label={t.garden.label} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 md:gap-4">
        {ordered.map((domain) => {
          const r = results[domain];
          if (!r || pending.has(domain)) {
            return (
              <li key={domain} aria-busy="true" data-status="LOADING">
                <LoadingCard domain={domain} />
              </li>
            );
          }
          return (
            <li key={domain} data-status={r.status}>
              <PlantCard result={r} selected={selected === domain} onSelect={() => setSelected(domain)} />
            </li>
          );
        })}
      </ul>
      {selectedResult && <CertDetail result={selectedResult} onClose={() => setSelected(null)} />}
      <Legend />
    </div>
  );
}
