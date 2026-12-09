'use client';

import { FileText } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AddPlan } from '@/lib/domains/plan-add';
import { DomainGroups } from './DomainGroups';
import { useI18n } from './I18nProvider';
import { secondaryButton } from './ReportButtons';

interface Props {
  fileName: string;
  plan: AddPlan;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Vista previa de importación, como panel dentro de "Importar" (Requirement 16.9 a 16.14). */
export function ImportPreview({ fileName, plan, onConfirm, onCancel }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLElement>(null);
  const confirming = useRef(false);
  const [busy, setBusy] = useState(false);
  const count = plan.toAdd.length;

  // Requirement 16.14: el panel recibe el foco al abrirse.
  useEffect(() => {
    ref.current?.focus();
  }, []);

  const confirm = () => {
    // Requirement 16.13: un doble clic no importa dos veces.
    if (confirming.current) return;
    confirming.current = true;
    setBusy(true);
    onConfirm();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <section
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label={t.domains.previewTitle(fileName)}
      onKeyDown={onKeyDown}
      data-testid="import-preview"
      className="flex flex-col gap-3 rounded-xl border border-stone-300 bg-white p-4 outline-none focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-stone-700 dark:bg-stone-900"
    >
      <h3 className="flex items-center gap-2 font-semibold">
        <FileText className="size-4 shrink-0" aria-hidden="true" />
        <span className="break-all">{t.domains.previewTitle(fileName)}</span>
      </h3>
      {/* Requirement 16.12: sin nada para agregar, se explica el motivo y no hay botón de importar. */}
      {count === 0 && (
        <p className="text-sm font-medium text-red-700 dark:text-red-400">
          {plan.empty ? t.domains.previewEmpty : t.domains.previewNothing}
        </p>
      )}
      {/* El primer bloque ("Se agregarán n dominios") muestra la cantidad y, al abrirlo, la lista. */}
      <DomainGroups plan={plan} includeAdded />
      <div className="flex flex-wrap gap-2">
        {count > 0 && (
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t.domains.importConfirm(count)}
          </button>
        )}
        <button type="button" onClick={onCancel} className={secondaryButton}>
          {t.domains.cancel}
        </button>
      </div>
    </section>
  );
}
