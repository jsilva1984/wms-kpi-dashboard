/**
 * Skeletons de Olas Ecom con la forma real de la pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

const BORDES_KPI = ["border-t-blue-500", "border-t-violet-500", "border-t-emerald-500", "border-t-amber-500"] as const;

/** Métricas + tabla de olas + pie (lo que depende de la propuesta). */
export function PropuestaOlasSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Leyendo la propuesta del WMS">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {BORDES_KPI.map((b) => (
          <div key={b} className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${b}`}>
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 animate-pulse rounded bg-muted" />
              <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
            </div>
            <div className="mt-3 h-9 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-4 h-4 w-20 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card">
        <div className="flex items-center gap-3 px-5 pt-4 pb-3">
          <div className="h-9 w-9 animate-pulse rounded-lg bg-violet-500/15" />
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        </div>
        <div className="border-t border-border/70">
          <div className="flex gap-3 bg-muted/40 px-3 py-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-3 flex-1 animate-pulse rounded bg-muted" />
            ))}
          </div>
          {Array.from({ length: 8 }, (_, f) => (
            <div key={f} className="flex items-center gap-3 border-b border-border/60 px-3 py-3 last:border-b-0">
              <div className="h-4 w-4 animate-pulse rounded bg-violet-500/20" />
              <div className="h-8 flex-[2] animate-pulse rounded-lg bg-muted" />
              <div className="h-4 flex-1 animate-pulse rounded bg-blue-500/10" />
              <div className="h-4 flex-1 animate-pulse rounded bg-emerald-500/10" />
              <div className="h-4 flex-[2] animate-pulse rounded bg-muted/70" />
              <div className="h-4 flex-1 animate-pulse rounded bg-muted/70" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
          <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted" />
          <div className="h-9 w-44 animate-pulse rounded-lg bg-violet-500/20" />
        </div>
      </div>
    </div>
  );
}

/** Pantalla completa (sin título de página). */
export function OlasEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Olas Ecom">
      {/* Cabecera de lectura */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500/50" />
          <div className="h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
        </div>
        <div className="h-9 w-36 animate-pulse rounded-lg bg-blue-500/20" />
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
        <div className="flex flex-wrap items-end gap-4">
          {[2, 2, 3].map((n, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="h-3 w-20 animate-pulse rounded bg-muted" />
              <div className="flex gap-1 rounded-lg border border-border/70 p-0.5">
                {Array.from({ length: n }, (_, j) => (
                  <div key={j} className={`h-8 w-24 animate-pulse rounded-md ${j === 0 ? "bg-blue-500/20" : "bg-muted"}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1">
            <div className="h-3 w-32 animate-pulse rounded bg-muted" />
            <div className="h-10 w-28 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="h-6 w-44 animate-pulse rounded-full bg-violet-500/10" />
          <div className="h-6 w-44 animate-pulse rounded-full bg-emerald-500/10" />
        </div>
      </div>

      <PropuestaOlasSkeleton />

      {/* Historial */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 animate-pulse rounded-lg bg-amber-500/15" />
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        </div>
        {["bg-emerald-500/15", "bg-rose-500/15", "bg-amber-500/15"].map((c, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-border/60 pt-3">
            <div className={`h-5 w-20 animate-pulse rounded-md ${c}`} />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-4 w-28 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
    </div>
  );
}
