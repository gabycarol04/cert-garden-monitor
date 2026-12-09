'use client';

import { Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { downloadFile } from '@/lib/client/report';
import { EXAMPLE_DOMAINS, MAX_DOMAINS } from '@/lib/domains/parse';
import type { Dictionary } from '@/lib/i18n';
import { DomainName } from './DomainName';
import { useGarden, type AddReport } from './GardenProvider';
import { useI18n } from './I18nProvider';
import { ReportButtons, secondaryButton } from './ReportButtons';
import { StatusBadge } from './StatusBadge';

/** El mensaje se guarda como función para que cambie de idioma sin volver a agregar nada. */
type Message = (t: Dictionary) => string;

function describe(report: AddReport): { error: Message | null; info: Message | null } {
  const errors: Message[] = [];
  if (report.invalid.length) errors.push((t) => t.domains.invalid(report.invalid.join(', ')));
  if (report.duplicates.length) errors.push((t) => t.domains.duplicate(report.duplicates.join(', ')));
  if (report.overLimit.length) errors.push((t) => t.domains.overLimit(MAX_DOMAINS, report.overLimit.join(', ')));
  return {
    error: errors.length ? (t) => errors.map((m) => m(t)).join('. ') : null,
    info: report.added.length ? (t) => t.domains.added(report.added.join(', ')) : null,
  };
}

const button =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50';

/** Pantalla Mis dominios (Requirement 4 y 16). */
export function DomainsView() {
  const { t } = useI18n();
  const { myDomains, results, addFromText, remove, isExample } = useGarden();
  const [text, setText] = useState('');
  const [error, setError] = useState<Message | null>(null);
  const [info, setInfo] = useState<Message | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const full = myDomains.length >= MAX_DOMAINS;

  const apply = (input: string) => {
    if (!input.trim()) {
      setError(() => (d: Dictionary) => d.domains.empty);
      setInfo(null);
      return;
    }
    const msg = describe(addFromText(input));
    setError(() => msg.error);
    setInfo(() => msg.info);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    apply(text);
    setText('');
  };

  // Enter agrega; Shift+Enter hace un salto de línea.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  };

  const exportList = () => downloadFile('mis-dominios.txt', myDomains.join('\n') + '\n', 'text/plain;charset=utf-8');

  // Requirement 16.1 y 16.2: solo archivos .txt.
  const importFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setInfo(null);
    if (!file.name.toLowerCase().endsWith('.txt')) setError(() => (d: Dictionary) => d.domains.wrongFileType(file.name));
    else if (file.size > 100_000) setError(() => (d: Dictionary) => d.domains.fileTooLarge);
    else apply(await file.text());
  };

  return (
    <div className="flex flex-col gap-6">
      {isExample && (
        <p className="rounded-xl border border-lime-300 bg-lime-50 px-4 py-3 text-sm dark:border-lime-800 dark:bg-lime-950/60">
          {t.domains.exampleIntro(EXAMPLE_DOMAINS.join(', '))}
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-2">
        <label htmlFor="agregar-dominio" className="font-semibold">
          {t.domains.addLabel}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            id="agregar-dominio"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t.domains.placeholder}
            disabled={full}
            aria-invalid={error ? true : undefined}
            aria-describedby="agregar-ayuda agregar-error"
            className="min-w-0 flex-1 resize-y rounded-lg border border-stone-300 bg-white px-3 py-2 aria-invalid:border-red-600 dark:border-stone-700 dark:bg-stone-900"
          />
          <button type="submit" disabled={full} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>
            {t.domains.add}
          </button>
        </div>
        <p id="agregar-ayuda" className="text-sm text-stone-600 dark:text-stone-400">
          {t.domains.hint(myDomains.length, MAX_DOMAINS)}
        </p>
        {full && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {t.domains.full(MAX_DOMAINS)}
          </p>
        )}
        <p id="agregar-error" role="alert" className="text-sm text-red-700 empty:hidden dark:text-red-400">
          {error?.(t)}
        </p>
        {info && (
          <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">
            {info(t)}
          </p>
        )}
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-labelledby="importar" className="flex flex-col gap-2">
          <h2 id="importar" className="font-semibold">
            {t.domains.importTitle}
          </h2>
          <label
            className={`${secondaryButton} relative cursor-pointer self-start focus-within:outline-2 focus-within:outline-emerald-600`}
          >
            <Upload className="size-4" aria-hidden="true" />
            {t.domains.import}
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              aria-describedby="importar-ayuda"
              onChange={(e) => void importFile(e.target.files?.[0])}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          <p id="importar-ayuda" className="text-sm text-stone-600 dark:text-stone-400">
            {t.domains.importHint}
          </p>
        </section>

        <section aria-labelledby="exportar" className="flex flex-col gap-2">
          <h2 id="exportar" className="font-semibold">
            {t.domains.exportTitle}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportList} disabled={myDomains.length === 0} className={secondaryButton}>
              <Download className="size-4" aria-hidden="true" />
              {t.domains.exportList}
            </button>
            <ReportButtons />
          </div>
        </section>
      </div>

      <section aria-labelledby="mi-lista">
        <h2 id="mi-lista" className="mb-2 text-lg font-semibold">
          {t.domains.myList}
        </h2>
        {myDomains.length === 0 ? (
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.domains.noDomains}</p>
        ) : (
          <ul aria-label={t.domains.myList} className="flex flex-col gap-2">
            {myDomains.map((d) => (
              <li
                key={d}
                className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-stone-800 dark:bg-stone-900"
              >
                <DomainName domain={d} className="min-w-0 flex-1" />
                {results[d] && <StatusBadge status={results[d].status} />}
                <button
                  type="button"
                  onClick={() => remove(d)}
                  aria-label={t.domains.removeLabel(d)}
                  className={`${button} bg-red-100 px-3 text-red-800 hover:bg-red-200 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t.domains.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
