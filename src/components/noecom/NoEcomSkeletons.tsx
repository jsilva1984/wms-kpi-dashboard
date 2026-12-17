/**
 * Skeletons de Status No Ecom con la forma real de cada pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

const BORDES_KPI = [
  "border-t-blue-500",
  "border-t-blue-500",
  "border-t-blue-500",
  "border-t-amber-500",
  "border-t-amber-500",
  "border-t-emerald-500",
  "border-t-emerald-500",
  "border-t-violet-500",
] as const;

export function TituloSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <div className="h-7 w-72 max-w-full animate-pulse rounded-md bg-muted" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export function FiltrosSkeleton({ campos = 4 }: { campos?: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <div className="h-3 w-16 animate-pulse rounded bg-muted" />
          <div className="flex gap-1.5">
            <div className="h-9 w-28 animate-pulse rounded-lg bg-blue-500/15" />
            <div className="h-9 w-32 animate-pulse rounded-lg bg-muted" />
            <div className="h-9 w-24 animate-pulse rounded-lg bg-muted" />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <div className="h-3 w-16 animate-pulse rounded bg-muted" />
          <div className="h-9 w-56 animate-pulse rounded-lg bg-muted" />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {Array.from({ length: campos }, (_, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="h-3 w-20 animate-pulse rounded bg-muted" />
            <div className="h-9 w-40 animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function KpisSkeleton({ cantidad = 8 }: { cantidad?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: cantidad }, (_, i) => (
        <div
          key={i}
          className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${BORDES_KPI[i % BORDES_KPI.length]}`}
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="mt-3 h-9 w-32 animate-pulse rounded bg-muted" />
          <div className="mt-4 h-4 w-20 animate-pulse rounded bg-muted/70" />
        </div>
      ))}
    </div>
  );
}

export function TablaSkeleton({
  filas = 8,
  columnas = 9,
  conTitulo = true,
}: {
  filas?: number;
  columnas?: number;
  conTitulo?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card">
      {conTitulo && (
        <div className="px-5 pt-4 pb-3">
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
        </div>
      )}
      <div className="border-t border-border/70">
        <div className="flex gap-3 bg-muted/40 px-3 py-3">
          {Array.from({ length: columnas }, (_, i) => (
            <div key={i} className="h-3 flex-1 animate-pulse rounded bg-muted" />
          ))}
        </div>
        <div className="flex gap-3 border-b-2 border-blue-500/30 bg-blue-500/[0.06] px-3 py-3">
          {Array.from({ length: columnas }, (_, i) => (
            <div key={i} className="h-4 flex-1 animate-pulse rounded bg-blue-500/15" />
          ))}
        </div>
        {Array.from({ length: filas }, (_, f) => (
          <div key={f} className="flex gap-3 border-b border-border/60 px-3 py-3 last:border-b-0">
            {Array.from({ length: columnas }, (_, c) => (
              <div
                key={c}
                className={`h-4 flex-1 animate-pulse rounded ${c === columnas - 1 || c === columnas - 2 ? "bg-emerald-500/10" : "bg-muted"}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function GraficoSkeleton() {
  return (
    <div className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
      <div className="h-5 w-64 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      <div className="mt-5 flex h-[300px] items-end gap-3">
        {[55, 70, 45, 85, 60, 75, 50].map((h, i) => (
          <div key={i} className="flex flex-1 flex-col justify-end gap-0.5" style={{ height: `${h}%` }}>
            <div className="flex-[3] animate-pulse rounded-t bg-blue-500/15" />
            <div className="flex-[2] animate-pulse bg-emerald-500/15" />
            <div className="flex-1 animate-pulse bg-violet-500/15" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Cuerpos por pantalla (sin título) ---------------- */

export function ResumenNoEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando resumen">
      <FiltrosSkeleton campos={3} />
      <KpisSkeleton cantidad={8} />
      <TablaSkeleton filas={6} columnas={9} />
      <GraficoSkeleton />
    </div>
  );
}

export function PorFechaNoEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando por fecha">
      <FiltrosSkeleton campos={4} />
      <TablaSkeleton filas={10} columnas={9} />
    </div>
  );
}

export function PorPedidosNoEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando por pedidos">
      <FiltrosSkeleton campos={6} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <KpisSkeletonFila cantidad={5} />
      </div>
      <TablaSkeleton filas={12} columnas={11} />
    </div>
  );
}

export function PorClientesNoEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando por clientes">
      <FiltrosSkeleton campos={7} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <KpisSkeletonFila cantidad={6} />
      </div>
      <TablaSkeleton filas={8} columnas={6} />
    </div>
  );
}

export function PendientesNoEcomSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando pendientes de planificar">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpisSkeletonFila cantidad={4} />
      </div>
      <FiltrosSkeletonSimple campos={8} />
      <TablaSkeleton filas={12} columnas={12} />
    </div>
  );
}

/** Barra de filtros sin selector de rango de fechas (Pendientes). */
export function FiltrosSkeletonSimple({ campos }: { campos: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        {Array.from({ length: campos }, (_, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="h-3 w-20 animate-pulse rounded bg-muted" />
            <div className="h-9 w-40 animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tarjetas KPI sueltas (el grid lo pone el contenedor). */
export function KpisSkeletonFila({ cantidad }: { cantidad: number }) {
  return (
    <>
      {Array.from({ length: cantidad }, (_, i) => (
        <div
          key={i}
          className={`rounded-xl border border-border/70 border-t-2 bg-card p-5 ${BORDES_KPI[(i + 2) % BORDES_KPI.length]}`}
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="mt-3 h-9 w-28 animate-pulse rounded bg-muted" />
          <div className="mt-4 h-4 w-16 animate-pulse rounded bg-muted/70" />
        </div>
      ))}
    </>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaNoEcomSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <TituloSkeleton />
      {children}
    </div>
  );
}
