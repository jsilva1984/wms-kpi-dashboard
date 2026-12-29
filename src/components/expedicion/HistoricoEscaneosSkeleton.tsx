/** Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`. */

import { Campo, FILTROS, Kpi, Tabla } from "@/components/expedicion/HojaRutaSkeleton";

/** KPI y tabla: los filtros quedan a la vista mientras cambia el rango. */
export function ResultadosEscaneosSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando escaneos">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi borde="border-t-violet-500" />
        <Kpi borde="border-t-emerald-500" />
        <Kpi borde="border-t-amber-500" />
        <Kpi borde="border-t-blue-500" />
      </div>
      <Tabla />
    </div>
  );
}

export function HistoricoEscaneosSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className={FILTROS}>
        <Campo />
        <Campo />
        <Campo className="lg:col-span-2" />
        <Campo />
      </div>
      <ResultadosEscaneosSkeleton />
    </div>
  );
}
