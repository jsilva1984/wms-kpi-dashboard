/**
 * Skeleton de la barra "Actualizar desde WMS" de un solo botón (misma caja que la real).
 * Sin "use client": se usa en `loading.tsx` y mientras carga el estado de la ingesta.
 */
export function BarraActualizarSkeleton() {
  return (
    <div
      aria-hidden
      className="flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-center gap-2.5">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-muted" />
        <span className="h-4 w-64 max-w-[60vw] animate-pulse rounded bg-muted" />
      </div>
      <span className="h-9 w-48 animate-pulse rounded-lg bg-blue-500/20" />
    </div>
  );
}
