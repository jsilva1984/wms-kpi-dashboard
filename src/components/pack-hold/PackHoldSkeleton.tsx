/** Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`. */

import { Campo, FILTROS, Kpi } from "@/components/expedicion/HojaRutaSkeleton";

export function PackHoldSkeleton({ kpis = false }: { kpis?: boolean }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Pack and Hold">
      {kpis && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-5 w-56 animate-pulse rounded bg-muted" />
            <div className="h-9 w-32 animate-pulse rounded-lg bg-blue-500/25" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Kpi borde="border-t-blue-500" />
            <Kpi borde="border-t-emerald-500" />
            <Kpi borde="border-t-rose-500" />
            <Kpi borde="border-t-violet-500" />
            <Kpi borde="border-t-violet-500" />
          </div>
        </>
      )}
      <div className={FILTROS}>
        <Campo className="lg:col-span-2" />
        <Campo />
      </div>
      <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card">
        <div className="border-b border-border/70 px-5 py-3">
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        </div>
        <div className="flex flex-col divide-y divide-border/60 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-5 px-5 py-4">
              <div className="h-4 w-20 shrink-0 animate-pulse rounded bg-muted" />
              <div className="h-4 w-64 animate-pulse rounded bg-muted/70" />
              <div className="hidden h-4 w-24 animate-pulse rounded bg-violet-500/15 md:block" />
              <div className="ml-auto h-6 w-24 shrink-0 animate-pulse rounded-md bg-violet-500/15" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
