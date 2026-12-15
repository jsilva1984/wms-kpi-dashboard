/**
 * Skeletons de Avance Plan (Carga Inicial y Remanentes) y del bloque Feriados.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { GraficoSkeleton, KpisSkeletonFila } from "@/components/noecom/NoEcomSkeletons";

/** Tabla "Detalle del plan": encabezado de 7 columnas + una fila + notas al pie. */
function DetallePlanSkeleton() {
  return (
    <div className="rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card">
      <div className="px-5 pt-4 pb-3">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="mt-1.5 h-4 w-72 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <div className="border-t border-border/70">
        <div className="flex gap-3 bg-muted/40 px-3 py-3">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="h-8 flex-1 animate-pulse rounded bg-muted" />
          ))}
        </div>
        <div className="flex gap-3 px-3 py-4">
          {Array.from({ length: 7 }, (_, i) => (
            <div
              key={i}
              className={`h-6 flex-1 animate-pulse rounded ${i === 6 ? "bg-emerald-500/15" : i === 4 ? "bg-violet-500/15" : "bg-blue-500/10"}`}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-border/70 px-5 py-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-3 w-96 max-w-full animate-pulse rounded bg-muted/70" />
        ))}
      </div>
    </div>
  );
}

/** Avance Plan: línea de producción cargada, detalle del plan, 6 KPIs, gráfico y (CI) archivos de la temporada. */
export function AvancePlanSkeleton({ conArchivos = false }: { conArchivos?: boolean }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Avance Plan">
      <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />
      <DetallePlanSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpisSkeletonFila cantidad={6} />
      </div>
      <GraficoSkeleton />
      {conArchivos && (
        <div className="rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5">
          <div className="h-5 w-64 animate-pulse rounded bg-muted" />
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Bloque Feriados de Carga Datos: formulario + lista. */
export function FeriadosSkeleton() {
  return (
    <div
      className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5"
      aria-busy="true"
      aria-label="Cargando feriados"
    >
      <div className="h-5 w-32 animate-pulse rounded bg-muted" />
      <div className="mt-1.5 h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="h-10 animate-pulse rounded-lg bg-muted" />
        <div className="h-10 animate-pulse rounded-lg bg-muted" />
        <div className="h-10 w-32 animate-pulse rounded-lg bg-blue-500/20" />
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {Array.from({ length: 3 }, (_, i) => (
          <div
            key={i}
            className="h-12 animate-pulse rounded-lg border border-border/70 border-l-4 border-l-violet-500 bg-muted/30"
          />
        ))}
      </div>
    </div>
  );
}
