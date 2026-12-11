/**
 * Skeletons de Productividad del CD con la forma real de la pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { KpisSkeleton, TituloSkeleton } from "@/components/noecom/NoEcomSkeletons";

/** Barra "Datos hasta… / Actualizar". */
export function BarraProductividadSkeleton() {
  return (
    <div
      aria-hidden
      className="flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-1 h-2.5 w-2.5 animate-pulse rounded-full bg-blue-500/30" />
        <div className="flex flex-col gap-1.5">
          <span className="h-4 w-72 max-w-[60vw] animate-pulse rounded bg-muted" />
          <span className="h-3 w-56 max-w-[50vw] animate-pulse rounded bg-muted/70" />
        </div>
      </div>
      <span className="h-9 w-32 animate-pulse rounded-lg bg-blue-500/15" />
    </div>
  );
}

/** Tabla marca × mes. */
export function CoberturaProductividadSkeleton({ filas = 6 }: { filas?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando cobertura">
      <KpisSkeleton cantidad={4} />
      <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <div className="h-5 w-48 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
          </div>
          <div className="h-9 w-44 animate-pulse rounded-lg bg-violet-500/15" />
        </div>
        <div className="border-t border-border/70">
          <div className="flex gap-3 bg-muted/40 px-3 py-3">
            {[2, 1, 1, 1, 1, 1].map((flex, i) => (
              <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ flex }} />
            ))}
          </div>
          {Array.from({ length: filas }, (_, f) => (
            <div
              key={f}
              className="flex items-center gap-3 border-b border-border/60 px-3 py-3 last:border-b-0"
            >
              <div className="h-4 flex-[2] animate-pulse rounded bg-muted" />
              {Array.from({ length: 5 }, (_, c) => (
                <div key={c} className="flex flex-1 flex-col items-end gap-1">
                  <div
                    className={`h-5 w-12 animate-pulse rounded ${
                      (f + c) % 3 === 0 ? "bg-blue-500/15" : (f + c) % 3 === 1 ? "bg-violet-500/15" : "bg-muted"
                    }`}
                  />
                  <div className="h-3 w-8 animate-pulse rounded bg-muted/70" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Cuerpo del módulo (barra + cobertura). */
export function ProductividadSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando productividad">
      <BarraProductividadSkeleton />
      <CoberturaProductividadSkeleton />
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaProductividadSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      <ProductividadSkeleton />
    </div>
  );
}
