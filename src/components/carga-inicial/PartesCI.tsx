"use client";

import { useState } from "react";
import { FileDown, FilterX, Loader2, type LucideIcon } from "lucide-react";
import { BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import {
  A_REPARTIR_CLASS,
  completitud,
  entero,
  NUM,
  pendientes,
  porcentaje,
  tonoCompletitud,
  type MetricasCI,
  type PorGrupo,
  type TonoCompletitud,
} from "@/components/carga-inicial/comunes";
import { Th } from "@/components/noecom/TablaMetricas";
import { cn } from "@/lib/utils";

/* ---------------- Celdas ---------------- */

const BARRA: Record<TonoCompletitud, string> = {
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
};

const TEXTO: Record<TonoCompletitud, string> = {
  emerald: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  rose: "text-rose-600 dark:text-rose-400",
};

/** Barra + % de completitud con semáforo (≥95 verde, ≥70 ámbar, menor rojo). */
export function Completitud({ m, conBarra = true }: { m: MetricasCI; conBarra?: boolean }) {
  if (m.pedidas === 0) {
    return <span className={cn(NUM, "text-muted-foreground/60")}>—</span>;
  }
  const pct = completitud(m);
  const tono = tonoCompletitud(pct);
  return (
    <span className="inline-flex items-center justify-end gap-2">
      {conBarra && (
        <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
          <span
            className={cn("block h-full rounded-full", BARRA[tono])}
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </span>
      )}
      <span className={cn(NUM, "w-14 text-right font-semibold", TEXTO[tono])}>{porcentaje(pct)}</span>
    </span>
  );
}

const TD = "whitespace-nowrap px-3 py-2 text-right align-middle";

/** Celdas: Pedidas, Distribuidas, [Pendientes], A Repartir, En Stock, Completitud. */
export function CeldasCI({
  m,
  conPendientes = true,
  conBarra = true,
  className,
}: {
  m: MetricasCI;
  conPendientes?: boolean;
  conBarra?: boolean;
  /** Clase extra para todas las celdas (p. ej. padding del subtotal). */
  className?: string;
}) {
  const pend = pendientes(m);
  return (
    <>
      <td className={cn(TD, NUM, "font-semibold text-blue-600 dark:text-blue-400", className)}>
        {entero(m.pedidas)}
      </td>
      <td className={cn(TD, NUM, "text-emerald-600 dark:text-emerald-400", className)}>
        {entero(m.distribuidas)}
      </td>
      {conPendientes && (
        <td
          className={cn(
            TD,
            NUM,
            pend > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground",
            className
          )}
        >
          {entero(pend)}
        </td>
      )}
      <td className={cn(TD, NUM, A_REPARTIR_CLASS, className)}>{entero(m.aRepartir)}</td>
      <td className={cn(TD, NUM, "text-violet-600 dark:text-violet-400", className)}>
        {entero(m.stock)}
      </td>
      <td className={cn(TD, className)}>
        <Completitud m={m} conBarra={conBarra} />
      </td>
    </>
  );
}

export function ThCI({ conPendientes = true }: { conPendientes?: boolean }) {
  return (
    <>
      <Th numerico>Pedidas</Th>
      <Th numerico>Distribuidas</Th>
      {conPendientes && <Th numerico>Pendientes</Th>}
      <Th numerico>A Repartir</Th>
      <Th numerico>En Stock</Th>
      <Th numerico className="w-40">
        % Completitud
      </Th>
    </>
  );
}

/* ---------------- Desglose por grupo ---------------- */

export function DesgloseGrupo({
  grupos,
  conPendientes = true,
}: {
  grupos: readonly PorGrupo[];
  conPendientes?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-violet-500/30 border-l-4 border-l-violet-500 bg-card">
      <p className="border-b border-border/60 bg-violet-500/[0.06] px-3 py-2 text-xs font-bold tracking-wide text-violet-700 uppercase dark:text-violet-300">
        Desglose por grupo
      </p>
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr>
            <Th>Grupo</Th>
            <ThCI conPendientes={conPendientes} />
          </tr>
        </thead>
        <tbody>
          {grupos.map((g) => (
            <tr key={g.grupo} className="border-t border-border/50">
              <th scope="row" className="px-3 py-1.5 text-left font-medium text-foreground">
                {g.grupo}
              </th>
              <CeldasCI m={g} conPendientes={conPendientes} conBarra={false} className="py-1.5" />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Vacío ---------------- */

export function VacioCI({
  icono: Icono,
  mensaje,
  onLimpiar,
}: {
  icono: LucideIcon;
  mensaje: string;
  onLimpiar?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="rounded-xl bg-amber-500/10 p-3 text-amber-600 dark:text-amber-400">
        <Icono className="h-6 w-6" strokeWidth={1.75} aria-hidden />
      </div>
      <p className="max-w-md text-sm text-muted-foreground">{mensaje}</p>
      {onLimpiar && (
        <button type="button" onClick={onLimpiar} className={BOTON_SECUNDARIO}>
          <FilterX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          Limpiar filtros
        </button>
      )}
    </div>
  );
}

/* ---------------- Exportar ---------------- */

/** Botón "Exportar a Excel": `armar` construye y descarga el archivo (async). */
export function BotonExcel({
  armar,
  deshabilitado,
  titulo,
}: {
  armar: () => Promise<void>;
  deshabilitado?: boolean;
  titulo: string;
}) {
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      await armar();
      setEstado("idle");
    } catch (err) {
      console.error("[carga-inicial] Exportar a Excel:", err);
      setEstado("error");
    }
  };

  return (
    <button
      type="button"
      onClick={exportar}
      disabled={estado === "armando" || deshabilitado}
      title={estado === "error" ? "No se pudo armar el Excel. Probá de nuevo." : titulo}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300"
    >
      {estado === "armando" ? (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
      ) : (
        <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      )}
      {estado === "armando"
        ? "Armando Excel…"
        : estado === "error"
          ? "Reintentar Excel"
          : "Exportar a Excel"}
    </button>
  );
}
