/**
 * Skeletons de Status Ecom con la forma real de cada pantalla (reusa las piezas de No Ecom).
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import {
  FiltrosSkeleton,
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
