'use client';
import { ChevronDown, Filter, X } from 'lucide-react';
import { useI18n } from '../I18nProvider';
import { useRadar } from './RadarProvider';

export interface RadarFilterState {
  onlyFindings: boolean;
  issuers: ReadonlySet<string>;
}

/** Cuántos filtros están activos: "Solo hallazgos" cuenta uno y el emisor otro (Requirement 5.4). */
export const activeFilterCount = (f: RadarFilterState) => (f.onlyFindings ? 1 : 0) + (f.issuers.size > 0 ? 1 : 0);

/**
 * Filtros del flujo que se aplican en el navegador sobre lo recibido (cert-radar, Requirements 5.2
 * a 5.6): "Solo hallazgos" y el emisor. Los contadores no cambian al filtrar. Todo se usa con
 * teclado: una casilla, y una lista de casillas dentro de un `<details>`. La búsqueda por texto se
 * agrega en la tarea 15, en este mismo bloque.
 */
export function RadarFilters({
  value,
  onOnlyFindings,
  onIssuers,
  onClear,
}: {
  value: RadarFilterState;
  onOnlyFindings: (on: boolean) => void;
  onIssuers: (issuers: ReadonlySet<string>) => void;
  onClear: () => void;
}) {
  const { t, locale } = useI18n();
  const f = t.radar.filters;
  const { rows } = useRadar();
  // Los emisores que llegaron al flujo, más los ya elegidos aunque sus filas hayan salido.
  const options = [...new Set([...rows.map((r) => r.event.issuer), ...value.issuers])].sort((a, b) => a.localeCompare(b, locale));
  const active = activeFilterCount(value);
  const toggleIssuer = (issuer: string, on: boolean) => {
    const next = new Set(value.issuers);
    if (on) next.add(issuer);
    else next.delete(issuer);
    onIssuers(next);
  };
  return (
    <section aria-label={f.label} className="flex flex-wrap items-start gap-3" data-testid="radar-filters">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium dark:border-stone-700 dark:bg-stone-900">
        <input
          type="checkbox"
          checked={value.onlyFindings}
          onChange={(e) => onOnlyFindings(e.target.checked)}
          className="size-4 accent-emerald-700"
        />
        {f.onlyFindings}
      </label>
      <details className="group relative">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 font-medium dark:border-stone-700 dark:bg-stone-900 [&::-webkit-details-marker]:hidden">
          {value.issuers.size > 0 ? f.issuerSelected(value.issuers.size) : f.issuer}
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <fieldset className="absolute z-20 mt-2 max-h-72 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-stone-200 bg-white p-2 shadow-lg dark:border-stone-700 dark:bg-stone-900">
          <legend className="sr-only">{f.issuer}</legend>
          {options.length === 0 ? (
            <p className="p-2 text-sm text-stone-600 dark:text-stone-400">{f.noIssuers}</p>
          ) : (
            options.map((issuer) => (
              <label key={issuer} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-stone-100 dark:hover:bg-stone-800">
                <input
                  type="checkbox"
                  checked={value.issuers.has(issuer)}
                  onChange={(e) => toggleIssuer(issuer, e.target.checked)}
                  className="size-4 shrink-0 accent-emerald-700"
                />
                {/* Requirement 10.3: el emisor llega del certificado y se muestra como texto. */}
                <span className="min-w-0 [overflow-wrap:anywhere]">{issuer}</span>
              </label>
            ))
          )}
        </fieldset>
      </details>
      {active > 0 && (
        <div className="inline-flex min-h-11 flex-wrap items-center gap-3" role="status" data-testid="filters-active">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-900 dark:bg-emerald-900 dark:text-emerald-50">
            <Filter className="size-4" aria-hidden="true" />
            {f.active(active)}
          </span>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium text-emerald-800 underline underline-offset-4 hover:bg-stone-100 dark:text-emerald-300 dark:hover:bg-stone-800"
          >
            <X className="size-4" aria-hidden="true" />
            {f.clear}
          </button>
        </div>
      )}
    </section>
  );
}
