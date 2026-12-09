'use client';

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { daysLabel, formatDate } from '@/lib/client/format';
import { statusRank } from '@/lib/health/classify';
import type { CertResult } from '@/types/cert';
import { ExampleNotice } from './ExampleNotice';
import { useGarden } from './GardenProvider';
import { useI18n } from './I18nProvider';
import { ReportButtons } from './ReportButtons';
import { StatusBadge } from './StatusBadge';

type SortKey = 'domain' | 'issuer' | 'expires' | 'days' | 'status';

const COLUMNS: SortKey[] = ['domain', 'issuer', 'expires', 'days', 'status'];

interface Row {
  domain: string;
  result?: CertResult;
}

const LAST = Number.MAX_SAFE_INTEGER;

function sortValue({ domain, result: r }: Row, key: SortKey): string | number {
  switch (key) {
    case 'domain':
      return domain;
    case 'issuer':
      return r?.issuer ?? '\uffff';
    case 'expires':
      return r?.notAfter ? Date.parse(r.notAfter) : LAST;
    case 'days':
      return r?.daysRemaining ?? LAST;
    case 'status':
      return r ? statusRank(r.status) : LAST;
  }
}

/** Vista Lista con tabla ordenable (Requirement 3.2, 3.3 y 16.8). */
export function ListView() {
  const { t } = useI18n();
  const { domains, results, isExample } = useGarden();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'status', dir: 1 });

  const rows = useMemo(
    () =>
      domains
        .map((domain): Row => ({ domain, result: results[domain] }))
        .sort((a, b) => {
          const va = sortValue(a, sort.key);
          const vb = sortValue(b, sort.key);
          const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
          return cmp * sort.dir || a.domain.localeCompare(b.domain);
        }),
    [domains, results, sort],
  );

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  return (
    <div className="flex flex-col gap-4">
      {isExample && <ExampleNotice />}
      <div className="flex flex-wrap justify-end gap-2">
        <ReportButtons />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 dark:border-stone-800">
            <tr>
              {COLUMNS.map((key) => {
                const active = sort.key === key;
                const Icon = active ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                    className="px-4 py-3 whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      className="inline-flex items-center gap-1 font-semibold hover:text-emerald-700 dark:hover:text-emerald-400"
                    >
                      {t.table[key]}
                      <Icon className={`size-3.5 ${active ? '' : 'opacity-40'}`} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ domain, result: r }) => (
              <tr key={domain} className="border-b border-stone-100 last:border-0 dark:border-stone-800">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{domain}</td>
                <td className="px-4 py-3 whitespace-nowrap">{r?.issuer ?? '—'}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDate(r?.notAfter ?? null, t.locale)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{r ? daysLabel(r, t) : t.garden.loading}</td>
                <td className="px-4 py-3">{r ? <StatusBadge status={r.status} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
