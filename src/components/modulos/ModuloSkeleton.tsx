/** Skeleton de módulo: `loading.tsx` y fallback de `<Suspense>` de las páginas de módulo. */
export function ModuloSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando módulo">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-64 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-md bg-muted" />
      </div>
      <div className="rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="h-12 w-12 animate-pulse rounded-xl bg-blue-500/15" />
          <div className="flex flex-1 flex-col gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="h-5 w-48 animate-pulse rounded bg-muted" />
                <div className="h-5 w-28 animate-pulse rounded-full bg-amber-500/15" />
              </div>
              <div className="h-4 w-full max-w-md animate-pulse rounded bg-muted" />
            </div>
            <div className="flex flex-col gap-2">
              <div className="h-3 w-36 animate-pulse rounded bg-muted" />
              <div className="flex flex-wrap gap-2">
                <div className="h-7 w-24 animate-pulse rounded-full bg-emerald-500/15" />
                <div className="h-7 w-20 animate-pulse rounded-full bg-violet-500/15" />
                <div className="h-7 w-28 animate-pulse rounded-full bg-blue-500/15" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
