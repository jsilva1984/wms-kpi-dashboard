"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";

import { useAnalisis } from "@/components/productividad/analisis/AnalisisContext";
import { descargarXlsx, escribirXlsx } from "@/lib/productividad/escribirXlsx";
import { construirHojas, nombreArchivo } from "@/lib/productividad/exportar";

/**
 * "Exportar Excel": el análisis con los filtros aplicados (Base corregida, Resumen procesos,
 * Mensual, Operarios, Filtros y, si hay, Excluidas), como el botón del reporte original.
 * Se arma y descarga en el navegador, sin pasar por el servidor.
 */
export function ExportarExcel() {
  const { base, names, sel, filtrosCalculados, config, horas, excluidas, calculando } = useAnalisis();
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      const hojas = construirHojas({ base, names, sel, filtros: filtrosCalculados, config, horas, excluidas });
      descargarXlsx(await escribirXlsx(hojas), nombreArchivo(filtrosCalculados));
      setEstado("idle");
    } catch (err) {
      console.error("[productividad] Exportar Excel:", err);
      setEstado("error");
    }
  };

  const ocupado = estado === "armando" || calculando;
  return (
    <button
      type="button"
      onClick={exportar}
      disabled={ocupado || base.length === 0}
      title={estado === "error" ? "No se pudo armar el Excel. Probá de nuevo." : "Descargar el análisis con los filtros aplicados"}
      className="mb-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors duration-150 ease-out hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-emerald-300"
    >
      {estado === "armando" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
      ) : (
        <FileDown className="h-3.5 w-3.5" strokeWidth={1.75} />
      )}
      {estado === "armando" ? "Armando Excel…" : estado === "error" ? "Reintentar Excel" : "Exportar Excel"}
    </button>
  );
}
