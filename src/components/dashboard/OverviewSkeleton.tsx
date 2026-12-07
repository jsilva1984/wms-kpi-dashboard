import { cn } from "@/lib/utils";

const CARD_ACCENTS = [
  "border-t-blue-500",
  "border-t-emerald-500",
  "border-t-violet-500",
  "border-t-amber-500",
] as const;

/** Skeleton compartido por `loading.tsx` y el estado `isPending` de ExecutiveOverview. */
export function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando resumen ejecutivo">
      {/* Encabezado */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="h-7 w-56 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-72 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="h-9 w-28 animate-pulse rounded-lg bg-muted" />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CARD_ACCENTS.map((accent) => (
          <div
            key={accent}
            className={cn("rounded-xl border border-border/70 border-t-2 bg-card p-5", accent)}
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 animate-pulse rounded bg-muted" />
              <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
            </div>
            <div className="mt-4 h-8 w-32 animate-pulse rounded bg-muted" />
            <div className="mt-4 flex items-center justify-between">
              <div className="h-5 w-20 animate-pulse rounded-md bg-muted" />
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            </div>
            <div className="mt-2.5 h-1.5 w-full animate-pulse rounded-full bg-muted" />
          </div>
        ))}
      </div>

      {/* Gráfico */}
      <div className="rounded-xl border border-border/70 bg-card p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="h-5 w-36 animate-pulse rounded bg-muted" />
            <div className="h-3 w-56 animate-pulse rounded bg-muted" />
          </div>
          <div className="h-4 w-40 animate-pulse rounded bg-muted" />
        </div>
        <div className="mt-5 h-[320px] w-full animate-pulse rounded-lg bg-muted" />
      </div>
    </div>
  );
}
