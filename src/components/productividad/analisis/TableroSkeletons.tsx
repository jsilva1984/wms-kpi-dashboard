/**
 * Skeletons del tablero de análisis de Productividad del CD (barra + filtros + pestañas +
 * KPIs + tabla). Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { FiltrosSkeleton, KpisSkeleton, TablaSkeleton, TituloSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { BarraProductividadSkeleton } from "@/components/productividad/ProductividadSkeletons";

/** Filtros + pestañas + KPIs + tabla (lo que va debajo de la barra de Actualizar). */
export function AnalisisSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando análisis de productividad">
      <FiltrosSkeleton campos={6} />
      <div className="flex gap-2 border-b border-border/70 pb-2">
        {[80, 84, 80, 150, 96, 120].map((w, i) => (
          <span
            key={i}
            className={`h-8 animate-pulse rounded-md ${i === 0 ? "bg-blue-500/20" : "bg-muted"}`}
            style={{ width: w }}
          />
        ))}
      </div>
      <KpisSkeleton cantidad={4} />
      <TablaSkeleton filas={8} columnas={9} />
    </div>
  );
}

/** Cuerpo del módulo: barra de Actualizar + análisis. */
export function TableroProductividadSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando productividad">
      <BarraProductividadSkeleton />
      <AnalisisSkeleton />
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaTableroProductividadSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      <TableroProductividadSkeleton />
    </div>
  );
}
