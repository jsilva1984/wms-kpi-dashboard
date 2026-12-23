/**
 * Skeletons de Ciclo del pedido (barra + selector de mercadería + filtros + etapas + KPIs + tabla).
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { BarraActualizarSkeleton } from "@/components/ingesta/BarraActualizarSkeleton";
import {
  FiltrosSkeletonSimple,
  KpisSkeletonFila,
  TablaSkeleton,
  TituloSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

const BORDES_ETAPA = [
  "border-t-blue-500",
  "border-t-violet-500",
  "border-t-amber-500",
  "border-t-blue-500",
  "border-t-violet-500",
  "border-t-emerald-500",
] as const;

/** Cuerpo de la pantalla (sin título ni barra). */
export function CicloSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando ciclo del pedido">
      {/* Selector de mercadería: dos renglones en celular, uno desde sm. */}
      <div className="h-[86px] w-full max-w-[30rem] animate-pulse rounded-xl border border-border/70 bg-muted sm:h-[46px]" />
      <FiltrosSkeletonSimple campos={5} />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {BORDES_ETAPA.map((borde, i) => (
          <div key={i} className={`rounded-xl border border-border/70 border-t-2 bg-card p-3 sm:p-4 ${borde}`}>
            <div className="h-7 w-24 max-w-full animate-pulse rounded bg-muted" />
            <div className="mt-2 h-8 w-16 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-4 w-20 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <KpisSkeletonFila cantidad={5} />
      </div>
      {/* Nota de días hábiles: ocupa más renglones cuanto más angosta la pantalla. */}
      <div className="-mt-4 h-20 w-full animate-pulse rounded bg-muted/70 sm:h-12 lg:h-8" />
      <TablaSkeleton filas={10} columnas={11} />
    </div>
  );
}

/** Barra + cuerpo (fallback del `<Suspense>` de la página). */
export function CicloConBarraSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <BarraActualizarSkeleton />
      <CicloSkeleton />
    </div>
  );
}

/** Página completa para `loading.tsx`. */
export function PaginaCicloSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      <CicloConBarraSkeleton />
    </div>
  );
}
