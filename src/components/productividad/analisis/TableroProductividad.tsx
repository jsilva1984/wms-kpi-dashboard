"use client";

import { useId, type KeyboardEvent } from "react";
import { AlertTriangle, DatabaseZap, Loader2 } from "lucide-react";

import { ActualizarProductividadBarra } from "@/components/productividad/ActualizarProductividadBarra";
import { cn } from "@/lib/utils";

import { AnalisisProvider, useAnalisis } from "./AnalisisContext";
import { FiltrosProductividad } from "./FiltrosProductividad";
import { ExportarExcel } from "./ExportarExcel";
import { AnalisisSkeleton } from "./TableroSkeletons";
import { VistaDatos } from "./VistaDatos";
import { VistaEstandares } from "./VistaEstandares";
import { VistaEvolucion } from "./VistaEvolucion";
import { VistaOperarios } from "./VistaOperarios";
import { VistaPolivalencia } from "./VistaPolivalencia";
import { VistaResumen } from "./VistaResumen";
import { VISTAS, useNavegacion, type Vista } from "./navegacion";

/**
 * Tablero de análisis de Productividad del CD: barra de Actualizar, filtros y 6 pestañas
 * (la activa va en la URL: `?vista=…`). Todas las vistas leen `useAnalisis()`.
 */

export function TableroProductividad() {
  return (
    <AnalisisProvider>
      <div className="flex flex-col gap-6">
        <ActualizarProductividadBarra />
        <Contenido />
      </div>
    </AnalisisProvider>
  );
}

function VistaActiva({ vista }: { vista: Vista }) {
  switch (vista) {
    case "evolucion":
      return <VistaEvolucion />;
    case "operarios":
      return <VistaOperarios />;
    case "estandares":
      return <VistaEstandares />;
    case "polivalencia":
      return <VistaPolivalencia />;
    case "datos":
      return <VistaDatos />;
    default:
      return <VistaResumen />;
  }
}

function Contenido() {
  const { cargando, error, base, calculando } = useAnalisis();
  const { vista, ir } = useNavegacion();
  const idBase = useId();

  if (cargando) return <AnalisisSkeleton />;

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-rose-500/40 border-l-4 border-l-rose-500 bg-rose-500/5 p-4"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" strokeWidth={1.75} />
        <div>
          <p className="text-sm font-semibold text-foreground">No se pudieron cargar los datos de productividad</p>
          <p className="mt-1 text-xs text-muted-foreground">{error.message}</p>
        </div>
      </div>
    );
  }

  const sinDatos = base.length === 0;
  // Sin datos se ven igual todas las pestañas: Datos y método funciona (cobertura e importación)
  // y el resto invita a Actualizar / importar.
  const visibles = VISTAS;
  const activa: Vista = vista;

  const onTeclas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = visibles.findIndex(([k]) => k === activa);
    const j = (i + (e.key === "ArrowRight" ? 1 : -1) + visibles.length) % visibles.length;
    const destino = visibles[j];
    if (!destino) return;
    e.preventDefault();
    ir(destino[0]);
    document.getElementById(`${idBase}-tab-${destino[0]}`)?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      {!sinDatos && <FiltrosProductividad />}

      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-3 border-b border-border/70">
          <div
            role="tablist"
            aria-label="Vistas de productividad"
            onKeyDown={onTeclas}
            className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto"
          >
            {visibles.map(([k, l]) => {
              const sel = k === activa;
              return (
                <button
                  key={k}
                  id={`${idBase}-tab-${k}`}
                  type="button"
                  role="tab"
                  aria-selected={sel}
                  aria-controls={`${idBase}-panel`}
                  tabIndex={sel ? 0 : -1}
                  onClick={() => ir(k)}
                  className={cn(
                    "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60",
                    sel
                      ? "border-blue-500 text-blue-600 dark:text-blue-400"
                      : "border-transparent text-muted-foreground hover:border-blue-500/40 hover:text-foreground",
                  )}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <span
            aria-live="polite"
            className={cn(
              "mb-2 inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-violet-600 transition-opacity duration-150 ease-out dark:text-violet-400",
              calculando ? "opacity-100" : "opacity-0",
            )}
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
            {calculando ? "Calculando…" : ""}
          </span>
          {!sinDatos && <ExportarExcel />}
        </div>

        <div
          id={`${idBase}-panel`}
          role="tabpanel"
          aria-labelledby={`${idBase}-tab-${activa}`}
          className={cn("transition-opacity duration-150 ease-out", calculando && "opacity-80")}
        >
          {sinDatos && activa !== "datos" ? (
            <SinDatos onIrADatos={() => ir("datos")} />
          ) : (
            <VistaActiva vista={activa} />
          )}
        </div>
      </div>
    </div>
  );
}

function SinDatos({ onIrADatos }: { onIrADatos: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-blue-500/40 bg-blue-500/5 p-10 text-center">
      <div className="rounded-full bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
        <DatabaseZap className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <h2 className="text-base font-semibold text-foreground">Todavía no hay datos</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Tocá <b className="text-foreground">Actualizar</b> en la barra de arriba para bajar los días cerrados del WMS, o
        importá el Excel histórico desde la pestaña Datos y método.
      </p>
      <button
        type="button"
        onClick={onIrADatos}
        className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors duration-150 ease-out hover:bg-blue-500"
      >
        Ir a Datos y método
      </button>
    </div>
  );
}
