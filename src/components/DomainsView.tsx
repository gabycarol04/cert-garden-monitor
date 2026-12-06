'use client';

import { Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { EXAMPLE_DOMAINS, MAX_DOMAINS } from '@/lib/domains/parse';
import { es } from '@/lib/i18n/es';
import { useGarden, type AddReport } from './GardenProvider';
import { StatusBadge } from './StatusBadge';

function describe(report: AddReport): { error: string | null; info: string | null } {
  const errors: string[] = [];
  if (report.invalid.length) errors.push(es.domains.invalid(report.invalid.join(', ')));
  if (report.duplicates.length) errors.push(es.domains.duplicate(report.duplicates.join(', ')));
  if (report.overLimit.length) errors.push(es.domains.overLimit(MAX_DOMAINS, report.overLimit.join(', ')));
  return {
    error: errors.length ? errors.join('. ') : null,
    info: report.added.length ? es.domains.added(report.added.join(', ')) : null,
  };
}

const button =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50';
const secondary = `${button} bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700`;

/** Pantalla Mis dominios (Requirement 4). */
export function DomainsView() {
  const { myDomains, results, addFromText, remove, isExample } = useGarden();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const full = myDomains.length >= MAX_DOMAINS;

  const apply = (input: string) => {
    if (!input.trim()) {
      setError(es.domains.empty);
      setInfo(null);
      return;
    }
    const msg = describe(addFromText(input));
    setError(msg.error);
    setInfo(msg.info);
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

  const exportList = () => {
    const blob = new Blob([myDomains.join('\n') + '\n'], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mis-dominios.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 100_000) setError(es.domains.fileTooLarge);
    else apply(await file.text());
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {isExample && (
        <p className="rounded-xl border border-lime-300 bg-lime-50 px-4 py-3 text-sm dark:border-lime-800 dark:bg-lime-950/60">
          {es.domains.exampleIntro(EXAMPLE_DOMAINS.join(', '))}
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-2">
        <label htmlFor="agregar-dominio" className="font-semibold">
          {es.domains.addLabel}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            id="agregar-dominio"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={es.domains.placeholder}
            disabled={full}
            aria-invalid={error ? true : undefined}
            aria-describedby="agregar-ayuda agregar-error"
            className="min-w-0 flex-1 resize-y rounded-lg border border-stone-300 bg-white px-3 py-2 aria-invalid:border-red-600 dark:border-stone-700 dark:bg-stone-900"
          />
          <button type="submit" disabled={full} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>
            {es.domains.add}
          </button>
        </div>
        <p id="agregar-ayuda" className="text-sm text-stone-600 dark:text-stone-400">
          {es.domains.hint(myDomains.length, MAX_DOMAINS)}
        </p>
        {full && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {es.domains.full(MAX_DOMAINS)}
          </p>
        )}
        <p id="agregar-error" role="alert" className="text-sm text-red-700 empty:hidden dark:text-red-400">
          {error}
        </p>
        {info && (
          <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">
            {info}
          </p>
        )}
      </form>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={exportList} disabled={myDomains.length === 0} className={secondary}>
          <Download className="size-4" aria-hidden="true" />
          {es.domains.export}
        </button>
        <label className={`${secondary} relative cursor-pointer focus-within:outline-2 focus-within:outline-emerald-600`}>
          <Upload className="size-4" aria-hidden="true" />
          {es.domains.import}
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            onChange={(e) => void importFile(e.target.files?.[0])}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>

      <section aria-labelledby="mi-lista">
        <h2 id="mi-lista" className="mb-2 text-lg font-semibold">
          {es.domains.myList}
        </h2>
        {myDomains.length === 0 ? (
          <p className="text-sm text-stone-600 dark:text-stone-400">{es.domains.noDomains}</p>
        ) : (
          <ul aria-label={es.domains.myList} className="flex flex-col gap-2">
            {myDomains.map((d) => (
              <li
                key={d}
                className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-stone-800 dark:bg-stone-900"
              >
                <span className="min-w-0 flex-1 break-all">{d}</span>
                {results[d] && <StatusBadge status={results[d].status} />}
                <button
                  type="button"
                  onClick={() => remove(d)}
                  aria-label={es.domains.removeLabel(d)}
                  className={`${button} bg-red-100 px-3 text-red-800 hover:bg-red-200 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {es.domains.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
