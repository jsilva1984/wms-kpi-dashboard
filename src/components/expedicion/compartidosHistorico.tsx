"use client";

import { useId, useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { NUM } from "@/components/expedicion/comunes";
import { CAMPO_CLASS, EtiquetaFiltro } from "@/components/noecom/controles";
import { descargarXlsx, escribirXlsx, type Hoja } from "@/lib/productividad/escribirXlsx";
import { cn } from "@/lib/utils";

/** Piezas que repiten Histórico Despachados e Histórico de Escaneos. */

export function CampoFecha({
  etiqueta,
  valor,
  onCambiar,
  idError,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  /** Aviso del rango inválido, si lo hay. */
  idError?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <EtiquetaFiltro htmlFor={id}>{etiqueta}</EtiquetaFiltro>
      <input
        id={id}
        type="date"
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        aria-invalid={idError ? true : undefined}
        aria-describedby={idError}
        className={cn(CAMPO_CLASS, NUM, "w-full", idError && "border-rose-500/60")}
      />
    </div>
  );
}

export function BotonExportar({
  armar,
  archivo,
  deshabilitado,
}: {
  /** Se llama recién al exportar. */
  armar: () => readonly Hoja[] | Promise<readonly Hoja[]>;
  /** Nombre con extensión. */
  archivo: string;
  deshabilitado: boolean;
}) {
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      const bytes = await escribirXlsx(await armar());
      descargarXlsx(bytes, archivo);
      setEstado("idle");
    } catch (err) {
      console.error(`[expedicion] Exportar ${archivo}:`, err);
      setEstado("error");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-xs font-medium text-rose-700 dark:text-rose-300">
        {estado === "error" && "No se pudo armar el Excel. Probá de nuevo."}
      </span>
      <button
        type="button"
        onClick={() => void exportar()}
        disabled={deshabilitado || estado === "armando"}
        aria-busy={estado === "armando"}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300"
      >
        {estado === "armando" ? (
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
        ) : (
          <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        )}
        {estado === "armando" ? "Armando Excel…" : "Exportar a Excel"}
      </button>
    </div>
  );
}
