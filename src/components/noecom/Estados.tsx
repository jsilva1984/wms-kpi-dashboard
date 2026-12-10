"use client";

import { FilterX, Lock, RefreshCw, SearchX } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { useMercaderia } from "@/components/noecom/MercaderiaContext";
import { NoEcomApiError } from "@/hooks/queries/useNoEcom";
import { cn } from "@/lib/utils";

/** Estado vacío dentro de una tabla o tarjeta. */
export function EstadoVacio({
  mensaje,
  onLimpiar,
}: {
  mensaje?: string;
  /** Si se pasa, muestra "Limpiar filtros". */
  onLimpiar?: () => void;
}) {
  const { mercaderia } = useMercaderia();
  const texto =
    mensaje ??
    (mercaderia === "insumos"
      ? onLimpiar
        ? "No hay insumos que coincidan con los filtros aplicados."
        : "Sin insumos en este rango."
      : "No hay datos que coincidan con los filtros aplicados.");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
        <SearchX className="h-6 w-6" strokeWidth={1.75} aria-hidden />
      </div>
      <p className="max-w-md text-sm text-muted-foreground">{texto}</p>
      {onLimpiar && (
        <button type="button" onClick={onLimpiar} className={BOTON_SECUNDARIO}>
          <FilterX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          Limpiar filtros
        </button>
      )}
    </div>
  );
}

/** Error de carga: Aviso rose + Reintentar. 403 → "Sin acceso" sin reintento. */
export function ErrorCarga({
  error,
  onReintentar,
  reintentando = false,
  titulo = "No se pudieron cargar los datos",
  className,
}: {
  error: Error;
  onReintentar: () => void;
  reintentando?: boolean;
  titulo?: string;
  className?: string;
}) {
  const sinAcceso = error instanceof NoEcomApiError && error.sinAcceso;

  if (sinAcceso) {
    return (
      <Aviso tono="amber" role="alert" className={className}>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
          Sin acceso
        </span>
        <p className="mt-0.5 font-normal">{error.message}</p>
      </Aviso>
    );
  }

  return (
    <Aviso tono="rose" role="alert" className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{titulo}</p>
          <p className="mt-0.5 font-normal">{error.message || "Error de comunicación."}</p>
        </div>
        <button
          type="button"
          onClick={onReintentar}
          disabled={reintentando}
          aria-busy={reintentando}
          className="inline-flex h-8 items-center gap-2 rounded-lg bg-rose-500 px-3 text-sm font-semibold text-white transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-70"
        >
          <RefreshCw
            className={cn("h-4 w-4", reintentando && "animate-spin")}
            strokeWidth={1.75}
            aria-hidden
          />
          Reintentar
        </button>
      </div>
    </Aviso>
  );
}
