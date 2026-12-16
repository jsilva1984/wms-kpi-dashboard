/**
 * Skeleton de Status Remanentes › Predespacho con la forma real de la pantalla.
 * Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`.
 */

function Encabezado({ icono }: { icono: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`h-9 w-9 animate-pulse rounded-lg ${icono}`} />
      <div className="flex flex-col gap-1.5">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-72 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
    </div>
  );
}

/** Nuevo plan, planes pendientes y ejecutados. */
export function PredespachoSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Predespacho de Remanentes">
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5">
        <Encabezado icono="bg-teal-500/15" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="h-3 w-64 max-w-full animate-pulse rounded bg-muted" />
            <div className="h-40 w-full animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="flex flex-col gap-4">
            {[0, 1].map((i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <div className="h-3 w-28 animate-pulse rounded bg-muted" />
                <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 animate-pulse rounded-lg bg-blue-500/20" />
          <div className="h-9 w-32 animate-pulse rounded-lg bg-teal-500/15" />
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <Encabezado icono="bg-emerald-500/15" />
          <div className="h-5 w-36 animate-pulse rounded bg-muted" />
        </div>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex gap-3 rounded-xl border border-border/70 border-l-4 border-l-teal-500 p-4">
            <div className="h-4 w-4 animate-pulse rounded bg-muted" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex gap-2">
                <div className="h-5 w-48 animate-pulse rounded bg-muted" />
                <div className="h-5 w-24 animate-pulse rounded-md bg-teal-500/15" />
                <div className="h-5 w-14 animate-pulse rounded-md bg-blue-500/15" />
              </div>
              <div className="h-4 w-64 max-w-full animate-pulse rounded bg-muted/70" />
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: 6 }, (_, j) => (
                  <div key={j} className="h-5 w-20 animate-pulse rounded-md bg-muted/60" />
                ))}
              </div>
            </div>
          </div>
        ))}
        <div className="h-16 animate-pulse rounded-xl border-2 border-dashed border-emerald-500/30" />
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <Encabezado icono="bg-violet-500/15" />
        {["border-l-emerald-500", "border-l-amber-500", "border-l-emerald-500"].map((borde, i) => (
          <div key={i} className={`flex items-center gap-3 rounded-xl border border-border/70 border-l-4 p-3 ${borde}`}>
            <div className="h-5 w-20 animate-pulse rounded-md bg-emerald-500/15" />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted/70" />
            <div className="h-8 w-16 animate-pulse rounded-lg bg-rose-500/15" />
          </div>
        ))}
      </div>
    </div>
  );
}
