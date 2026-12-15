/**
 * Skeletons de Status Remanentes con la forma real de cada pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { FeriadosSkeleton } from "@/components/avance/AvanceSkeletons";
import { FiltrosSkeleton, KpisSkeleton, TablaSkeleton } from "@/components/noecom/NoEcomSkeletons";

export { PaginaCISkeleton as PaginaRemSkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";

/** Resumen: última actualización + "Ver ocultos", filtros, 6 KPIs y tabla marca · archivo. */
export function ResumenRemSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando resumen de Remanentes">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />
        <div className="h-8 w-36 animate-pulse rounded-lg bg-violet-500/15" />
      </div>
      <FiltrosSkeleton campos={3} />
      <KpisSkeleton cantidad={6} />
      <TablaSkeleton filas={8} columnas={9} />
    </div>
  );
}

function BloqueSkeleton({
  borde,
  boton,
  children,
}: {
  borde: string;
  boton: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
      <div className="h-5 w-48 animate-pulse rounded bg-muted" />
      <div className="mt-1.5 h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      <div className="mt-5">{children}</div>
      <div className={`mt-5 h-9 w-40 animate-pulse rounded-lg ${boton}`} />
    </div>
  );
}

function CampoSkeleton({ alto = "h-10" }: { alto?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-3 w-24 animate-pulse rounded bg-muted" />
      <div className={`${alto} w-full animate-pulse rounded-lg bg-muted`} />
    </div>
  );
}

/** Carga Datos: archivos manuales (textarea + lista) y plan. */
export function CargaDatosRemSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando datos de Remanentes">
      <BloqueSkeleton borde="border-t-amber-500" boton="bg-blue-500/20">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CampoSkeleton alto="h-40" />
          </div>
          <CampoSkeleton />
        </div>
        <div className="mt-6 flex flex-col gap-2">
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-lg border border-border/70 border-l-4 border-l-amber-500 bg-muted/30"
            />
          ))}
        </div>
      </BloqueSkeleton>
      <BloqueSkeleton borde="border-t-blue-500" boton="bg-blue-500/20">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <CampoSkeleton key={i} />
          ))}
        </div>
      </BloqueSkeleton>
      <FeriadosSkeleton />
    </div>
  );
}
