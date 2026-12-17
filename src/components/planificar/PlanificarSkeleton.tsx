/**
 * Skeleton de Planificar pedidos con la forma real de la pantalla.
 * Sin "use client": se usa en `loading.tsx` y como fallback de `<Suspense>`.
 */

function Encabezado({ icono }: { icono: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`h-9 w-9 animate-pulse rounded-lg ${icono}`} />
      <div className="flex flex-col gap-1.5">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-64 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
    </div>
  );
}

export function PlanificarSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Planificar pedidos">
      {/* Cabecera de lectura */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500/50" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />
          <div className="h-5 w-24 animate-pulse rounded-md bg-violet-500/15" />
        </div>
        <div className="h-9 w-36 animate-pulse rounded-lg bg-blue-500/20" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Árbol */}
        <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-5">
          <Encabezado icono="bg-blue-500/15" />
          <div className="flex flex-wrap gap-2">
            <div className="h-9 w-48 animate-pulse rounded-lg bg-blue-500/10" />
            <div className="h-9 w-56 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="h-6 w-20 animate-pulse rounded-full bg-violet-500/10" />
            ))}
          </div>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-border/70 border-l-4 border-l-blue-500 p-3">
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 animate-pulse rounded bg-muted" />
                <div className="h-4 w-40 animate-pulse rounded bg-muted" />
                <div className="ml-auto h-4 w-24 animate-pulse rounded bg-muted/70" />
              </div>
              {Array.from({ length: 2 }, (_, j) => (
                <div key={j} className="ml-6 flex items-center gap-2">
                  <div className="h-4 w-4 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-56 animate-pulse rounded bg-muted/70" />
                  <div className="ml-auto h-5 w-10 animate-pulse rounded-md bg-amber-500/15" />
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Plan en armado */}
        <div className="flex h-fit flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5">
          <Encabezado icono="bg-emerald-500/15" />
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <div className="h-3 w-28 animate-pulse rounded bg-muted" />
              <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
            </div>
          ))}
          <div className="h-9 w-full animate-pulse rounded-lg bg-emerald-500/20" />
        </div>
      </div>

      {/* Planes cerrados */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <Encabezado icono="bg-violet-500/15" />
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="flex gap-3 rounded-xl border border-border/70 border-l-4 border-l-blue-500 p-4">
            <div className="h-4 w-4 animate-pulse rounded bg-muted" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex gap-2">
                <div className="h-5 w-40 animate-pulse rounded bg-muted" />
                <div className="h-5 w-20 animate-pulse rounded-md bg-blue-500/15" />
                <div className="h-5 w-16 animate-pulse rounded-md bg-teal-500/15" />
              </div>
              <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted/70" />
            </div>
            <div className="h-8 w-20 animate-pulse rounded-lg bg-rose-500/15" />
          </div>
        ))}
      </div>

      {/* Historial */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5">
        <Encabezado icono="bg-amber-500/15" />
        {["bg-emerald-500/15", "bg-rose-500/15", "bg-amber-500/15"].map((c, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-border/60 pt-3">
            <div className={`h-5 w-20 animate-pulse rounded-md ${c}`} />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-4 w-28 animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
    </div>
  );
}
