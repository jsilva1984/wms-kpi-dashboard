/**
 * Skeletons de Expedición › Etiquetas con la forma real de la pantalla (tarjeta de impresión con vista previa 10×15
 * + historial). Sin "use client": se usan en `loading.tsx` y como fallback de `<Suspense>`.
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

export function EtiquetasSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando Etiquetas">
      {/* Imprimir etiquetas: cantidad + próxima + impresora | vista previa 10×15 (832×1206) */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5">
        <Encabezado icono="bg-teal-500/15" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex flex-1 flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                <div className="h-10 w-40 animate-pulse rounded-lg bg-muted" />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="h-3 w-16 animate-pulse rounded bg-muted" />
                <div className="h-7 w-48 animate-pulse rounded bg-teal-500/15" />
              </div>
            </div>
            <div className="h-9 w-full max-w-md animate-pulse rounded-lg bg-teal-500/10" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
            <div className="h-10 w-52 animate-pulse rounded-lg bg-teal-500/25" />
          </div>
          <div className="aspect-[832/1206] w-[220px] shrink-0 animate-pulse self-center rounded-md bg-muted sm:self-start" />
        </div>
      </div>

      {/* Historial */}
      <div className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5">
        <Encabezado icono="bg-violet-500/15" />
        <div className="h-10 w-full animate-pulse rounded-lg bg-blue-500/10" />
        <div className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/70">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-3 py-3">
              <div className="h-4 w-64 animate-pulse rounded bg-muted" />
              <div className="h-4 w-10 animate-pulse rounded bg-blue-500/15" />
              <div className="h-5 w-20 animate-pulse rounded-md bg-emerald-500/15" />
              <div className="hidden h-4 w-32 animate-pulse rounded bg-muted/70 md:block" />
              <div className="ml-auto h-8 w-24 animate-pulse rounded-lg bg-teal-500/10" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Página completa (título + cuerpo) para `loading.tsx`. */
export function PaginaEtiquetasSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <EtiquetasSkeleton />
    </div>
  );
}
