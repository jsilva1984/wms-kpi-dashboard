/**
 * Skeletons de Status Remanentes › Seguimiento con la forma real de la pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

const BORDES_KPI = [
  "border-t-blue-500",
  "border-t-emerald-500",
  "border-t-violet-500",
  "border-t-blue-500",
  "border-t-amber-500",
  "border-t-rose-500",
] as const;

const BARRA_ESTADOS = ["bg-emerald-500/25", "bg-violet-500/25", "bg-blue-500/25", "bg-amber-500/25", "bg-rose-500/25"];

/** Barra de importación, 6 KPIs, filtros y resumen por local. */
export function SeguimientoSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Seguimiento de Remanentes">
      <div className="flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            <div className="h-9 w-full max-w-xl animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="h-9 w-36 animate-pulse rounded-lg bg-blue-500/15" />
          <div className="h-9 w-44 animate-pulse rounded-lg bg-violet-500/15" />
        </div>
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {BORDES_KPI.map((borde, i) => (
          <div key={i} className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
            <div className="flex items-center justify-between">
              <div className="h-4 w-24 animate-pulse rounded bg-muted" />
              <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
            </div>
            <div className="mt-3 h-9 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-4 h-4 w-20 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
        {[64, 40, 40].map((w, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            <div className="h-9 animate-pulse rounded-lg bg-muted" style={{ width: `${w * 0.25}rem` }} />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
          <div className="h-8 w-36 animate-pulse rounded-lg bg-emerald-500/15" />
        </div>
        <div className="border-t border-border/70">
          <div className="flex gap-3 bg-muted/40 px-3 py-3">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-3 flex-1 animate-pulse rounded bg-muted" />
            ))}
          </div>
          {Array.from({ length: 8 }, (_, f) => (
            <div key={f} className="flex items-center gap-3 border-b border-border/60 px-3 py-3 last:border-b-0">
              <div className="h-4 flex-[2] animate-pulse rounded bg-muted" />
              <div className="h-4 flex-1 animate-pulse rounded-full bg-violet-500/15" />
              <div className="h-4 w-12 animate-pulse rounded bg-muted" />
              <div className="h-4 w-12 animate-pulse rounded bg-muted" />
              <div className="flex h-2 flex-[2] overflow-hidden rounded-full">
                {BARRA_ESTADOS.map((c) => (
                  <div key={c} className={`h-full flex-1 animate-pulse ${c}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
