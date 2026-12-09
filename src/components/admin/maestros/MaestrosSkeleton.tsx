import { cn } from "@/lib/utils";

/** Skeleton de la pantalla de Maestros (sin "use client": sirve para page.tsx y loading.tsx). */

const TARJETAS = [
  { borde: "border-t-blue-500", chip: "bg-blue-500/15" },
  { borde: "border-t-violet-500", chip: "bg-violet-500/15" },
  { borde: "border-t-amber-500", chip: "bg-amber-500/15" },
  { borde: "border-t-emerald-500", chip: "bg-emerald-500/15" },
] as const;

export function MaestrosSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Cargando maestros">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-4 w-full max-w-md animate-pulse rounded bg-muted" />
        <div className="h-9 w-44 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {TARJETAS.map((t, i) => (
          <div
            key={i}
            className={cn("overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card", t.borde)}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="h-4 w-40 animate-pulse rounded bg-muted" />
              <div className={cn("h-8 w-32 animate-pulse rounded-lg", t.chip)} />
            </div>
            <div className="flex flex-col gap-3 p-4">
              <div className="flex gap-3">
                <div className={cn("h-14 flex-1 animate-pulse rounded-lg", t.chip)} />
                <div className="h-14 flex-1 animate-pulse rounded-lg bg-muted" />
              </div>
              {Array.from({ length: 4 }, (_, f) => (
                <div key={f} className="h-4 animate-pulse rounded bg-muted" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
