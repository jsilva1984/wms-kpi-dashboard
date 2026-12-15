/**
 * Skeletons de Pendiente de Despacho (barra + filtros + KPIs + tabla por cliente).
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { BarraActualizarSkeleton } from "@/components/ingesta/BarraActualizarSkeleton";
import {
  FiltrosSkeleton,
  KpisSkeleton,
  TablaSkeleton,
  TituloSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

/** Barra "Actualizar desde WMS" (misma caja que la real; la genérica de un solo botón). */
export const BarraDespachoSkeleton = BarraActualizarSkeleton;

/** Solo la tabla por cliente (subtotal arriba + filas). */
export function TablaDespachoSkeleton({ columnas = 4 }: { columnas?: number }) {
  return <TablaSkeleton filas={10} columnas={columnas} />;
}

/** Cuerpo de una pantalla (sin título ni barra): encabezado, filtros, KPIs y tabla. */
export function PendientesDespachoSkeleton({ columnas = 4 }: { columnas?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando pendientes de despacho">
      <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />
      <FiltrosSkeleton campos={5} />
      <KpisSkeleton cantidad={4} />
      <TablaDespachoSkeleton columnas={columnas} />
    </div>
  );
}

/**
 * Página completa (título + cuerpo) para los `loading.tsx` del módulo. No incluye la barra:
 * la pone `pendiente-despacho/layout.tsx`, que queda visible mientras carga la página.
 */
export function PaginaDespachoSkeleton({ columnas = 4 }: { columnas?: number }) {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      <PendientesDespachoSkeleton columnas={columnas} />
    </div>
  );
}
