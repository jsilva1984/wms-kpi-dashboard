/**
 * Skeletons de Expedición › Interlocales (KPI + formulario + filtros + tabla). Sin "use client": se usan en
 * `loading.tsx` y como fallback de `<Suspense>`.
 */

function CampoSkeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="h-3 w-20 animate-pulse rounded bg-muted" />
      <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

export function InterlocalesSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando interlocales">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {["border-t-blue-500", "border-t-violet-500"].map((borde) => (
          <div key={borde} className={`flex h-36 flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-9 w-20 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 animate-pulse rounded-lg bg-teal-500/20" />
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        </div>
        <div className="flex flex-wrap gap-2">
          {["w-28", "w-24", "w-40"].map((ancho) => (
            <div key={ancho} className={`h-10 animate-pulse rounded-lg bg-teal-500/15 ${ancho}`} />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 7 }, (_, i) => (
            <CampoSkeleton key={i} />
          ))}
          <CampoSkeleton className="sm:col-span-2 lg:col-span-4" />
        </div>
        <CampoSkeleton className="max-w-xl border-t border-border/60 pt-4" />
        <div className="flex justify-end gap-2 border-t border-border/60 pt-4">
          <div className="h-10 w-24 animate-pulse rounded-lg bg-muted" />
          <div className="h-10 w-44 animate-pulse rounded-lg bg-teal-500/25" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <CampoSkeleton className="lg:col-span-2" />
        <CampoSkeleton />
      </div>

      <div className="rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card">
        <div className="border-b border-border/70 px-5 py-3">
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        </div>
        <div className="flex flex-col divide-y divide-border/60 overflow-hidden">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-5 px-5 py-4">
              <div className="h-4 w-20 shrink-0 animate-pulse rounded bg-muted" />
              <div className="h-4 w-64 animate-pulse rounded bg-muted/70" />
              <div className="hidden h-4 w-24 animate-pulse rounded bg-violet-500/15 md:block" />
              <div className="hidden h-4 w-12 animate-pulse rounded bg-blue-500/15 md:block" />
              <div className="ml-auto h-8 w-24 shrink-0 animate-pulse rounded-lg bg-teal-500/15" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
