'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { daysLabel, errorText, formatDate, formatDateTime } from '@/lib/client/format';
import type { CertResult } from '@/types/cert';
import { DomainName } from './DomainName';
import { useI18n } from './I18nProvider';
import { StatusBadge } from './StatusBadge';

/** Detalle del certificado (Requirement 6.8). */
export function CertDetail({ result, onClose }: { result: CertResult; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [result.domain]);

  const rows: [string, ReactNode][] =
    result.status === 'ERROR'
      ? [[t.detail.reason, errorText(result, t)]]
      : [
          [t.detail.issuer, result.issuer ?? '—'],
          [t.detail.commonName, result.commonName ?? '—'],
          [t.detail.validFrom, formatDate(result.notBefore, t.locale)],
          [t.detail.validTo, formatDate(result.notAfter, t.locale)],
          [
            t.detail.san,
            result.san.length ? (
              <ul className="list-inside list-disc">
                {result.san.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            ) : (
              '—'
            ),
          ],
          ...(result.issues.length
            ? ([[t.detail.issues, result.issues.map((i) => t.issues[i]).join(', ')]] as [string, string][])
            : []),
        ];
  rows.push([
    t.detail.lastCheck,
    `${formatDateTime(result.checkedAt, t.locale)}${result.cached ? ` ${t.detail.cached}` : ''}`,
  ]);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="detalle-titulo"
      className="rounded-2xl border border-stone-200 bg-white p-5 outline-none dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="detalle-titulo" className="text-lg font-semibold">
            <DomainName domain={result.domain} />
          </h2>
          <StatusBadge status={result.status} />
          <span className="text-sm">{daysLabel(result, t)}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.detail.close}
          className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-medium text-stone-500 dark:text-stone-400">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
