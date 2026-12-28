/**
 * Skeletons de Expedición › Para imprimir y Guías impresas (KPI + filtros + tabla). Sin "use client": se usan en
 * `loading.tsx` y como fallback de `<Suspense>`.
 */

const BORDES = ["border-t-blue-500", "border-t-amber-500", "border-t-violet-500", "border-t-emerald-500"];

export function GuiasSkeleton({ kpis }: { kpis: 2 | 4 }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando guías">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-5 w-44 animate-pulse rounded bg-muted" />
        {kpis === 4 && <div className="h-9 w-48 animate-pulse rounded-lg bg-blue-500/20" />}
      </div>

      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${kpis === 4 ? "xl:grid-cols-4" : ""}`}>
        {BORDES.slice(0, kpis).map((borde) => (
          <div key={borde} className={`flex h-36 flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-9 w-20 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
        <div className="h-9 w-36 animate-pulse rounded-lg bg-rose-500/10" />
      </div>

      <div className="rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div className="h-5 w-64 max-w-full animate-pulse rounded bg-muted" />
          <div className="h-10 w-36 animate-pulse rounded-lg bg-teal-500/25" />
        </div>
        <div className="flex flex-col divide-y divide-border/60 overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-5 px-5 py-3.5">
              <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-teal-500/20" />
              <div className="h-4 w-20 shrink-0 animate-pulse rounded bg-muted" />
              <div className="h-4 w-56 animate-pulse rounded bg-muted/70" />
              <div className="hidden h-4 w-24 animate-pulse rounded bg-violet-500/15 md:block" />
              <div className="hidden h-4 w-20 animate-pulse rounded bg-blue-500/15 md:block" />
              <div className="ml-auto h-5 w-20 shrink-0 animate-pulse rounded-md bg-emerald-500/15" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaGuiasSkeleton({ kpis }: { kpis: 2 | 4 }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <GuiasSkeleton kpis={kpis} />
    </div>
  );
}
