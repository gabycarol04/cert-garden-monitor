'use client';

import { FileSpreadsheet, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDateTime } from '@/lib/client/format';
import { buildCsv, downloadFile, fileDate, reportCells, reportHeader, sortForReport } from '@/lib/client/report';
import { useGarden } from './GardenProvider';
import { useI18n } from './I18nProvider';

export const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-stone-200 px-4 py-2 text-sm font-medium hover:bg-stone-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-stone-800 dark:hover:bg-stone-700';

/** Botones "Reporte CSV" y "Reporte PDF" (Requirement 16.4 a 16.8). */
export function ReportButtons() {
  const { t } = useI18n();
  const { domains, results } = useGarden();
  const [printedAt, setPrintedAt] = useState<Date | null>(null);
  const rows = domains.map((domain) => ({ domain, result: results[domain] }));

  // Con el reporte ya en pantalla, se abre el diálogo de impresión. Se quita al cerrar el diálogo.
  useEffect(() => {
    if (!printedAt) return;
    const done = () => setPrintedAt(null);
    window.addEventListener('afterprint', done, { once: true });
    const id = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('afterprint', done);
    };
  }, [printedAt]);

  const exportCsv = () => {
    downloadFile(`${t.report.fileName}-${fileDate(new Date())}.csv`, buildCsv(rows, t), 'text/csv;charset=utf-8');
  };

  return (
    <>
      <button type="button" onClick={exportCsv} disabled={rows.length === 0} className={secondaryButton}>
        <FileSpreadsheet className="size-4" aria-hidden="true" />
        {t.report.csv}
      </button>
      <button type="button" onClick={() => setPrintedAt(new Date())} disabled={rows.length === 0} className={secondaryButton}>
        <FileText className="size-4" aria-hidden="true" />
        {t.report.pdf}
      </button>
      {printedAt && createPortal(<PrintReport rows={rows} generatedAt={printedAt} />, document.body)}
    </>
  );
}

/** Reporte limpio que solo se ve al imprimir o guardar como PDF (Requirement 16.5 y 16.6). */
function PrintReport({ rows, generatedAt }: { rows: Parameters<typeof reportCells>[0][]; generatedAt: Date }) {
  const { t } = useI18n();
  return (
    <section data-testid="print-report" className="hidden bg-white p-0 text-black print:block">
      <h1 className="text-2xl font-bold">{t.report.title}</h1>
      <p className="mb-4 text-sm">
        {t.report.generatedAt} {formatDateTime(generatedAt, t.locale)}
      </p>
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr>
            {reportHeader(t).map((h) => (
              <th key={h} className="border border-stone-400 bg-stone-100 px-2 py-1">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortForReport(rows).map((row) => (
            <tr key={row.domain} className="break-inside-avoid">
              {reportCells(row, t).map((cell, i) => (
                <td key={i} className="border border-stone-400 px-2 py-1 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
