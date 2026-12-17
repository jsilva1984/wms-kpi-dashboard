/**
 * Skeletons de Exportaciones (Crear PL, Crear rótulos, Clientes) con la forma real de cada pantalla.
 * Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
 */

function Encabezado({ icono }: { icono: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`h-9 w-9 animate-pulse rounded-lg ${icono}`} />
      <div className="flex flex-col gap-1.5">
        <div className="h-5 w-36 animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-64 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
    </div>
  );
}

function Titulo() {
  return (
    <div className="flex flex-col gap-2">
      <div className="h-7 w-64 max-w-full animate-pulse rounded-md bg-muted" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
    </div>
  );
}

/** Destino (país + cliente) y Excel, lado a lado. */
function DestinoYExcel({ conOrigen }: { conOrigen: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-indigo-500 bg-card p-5">
        <Encabezado icono="bg-indigo-500/15" />
        <div className="h-10 w-48 animate-pulse rounded-lg bg-indigo-500/10" />
        <div className="flex flex-col gap-2 rounded-lg border border-border/70 p-3">
          <div className="h-3 w-28 animate-pulse rounded bg-muted" />
          <div className="h-4 w-64 max-w-full animate-pulse rounded bg-muted" />
          <div className="h-3.5 w-48 max-w-full animate-pulse rounded bg-muted/70" />
          <div className="h-3.5 w-40 max-w-full animate-pulse rounded bg-muted/70" />
        </div>
      </div>
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5">
        <Encabezado icono="bg-emerald-500/15" />
        <div className="h-16 w-full animate-pulse rounded-lg border-2 border-dashed border-indigo-500/20 bg-indigo-500/5" />
        {conOrigen ? (
          <div className="flex flex-col gap-1.5">
            <div className="h-3 w-40 animate-pulse rounded bg-muted" />
            <div className="h-10 w-52 animate-pulse rounded-lg bg-indigo-500/10" />
          </div>
        ) : (
          <div className="h-9 w-60 animate-pulse rounded-lg bg-emerald-500/15" />
        )}
      </div>
    </div>
  );
}

function BarraAccion() {
  return (
    <div className="flex justify-end border-t border-border/60 pt-4">
      <div className="h-10 w-48 animate-pulse rounded-lg bg-indigo-500/25" />
    </div>
  );
}

export function CrearPlSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Crear PL">
      <DestinoYExcel conOrigen={false} />
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-indigo-500 bg-card p-5">
        <Encabezado icono="bg-indigo-500/15" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <div className="h-3 w-32 animate-pulse rounded bg-muted" />
              <div className="h-10 w-full max-w-xs animate-pulse rounded-lg bg-muted" />
              <div className="h-3 w-64 max-w-full animate-pulse rounded bg-muted/70" />
            </div>
          ))}
        </div>
        <BarraAccion />
      </div>
    </div>
  );
}

export function CrearRotulosSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Crear rótulos">
      <DestinoYExcel conOrigen />
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <Encabezado icono="bg-violet-500/15" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {["border-t-blue-500", "border-t-amber-500", "border-t-emerald-500"].map((b) => (
            <div key={b} className={`flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 ${b} bg-card p-5`}>
              <div className="h-4 w-24 animate-pulse rounded bg-muted" />
              <div className="h-8 w-28 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
        <BarraAccion />
      </div>
      {/* Imprimir en Zebra: controles + vista previa 10×15 (832×1206) */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-indigo-500 bg-card p-5">
        <Encabezado icono="bg-indigo-500/15" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex flex-1 flex-col gap-3">
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
            <div className="h-10 w-52 animate-pulse rounded-lg bg-indigo-500/25" />
          </div>
          <div className="aspect-[832/1206] w-[220px] shrink-0 animate-pulse self-center rounded-md bg-muted sm:self-start" />
        </div>
      </div>
    </div>
  );
}

export function ClientesSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true" aria-label="Cargando clientes">
      {[0, 1].map((t) => (
        <div key={t} className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-indigo-500 bg-card p-5">
          <Encabezado icono="bg-indigo-500/15" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={`flex flex-col gap-1.5 ${i === 1 || i === 3 ? "sm:col-span-2" : ""}`}>
                <div className="h-3 w-28 animate-pulse rounded bg-muted" />
                <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
              </div>
            ))}
          </div>
          <BarraAccion />
        </div>
      ))}
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaExportacionesSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <Titulo />
      {children}
    </div>
  );
}
