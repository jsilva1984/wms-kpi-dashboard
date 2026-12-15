"use client";

import { Fragment, useState } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import {
  ESTILO_ESTADO,
  ESTADOS,
  ETIQUETA_ESTADO,
  diaMes,
  entero,
  estadoGuiaCorto,
  fechaHora,
  NUM,
  type Conteo,
  type LocalFiltrado,
} from "@/components/seguimiento/comunes";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { cn } from "@/lib/utils";
import type { ContenedorSeguimiento, EstadoSeguimiento, LocalSeguimiento } from "@/schemas/seguimiento/seguimiento";

const COLUMNAS = 6;

/* ---------------- Piezas ---------------- */

export function PillEstado({ estado }: { estado: EstadoSeguimiento }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold",
        ESTILO_ESTADO[estado].pill
      )}
    >
      {ETIQUETA_ESTADO[estado]}
    </span>
  );
}

/** Barra apilada por estado + "x desp. · y en desp. · …" (solo estados con contenedores). */
function BarraEstados({ conteo }: { conteo: Conteo }) {
  const total = conteo.contenedores;
  const presentes = ESTADOS.filter((e) => conteo[e] > 0);
  const descripcion = presentes.map((e) => `${conteo[e]} ${ETIQUETA_ESTADO[e].toLowerCase()}`).join(", ");
  return (
    <div className="flex min-w-56 flex-col gap-1">
      <div
        role="img"
        aria-label={descripcion}
        className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        {presentes.map((e) => (
          <div
            key={e}
            title={`${ETIQUETA_ESTADO[e]}: ${entero(conteo[e])}`}
            className={cn("h-full", ESTILO_ESTADO[e].barra)}
            style={{ width: `${total > 0 ? (conteo[e] / total) * 100 : 0}%` }}
          />
        ))}
      </div>
      <p aria-hidden className="text-[11px] whitespace-nowrap text-muted-foreground">
        {presentes.map((e, i) => (
          <Fragment key={e}>
            {i > 0 && " · "}
            <span className={cn(NUM, "font-semibold", ESTILO_ESTADO[e].texto)}>{entero(conteo[e])}</span>{" "}
            {ESTILO_ESTADO[e].corto}
          </Fragment>
        ))}
      </p>
    </div>
  );
}

function ChipGrupo({ local }: { local: LocalSeguimiento }) {
  if (local.clienteCodigo === null) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
        <AlertTriangle aria-hidden className="h-3 w-3" strokeWidth={1.75} />
        Sin cliente asociado
      </span>
    );
  }
  if (local.grupos.length === 0) {
    return (
      <span className="inline-flex whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
        Sin grupo
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-1">
      {local.grupos.map((g) => (
        <span
          key={g}
          className="inline-flex whitespace-nowrap rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300"
        >
          {g}
        </span>
      ))}
    </span>
  );
}

/* ---------------- Drilldown ---------------- */

function CeldaGuia({ c }: { c: ContenedorSeguimiento }) {
  if (c.guia === null) return <span className="text-muted-foreground">—</span>;
  const tooltip = [
    `Guía ${c.guia}`,
    c.guiaEstado,
    c.guiaFecha ? fechaHora(c.guiaFecha) : null,
    c.transporte ? `Transporte: ${c.transporte}` : null,
  ]
    .filter((x): x is string => x !== null)
    .join("\n");
  return (
    <span title={tooltip} className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className={cn(NUM, "font-semibold text-foreground")}>{c.guia}</span>
      {c.guiaEstado && (
        <span className="text-[11px] font-semibold text-muted-foreground">{estadoGuiaCorto(c.guiaEstado)}</span>
      )}
      {c.guiaFecha && <span className={cn(NUM, "text-[11px] text-muted-foreground")}>{diaMes(c.guiaFecha)}</span>}
    </span>
  );
}

function Detalle({ contenedores }: { contenedores: readonly ContenedorSeguimiento[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[760px] border-collapse text-xs">
        <thead>
          <tr>
            <Th>Contenedor</Th>
            <Th>Hoja</Th>
            <Th>Origen / predespacho a</Th>
            <Th numerico>Uds.</Th>
            <Th>Estado</Th>
            <Th>Guía</Th>
            <Th className="w-8">
              <span className="sr-only">Observación</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {contenedores.map((c) => {
            const muestraPre = (c.estado === "OTRO" || c.estado === "OK") && c.preCliente !== null;
            return (
              <tr key={c.contenedor} className={FILA_CLASS}>
                <td className={cn(NUM, "whitespace-nowrap px-3 py-1.5 font-semibold text-foreground")}>
                  {c.contenedor}
                </td>
                <td className="whitespace-nowrap px-3 py-1.5 text-muted-foreground">{c.hoja}</td>
                <td
                  className={cn(
                    "px-3 py-1.5",
                    muestraPre && c.estado === "OTRO" ? "font-semibold text-amber-700 dark:text-amber-300" : "text-foreground"
                  )}
                >
                  {muestraPre ? c.preCliente : (c.origen ?? "—")}
                </td>
                <td className={cn(NUM, "px-3 py-1.5 text-right text-foreground")}>{entero(c.unidades)}</td>
                <td className="px-3 py-1.5">
                  <PillEstado estado={c.estado} />
                </td>
                <td className="px-3 py-1.5">
                  <CeldaGuia c={c} />
                </td>
                <td className="px-3 py-1.5 text-center">
                  {c.observacion && (
                    <span title={c.observacion} className="inline-flex">
                      <AlertTriangle aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
                      <span className="sr-only">Observación: {c.observacion}</span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Tabla ---------------- */

/** Resumen por local (filas clickeables) con drilldown de contenedores (uno abierto a la vez). */
export function TablaLocales({ filas }: { filas: readonly LocalFiltrado[] }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const alternar = (clave: string) => setAbierto((prev) => (prev === clave ? null : clave));

  return (
    <table className={cn(TABLA_CLASS, "min-w-[960px]")}>
      <thead>
        <tr>
          <Th>Enviar a</Th>
          <Th>Grupo</Th>
          <Th numerico>Cont.</Th>
          <Th numerico>Uds.</Th>
          <Th>Estado</Th>
          <Th className="w-10">
            <span className="sr-only">Detalle</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {filas.map(({ local, contenedores, conteo }) => {
          const clave = local.enviarA;
          const esAbierto = abierto === clave;
          return (
            <Fragment key={clave}>
              <tr
                onClick={() => alternar(clave)}
                className={cn(
                  FILA_CLASS,
                  "cursor-pointer",
                  esAbierto && "bg-violet-500/[0.06] hover:bg-violet-500/[0.08]"
                )}
              >
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <button
                    type="button"
                    aria-expanded={esAbierto}
                    onClick={(e) => {
                      e.stopPropagation();
                      alternar(clave);
                    }}
                    className="flex flex-col items-start rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  >
                    <span className={cn("text-foreground", esAbierto ? "font-bold" : "font-semibold")}>
                      {local.enviarA}
                      {local.clienteCodigo && (
                        <span className={cn(NUM, "ml-1 font-medium text-blue-600 dark:text-blue-400")}>
                          · {local.clienteCodigo}
                        </span>
                      )}
                    </span>
                    {local.clienteNombre && (
                      <span className="text-xs text-muted-foreground">{local.clienteNombre}</span>
                    )}
                  </button>
                </th>
                <td className="px-3 py-2">
                  <ChipGrupo local={local} />
                </td>
                <td className={cn(NUM, "px-3 py-2 text-right font-semibold text-foreground")}>
                  {entero(conteo.contenedores)}
                </td>
                <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>{entero(conteo.unidades)}</td>
                <td className="px-3 py-2">
                  <BarraEstados conteo={conteo} />
                </td>
                <td className="px-3 py-2 text-right">
                  <ChevronRight
                    aria-hidden
                    strokeWidth={1.75}
                    className={cn(
                      "ml-auto h-4 w-4 text-violet-500 transition-transform duration-150 ease-out",
                      esAbierto && "rotate-90"
                    )}
                  />
                </td>
              </tr>
              {esAbierto && (
                <tr className="border-b border-border/60">
                  <td colSpan={COLUMNAS} className="bg-muted/20 px-3 py-3">
                    <Detalle contenedores={contenedores} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
