/**
 * Skeletons de Producción con la forma real de cada pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

import { FiltrosSkeleton, KpisSkeleton, TituloSkeleton } from "@/components/noecom/NoEcomSkeletons";

function TablaProduccionSkeleton({ filas = 10 }: { filas?: number }) {
  return (
    <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card">
      <div className="px-5 pt-4 pb-3">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <div className="border-t border-border/70">
        <div className="flex gap-3 bg-muted/40 px-3 py-3">
          {[1, 2, 1, 1, 2].map((flex, i) => (
            <div key={i} className="h-3 animate-pulse rounded bg-muted" style={{ flex }} />
          ))}
        </div>
        {Array.from({ length: filas }, (_, f) => (
          <div
            key={f}
            className="flex items-center gap-3 border-b border-border/60 px-3 py-3 last:border-b-0"
          >
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="flex-[2]">
              <div className="h-5 w-32 animate-pulse rounded-md bg-violet-500/10" />
            </div>
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-4 flex-1 animate-pulse rounded bg-violet-500/10" />
            <div className="flex flex-[2] items-center gap-2">
              <div
                className="h-1.5 animate-pulse rounded-full bg-violet-500/20"
                style={{ width: `${30 + ((f * 37) % 60)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ResumenProduccionSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando producción">
      <FiltrosSkeleton campos={1} />
      <KpisSkeleton cantidad={4} />
      <TablaProduccionSkeleton filas={10} />
    </div>
  );
}

export function ImportarProduccionSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando importación">
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="h-4 w-full max-w-xl animate-pulse rounded bg-muted/70" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
        <div className="flex flex-wrap items-end gap-3">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
              <div className="h-9 w-44 animate-pulse rounded-lg bg-muted" />
            </div>
          ))}
          <div className="h-9 w-28 animate-pulse rounded-lg bg-blue-500/15" />
        </div>
      </div>
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaProduccionSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      {children}
    </div>
  );
}
