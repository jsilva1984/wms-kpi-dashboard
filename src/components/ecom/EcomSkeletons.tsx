/**
 * Skeletons de Status Ecom con la forma real de cada pantalla (reusa las piezas de No Ecom).
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import {
  FiltrosSkeleton,
  FiltrosSkeletonSimple,
  KpisSkeleton,
  KpisSkeletonFila,
  TablaSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export { PaginaNoEcomSkeleton as PaginaEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";

export function ResumenEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando resumen ecom">
      <FiltrosSkeleton campos={1} />
      <KpisSkeleton cantidad={8} />
      <TablaSkeleton filas={6} columnas={10} />
    </div>
  );
}

export function PorFechaEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando ecom por fecha">
      <FiltrosSkeleton campos={2} />
      <TablaSkeleton filas={10} columnas={9} />
    </div>
  );
}

/** Bordes literales de las 3 tarjetas de etapa (planificar / pickear / separar). */
const BORDES_ETAPA = ["border-t-blue-500", "border-t-amber-500", "border-t-violet-500"] as const;

export function PendientesEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando pendientes ecom">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {BORDES_ETAPA.map((borde) => (
          <div key={borde} className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
            <div className="flex items-center justify-between">
              <div className="h-4 w-24 animate-pulse rounded bg-muted" />
              <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
            </div>
            <div className="mt-3 h-9 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-4 h-4 w-28 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
      <FiltrosSkeletonSimple campos={8} />
      <TablaSkeleton filas={12} columnas={14} />
    </div>
  );
}

export function PorPedidosEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando ecom por pedidos">
      <FiltrosSkeleton campos={3} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <KpisSkeletonFila cantidad={5} />
      </div>
      <TablaSkeleton filas={12} columnas={11} />
    </div>
  );
}
