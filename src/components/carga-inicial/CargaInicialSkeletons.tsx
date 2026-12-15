/**
 * Skeletons de Status Carga Inicial con la forma real de cada pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { FeriadosSkeleton } from "@/components/avance/AvanceSkeletons";
import {
  FiltrosSkeleton,
  KpisSkeleton,
  TablaSkeleton,
  TituloSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

function LineaActualizacion() {
  return <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />;
}

/** Resumen: última actualización, filtros, 6 KPIs y tabla marca · curva. */
export function ResumenCISkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando resumen de Carga Inicial">
      <LineaActualizacion />
      <FiltrosSkeleton campos={3} />
      <KpisSkeleton cantidad={6} />
      <TablaSkeleton filas={8} columnas={8} />
    </div>
  );
}

function TarjetaColeccionSkeleton() {
  return (
    <div className="rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card">
      <div className="flex flex-col gap-2 px-5 pt-4 pb-3">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="flex gap-1.5">
          <div className="h-5 w-16 animate-pulse rounded-full bg-blue-500/15" />
          <div className="h-5 w-20 animate-pulse rounded-full bg-violet-500/15" />
          <div className="h-5 w-24 animate-pulse rounded-full bg-violet-500/15" />
        </div>
      </div>
      <div className="border-t border-border/70">
        {Array.from({ length: 4 }, (_, f) => (
          <div key={f} className="flex gap-3 border-b border-border/60 px-3 py-3 last:border-b-0">
            {Array.from({ length: 7 }, (_, c) => (
              <div
                key={c}
                className={`h-4 flex-1 animate-pulse rounded ${c === 6 ? "bg-emerald-500/10" : c === 4 ? "bg-amber-500/15" : "bg-muted"}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Colecciones: filtros, barra de subtotal y tarjetas por colección. */
export function ColeccionesCISkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando colecciones">
      <LineaActualizacion />
      <FiltrosSkeleton campos={4} />
      <div className="h-16 animate-pulse rounded-xl border border-blue-500/30 bg-blue-500/[0.06]" />
      <TarjetaColeccionSkeleton />
      <TarjetaColeccionSkeleton />
    </div>
  );
}

function BloqueSkeleton({ borde, campos }: { borde: string; campos: number }) {
  return (
    <div className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
      <div className="h-5 w-48 animate-pulse rounded bg-muted" />
      <div className="mt-1.5 h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: campos }, (_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
      <div className="mt-5 h-9 w-40 animate-pulse rounded-lg bg-blue-500/20" />
    </div>
  );
}

/** Carga Datos: plan, temporada y artículos master. */
export function CargaDatosCISkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando datos del plan">
      <BloqueSkeleton borde="border-t-blue-500" campos={4} />
      <BloqueSkeleton borde="border-t-violet-500" campos={1} />
      <BloqueSkeleton borde="border-t-amber-500" campos={2} />
      <FeriadosSkeleton />
    </div>
  );
}

/**
 * Página completa (título + cuerpo) para los `loading.tsx`. No incluye la barra:
 * la pone `carga-inicial/layout.tsx`, que queda visible mientras carga la página.
 */
export function PaginaCISkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      {children}
    </div>
  );
}
