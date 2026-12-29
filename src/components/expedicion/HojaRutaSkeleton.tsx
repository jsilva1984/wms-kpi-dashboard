/**
 * Skeletons de Expedición › Hoja de Ruta e › Histórico Despachados. Sin "use client": se usan en `loading.tsx` y como
 * fallback de `<Suspense>`.
 */

export function Campo({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="h-3 w-20 animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

export function Kpi({ borde }: { borde: string }) {
  return (
    <div className={`flex h-36 flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 ${borde}`}>
      <div className="h-4 w-28 animate-pulse rounded bg-muted" />
      <div className="h-9 w-20 animate-pulse rounded bg-muted" />
    </div>
  );
}

export function Tabla() {
  return (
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
            <div className="ml-auto h-8 w-24 shrink-0 animate-pulse rounded-lg bg-teal-500/15" />
          </div>
        ))}
      </div>
    </div>
  );
}

export const FILTROS ="grid grid-cols-1 gap-3 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4";

export function HojaRutaSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando hojas de ruta">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="h-9 w-52 animate-pulse rounded-lg bg-blue-500/25" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi borde="border-t-blue-500" />
        <Kpi borde="border-t-violet-500" />
        <Kpi borde="border-t-amber-500" />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5">
          <div className="h-5 w-40 animate-pulse rounded bg-muted" />
          <Campo />
          <Campo />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-teal-500/10" />
          ))}
        </div>
        <div className="h-44 animate-pulse rounded-xl border border-dashed border-teal-500/40 bg-teal-500/5" />
      </div>
      <div className={FILTROS}>
        <Campo className="lg:col-span-2" />
        <Campo />
      </div>
      <Tabla />
    </div>
  );
}

/** KPI y tabla: los filtros quedan a la vista mientras cambia el rango. */
export function ResultadosDespachadosSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando despachados">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Kpi borde="border-t-blue-500" />
        <Kpi borde="border-t-violet-500" />
      </div>
      <Tabla />
    </div>
  );
}

export function HistoricoDespachadosSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className={FILTROS}>
        <Campo />
        <Campo />
        <Campo className="lg:col-span-2" />
        <Campo />
        <Campo />
      </div>
      <ResultadosDespachadosSkeleton />
    </div>
  );
}
