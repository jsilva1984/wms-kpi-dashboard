/** Skeleton del paso 1. Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`. */
export function ControlSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Cargando control de bultos">
      <div className="h-6 w-64 animate-pulse rounded bg-muted" />
      <div className="flex flex-col gap-2">
        <div className="aspect-4/3 w-full animate-pulse rounded-xl border border-teal-500/40 bg-teal-500/10" />
        <div className="h-12 animate-pulse rounded-lg bg-teal-500/15" />
      </div>
      <div className="flex flex-col gap-2">
        <div className="h-4 w-44 animate-pulse rounded bg-muted" />
        <div className="h-16 animate-pulse rounded-xl bg-teal-500/10" />
      </div>
    </div>
  );
}
