import { cn } from "@/lib/utils";

const GRUPOS = [
  { filas: 6, chip: "bg-emerald-500/15", barra: "bg-emerald-500/40" },
  { filas: 5, chip: "bg-violet-500/15", barra: "bg-violet-500/40" },
  { filas: 3, chip: "bg-amber-500/15", barra: "bg-amber-500/40" },
] as const;

const COLUMNAS = 6;

/** Skeleton de la matriz de permisos (loading.tsx y fallback de Suspense). */
export function MatrizPermisosSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Cargando permisos">
      {/* Cabecera del usuario */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 animate-pulse rounded-full bg-violet-500/15" />
          <div className="flex flex-col gap-2">
            <div className="h-5 w-48 animate-pulse rounded bg-muted" />
            <div className="h-3.5 w-56 animate-pulse rounded bg-muted" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          <div className="h-6 w-11 animate-pulse rounded-full bg-violet-500/20" />
        </div>
      </div>

      {/* Plantillas */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-5">
        <div className="h-10 w-56 animate-pulse rounded-lg bg-muted" />
        <div className="flex flex-1 flex-wrap gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-24 animate-pulse rounded-full bg-muted" />
          ))}
        </div>
        <div className="h-9 w-36 animate-pulse rounded-lg bg-blue-500/25" />
      </div>

      {/* Matriz */}
      <div className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-rose-500 bg-card">
        <div className="flex items-end gap-2 border-b border-border px-4 py-3">
          <div className="h-4 w-52 shrink-0 animate-pulse rounded bg-muted" />
          {Array.from({ length: COLUMNAS }, (_, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-2">
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
              <div className="h-4 w-4 animate-pulse rounded bg-blue-500/20" />
            </div>
          ))}
        </div>
        {GRUPOS.map((g, gi) => (
          <div key={gi}>
            <div className={cn("flex items-center gap-2 px-4 py-2", g.chip)}>
              <div className={cn("h-4 w-1 rounded-full", g.barra)} />
              <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
            </div>
            {Array.from({ length: g.filas }, (_, f) => (
              <div key={f} className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
                <div className="h-3.5 w-52 shrink-0 animate-pulse rounded bg-muted" />
                {Array.from({ length: COLUMNAS }, (_, c) => (
                  <div key={c} className="flex flex-1 justify-center">
                    <div className={cn("h-4 w-4 animate-pulse rounded", g.chip)} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
