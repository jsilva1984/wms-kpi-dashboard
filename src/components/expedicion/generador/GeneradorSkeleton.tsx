/**
 * Skeletons del Generador de etiquetas con la forma de la pantalla. Sin "use client": se usan en `loading.tsx` y como
 * fallback de `<Suspense>`.
 */

const TARJETA = "flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5";

function Encabezado() {
  return (
    <div className="flex items-center gap-3">
      <div className="h-9 w-9 animate-pulse rounded-lg bg-teal-500/15" />
      <div className="h-5 w-32 animate-pulse rounded bg-muted" />
    </div>
  );
}

function CampoSkeleton({ ancho = "w-full" }: { ancho?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${ancho}`}>
      <div className="h-3 w-20 animate-pulse rounded bg-muted" />
      <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

export function ModelosSkeleton() {
  return (
    <>
      {["w-36", "w-44", "w-32"].map((ancho) => (
        <div key={ancho} aria-hidden className={`h-14 animate-pulse rounded-lg bg-muted ${ancho}`} />
      ))}
    </>
  );
}

export function EditorSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:grid-rows-[auto_1fr]"
      role="status"
      aria-busy="true"
      aria-label="Cargando el modelo"
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className={TARJETA}>
          <Encabezado />
          <CampoSkeleton ancho="w-full max-w-72" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <CampoSkeleton ancho="col-span-2 sm:col-span-1" />
            <CampoSkeleton />
            <CampoSkeleton />
          </div>
        </div>
        <div className={TARJETA}>
          <Encabezado />
          <div className="flex flex-wrap gap-4">
            <CampoSkeleton ancho="w-52" />
            <CampoSkeleton ancho="w-72 max-w-full" />
            <CampoSkeleton ancho="w-60" />
          </div>
          <CampoSkeleton ancho="w-full max-w-md" />
          <div className="h-6 w-72 max-w-full animate-pulse rounded bg-muted/70" />
        </div>
      </div>

      <div className={`${TARJETA} min-w-0 self-start lg:col-start-2 lg:row-span-2 lg:row-start-1`}>
        <Encabezado />
        <div className="mx-auto aspect-[10/15] w-full max-w-[19rem] animate-pulse rounded-md bg-muted" />
        <div className="flex items-center justify-between">
          <div className="h-9 w-9 animate-pulse rounded-lg bg-teal-500/15" />
          <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          <div className="h-9 w-9 animate-pulse rounded-lg bg-teal-500/15" />
        </div>
        <div className="h-4 w-20 animate-pulse self-center rounded bg-muted/70" />
      </div>

      <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">
        <div className={TARJETA}>
          <Encabezado />
          <CampoSkeleton ancho="w-full max-w-md" />
          <div className="h-10 w-32 animate-pulse rounded-lg bg-teal-500/25" />
        </div>
        <div className={TARJETA}>
          <Encabezado />
          <CampoSkeleton ancho="w-28" />
          <div className="h-10 w-52 animate-pulse rounded-lg bg-teal-500/15" />
          <div className="h-10 w-52 animate-pulse rounded-lg bg-teal-500/25" />
        </div>
      </div>
    </div>
  );
}

export function GeneradorSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando el generador de etiquetas">
      <div className="flex flex-col gap-2">
        <div className="h-4 w-36 animate-pulse rounded bg-muted" />
        <div className="flex flex-wrap gap-2">
          <div className="h-14 w-40 animate-pulse rounded-lg bg-teal-500/15" />
          <ModelosSkeleton />
        </div>
      </div>
      <EditorSkeleton />
    </div>
  );
}
