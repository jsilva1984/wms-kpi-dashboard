/**
 * Skeletons de Asignar pickers con la forma real de la pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

/** Filas de la tabla de olas (dentro de la tarjeta, debajo del encabezado). */
export function TablaOlasPickersSkeleton() {
  return (
    <div aria-busy="true" aria-label="Leyendo las olas del WMS">
      <div className="border-t border-border/70">
        <div className="flex gap-3 bg-muted/40 px-3 py-3">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="h-3 flex-1 animate-pulse rounded bg-muted" />
          ))}
        </div>
        {Array.from({ length: 6 }, (_, f) => (
          <div key={f} className="flex items-center gap-3 border-b border-border/60 px-3 py-3 last:border-b-0">
            <div className="h-4 w-4 animate-pulse rounded bg-blue-500/20" />
            <div className="h-8 flex-[2] animate-pulse rounded-lg bg-muted" />
            <div className="h-8 flex-[2] animate-pulse rounded-md bg-muted/70" />
            <div className={`h-5 w-16 animate-pulse rounded-md ${f % 2 === 0 ? "bg-amber-500/15" : "bg-blue-500/15"}`} />
            {Array.from({ length: 4 }, (_, p) => (
              <div key={p} className="h-8 flex-1 animate-pulse rounded bg-emerald-500/10" />
            ))}
            <div className="h-4 w-12 animate-pulse rounded bg-blue-500/15" />
            <div className="h-8 w-16 animate-pulse rounded-md bg-muted" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
        <div className="h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
        <div className="h-9 w-52 animate-pulse rounded-lg bg-blue-500/20" />
      </div>
    </div>
  );
}

/** Pestaña Olas completa: reglas + tarjeta de la tabla. */
export function OlasPickersSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando las olas">
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="h-12 animate-pulse rounded-xl border border-l-4 border-amber-500/30 border-l-amber-500 bg-amber-500/[0.06]" />
          <div className="h-12 animate-pulse rounded-xl border border-l-4 border-blue-500/30 border-l-blue-500 bg-blue-500/[0.06]" />
          <div className="h-12 animate-pulse rounded-xl border border-l-4 border-violet-500/30 border-l-violet-500 bg-violet-500/[0.06]" />
        </div>
        <div className="h-3 w-52 animate-pulse rounded bg-muted" />
      </div>
      <div className="rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 animate-pulse rounded-lg bg-blue-500/15" />
            <div className="flex flex-col gap-1.5">
              <div className="h-5 w-72 max-w-full animate-pulse rounded bg-muted" />
              <div className="h-3 w-56 max-w-full animate-pulse rounded bg-muted/70" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-5 w-28 animate-pulse rounded-md bg-blue-500/15" />
            <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
          </div>
        </div>
        <TablaOlasPickersSkeleton />
      </div>
    </div>
  );
}

/** Resumen por día + tabla de registros del historial. */
export function HistorialPickersSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando el historial">
      <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-4">
        <div className="mb-3 h-4 w-32 animate-pulse rounded bg-muted" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-border/60 py-2.5">
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-4 flex-1 animate-pulse rounded bg-violet-500/10" />
            <div className="h-4 flex-1 animate-pulse rounded bg-emerald-500/10" />
            <div className="h-4 flex-1 animate-pulse rounded bg-blue-500/10" />
            <div className="h-4 flex-[2] animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4">
        <div className="mb-3 h-4 w-40 animate-pulse rounded bg-muted" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-border/60 py-2.5">
            <div className="h-4 w-28 animate-pulse rounded bg-muted/70" />
            <div className="h-4 w-20 animate-pulse rounded bg-muted/70" />
            <div className="h-4 flex-[2] animate-pulse rounded bg-muted" />
            <div className={`h-5 w-16 animate-pulse rounded-md ${i % 2 === 0 ? "bg-amber-500/15" : "bg-blue-500/15"}`} />
            <div className="h-4 flex-1 animate-pulse rounded bg-blue-500/10" />
            <div className="h-4 flex-[2] animate-pulse rounded bg-muted/70" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pantalla completa (sin título de página): pestañas + pestaña Olas. */
export function PickersSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Asignar pickers">
      <div className="flex gap-1 border-b border-border/70">
        <div className="mb-1 h-8 w-24 animate-pulse rounded-md bg-blue-500/20" />
        <div className="mb-1 h-8 w-24 animate-pulse rounded-md bg-muted" />
      </div>
      <OlasPickersSkeleton />
    </div>
  );
}
