/**
 * Skeletons de Status de oleadas con la forma real de la pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { KpisSkeleton, TablaSkeleton } from "@/components/noecom/NoEcomSkeletons";

/** KPIs + tabla (los filtros ya están en pantalla mientras se lee el WMS). */
export function ResultadosOleadasSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Leyendo las oleadas del WMS">
      <KpisSkeleton cantidad={4} />
      <TablaSkeleton filas={8} columnas={5} />
    </div>
  );
}

/** Pantalla completa (sin título de página). */
export function StatusOleadasSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Status de oleadas">
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="h-9 w-36 animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-36 animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-56 max-w-full animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-32 animate-pulse rounded-lg bg-blue-500/15 sm:ml-auto" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="h-8 w-20 animate-pulse rounded-lg bg-blue-500/20" />
          <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
          <div className="h-8 w-28 animate-pulse rounded-lg bg-blue-500/10" />
          <div className="h-8 w-40 animate-pulse rounded-lg bg-amber-500/10" />
          <div className="h-8 w-32 animate-pulse rounded-lg bg-rose-500/10" />
          <div className="h-8 w-32 animate-pulse rounded-lg bg-violet-500/10" />
          <div className="h-8 w-28 animate-pulse rounded-lg bg-emerald-500/10" />
        </div>
      </div>
      <ResultadosOleadasSkeleton />
    </div>
  );
}
