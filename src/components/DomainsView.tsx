'use client';

import { Download, Info, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { downloadFile } from '@/lib/client/report';
import { LIST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { EXAMPLE_DOMAINS } from '@/lib/domains/parse';
import { isListFull, planAdd, type AddPlan } from '@/lib/domains/plan-add';
import type { Dictionary } from '@/lib/i18n';
import { domainsStore } from '@/lib/storage/local-store';
import { AddSummary } from './AddSummary';
import { DomainName } from './DomainName';
import { useGarden } from './GardenProvider';
import { useI18n } from './I18nProvider';
import { ImportPreview } from './ImportPreview';
import { ReportButtons, secondaryButton } from './ReportButtons';
import { StatusBadge } from './StatusBadge';

/** El mensaje se guarda como función para que cambie de idioma sin volver a agregar nada. */
type Message = (t: Dictionary) => string;

interface Preview {
  fileName: string;
  text: string;
  plan: AddPlan;
}

const MAX_FILE_BYTES = 100_000;

const button =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50';

/** Pantalla Mis dominios (Requirement 4 y 16). */
export function DomainsView() {
  const { t } = useI18n();
  const { myDomains, results, addFromText, remove, isExample } = useGarden();
  const [text, setText] = useState('');
  const [error, setError] = useState<Message | null>(null);
  const [summary, setSummary] = useState<AddPlan | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Requirement 4.8: llena si tiene tantos dominios como el límite (o más, si el límite bajó).
  const full = isListFull(myDomains.length);

  const showResult = (plan: AddPlan) => {
    setError(null);
    setSummary(plan);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setSummary(null);
      setError(() => (d: Dictionary) => d.domains.empty);
      return;
    }
    showResult(addFromText(text));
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

  // Requirement 16.2, 16.9 y 16.15: se valida el archivo y se muestra la vista previa, sin guardar nada.
  const chooseFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setSummary(null);
    setPreview(null);
    if (!file.name.toLowerCase().endsWith('.txt')) {
      setError(() => (d: Dictionary) => d.domains.wrongFileType(file.name));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(() => (d: Dictionary) => d.domains.fileTooLarge);
      return;
    }
    setError(null);
    const content = await file.text();
    // Se calcula contra Mi lista guardada, aunque se esté mostrando la Lista de ejemplo.
    setPreview({ fileName: file.name, text: content, plan: planAdd(content, domainsStore.get()) });
  };

  const focusImport = () => requestAnimationFrame(() => fileRef.current?.focus());

  // Requirement 16.13: se vuelve a calcular contra Mi lista actual al confirmar.
  const confirmImport = () => {
    if (!preview) return;
    const plan = addFromText(preview.text);
    setPreview(null);
    showResult(plan);
    focusImport();
  };

  // Requirement 16.11: cancelar no toca Mi lista.
  const cancelImport = () => {
    setPreview(null);
    focusImport();
  };

  const describedBy = [full && 'agregar-lleno', 'agregar-ayuda', 'agregar-resultado'].filter(Boolean).join(' ');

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
        {/* Requirement 4.8 y 4.13: aviso informativo, justo antes del campo, de por qué está desactivado. */}
        {full && (
          <p
            id="agregar-lleno"
            role="status"
            className="flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100"
          >
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t.domains.fullInfo(myDomains.length, LIST_DOMAIN_LIMIT)}
          </p>
        )}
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
            aria-describedby={describedBy}
            className="min-w-0 flex-1 resize-y rounded-lg border border-stone-300 bg-white px-3 py-2 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-red-600 dark:border-stone-700 dark:bg-stone-900"
          />
          <button type="submit" disabled={full} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>
            {t.domains.add}
          </button>
        </div>
        <p id="agregar-ayuda" className="text-sm text-stone-600 dark:text-stone-400">
          {t.domains.hint(myDomains.length, LIST_DOMAIN_LIMIT)}
        </p>
        <div id="agregar-resultado">
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error(t)}
            </p>
          )}
          {summary && <AddSummary plan={summary} />}
        </div>
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        <section aria-labelledby="importar" className="flex flex-col gap-2">
          <h2 id="importar" className="font-semibold">
            {t.domains.importTitle}
          </h2>
          <label
            aria-disabled={full || undefined}
            className={`${secondaryButton} relative self-start focus-within:outline-2 focus-within:outline-emerald-600 ${
              full ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
            }`}
          >
            <Upload className="size-4" aria-hidden="true" />
            {t.domains.import}
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              disabled={full}
              aria-describedby={full ? 'agregar-lleno importar-ayuda' : 'importar-ayuda'}
              onChange={(e) => void chooseFile(e.target.files?.[0])}
              className={`absolute inset-0 opacity-0 ${full ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            />
          </label>
          <p id="importar-ayuda" className="text-sm text-stone-600 dark:text-stone-400">
            {t.domains.importHint}
          </p>
          {preview && (
            <ImportPreview
              key={preview.fileName + preview.text.length}
              fileName={preview.fileName}
              plan={preview.plan}
              onConfirm={confirmImport}
              onCancel={cancelImport}
            />
          )}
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
