'use client';
import { ChevronDown, Flower2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { acceptSuggestions, addFlower, editOfficials, removeFlower, suggestOfficials, type FlowerError, type Normalizers } from '@/lib/client/radar-flowers';
import { RADAR_MAX_BRANDS, RADAR_THRESHOLD_MAX, RADAR_THRESHOLD_MIN, RADAR_THRESHOLD_STEP } from '@/lib/config/radar-limits';
import type { Dictionary } from '@/lib/i18n';
import { domainsStore } from '@/lib/storage/local-store';
import { thresholdStore, watchlistStore } from '@/lib/storage/radar-store';
import { useI18n } from '../I18nProvider';
import { MetaphorTerm } from './MetaphorTerm';

type Flowers = Dictionary['radar']['flowers'];

function errorText(e: FlowerError, f: Flowers): string {
  switch (e.code) {
    case 'chars':
      return f.errorChars;
    case 'length':
      return f.errorLength;
    case 'duplicate':
      return f.errorDuplicate(e.brand);
    case 'limit':
      return f.errorLimit;
    case 'official':
      return f.errorOfficial(e.domain);
    case 'officials_limit':
      return f.errorOfficialsLimit;
  }
}

const button =
  'inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800';
const primary = 'inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-medium text-white hover:bg-emerald-800 disabled:opacity-60';
const field = 'min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-900';

/**
 * Panel "Flores protegidas" (cert-radar, Requirements 6.2 a 6.10 y 7.3): agregar, editar y quitar
 * marcas con sus Dominios oficiales, y el Umbral de sospecha. Todo se guarda en el navegador; el
 * Radar lo reenvía al servidor con un `PUT`. La validación de dominios necesita `tldts`, que se carga
 * con `import()` solo al abrir el panel, para no pesar en el resto de la vista.
 */
export function ProtectedFlowersPanel() {
  const { t } = useI18n();
  const f = t.radar.flowers;
  const panelId = useId();
  const watchlist = useSyncExternalStore(watchlistStore.subscribe, watchlistStore.get, watchlistStore.getServer);
  const threshold = useSyncExternalStore(thresholdStore.subscribe, thresholdStore.get, thresholdStore.getServer);
  const [open, setOpen] = useState(false);
  const [normalizers, setNormalizers] = useState<Normalizers | null>(null);

  useEffect(() => {
    if (!open || normalizers) return;
    let alive = true;
    void import('@/lib/radar-shared/watchlist').then((m) => {
      if (alive) setNormalizers({ normalizeBrand: m.normalizeBrand, normalizeOfficial: m.normalizeOfficial });
    });
    return () => {
      alive = false;
    };
  }, [open, normalizers]);

  return (
    <section aria-labelledby="radar-flowers" className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900" data-testid="flowers-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="radar-flowers" className="inline-flex items-center gap-2 text-lg font-semibold">
          <Flower2 className="size-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <MetaphorTerm help={t.radar.terms.flowersHelp}>{f.title}</MetaphorTerm>
          <span className="text-sm font-normal text-stone-600 dark:text-stone-400">
            · {f.count(watchlist.length)} · {f.threshold}: {threshold}
          </span>
        </h2>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={panelId} className={button}>
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          {open ? f.close : f.open}
        </button>
      </div>
      {open && (
        <div id={panelId} className="flex flex-col gap-5">
          {!normalizers ? (
            <p role="status" className="text-stone-600 dark:text-stone-400">
              {f.loading}
            </p>
          ) : (
            <PanelBody normalizers={normalizers} />
          )}
        </div>
      )}
    </section>
  );
}

function PanelBody({ normalizers }: { normalizers: Normalizers }) {
  const { t } = useI18n();
  const f = t.radar.flowers;
  const watchlist = useSyncExternalStore(watchlistStore.subscribe, watchlistStore.get, watchlistStore.getServer);
  const threshold = useSyncExternalStore(thresholdStore.subscribe, thresholdStore.get, thresholdStore.getServer);
  const [brand, setBrand] = useState('');
  const [officials, setOfficials] = useState('');
  const [error, setError] = useState<FlowerError | null>(null);
  const [notice, setNotice] = useState('');
  const [suggestion, setSuggestion] = useState<{ brand: string; domains: string[] } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const full = watchlist.length >= RADAR_MAX_BRANDS;

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const result = addFlower(watchlistStore.get(), brand, officials, normalizers);
    if (!result.ok) {
      setError(result.error);
      setNotice('');
      return;
    }
    watchlistStore.set(result.list);
    setError(null);
    setBrand('');
    setOfficials('');
    setNotice(f.added(result.brand));
    // Requirement 6.10: los dominios de Mi lista que contienen la marca se sugieren, no se marcan solos.
    const entry = result.list.find((x) => x.brand === result.brand)!;
    const domains = suggestOfficials(entry, domainsStore.get(), normalizers);
    setSuggestion(domains.length > 0 ? { brand: result.brand, domains } : null);
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor="radar-threshold" className="font-medium">
          {f.threshold}: <span data-testid="threshold-value">{threshold}</span>
        </label>
        <input
          id="radar-threshold"
          type="range"
          min={RADAR_THRESHOLD_MIN}
          max={RADAR_THRESHOLD_MAX}
          step={RADAR_THRESHOLD_STEP}
          value={threshold}
          onChange={(e) => thresholdStore.set(Number(e.target.value))}
          aria-describedby="radar-threshold-help"
          className="w-full max-w-md accent-emerald-700"
        />
        <p id="radar-threshold-help" className="text-sm text-stone-600 dark:text-stone-400">
          {f.thresholdHelp}
        </p>
      </div>

      <form onSubmit={onAdd} className="flex flex-col gap-3" aria-labelledby="radar-flowers-add">
        <h3 id="radar-flowers-add" className="font-semibold">
          {f.addTitle}
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="radar-brand" className="font-medium">
              {f.brand}
            </label>
            <input
              id="radar-brand"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              disabled={full}
              autoComplete="off"
              aria-describedby="radar-brand-help radar-flowers-error"
              aria-invalid={error !== null && error.code !== 'official' && error.code !== 'officials_limit'}
              className={field}
            />
            <p id="radar-brand-help" className="text-sm text-stone-600 dark:text-stone-400">
              {f.brandHelp}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="radar-officials" className="font-medium">
              {f.officials}
            </label>
            <textarea
              id="radar-officials"
              value={officials}
              onChange={(e) => setOfficials(e.target.value)}
              disabled={full}
              rows={2}
              aria-describedby="radar-officials-help radar-flowers-error"
              aria-invalid={error?.code === 'official' || error?.code === 'officials_limit'}
              className={field}
            />
            <p id="radar-officials-help" className="text-sm text-stone-600 dark:text-stone-400">
              {f.officialsHelp}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={full} className={primary}>
            <Plus className="size-4" aria-hidden="true" />
            {f.add}
          </button>
          <p id="radar-flowers-error" role="alert" className="text-sm font-medium text-red-800 dark:text-red-300" data-testid="flowers-error">
            {full ? f.errorLimit : error ? errorText(error, f) : ''}
          </p>
          <p role="status" className="text-sm" data-testid="flowers-notice">
            {notice}
          </p>
        </div>
      </form>

      {suggestion && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-600 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-50" data-testid="flowers-suggestion">
          <p className="font-medium">{f.suggestTitle(suggestion.brand)}</p>
          <ul className="ml-5 list-disc">
            {suggestion.domains.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p className="text-sm">{f.suggestHelp}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={primary}
              onClick={() => {
                watchlistStore.set(acceptSuggestions(watchlistStore.get(), suggestion.brand, suggestion.domains));
                setSuggestion(null);
              }}
            >
              {f.suggestYes}
            </button>
            <button type="button" className={button} onClick={() => setSuggestion(null)}>
              {f.suggestNo}
            </button>
          </div>
        </div>
      )}

      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800" aria-label={f.title} data-testid="flowers-list">
        {watchlist.map((entry) => (
          <li key={entry.brand} className="flex flex-col gap-2 p-3" data-brand={entry.brand}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{entry.brand}</p>
                <p className="text-sm text-stone-600 [overflow-wrap:anywhere] dark:text-stone-400">
                  {entry.officials.length > 0 ? entry.officials.join(', ') : f.noOfficials}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => setEditing(editing === entry.brand ? null : entry.brand)} aria-label={f.editLabel(entry.brand)} aria-expanded={editing === entry.brand}>
                  <Pencil className="size-4" aria-hidden="true" />
                  {f.edit}
                </button>
                <button type="button" className={button} onClick={() => watchlistStore.set(removeFlower(watchlistStore.get(), entry.brand))} aria-label={f.removeLabel(entry.brand)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  {f.remove}
                </button>
              </div>
            </div>
            {editing === entry.brand && <EditOfficials brand={entry.brand} initial={entry.officials} normalizers={normalizers} onDone={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function EditOfficials({ brand, initial, normalizers, onDone }: { brand: string; initial: string[]; normalizers: Normalizers; onDone: () => void }) {
  const { t } = useI18n();
  const f = t.radar.flowers;
  const [text, setText] = useState(initial.join('\n'));
  const [error, setError] = useState<FlowerError | null>(null);
  const id = `radar-edit-${brand}`;
  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const result = editOfficials(watchlistStore.get(), brand, text, normalizers);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    watchlistStore.set(result.list);
    onDone();
  };
  return (
    <form onSubmit={onSave} className="flex flex-col gap-2">
      <label htmlFor={id} className="font-medium">
        {f.officialsOf(brand)}
      </label>
      <textarea id={id} value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-describedby={`${id}-error`} aria-invalid={error !== null} className={field} />
      <p id={`${id}-error`} role="alert" className="text-sm font-medium text-red-800 dark:text-red-300">
        {error ? errorText(error, f) : ''}
      </p>
      <div className="flex gap-3">
        <button type="submit" className={primary}>
          {f.save}
        </button>
        <button type="button" className={button} onClick={onDone}>
          {f.cancel}
        </button>
      </div>
    </form>
  );
}
