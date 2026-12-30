/** Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`. */

import { Kpi, Tabla } from "@/components/expedicion/HojaRutaSkeleton";

export function KpiControlGuiasSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando KPI de control de guías">
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
        <div className="h-3 w-12 animate-pulse rounded bg-muted" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-8 w-24 animate-pulse rounded-lg bg-teal-500/15" />
          ))}
        </div>
        <div className="h-5 w-80 max-w-full animate-pulse rounded bg-muted" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Kpi borde="border-t-blue-500" />
        <Kpi borde="border-t-emerald-500" />
        <Kpi borde="border-t-violet-500" />
        <Kpi borde="border-t-violet-500" />
        <Kpi borde="border-t-amber-500" />
      </div>
      <Tabla />
    </div>
  );
}
