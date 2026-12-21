/**
 * Skeletons de Precios con la forma real de la pantalla (carga de SKU con vista agrupada + historial plegado).
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

function Encabezado() {
  return (
    <div className="flex items-center gap-3">
      <div className="h-9 w-9 animate-pulse rounded-lg bg-amber-500/15" />
      <div className="flex flex-col gap-1.5">
        <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
    </div>
  );
}

export function PreciosSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Precios">
      {/* Paso 1: textarea | vista agrupada + botones */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5 shadow-xs">
        <Encabezado />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            <div className="h-[11.5rem] w-full animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="h-3 w-32 animate-pulse rounded bg-muted" />
            <div className="flex h-[11.5rem] flex-col gap-2 rounded-lg border border-border/70 p-3">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex items-center justify-between gap-3">
                  <div className="h-4 w-28 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-8 animate-pulse rounded bg-amber-500/15" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
          <div className="h-9 w-24 animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-28 animate-pulse rounded-lg bg-blue-500/25" />
        </div>
      </div>

      {/* Últimas transferencias (plegado) */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 animate-pulse rounded-lg bg-violet-500/15" />
          <div className="h-5 w-44 animate-pulse rounded bg-muted" />
        </div>
        <div className="h-5 w-5 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaPreciosSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-[36rem] max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <PreciosSkeleton />
    </div>
  );
}
